import java.util.Random;
import java.util.concurrent.Semaphore;
import java.util.concurrent.locks.Condition;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Consumer;

/**
 * BookingService.java - Real-Time Movie Theater Seat Reservation Service
 *
 * Manages live seat availability, concurrent browsing guests, exclusive 2-minute
 * checkout holds, fair arrival-order waiting lists for seats currently being
 * checked out, ticket refunds, and automatic handoff when a hold expires or is
 * cancelled.
 *
 * Standalone CLI test:
 *   javac BookingService.java
 *   java BookingService --hold-seconds 2
 */
public class BookingService {
    private static final int TOTAL_SEATS = 5;
    private static final int DEFAULT_HOLD_SECONDS = 120; /* 2 minutes */

    /* Shared theater state & synchronization controls */
    private final int[] seats = new int[TOTAL_SEATS];       /* 0 = Open, 1 = Booked */
    private final int[] seatOwners = new int[TOTAL_SEATS];  /* Guest ID owning each booked seat */
    private int browsingCount = 0;

    private final Semaphore browseLock = new Semaphore(1, true);
    private final Semaphore bookingLock = new Semaphore(1, true);
    private final Semaphore entryGate = new Semaphore(1, true);

    /* Strict arrival-order checkout gate (never held across acquire or sleep) */
    private final ReentrantLock queueLock = new ReentrantLock();
    private final Condition queueTurn = queueLock.newCondition();
    private long nextOrderNumber = 1L;
    private long servingOrderNumber = 1L;

    /* Thread-safe event emission state */
    private final Object stateLock = new Object();
    private final long startedAtNanos = System.nanoTime();
    private final int holdSeconds;
    private final Consumer<String> eventListener;
    private final Random random = new Random();

    private int nextGuestId = 1;
    private int activeRequests = 0;
    private boolean demoActive = false;

    /* Mirrored snapshot fields updated under stateLock */
    private final int[] snapSeats = new int[TOTAL_SEATS];
    private final int[] snapOwners = new int[TOTAL_SEATS];
    private int snapBrowsing = 0;
    private int snapHoldSeat = 0;
    private int snapHoldGuestId = 0;
    private boolean snapLocked = false;
    private String snapHolder = "NONE";
    private int snapNextGuestId = 0;
    private String snapNextGuestType = "NONE";
    private volatile boolean payRequested = false;
    private volatile boolean cancelRequested = false;

    /* Live dashboard counters */
    private int statBrowsers = 0;
    private int statBuyers = 0;
    private int statBooked = 0;
    private int statExpired = 0;
    private int statUnavailable = 0;
    private int statCancelled = 0;
    private int statAssignedNext = 0;

    public BookingService(int holdSeconds, Consumer<String> eventListener) {
        this.holdSeconds = Math.max(2, Math.min(600, holdSeconds));
        this.eventListener = eventListener;
    }

    public BookingService(Consumer<String> eventListener) {
        this(DEFAULT_HOLD_SECONDS, eventListener);
    }

    public void emitWelcome() {
        emitEvent(
            "BOOKING_INIT", 0, "SYSTEM", 0, "READY", 0, 0, "info", true,
            "CineBook booking server ready! Each checkout hold lasts " + holdSeconds + " seconds (2 minutes)."
        );
    }

    public int getActiveRequests() {
        synchronized (stateLock) {
            return activeRequests;
        }
    }

    public void handleAction(String action, int seat, int payTime) {
        if (action == null) return;
        switch (action.trim().toUpperCase()) {
            case "BROWSE":
                spawnBrowserGuest();
                break;
            case "RESERVE":
                spawnBuyerGuest(seat, payTime);
                break;
            case "PAY":
                confirmActivePayment();
                break;
            case "CANCEL_HOLD":
                cancelActiveHold();
                break;
            case "REFUND_SEAT":
                spawnRefundSeat(seat);
                break;
            case "DEMO":
                startDemo(true);
                break;
            case "RESET":
                resetShow();
                break;
            default:
                break;
        }
    }

    public void confirmActivePayment() {
        synchronized (stateLock) {
            if (snapHoldGuestId > 0) {
                payRequested = true;
                emitEventLocked(
                    "PAYMENT_CONFIRMED", snapHoldGuestId, "BUYER", snapHoldSeat,
                    "CHECKOUT", 0, 0, "cyan", true,
                    "Payment received for Guest " + snapHoldGuestId + " on Seat " + snapHoldSeat + "!"
                );
            }
        }
    }

