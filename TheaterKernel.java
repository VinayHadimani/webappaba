import java.util.Random;
import java.util.concurrent.Semaphore;
import java.util.concurrent.locks.Condition;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Consumer;

/**
 * TheaterKernel.java - Real-Time Movie Theater Reader-Writer OS Kernel in Java
 *
 * Concepts implemented:
 *  1. Reader-Writer Problem (concurrent viewers, exclusive buyer seat lock)
 *  2. Strict FCFS Turnstile Queue (FIFO ticket gate preventing starvation)
 *  3. Round Robin Preemption (120-second / 2-minute Time Quantum)
 *  4. Reserving-Seat Waiting List:
 *     - While a buyer holds a seat during the 2-minute payment timer, other
 *       buyers requesting that seat wait in a strict FCFS queue (#1 -> #2 -> #3).
 *     - If the active buyer cancels or wastes 2 minutes (timeout), the next
 *       person in line immediately gets their turn to book the seat.
 *     - If payment succeeds, the seat becomes permanently Booked (Sold), and
 *       any remaining waiting buyers are told it is no longer available.
 *
 * Standalone CLI test:
 *   javac TheaterKernel.java
 *   java TheaterKernel --quantum 2
 */
public class TheaterKernel {
    private static final int NUM_SEATS = 5;
    private static final int DEFAULT_TIME_QUANTUM = 120; /* 2 minutes (120 seconds) */

    /* Shared OS state & semaphores */
    private final int[] seats = new int[NUM_SEATS];       /* 0 = Open, 1 = Booked */
    private final int[] seatOwners = new int[NUM_SEATS];  /* Person ID owning each booked seat */
    private int readcnt = 0;

    private final Semaphore mutex = new Semaphore(1, true);     /* Protects readcnt */
    private final Semaphore wrt = new Semaphore(1, true);       /* Exclusive seat lock */
    private final Semaphore turnstile = new Semaphore(1, true); /* FCFS entry gate */

    /* Strict FIFO arrival gate (never held across Semaphore.acquire) */
    private final ReentrantLock fifoLock = new ReentrantLock();
    private final Condition fifoCond = fifoLock.newCondition();
    private long nextTicket = 1L;
    private long nowServing = 1L;

    /* Telemetry & JSON emission lock (never held across Semaphore.acquire or sleep) */
    private final Object logLock = new Object();
    private final long bootNanos = System.nanoTime();
    private final int timeQuantum;
    private final Consumer<String> eventSink;
    private final Random random = new Random();

    private int nextThreadId = 1;
    private int activeThreads = 0;
    private boolean demoRunning = false;

    /* Mirrored telemetry state updated safely under logLock */
    private final int[] tSeats = new int[NUM_SEATS];
    private final int[] tSeatOwners = new int[NUM_SEATS];
    private int tReadcnt = 0;
    private int tPendingSeat = 0;
    private int tActiveWriterId = 0;
    private boolean tWrtLocked = false;
    private String tWrtHolder = "NONE";
    private int tTurnstileId = 0;
    private String tTurnstileRole = "NONE";
    private volatile boolean interactivePayNow = false;
    private volatile boolean interactiveCancelNow = false;

    /* Cumulative statistics */
    private int statReaders = 0;
    private int statWriters = 0;
    private int statSuccess = 0;
    private int statTimeouts = 0;
    private int statConflicts = 0;
    private int statCancelled = 0;
    private int statAllotted = 0;

    public TheaterKernel(int timeQuantum, Consumer<String> eventSink) {
        this.timeQuantum = Math.max(2, Math.min(600, timeQuantum));
        this.eventSink = eventSink;
    }

    public TheaterKernel(Consumer<String> eventSink) {
        this(DEFAULT_TIME_QUANTUM, eventSink);
    }

    public void emitInit() {
        emitEvent(
            "KERNEL_INIT", 0, "KERNEL", 0, "READY", 0, 0, "none", "info", true,
            "Java OS Kernel started! Buyers get " + timeQuantum + " seconds (2 minutes) to pay or cancel."
        );
    }

    public int getActiveThreads() {
        synchronized (logLock) {
            return activeThreads;
        }
    }