    public void cancelActiveHold() {
        synchronized (stateLock) {
            if (snapHoldGuestId > 0) {
                cancelRequested = true;
                emitEventLocked(
                    "CANCEL_REQUESTED", snapHoldGuestId, "BUYER", snapHoldSeat,
                    "CANCELLING", 0, 0, "warning", false,
                    "Cancelling Guest " + snapHoldGuestId + "'s hold on Seat " + snapHoldSeat + "..."
                );
            }
        }
    }

    public Thread startDemo(boolean interactive) {
        synchronized (stateLock) {
            if (demoActive) {
                emitEventLocked(
                    "BOOKING_BUSY", 0, "SYSTEM", 0, "BUSY", 0, 0, "warning", true,
                    "A live demo is already running."
                );
                return null;
            }
            demoActive = true;
        }

        Thread demoWorker = new Thread(() -> runDemoScenario(interactive), "demo-scenario");
        demoWorker.setDaemon(true);
        demoWorker.start();
        return demoWorker;
    }

    private void runDemoScenario(boolean interactive) {
        try {
            emitEvent(
                "DEMO_STARTED", 0, "SYSTEM", 0, "RUNNING", 0, 0, "info", true,
                "Starting live booking demo! Watch guests browse seats, complete a booking, and join a live waiting list."
            );

            /* Opening wave: two browsing guests + Guest 3 books Seat 2 in 3s */
            Thread g1 = spawnBrowserGuest();
            Thread.sleep(120);
            Thread g2 = spawnBrowserGuest();
            Thread.sleep(160);
            Thread g3 = spawnBuyerGuest(2, 3);

            if (g1 != null) g1.join();
            if (g2 != null) g2.join();
            if (g3 != null) g3.join();

            if (interactive) {
                /* Interactive wave: Guest 4 holds Seat 3 (2-min checkout), Guest 5 & Guest 6 queue behind */
                spawnBuyerGuest(3, 999);
                Thread.sleep(160);
                spawnBuyerGuest(3, 999);
                Thread.sleep(160);
                spawnBuyerGuest(3, 999);
                Thread.sleep(150);

                emitEvent(
                    "DEMO_READY", 0, "SYSTEM", 0, "RUNNING", holdSeconds, 0, "success", true,
                    "Demo ready! Guest 4 is holding Seat 3 (2-min checkout) with Guest 5 & Guest 6 waiting in line. Cancel the hold or let the timer expire to see Guest 5 get Seat 3 next!"
                );
            } else {
                Thread g4 = spawnBuyerGuest(3, 2);
                Thread.sleep(140);
                Thread g5 = spawnBuyerGuest(3, 2);
                if (g4 != null) g4.join();
                if (g5 != null) g5.join();
                emitEvent(
                    "DEMO_READY", 0, "SYSTEM", 0, "IDLE", 0, 0, "success", true,
                    "Demo scenario completed cleanly."
                );
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            synchronized (stateLock) {
                demoActive = false;
            }
        }
    }

    public void resetShow() {
        synchronized (stateLock) {
            if (activeRequests > 0 || demoActive) {
                emitEventLocked(
                    "BOOKING_BUSY", 0, "SYSTEM", 0, "BUSY", 0, 0, "warning", true,
                    "There are " + activeRequests + " active or waiting guests right now — finish or cancel them before resetting."
                );
                return;
            }

            for (int i = 0; i < TOTAL_SEATS; i++) {
                seats[i] = 0;
                snapSeats[i] = 0;
                seatOwners[i] = 0;
                snapOwners[i] = 0;
            }
            browsingCount = 0;
            snapBrowsing = 0;
            snapHoldSeat = 0;
            snapHoldGuestId = 0;
            snapLocked = false;
            snapHolder = "NONE";
            snapNextGuestId = 0;
            snapNextGuestType = "NONE";
            nextGuestId = 1;
            statBrowsers = 0;
            statBuyers = 0;
            statBooked = 0;
            statExpired = 0;
            statUnavailable = 0;
            statCancelled = 0;
            statAssignedNext = 0;

            emitEventLocked(
                "BOOKING_RESET", 0, "SYSTEM", 0, "READY", 0, 0, "info", true,
                "Show reset! All 5 seats are open for booking again."
            );
        }
    }

    /* ========================================================================
     * ARRIVAL-ORDER QUEUE HELPERS
     * ======================================================================== */
    private long takeOrderNumber() {
        queueLock.lock();
        try {
            return nextOrderNumber++;
        } finally {
            queueLock.unlock();
        }
    }

    private void waitForOrder(long order) throws InterruptedException {
        queueLock.lock();
        try {
            while (order != servingOrderNumber) {
                queueTurn.await();
            }
        } finally {
            queueLock.unlock();
        }
    }

    private void advanceOrder() {
        queueLock.lock();
        try {
            servingOrderNumber++;
            queueTurn.signalAll();
        } finally {
            queueLock.unlock();
        }
    }

    public Thread spawnBrowserGuest() {
        long order = takeOrderNumber();
        int id;
        synchronized (stateLock) {
            id = nextGuestId++;
            statBrowsers++;
            activeRequests++;
        }

        Thread worker = new Thread(() -> runBrowserGuest(id, order), "guest-browse-" + id);
        worker.setDaemon(true);
        worker.start();
        return worker;
    }

    public Thread spawnBuyerGuest(int requestedSeat, int payTime) {
        long order = takeOrderNumber();
        int id;
        int seat = requestedSeat;
        int duration = payTime;

        synchronized (stateLock) {
            id = nextGuestId++;
            statBuyers++;
            activeRequests++;

            if (seat < 1 || seat > TOTAL_SEATS) {
                int[] openList = new int[TOTAL_SEATS];
                int openCount = 0;
                for (int i = 0; i < TOTAL_SEATS; i++) {
                    if (snapSeats[i] == 0 && snapHoldSeat != (i + 1)) {
                        openList[openCount++] = i + 1;
                    }
                }
                if (openCount > 0) {
                    seat = openList[random.nextInt(openCount)];
                } else if (snapHoldSeat >= 1 && snapHoldSeat <= TOTAL_SEATS) {
                    seat = snapHoldSeat;
                } else {
                    seat = 1 + random.nextInt(TOTAL_SEATS);
                }
            }
            if (duration <= 0) {
                duration = holdSeconds + 5;
            }
        }

        int targetSeat = seat;
        int targetDuration = duration;
        Thread worker = new Thread(() -> runBuyerGuest(id, targetSeat, targetDuration, order), "guest-buy-" + id);
        worker.setDaemon(true);
        worker.start();
        return worker;
    }

    private void spawnRefundSeat(int seat) {
        synchronized (stateLock) {
            activeRequests++;
        }
        Thread worker = new Thread(() -> runRefundSeat(seat), "refund-" + seat);
        worker.setDaemon(true);
        worker.start();
    }

    /* ========================================================================
     * BROWSING GUEST FLOW (Multiple guests can view open seats together)
     * ======================================================================== */
    private void runBrowserGuest(int id, long order) {
        boolean finished = false;
        try {
            emitEvent(
                "QUEUE_JOIN", id, "BROWSER", 0, "QUEUED", 0, 0, "info", true,
                "Guest " + id + " opened the seat map to check open seats."
            );

            waitForOrder(order);

            entryGate.acquire();
            try {
                synchronized (stateLock) {
                    snapNextGuestId = id;
                    snapNextGuestType = "BROWSER";
                    emitEventLocked(
                        "QUEUE_NEXT", id, "BROWSER", 0, "ENTERING", 0, 0, "cyan", false,
                        "Guest " + id + " entered the seat map."
                    );
                    snapNextGuestId = 0;
                    snapNextGuestType = "NONE";
                }
            } finally {
                entryGate.release();
                advanceOrder();
            }

            browseLock.acquire();
            try {
                browsingCount++;
                if (browsingCount == 1) {
                    emitEvent(
                        "WAITING_VIEW", id, "BROWSER", 0, "WAITING", 0, 0, "muted", true,
                        "Guest " + id + " is waiting for the current checkout to finish before viewing seats."
                    );
                    bookingLock.acquire();
                    synchronized (stateLock) {
                        snapLocked = true;
                        snapHolder = "BROWSERS";
                    }
                }
                synchronized (stateLock) {
                    snapBrowsing = browsingCount;
                    String msg = (snapBrowsing == 1)
                        ? "Guest " + id + " is browsing open seats (1 guest viewing)."
                        : "Guest " + id + " is browsing open seats (" + snapBrowsing + " guests viewing together).";
                    emitEventLocked("VIEW_START", id, "BROWSER", 0, "BROWSING", 0, 0, "success", true, msg);
                }
            } finally {
                browseLock.release();
            }

            Thread.sleep(1000);

            int remaining;
            browseLock.acquire();
            try {
                browsingCount--;
                if (browsingCount == 0) {
                    synchronized (stateLock) {
                        snapLocked = false;
                        snapHolder = "NONE";
                    }
                    bookingLock.release();
                }
                synchronized (stateLock) {
                    snapBrowsing = browsingCount;
                    remaining = snapBrowsing;
                }
            } finally {
                browseLock.release();
            }

            synchronized (stateLock) {
                if (activeRequests > 0) activeRequests--;
                finished = true;
                String msg = (remaining == 0)
                    ? "Guest " + id + " finished browsing seats. Checkout is open for waiting guests."
                    : "Guest " + id + " finished browsing seats (" + remaining + " guest(s) still viewing).";
                emitEventLocked("VIEW_END", id, "BROWSER", 0, "DONE", 0, 0, "info", true, msg);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            if (!finished) {
                synchronized (stateLock) {
                    if (activeRequests > 0) activeRequests--;
                }
            }
        }
    }

    /* ========================================================================
     * BUYER CHECKOUT FLOW (Exclusive 2-minute hold + fair waiting list)
     * ======================================================================== */
    private void runBuyerGuest(int id, int seat, int payDuration, long order) {
        int seatIdx = seat - 1;
        boolean finished = false;
        boolean holdingBookingLock = false;
        boolean holdingEntryGate = false;

        try {
            emitEvent(
                "QUEUE_JOIN", id, "BUYER", seat, "QUEUED", holdSeconds, 0, "info", true,
                "Guest " + id + " joined the waiting list for Seat " + seat + "."
            );

            waitForOrder(order);

            entryGate.acquire();
            holdingEntryGate = true;

            synchronized (stateLock) {
                snapNextGuestId = id;
                snapNextGuestType = "BUYER";
                emitEventLocked(
                    "QUEUE_NEXT", id, "BUYER", seat, "NEXT_UP", holdSeconds, 0, "cyan", true,
                    "Guest " + id + " is next in line for Seat " + seat + "."
                );
            }

            bookingLock.acquire();
            holdingBookingLock = true;

            synchronized (stateLock) {
                snapNextGuestId = 0;
                snapNextGuestType = "NONE";
            }
            entryGate.release();
            holdingEntryGate = false;
            advanceOrder();

            /* Seat already sold */
            if (seats[seatIdx] == 1) {
                synchronized (stateLock) {
                    int owner = seatOwners[seatIdx];
                    statUnavailable++;
                    if (activeRequests > 0) activeRequests--;
                    finished = true;
                    emitEventLocked(
                        "SEAT_UNAVAILABLE", id, "BUYER", seat, "SOLD", 0, 0, "warning", true,
                        "Sorry Guest " + id + " — Seat " + seat + " is already booked by Guest " + owner + ", so it is no longer available."
                    );
                }
                return;
            }

            synchronized (stateLock) {
                boolean handedOff = (id > 1 && (statCancelled + statExpired > 0));
                if (handedOff) statAssignedNext++;
                snapHoldSeat = seat;
                snapHoldGuestId = id;
                snapLocked = true;
                snapHolder = "BUYER";
                payRequested = false;
                cancelRequested = false;
                String msg = handedOff
                    ? "Your turn! Guest " + id + " received Seat " + seat + " and has " + holdSeconds + " seconds (2 minutes) to complete payment or cancel."
                    : "Seat " + seat + " is held for Guest " + id + "! They have " + holdSeconds + " seconds (2 minutes) to pay or cancel before the hold expires.";
                emitEventLocked("HOLD_STARTED", id, "BUYER", seat, "CHECKOUT", holdSeconds, 0, "warning", true, msg);
            }

            boolean paid = false;
            boolean cancelled = false;
            int elapsedSec = 0;

            for (int sec = 1; sec <= holdSeconds; sec++) {
                boolean earlyPay = false;
                boolean earlyCancel = false;

                for (int sub = 0; sub < 10; sub++) {
                    Thread.sleep(100);
                    earlyPay = payRequested;
                    earlyCancel = cancelRequested;
                    if (earlyPay || earlyCancel) break;
                }

                int timeLeft = holdSeconds - sec;
                elapsedSec = sec;

                if (earlyCancel) {
                    cancelled = true;
                    break;
                }
                if (earlyPay) {
                    paid = true;
                    break;
                }

                boolean milestone = (timeLeft == 90 || timeLeft == 60 || timeLeft == 30 || timeLeft == 10 || timeLeft == 5);
                String tickMsg = (timeLeft == 60)
                    ? "1 minute left for Guest " + id + " to complete payment for Seat " + seat + "."
                    : "Reminder: " + timeLeft + " seconds left for Guest " + id + " to pay for Seat " + seat + ".";
                emitEvent("HOLD_TICK", id, "BUYER", seat, "CHECKOUT", timeLeft, sec, "muted", milestone, tickMsg);

                if (payDuration <= holdSeconds && sec >= payDuration) {
                    paid = true;
                    break;
                }
            }

            if (paid) {
                seats[seatIdx] = 1;
                seatOwners[seatIdx] = id;
                synchronized (stateLock) {
                    snapSeats[seatIdx] = 1;
                    snapOwners[seatIdx] = id;
                    snapHoldSeat = 0;
                    snapHoldGuestId = 0;
                    snapLocked = false;
                    snapHolder = "NONE";
                    payRequested = false;
                    cancelRequested = false;
                    statBooked++;
                    if (activeRequests > 0) activeRequests--;
                    finished = true;
                    emitEventLocked(
                        "BOOKING_CONFIRMED", id, "BUYER", seat, "BOOKED",
                        holdSeconds - elapsedSec, elapsedSec, "success", true,
                        "Booking confirmed! Guest " + id + " paid in " + elapsedSec + "s and booked Seat " + seat + "."
                    );
                }
            } else if (cancelled) {
                synchronized (stateLock) {
                    snapHoldSeat = 0;
                    snapHoldGuestId = 0;
                    snapLocked = false;
                    snapHolder = "NONE";
                    payRequested = false;
                    cancelRequested = false;
                    statCancelled++;
                    if (activeRequests > 0) activeRequests--;
                    finished = true;
                    emitEventLocked(
                        "HOLD_CANCELLED", id, "BUYER", seat, "CANCELLED",
                        holdSeconds - elapsedSec, elapsedSec, "warning", true,
                        "Guest " + id + " cancelled their hold on Seat " + seat + "! Offering Seat " + seat + " to the next guest in line."
                    );
                }
            } else {
                Thread.sleep(350);
                synchronized (stateLock) {
                    snapHoldSeat = 0;
                    snapHoldGuestId = 0;
                    snapLocked = false;
                    snapHolder = "NONE";
                    payRequested = false;
                    cancelRequested = false;
                    statExpired++;
                    if (activeRequests > 0) activeRequests--;
                    finished = true;
                    emitEventLocked(
                        "HOLD_EXPIRED", id, "BUYER", seat, "EXPIRED",
                        0, holdSeconds, "danger", true,
                        "Hold expired (2 minutes passed)! Seat " + seat + " was released for the next guest in line."
                    );
                }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            if (holdingEntryGate) {
                synchronized (stateLock) {
                    snapNextGuestId = 0;
                    snapNextGuestType = "NONE";
                }
                entryGate.release();
                advanceOrder();
            }
            if (holdingBookingLock) {
                bookingLock.release();
            }
            if (!finished) {
                synchronized (stateLock) {
                    if (activeRequests > 0) activeRequests--;
                }
            }
        }
    }

    private void runRefundSeat(int seat) {
        boolean finished = false;
        boolean holdingBookingLock = false;
        try {
            if (seat < 1 || seat > TOTAL_SEATS) return;
            int seatIdx = seat - 1;

            bookingLock.acquire();
            holdingBookingLock = true;

            if (seats[seatIdx] == 0) {
                synchronized (stateLock) {
                    if (activeRequests > 0) activeRequests--;
                    finished = true;
                    emitEventLocked(
                        "REFUND_NOOP", 0, "SYSTEM", seat, "READY", 0, 0, "info", true,
                        "Seat " + seat + " is already open."
                    );
                }
                return;
            }

            int prevOwner = seatOwners[seatIdx];
            seats[seatIdx] = 0;
            seatOwners[seatIdx] = 0;

            synchronized (stateLock) {
                snapSeats[seatIdx] = 0;
                snapOwners[seatIdx] = 0;
                statCancelled++;
                if (activeRequests > 0) activeRequests--;
                finished = true;
                emitEventLocked(
                    "TICKET_REFUNDED", prevOwner, "SYSTEM", seat, "REFUNDED", 0, 0, "info", true,
                    "Guest " + prevOwner + " refunded their ticket for Seat " + seat + ". Seat " + seat + " is open again."
                );
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            if (holdingBookingLock) {
                bookingLock.release();
            }
            if (!finished) {
                synchronized (stateLock) {
                    if (activeRequests > 0) activeRequests--;
                }
            }
        }
    }

    /* ========================================================================
     * JSON EVENT SERIALIZATION
     * ======================================================================== */
    private void emitEvent(
        String event, int guestId, String guestType, int seat, String status,
        int timeLeft, int elapsed, String logLevel, boolean logToFeed, String logMsg
    ) {
        synchronized (stateLock) {
            emitEventLocked(event, guestId, guestType, seat, status, timeLeft, elapsed, logLevel, logToFeed, logMsg);
        }
    }

    private void emitEventLocked(
        String event, int guestId, String guestType, int seat, String status,
        int timeLeft, int elapsed, String logLevel, boolean logToFeed, String logMsg
    ) {
        long tsMs = (System.nanoTime() - startedAtNanos) / 1_000_000L;
        String json = "{"
            + "\"event\":\"" + escapeJson(event) + "\","
            + "\"guest_id\":" + guestId + ","
            + "\"guest_type\":\"" + escapeJson(guestType) + "\","
            + "\"seat\":" + seat + ","
            + "\"status\":\"" + escapeJson(status) + "\","
            + "\"time_left\":" + timeLeft + ","
            + "\"elapsed\":" + elapsed + ","
            + "\"hold_limit\":" + holdSeconds + ","
            + "\"active_browsing\":" + snapBrowsing + ","
            + "\"hold_seat\":" + snapHoldSeat + ","
            + "\"hold_guest_id\":" + snapHoldGuestId + ","
            + "\"hold_locked\":" + snapLocked + ","
            + "\"hold_holder\":\"" + escapeJson(snapHolder) + "\","
            + "\"next_guest_id\":" + snapNextGuestId + ","
            + "\"next_guest_type\":\"" + escapeJson(snapNextGuestType) + "\","
            + "\"seats\":[" + snapSeats[0] + "," + snapSeats[1] + "," + snapSeats[2] + "," + snapSeats[3] + "," + snapSeats[4] + "],"
            + "\"seat_owners\":[" + snapOwners[0] + "," + snapOwners[1] + "," + snapOwners[2] + "," + snapOwners[3] + "," + snapOwners[4] + "],"
            + "\"stats\":{\"browsers\":" + statBrowsers
            + ",\"buyers\":" + statBuyers
            + ",\"booked\":" + statBooked
            + ",\"expired\":" + statExpired
            + ",\"unavailable\":" + statUnavailable
            + ",\"cancelled\":" + statCancelled
            + ",\"assigned_next\":" + statAssignedNext + "},"
            + "\"active_requests\":" + activeRequests + ","
            + "\"log_level\":\"" + escapeJson(logLevel) + "\","
            + "\"log_to_feed\":" + logToFeed + ","
            + "\"log\":\"" + escapeJson(logMsg) + "\","
            + "\"timestamp_ms\":" + tsMs
            + "}";

        if (eventListener != null) {
            eventListener.accept(json);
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
        int holdSeconds = DEFAULT_HOLD_SECONDS;
        for (int i = 0; i < args.length; i++) {
            if ("--hold-seconds".equals(args[i]) && i + 1 < args.length) {
                holdSeconds = Integer.parseInt(args[++i]);
            }
        }
        BookingService service = new BookingService(holdSeconds, System.out::println);
        service.emitWelcome();
        Thread demo = service.startDemo(false);
        if (demo != null) {
            demo.join();
        }
    }
}