    public void handleCommand(String action, int seat, int delay) {
        if (action == null) return;
        switch (action.trim().toUpperCase()) {
            case "READ":
                spawnReader();
                break;
            case "WRITE":
                spawnWriter(seat, delay);
                break;
            case "PAY":
                confirmActivePayment();
                break;
            case "CANCEL_ACTIVE":
                cancelActiveReservation();
                break;
            case "CANCEL_SEAT":
                spawnFreeBookedSeat(seat);
                break;
            case "DEMO":
                startDemo(true);
                break;
            case "RESET":
                resetState();
                break;
            default:
                break;
        }
    }

    public void confirmActivePayment() {
        synchronized (logLock) {
            if (tActiveWriterId > 0) {
                interactivePayNow = true;
                emitEventLocked(
                    "PAYMENT_CONFIRMED", tActiveWriterId, "WRITER", tPendingSeat,
                    "PAYING", 0, 0, "wrt", "cyan", true,
                    "Payment received for Person " + tActiveWriterId + " on Seat " + tPendingSeat + "!"
                );
            }
        }
    }

    public void cancelActiveReservation() {
        synchronized (logLock) {
            if (tActiveWriterId > 0) {
                interactiveCancelNow = true;
                emitEventLocked(
                    "CANCEL_REQUESTED", tActiveWriterId, "WRITER", tPendingSeat,
                    "CANCELLING", 0, 0, "wrt", "warning", false,
                    "Cancelling Person " + tActiveWriterId + "'s reservation on Seat " + tPendingSeat + "..."
                );
            }
        }
    }

    public Thread startDemo(boolean interactive) {
        synchronized (logLock) {
            if (demoRunning) {
                emitEventLocked(
                    "KERNEL_BUSY", 0, "KERNEL", 0, "BUSY", 0, 0, "none", "warning", true,
                    "Demo is already running right now."
                );
                return null;
            }
            demoRunning = true;
        }

        Thread demoThread = new Thread(() -> runDemoWave(interactive), "demo-runner");
        demoThread.setDaemon(true);
        demoThread.start();
        return demoThread;
    }

    private void runDemoWave(boolean interactive) {
        try {
            emitEvent(
                "SIM_STARTED", 0, "KERNEL", 0, "RUNNING", 0, 0, "none", "info", true,
                "Starting live Theater demo! Watch viewers browse, a ticket sell, and a live queue form for a seat being reserved."
            );

            /* Wave 1: 2 concurrent Viewers (1s) + Person 3 books Seat 2 (3s) */
            Thread r1 = spawnReader();
            Thread.sleep(120);
            Thread r2 = spawnReader();
            Thread.sleep(160);
            Thread w3 = spawnWriter(2, 3);

            if (r1 != null) r1.join();
            if (r2 != null) r2.join();
            if (w3 != null) w3.join();

            if (interactive) {
                /* Wave 2: Person 4 reserves Seat 3 (2-min Round Robin timer),
                   while Person 5 & Person 6 join Seat 3's strict FCFS waiting list. */
                spawnWriter(3, 999);
                Thread.sleep(160);
                spawnWriter(3, 999);
                Thread.sleep(160);
                spawnWriter(3, 999);
                Thread.sleep(150);

                emitEvent(
                    "SIM_COMPLETE", 0, "KERNEL", 0, "RUNNING", timeQuantum, 0, "none", "success", true,
                    "Demo ready! Person 4 is reserving Seat 3 (2-min timer) with Person 5 & Person 6 waiting in line. Click 'Cancel Booking' or let 2 minutes run out to see Person 5 get the seat next!"
                );
            } else {
                Thread w4 = spawnWriter(3, 2);
                Thread.sleep(140);
                Thread w5 = spawnWriter(3, 2);
                if (w4 != null) w4.join();
                if (w5 != null) w5.join();
                emitEvent(
                    "SIM_COMPLETE", 0, "KERNEL", 0, "IDLE", 0, 0, "none", "success", true,
                    "CLI simulation wave finished cleanly."
                );
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            synchronized (logLock) {
                demoRunning = false;
            }
        }
    }

    public void resetState() {
        synchronized (logLock) {
            if (activeThreads > 0 || demoRunning) {
                emitEventLocked(
                    "KERNEL_BUSY", 0, "KERNEL", 0, "BUSY", 0, 0, "none", "warning", true,
                    "There are " + activeThreads + " active/waiting requests right now — confirm or cancel them first before resetting."
                );
                return;
            }

            for (int i = 0; i < NUM_SEATS; i++) {
                seats[i] = 0;
                tSeats[i] = 0;
                seatOwners[i] = 0;
                tSeatOwners[i] = 0;
            }
            readcnt = 0;
            tReadcnt = 0;
            tPendingSeat = 0;
            tActiveWriterId = 0;
            tWrtLocked = false;
            tWrtHolder = "NONE";
            tTurnstileId = 0;
            tTurnstileRole = "NONE";
            nextThreadId = 1;
            statReaders = 0;
            statWriters = 0;
            statSuccess = 0;
            statTimeouts = 0;
            statConflicts = 0;
            statCancelled = 0;
            statAllotted = 0;

            emitEventLocked(
                "KERNEL_RESET", 0, "KERNEL", 0, "READY", 0, 0, "none", "info", true,
                "Theater reset! All 5 seats are open again."
            );
        }
    }

    /* ========================================================================
     * THREAD SPAWN HELPERS (Assign strict FIFO ticket atomically on arrival)
     * ======================================================================== */
    private long takeFifoTicket() {
        fifoLock.lock();
        try {
            return nextTicket++;
        } finally {
            fifoLock.unlock();
        }
    }

    private void waitFifoTicket(long myTicket) throws InterruptedException {
        fifoLock.lock();
        try {
            while (myTicket != nowServing) {
                fifoCond.await();
            }
        } finally {
            fifoLock.unlock();
        }
    }

    private void advanceFifoTicket() {
        fifoLock.lock();
        try {
            nowServing++;
            fifoCond.signalAll();
        } finally {
            fifoLock.unlock();
        }
    }

    public Thread spawnReader() {
        long ticket = takeFifoTicket();
        int id;
        synchronized (logLock) {
            id = nextThreadId++;
            statReaders++;
            activeThreads++;
        }

        Thread t = new Thread(() -> runReader(id, ticket), "reader-" + id);
        t.setDaemon(true);
        t.start();
        return t;
    }

    public Thread spawnWriter(int requestedSeat, int delay) {
        long ticket = takeFifoTicket();
        int id;
        int seat = requestedSeat;
        int paymentDelay = delay;

        synchronized (logLock) {
            id = nextThreadId++;
            statWriters++;
            activeThreads++;

            if (seat < 1 || seat > NUM_SEATS) {
                int[] untouched = new int[NUM_SEATS];
                int untouchedCount = 0;
                for (int i = 0; i < NUM_SEATS; i++) {
                    if (tSeats[i] == 0 && tPendingSeat != (i + 1)) {
                        untouched[untouchedCount++] = i + 1;
                    }
                }
                if (untouchedCount > 0) {
                    seat = untouched[random.nextInt(untouchedCount)];
                } else if (tPendingSeat >= 1 && tPendingSeat <= NUM_SEATS) {
                    seat = tPendingSeat;
                } else {
                    seat = 1 + random.nextInt(NUM_SEATS);
                }
            }
            if (paymentDelay <= 0) {
                paymentDelay = timeQuantum + 5;
            }
        }

        int finalSeat = seat;
        int finalDelay = paymentDelay;
        Thread t = new Thread(() -> runWriter(id, finalSeat, finalDelay, ticket), "writer-" + id);
        t.setDaemon(true);
        t.start();
        return t;
    }

    private void spawnFreeBookedSeat(int seat) {
        synchronized (logLock) {
            activeThreads++;
        }
        Thread t = new Thread(() -> runFreeBookedSeat(seat), "refund-" + seat);
        t.setDaemon(true);
        t.start();
    }

    /* ========================================================================
     * READER THREAD (Exact Reader-Writer + Turnstile Semaphore Structure)
     * ======================================================================== */
    private void runReader(int id, long ticket) {
        boolean finished = false;
        try {
            emitEvent(
                "QUEUE_JOIN", id, "READER", 0, "QUEUED", 0, 0, "none", "info", true,
                "Person " + id + " (Viewer) joined the line to look at available seats."
            );

            waitFifoTicket(ticket);

            emitEvent(
                "SEM_WAIT", id, "READER", 0, "WAITING_TURNSTILE", 0, 0, "turnstile", "muted", false,
                "Person " + id + " (Viewer) is waiting at the front gate."
            );

            turnstile.acquire();
            try {
                synchronized (logLock) {
                    tTurnstileId = id;
                    tTurnstileRole = "READER";
                    emitEventLocked(
                        "TURNSTILE_PASS", id, "READER", 0, "AT_TURNSTILE", 0, 0, "turnstile", "cyan", false,
                        "Person " + id + " (Viewer) walked through the front gate."
                    );
                    tTurnstileId = 0;
                    tTurnstileRole = "NONE";
                }
            } finally {
                turnstile.release();
                advanceFifoTicket();
            }

            emitEvent(
                "SEM_WAIT", id, "READER", 0, "WAITING_MUTEX", 0, 0, "mutex", "muted", false,
                "Person " + id + " (Viewer) is checking viewer count."
            );

            mutex.acquire();
            try {
                readcnt++;
                if (readcnt == 1) {
                    emitEvent(
                        "SEM_WAIT", id, "READER", 0, "WAITING_WRT", 0, 0, "wrt", "muted", true,
                        "Person " + id + " (Viewer) is waiting for the current buyer to finish before viewing."
                    );
                    wrt.acquire();
                    synchronized (logLock) {
                        tWrtLocked = true;
                        tWrtHolder = "READERS";
                    }
                }
                synchronized (logLock) {
                    tReadcnt = readcnt;
                    String msg = (tReadcnt == 1)
                        ? "Person " + id + " is viewing the theater seats (1 person viewing)."
                        : "Person " + id + " is viewing the theater seats (" + tReadcnt + " people viewing together).";
                    emitEventLocked("READER_READING", id, "READER", 0, "READING", 0, 0, "none", "success", true, msg);
                }
            } finally {
                mutex.release();
            }

            /* Simulate browsing seats (1 second) */
            Thread.sleep(1000);

            emitEvent(
                "SEM_WAIT", id, "READER", 0, "WAITING_MUTEX_EXIT", 0, 0, "mutex", "muted", false,
                "Person " + id + " (Viewer) is finishing up."
            );

            boolean releasedWrt = false;
            int rcSnapshot;
            mutex.acquire();
            try {
                readcnt--;
                if (readcnt == 0) {
                    synchronized (logLock) {
                        tWrtLocked = false;
                        tWrtHolder = "NONE";
                    }
                    wrt.release();
                    releasedWrt = true;
                }
                synchronized (logLock) {
                    tReadcnt = readcnt;
                    rcSnapshot = tReadcnt;
                }
            } finally {
                mutex.release();
            }

            synchronized (logLock) {
                if (activeThreads > 0) activeThreads--;
                finished = true;
                String msg = releasedWrt
                    ? "Person " + id + " finished viewing seats. Buyers in line can go next."
                    : "Person " + id + " finished viewing seats (" + rcSnapshot + " viewer(s) still looking).";
                emitEventLocked("READER_DONE", id, "READER", 0, "DONE", 0, 0, releasedWrt ? "wrt" : "none", "info", true, msg);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            if (!finished) {
                synchronized (logLock) {
                    if (activeThreads > 0) activeThreads--;
                }
            }
        }
    }

    /* ========================================================================
     * WRITER THREAD (Strict FCFS Queue + Exclusive 'wrt' + 2-Min Round Robin)
     * ======================================================================== */
    private void runWriter(int id, int seat, int paymentDelay, long ticket) {
        int seatIdx = seat - 1;
        boolean finished = false;
        boolean holdingWrt = false;
        boolean holdingTurnstile = false;

        try {
            emitEvent(
                "QUEUE_JOIN", id, "WRITER", seat, "QUEUED", timeQuantum, 0, "none", "info", true,
                "Person " + id + " joined the waiting list for Seat " + seat + " (First-Come, First-Served)."
            );

            waitFifoTicket(ticket);

            emitEvent(
                "SEM_WAIT", id, "WRITER", seat, "WAITING_TURNSTILE", timeQuantum, 0, "turnstile", "muted", false,
                "Person " + id + " is moving to the front gate for Seat " + seat + "."
            );

            turnstile.acquire();
            holdingTurnstile = true;

            synchronized (logLock) {
                tTurnstileId = id;
                tTurnstileRole = "WRITER";
                emitEventLocked(
                    "TURNSTILE_PASS", id, "WRITER", seat, "AT_TURNSTILE", timeQuantum, 0, "turnstile", "cyan", true,
                    "Person " + id + " is next in line at the front gate, waiting to get Seat " + seat + "."
                );
            }

            emitEvent(
                "SEM_WAIT", id, "WRITER", seat, "WAITING_WRT", timeQuantum, 0, "wrt", "muted", false,
                "Person " + id + " is waiting for the current buyer to finish."
            );

            wrt.acquire();
            holdingWrt = true;

            synchronized (logLock) {
                tTurnstileId = 0;
                tTurnstileRole = "NONE";
            }
            turnstile.release();
            holdingTurnstile = false;
            advanceFifoTicket();

            /* Critical Section: Check if seat is already sold */
            if (seats[seatIdx] == 1) {
                synchronized (logLock) {
                    int owner = seatOwners[seatIdx];
                    statConflicts++;
                    if (activeThreads > 0) activeThreads--;
                    finished = true;
                    emitEventLocked(
                        "WRITER_CONFLICT", id, "WRITER", seat, "ALREADY_BOOKED", 0, 0, "wrt", "warning", true,
                        "Sorry Person " + id + " — Seat " + seat + " is already booked by Person " + owner + ", so it is no longer available."
                    );
                }
                return;
            }

            synchronized (logLock) {
                boolean wasAllotted = (id > 1 && (statCancelled + statTimeouts > 0));
                if (wasAllotted) statAllotted++;
                tPendingSeat = seat;
                tActiveWriterId = id;
                tWrtLocked = true;
                tWrtHolder = "WRITER";
                interactivePayNow = false;
                interactiveCancelNow = false;
                String msg = wasAllotted
                    ? "Next in queue! Person " + id + " got the chance to book Seat " + seat + " and has " + timeQuantum + " seconds (2 minutes) to pay or cancel."
                    : "Seat " + seat + " is held for Person " + id + "! They have " + timeQuantum + " seconds (2 minutes) to pay or cancel before time runs out.";
                emitEventLocked("WRITER_LOCKED", id, "WRITER", seat, "PAYING", timeQuantum, 0, "wrt", "warning", true, msg);
            }

            boolean succeeded = false;
            boolean cancelled = false;
            int completedElapsed = 0;

            for (int sec = 1; sec <= timeQuantum; sec++) {
                boolean paidEarly = false;
                boolean cancelledEarly = false;

                for (int sub = 0; sub < 10; sub++) {
                    Thread.sleep(100);
                    paidEarly = interactivePayNow;
                    cancelledEarly = interactiveCancelNow;
                    if (paidEarly || cancelledEarly) break;
                }

                int timeLeft = timeQuantum - sec;
                completedElapsed = sec;

                if (cancelledEarly) {
                    cancelled = true;
                    break;
                }
                if (paidEarly) {
                    succeeded = true;
                    break;
                }

                boolean isMilestone = (timeLeft == 90 || timeLeft == 60 || timeLeft == 30 || timeLeft == 10 || timeLeft == 5);
                String tickMsg = (timeLeft == 60)
                    ? "1 minute left for Person " + id + " to finish paying for Seat " + seat + "."
                    : "Reminder: " + timeLeft + " seconds left for Person " + id + " to pay for Seat " + seat + ".";
                emitEvent("TICK", id, "WRITER", seat, "PAYING", timeLeft, sec, "wrt", "muted", isMilestone, tickMsg);

                if (paymentDelay <= timeQuantum && sec >= paymentDelay) {
                    succeeded = true;
                    break;
                }
            }

            if (succeeded) {
                seats[seatIdx] = 1;
                seatOwners[seatIdx] = id;
                synchronized (logLock) {
                    tSeats[seatIdx] = 1;
                    tSeatOwners[seatIdx] = id;
                    tPendingSeat = 0;
                    tActiveWriterId = 0;
                    tWrtLocked = false;
                    tWrtHolder = "NONE";
                    interactivePayNow = false;
                    interactiveCancelNow = false;
                    statSuccess++;
                    if (activeThreads > 0) activeThreads--;
                    finished = true;
                    emitEventLocked(
                        "WRITER_SUCCESS", id, "WRITER", seat, "SUCCESS",
                        timeQuantum - completedElapsed, completedElapsed, "wrt", "success", true,
                        "Booked! Person " + id + " paid in " + completedElapsed + "s and now owns Seat " + seat + "."
                    );
                }
            } else if (cancelled) {
                synchronized (logLock) {
                    tPendingSeat = 0;
                    tActiveWriterId = 0;
                    tWrtLocked = false;
                    tWrtHolder = "NONE";
                    interactivePayNow = false;
                    interactiveCancelNow = false;
                    statCancelled++;
                    if (activeThreads > 0) activeThreads--;
                    finished = true;
                    emitEventLocked(
                        "WRITER_CANCELLED", id, "WRITER", seat, "CANCELLED",
                        timeQuantum - completedElapsed, completedElapsed, "wrt", "warning", true,
                        "Person " + id + " cancelled booking Seat " + seat + "! Passing Seat " + seat + " to the next person in the queue."
                    );
                }
            } else {
                Thread.sleep(350);
                synchronized (logLock) {
                    tPendingSeat = 0;
                    tActiveWriterId = 0;
                    tWrtLocked = false;
                    tWrtHolder = "NONE";
                    interactivePayNow = false;
                    interactiveCancelNow = false;
                    statTimeouts++;
                    if (activeThreads > 0) activeThreads--;
                    finished = true;
                    emitEventLocked(
                        "WRITER_TIMEOUT", id, "WRITER", seat, "TIMEOUT",
                        0, timeQuantum, "wrt", "danger", true,
                        "Time's up (2 minutes passed)! Person " + id + " lost their turn, so Seat " + seat + " goes to the next person in the queue."
                    );
                }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            if (holdingTurnstile) {
                synchronized (logLock) {
                    tTurnstileId = 0;
                    tTurnstileRole = "NONE";
                }
                turnstile.release();
                advanceFifoTicket();
            }
            if (holdingWrt) {
                wrt.release();
            }
            if (!finished) {
                synchronized (logLock) {
                    if (activeThreads > 0) activeThreads--;
                }
            }
        }
    }

    private void runFreeBookedSeat(int seat) {
        boolean finished = false;
        boolean holdingWrt = false;
        try {
            if (seat < 1 || seat > NUM_SEATS) return;
            int seatIdx = seat - 1;

            wrt.acquire();
            holdingWrt = true;

            if (seats[seatIdx] == 0) {
                synchronized (logLock) {
                    if (activeThreads > 0) activeThreads--;
                    finished = true;
                    emitEventLocked(
                        "CANCEL_NOOP", 0, "KERNEL", seat, "READY", 0, 0, "wrt", "info", true,
                        "Seat " + seat + " is already open."
                    );
                }
                return;
            }

            int prevOwner = seatOwners[seatIdx];
            seats[seatIdx] = 0;
            seatOwners[seatIdx] = 0;

            synchronized (logLock) {
                tSeats[seatIdx] = 0;
                tSeatOwners[seatIdx] = 0;
                statCancelled++;
                if (activeThreads > 0) activeThreads--;
                finished = true;
                emitEventLocked(
                    "TICKET_CANCELLED", prevOwner, "KERNEL", seat, "CANCELLED", 0, 0, "wrt", "info", true,
                    "Person " + prevOwner + " refunded their ticket for Seat " + seat + ". Seat " + seat + " is open again."
                );
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            if (holdingWrt) {
                wrt.release();
            }
            if (!finished) {
                synchronized (logLock) {
                    if (activeThreads > 0) activeThreads--;
                }
            }
        }
    }

    /* ========================================================================
     * JSON EVENT SERIALIZATION
     * ======================================================================== */
    private void emitEvent(
        String event, int id, String role, int seat, String status,
        int timeLeft, int elapsed, String semaphore, String logLevel,
        boolean logToFeed, String logMsg
    ) {
        synchronized (logLock) {
            emitEventLocked(event, id, role, seat, status, timeLeft, elapsed, semaphore, logLevel, logToFeed, logMsg);
        }
    }

    private void emitEventLocked(
        String event, int id, String role, int seat, String status,
        int timeLeft, int elapsed, String semaphore, String logLevel,
        boolean logToFeed, String logMsg
    ) {
        long tsMs = (System.nanoTime() - bootNanos) / 1_000_000L;
        String json = "{"
            + "\"event\":\"" + escapeJson(event) + "\","
            + "\"id\":" + id + ","
            + "\"role\":\"" + escapeJson(role) + "\","
            + "\"seat\":" + seat + ","
            + "\"status\":\"" + escapeJson(status) + "\","
            + "\"time_left\":" + timeLeft + ","
            + "\"elapsed\":" + elapsed + ","
            + "\"quantum\":" + timeQuantum + ","
            + "\"semaphore\":\"" + escapeJson(semaphore) + "\","
            + "\"readcnt\":" + tReadcnt + ","
            + "\"pending_seat\":" + tPendingSeat + ","
            + "\"active_writer_id\":" + tActiveWriterId + ","
            + "\"wrt_locked\":" + tWrtLocked + ","
            + "\"wrt_holder\":\"" + escapeJson(tWrtHolder) + "\","
            + "\"turnstile_id\":" + tTurnstileId + ","
            + "\"turnstile_role\":\"" + escapeJson(tTurnstileRole) + "\","
            + "\"seats\":[" + tSeats[0] + "," + tSeats[1] + "," + tSeats[2] + "," + tSeats[3] + "," + tSeats[4] + "],"
            + "\"seat_owners\":[" + tSeatOwners[0] + "," + tSeatOwners[1] + "," + tSeatOwners[2] + "," + tSeatOwners[3] + "," + tSeatOwners[4] + "],"
            + "\"stats\":{\"readers\":" + statReaders
            + ",\"writers\":" + statWriters
            + ",\"success\":" + statSuccess
            + ",\"timeouts\":" + statTimeouts
            + ",\"conflicts\":" + statConflicts
            + ",\"cancelled\":" + statCancelled
            + ",\"allotted\":" + statAllotted + "},"
            + "\"active_threads\":" + activeThreads + ","
            + "\"log_level\":\"" + escapeJson(logLevel) + "\","
            + "\"log_to_feed\":" + logToFeed + ","
            + "\"log\":\"" + escapeJson(logMsg) + "\","
            + "\"timestamp_ms\":" + tsMs
            + "}";

        if (eventSink != null) {
            eventSink.accept(json);
        }
    }

    static String escapeJson(String s) {
        if (s == null) return "";
        StringBuilder sb = new StringBuilder(s.length() + 16);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"' || c == '\\') {
                sb.append('\\').append(c);
            } else if (c == '\n') {
                sb.append("\\n");
            } else if (c == '\r' || c == '\t') {
                sb.append(' ');
            } else if (c >= 32) {
                sb.append(c);
            }
        }
        return sb.toString();
    }

    public static void main(String[] args) throws InterruptedException {
        int quantum = DEFAULT_TIME_QUANTUM;
        for (int i = 0; i < args.length; i++) {
            if ("--quantum".equals(args[i]) && i + 1 < args.length) {
                quantum = Integer.parseInt(args[++i]);
            }
        }
        TheaterKernel kernel = new TheaterKernel(quantum, System.out::println);
        kernel.emitInit();
        Thread demo = kernel.startDemo(false);
        if (demo != null) {
            demo.join();
        }
    }
}
