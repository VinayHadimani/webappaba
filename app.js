(() => {
  "use strict";

  const CIRCUMFERENCE = 2 * Math.PI * 58;
  const MAX_TERMINAL_LINES = 250;
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ==========================================================================
     1. ENTRY REVEALS (Scoped to html.has-reveal, fire once, never un-reveal)
     ========================================================================== */
  function initReveals() {
    if (prefersReduced || !("IntersectionObserver" in window)) {
      return;
    }

    document.documentElement.classList.add("has-reveal");
    const targets = Array.from(document.querySelectorAll("[data-reveal]"));

    function revealPassed() {
      const thresholdY = window.innerHeight * 0.96;
      for (const node of targets) {
        if (!node.classList.contains("is-visible") && node.getBoundingClientRect().top <= thresholdY) {
          node.classList.add("is-visible");
        }
      }
    }

    const observer = new IntersectionObserver(
      (entries, obs) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top <= window.innerHeight * 0.96) {
            entry.target.classList.add("is-visible");
            obs.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08 }
    );

    targets.forEach((el) => observer.observe(el));
    window.addEventListener("scroll", revealPassed, { passive: true });
    revealPassed();
  }

  /* ==========================================================================
     2. PORTAL HERO & STATEMENT FOLD SCROLL ANIMATION (Reversible 1:1)
     ========================================================================== */
  const portalHero = document.getElementById("portal");
  const portalBgImg = document.getElementById("portal-bg-img");
  const portalDuotone = document.getElementById("portal-duotone");
  const panelLeft = document.getElementById("portal-panel-left");
  const panelRight = document.getElementById("portal-panel-right");
  const dotAmber = document.getElementById("portal-dot-amber");
  const dotTeal = document.getElementById("portal-dot-teal");
  const wordmark = document.getElementById("portal-wordmark");
  const wordLeft = document.getElementById("wordmark-left");
  const wordRight = document.getElementById("wordmark-right");

  const statementFold = document.getElementById("statement");
  const statementOrbit = document.getElementById("statement-orbit");

  let leftHalfW = 200;
  let rightHalfW = 200;

  function measureWordmarkHalves() {
    if (wordLeft && wordRight) {
      leftHalfW = wordLeft.offsetWidth || 200;
      rightHalfW = wordRight.offsetWidth || 200;
    }
  }

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function applyPortalAtProgress(p) {
    const panelShiftPct = 106 * p;
    panelLeft.style.transform = `translate3d(-${panelShiftPct}%, 0, 0)`;
    panelRight.style.transform = `translate3d(${panelShiftPct}%, 0, 0)`;

    const imgScale = 1.16 - 0.16 * p;
    portalBgImg.style.transform = `scale(${imgScale.toFixed(4)})`;

    portalDuotone.style.opacity = (0.3 * p).toFixed(3);

    const dotX = (window.innerWidth * 0.43 * p).toFixed(1);
    const dotY = (window.innerHeight * 0.37 * p).toFixed(1);
    dotAmber.style.transform = `translate3d(-${dotX}px, -${dotY}px, 0)`;
    dotTeal.style.transform = `translate3d(${dotX}px, ${dotY}px, 0)`;

    const titleScale = 1 + 0.14 * p;
    const tracking = 0.03 - 0.055 * p;
    const availMargin = Math.max(18, (window.innerWidth - (leftHalfW + rightHalfW) * titleScale) * 0.5 - 24);
    const maxUnscaledShift = availMargin / titleScale;
    const leftTravel = Math.min(leftHalfW * 0.34, maxUnscaledShift) * p;
    const rightTravel = Math.min(rightHalfW * 0.34, maxUnscaledShift) * p;

    wordmark.style.letterSpacing = `${tracking.toFixed(4)}em`;
    wordmark.style.transform = `translate3d(-50%, -50%, 0) scale(${titleScale.toFixed(4)})`;
    wordLeft.style.transform = `translate3d(-${leftTravel.toFixed(1)}px, 0, 0)`;
    wordRight.style.transform = `translate3d(${rightTravel.toFixed(1)}px, 0, 0)`;
  }

  function applyScrollTransforms() {
    if (prefersReduced) {
      applyPortalAtProgress(1);
      return;
    }

    if (portalHero) {
      const heroTop = portalHero.offsetTop;
      const travelDist = Math.max(1, portalHero.offsetHeight - window.innerHeight);
      const p = clamp((window.scrollY - heroTop) / travelDist, 0, 1);
      applyPortalAtProgress(p);
    }

    if (statementFold && statementOrbit) {
      const rect = statementFold.getBoundingClientRect();
      const total = window.innerHeight + rect.height;
      const progress = clamp((window.innerHeight - rect.top) / Math.max(1, total), 0, 1);
      const driftY = (progress - 0.5) * 160;
      const deg = (progress - 0.5) * 64;
      statementOrbit.style.transform = `translate3d(0, calc(-50% + ${driftY.toFixed(1)}px), 0) rotate(${deg.toFixed(1)}deg)`;
    }
  }

  let rafPending = false;
  function onScrollOrResize() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      applyScrollTransforms();
    });
  }

  /* ==========================================================================
     3. REAL-TIME MOVIE THEATER OS SIMULATOR (WebSocket -> Java Backend)
     ========================================================================== */
  function initSimulator() {
    const el = {
      wsStatus: document.getElementById("ws-status"),
      wsStatusText: document.getElementById("ws-status-text"),

      semWrtPill: document.getElementById("sem-wrt-pill"),
      semWrtVal: document.getElementById("sem-wrt-val"),
      semTurnstilePill: document.getElementById("sem-turnstile-pill"),
      semTurnstileVal: document.getElementById("sem-turnstile-val"),
      semReadcntVal: document.getElementById("sem-readcnt-val"),
      storyText: document.getElementById("story-text"),

      btnDemo: document.getElementById("btn-demo"),
      btnRead: document.getElementById("btn-read"),
      btnWriteRandom: document.getElementById("btn-write-random"),
      writerDelayMode: document.getElementById("writer-delay-mode"),
      btnReset: document.getElementById("btn-reset"),
      btnPayNow: document.getElementById("btn-pay-now"),
      btnCancelActive: document.getElementById("btn-cancel-active"),
      btnClearLogs: document.getElementById("btn-clear-logs"),
      chkAutoscroll: document.getElementById("chk-autoscroll"),

      seatGridWrapper: document.getElementById("seat-grid-wrapper"),
      seatGrid: document.getElementById("seat-grid"),
      freezeDetail: document.getElementById("freeze-detail"),
      viewerIndicator: document.getElementById("viewer-indicator"),
      viewerText: document.getElementById("viewer-text"),

      turnstileZone: document.getElementById("turnstile-zone"),
      turnstileSlot: document.getElementById("turnstile-slot"),
      fcfsQueueList: document.getElementById("fcfs-queue-list"),
      activeReadersChips: document.getElementById("active-readers-chips"),
      queueWaitingCount: document.getElementById("queue-waiting-count"),

      circularTimer: document.getElementById("circular-timer"),
      timerProgress: document.getElementById("timer-progress"),
      timerSeconds: document.getElementById("timer-seconds"),
      timerUnit: document.getElementById("timer-unit"),
      cpuStatePill: document.getElementById("cpu-state-pill"),
      cpuSeatTag: document.getElementById("cpu-seat-tag"),
      cpuThreadName: document.getElementById("cpu-thread-name"),
      cpuSubtext: document.getElementById("cpu-subtext"),
      quantumFraction: document.getElementById("quantum-fraction"),
      quantumBarFill: document.getElementById("quantum-bar-fill"),
      contextSwitchOverlay: document.getElementById("context-switch-overlay"),
      csTitle: document.getElementById("cs-title"),
      csDesc: document.getElementById("cs-desc"),

      statReaders: document.getElementById("stat-readers"),
      statWriters: document.getElementById("stat-writers"),
      statSuccess: document.getElementById("stat-success"),
      statCancelled: document.getElementById("stat-cancelled"),
      statAllotted: document.getElementById("stat-allotted"),
      statTimeouts: document.getElementById("stat-timeouts"),

      terminalWindow: document.getElementById("terminal-window"),
    };

    let ws = null;
    let reconnectTimer = null;
    let wsFallbackTimer = null;
    let usingBrowserKernel = false;
    let browserKernel = null;
    let overlayTimer = null;
    let turnstilePulseTimer = null;
    let seqCounter = 0;

    const state = {
      seats: [0, 0, 0, 0, 0],
      seatOwners: [0, 0, 0, 0, 0],
      pendingSeat: 0,
      activeWriterId: 0,
      wrtLocked: false,
      wrtHolder: "NONE",
      turnstileId: 0,
      turnstileRole: "NONE",
      readcnt: 0,
      quantum: 120,
      timeLeft: 0,
      elapsed: 0,
      stats: {
        readers: 0,
        writers: 0,
        success: 0,
        timeouts: 0,
        conflicts: 0,
        cancelled: 0,
        allotted: 0,
      },
      processes: new Map(),
      turnstilePulse: null,
      story: "Theater is ready. Click any open seat to start a 2-minute booking timer.",
    };

    function formatMMSS(sec) {
      const safe = Math.max(0, Math.floor(Number(sec) || 0));
      const m = Math.floor(safe / 60);
      const s = safe % 60;
      return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }

    function getConfiguredWsUrl() {
      const params = new URLSearchParams(window.location.search);
      const explicitWs = params.get("ws");
      if (explicitWs) return explicitWs;

      const host = window.location.hostname;
      if (window.location.protocol === "file:") {
        return "ws://localhost:8765/";
      }
      if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") {
        const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
        return `${wsProto}//${window.location.host}/`;
      }
      return null; /* Static hosts like Vercel cannot host persistent Java WebSocket servers */
    }

    /* ==========================================================================
       BUILT-IN BROWSER KERNEL (For Vercel / Static Hosting Fallback)
       Exact parity with TheaterKernel.java: Reader-Writer + Strict FIFO + 2-Min RR
       ========================================================================== */
    function createBrowserKernel(onEvent) {
      const QUANTUM = 120;
      const bootTs = performance.now();

      let seats = [0, 0, 0, 0, 0];
      let seatOwners = [0, 0, 0, 0, 0];
      let readcnt = 0;
      let wrtLockedBy = null; /* null | "READERS" | "WRITER" */
      let activeWriter = null;
      let turnstileId = 0;
      let turnstileRole = "NONE";
      let nextId = 1;
      let activeCount = 0;
      let demoRunning = false;
      let fifoQueue = [];
      let pendingRefunds = [];
      const timers = new Set();

      let stats = {
        readers: 0,
        writers: 0,
        success: 0,
        timeouts: 0,
        conflicts: 0,
        cancelled: 0,
        allotted: 0,
      };

      function trackTimeout(fn, ms) {
        const id = setTimeout(() => {
          timers.delete(id);
          fn();
        }, ms);
        timers.add(id);
        return id;
      }

      function clearAllTimers() {
        for (const t of timers) {
          clearTimeout(t);
          clearInterval(t);
        }
        timers.clear();
      }

      function emit(event, id, role, seat, status, timeLeft, elapsed, semaphore, logLevel, logToFeed, log) {
        onEvent({
          event,
          id,
          role,
          seat,
          status,
          time_left: timeLeft,
          elapsed,
          quantum: QUANTUM,
          semaphore,
          readcnt,
          pending_seat: activeWriter ? activeWriter.seat : 0,
          active_writer_id: activeWriter ? activeWriter.id : 0,
          wrt_locked: wrtLockedBy !== null,
          wrt_holder: wrtLockedBy === "WRITER" ? "WRITER" : wrtLockedBy === "READERS" ? "READERS" : "NONE",
          turnstile_id: turnstileId,
          turnstile_role: turnstileRole,
          seats: seats.slice(),
          seat_owners: seatOwners.slice(),
          stats: { ...stats },
          active_threads: activeCount,
          log_level: logLevel,
          log_to_feed: logToFeed,
          log,
          timestamp_ms: Math.round(performance.now() - bootTs),
        });
      }

      function finishActiveWriter(outcome) {
        if (!activeWriter) return;
        const w = activeWriter;
        if (w.tickInterval) {
          clearInterval(w.tickInterval);
          timers.delete(w.tickInterval);
        }
        activeWriter = null;
        wrtLockedBy = null;
        if (activeCount > 0) activeCount--;

        if (outcome === "SUCCESS") {
          seats[w.seat - 1] = 1;
          seatOwners[w.seat - 1] = w.id;
          stats.success++;
          emit(
            "WRITER_SUCCESS",
            w.id,
            "WRITER",
            w.seat,
            "SUCCESS",
            QUANTUM - w.elapsed,
            w.elapsed,
            "wrt",
            "success",
            true,
            `Booked! Person ${w.id} paid in ${w.elapsed}s and now owns Seat ${w.seat}.`
          );
        } else if (outcome === "CANCELLED") {
          stats.cancelled++;
          emit(
            "WRITER_CANCELLED",
            w.id,
            "WRITER",
            w.seat,
            "CANCELLED",
            QUANTUM - w.elapsed,
            w.elapsed,
            "wrt",
            "warning",
            true,
            `Person ${w.id} cancelled booking Seat ${w.seat}! Passing Seat ${w.seat} to the next person in the queue.`
          );
        } else {
          stats.timeouts++;
          emit(
            "WRITER_TIMEOUT",
            w.id,
            "WRITER",
            w.seat,
            "TIMEOUT",
            0,
            QUANTUM,
            "wrt",
            "danger",
            true,
            `Time's up (2 minutes passed)! Person ${w.id} lost their turn, so Seat ${w.seat} goes to the next person in the queue.`
          );
        }

        processQueue();
      }

      function processQueue() {
        while (pendingRefunds.length > 0 && wrtLockedBy === null) {
          const seatNum = pendingRefunds.shift();
          const idx = seatNum - 1;
          if (activeCount > 0) activeCount--;
          if (seats[idx] === 1) {
            const owner = seatOwners[idx];
            seats[idx] = 0;
            seatOwners[idx] = 0;
            stats.cancelled++;
            emit(
              "TICKET_CANCELLED",
              owner,
              "KERNEL",
              seatNum,
              "CANCELLED",
              0,
              0,
              "wrt",
              "info",
              true,
              `Person ${owner} refunded their ticket for Seat ${seatNum}. Seat ${seatNum} is open again.`
            );
          } else {
            emit("CANCEL_NOOP", 0, "KERNEL", seatNum, "READY", 0, 0, "wrt", "info", true, `Seat ${seatNum} is already open.`);
          }
        }

        while (fifoQueue.length > 0) {
          const head = fifoQueue[0];

          if (head.role === "READER") {
            if (wrtLockedBy === "WRITER") {
              break;
            }
            fifoQueue.shift();
            turnstileId = 0;
            turnstileRole = "NONE";

            readcnt++;
            wrtLockedBy = "READERS";
            emit(
              "READER_READING",
              head.id,
              "READER",
              0,
              "READING",
              0,
              0,
              "none",
              "success",
              true,
              readcnt === 1
                ? `Person ${head.id} is viewing the theater seats (1 person viewing).`
                : `Person ${head.id} is viewing the theater seats (${readcnt} people viewing together).`
            );

            trackTimeout(() => {
              readcnt = Math.max(0, readcnt - 1);
              let released = false;
              if (readcnt === 0) {
                wrtLockedBy = null;
                released = true;
              }
              if (activeCount > 0) activeCount--;
              emit(
                "READER_DONE",
                head.id,
                "READER",
                0,
                "DONE",
                0,
                0,
                released ? "wrt" : "none",
                "info",
                true,
                released
                  ? `Person ${head.id} finished viewing seats. Buyers in line can go next.`
                  : `Person ${head.id} finished viewing seats (${readcnt} viewer(s) still looking).`
              );
              processQueue();
            }, 1000);
          } else {
            /* WRITER: Hold turnstile at front of line until wrt is free */
            if (wrtLockedBy !== null) {
              if (turnstileId !== head.id) {
                turnstileId = head.id;
                turnstileRole = "WRITER";
                emit(
                  "TURNSTILE_PASS",
                  head.id,
                  "WRITER",
                  head.seat,
                  "AT_TURNSTILE",
                  QUANTUM,
                  0,
                  "turnstile",
                  "cyan",
                  true,
                  `Person ${head.id} is next in line at the front gate, waiting to get Seat ${head.seat}.`
                );
              }
              break;
            }

            fifoQueue.shift();
            turnstileId = 0;
            turnstileRole = "NONE";

            if (seats[head.seat - 1] === 1) {
              const owner = seatOwners[head.seat - 1];
              stats.conflicts++;
              if (activeCount > 0) activeCount--;
              emit(
                "WRITER_CONFLICT",
                head.id,
                "WRITER",
                head.seat,
                "ALREADY_BOOKED",
                0,
                0,
                "wrt",
                "warning",
                true,
                `Sorry Person ${head.id} — Seat ${head.seat} is already booked by Person ${owner}, so it is no longer available.`
              );
              continue;
            }

            wrtLockedBy = "WRITER";
            const wasAllotted = head.id > 1 && (stats.cancelled + stats.timeouts > 0);
            if (wasAllotted) stats.allotted++;

            activeWriter = {
              id: head.id,
              seat: head.seat,
              delay: head.delay,
              elapsed: 0,
              tickInterval: null,
            };

            emit(
              "WRITER_LOCKED",
              head.id,
              "WRITER",
              head.seat,
              "PAYING",
              QUANTUM,
              0,
              "wrt",
              "warning",
              true,
              wasAllotted
                ? `Next in queue! Person ${head.id} got the chance to book Seat ${head.seat} and has ${QUANTUM} seconds (2 minutes) to pay or cancel.`
                : `Seat ${head.seat} is held for Person ${head.id}! They have ${QUANTUM} seconds (2 minutes) to pay or cancel before time runs out.`
            );

            const intervalId = setInterval(() => {
              if (!activeWriter || activeWriter.id !== head.id) {
                clearInterval(intervalId);
                timers.delete(intervalId);
                return;
              }
              activeWriter.elapsed += 1;
              const sec = activeWriter.elapsed;
              const timeLeft = Math.max(0, QUANTUM - sec);
              const isMilestone = timeLeft === 90 || timeLeft === 60 || timeLeft === 30 || timeLeft === 10 || timeLeft === 5;

              emit(
                "TICK",
                head.id,
                "WRITER",
                head.seat,
                "PAYING",
                timeLeft,
                sec,
                "wrt",
                "muted",
                isMilestone,
                timeLeft === 60
                  ? `1 minute left for Person ${head.id} to finish paying for Seat ${head.seat}.`
                  : `Reminder: ${timeLeft} seconds left for Person ${head.id} to pay for Seat ${head.seat}.`
              );

              if (head.delay <= QUANTUM && sec >= head.delay) {
                finishActiveWriter("SUCCESS");
              } else if (sec >= QUANTUM) {
                finishActiveWriter("TIMEOUT");
              }
            }, 1000);
            timers.add(intervalId);
            activeWriter.tickInterval = intervalId;
            break;
          }
        }
      }

      function enqueueReader() {
        const id = nextId++;
        stats.readers++;
        activeCount++;
        fifoQueue.push({ id, role: "READER", seat: 0, delay: 1 });
        emit("QUEUE_JOIN", id, "READER", 0, "QUEUED", 0, 0, "none", "info", true, `Person ${id} (Viewer) joined the line to look at available seats.`);
        processQueue();
      }

      function enqueueWriter(requestedSeat, delay) {
        const id = nextId++;
        stats.writers++;
        activeCount++;

        let seat = requestedSeat;
        if (!seat || seat < 1 || seat > 5) {
          const untouched = [];
          for (let i = 0; i < 5; i++) {
            if (seats[i] === 0 && (!activeWriter || activeWriter.seat !== i + 1)) {
              untouched.push(i + 1);
            }
          }
          if (untouched.length > 0) {
            seat = untouched[Math.floor(Math.random() * untouched.length)];
          } else if (activeWriter) {
            seat = activeWriter.seat;
          } else {
            seat = 1 + Math.floor(Math.random() * 5);
          }
        }
        const effDelay = !delay || delay <= 0 ? QUANTUM + 5 : delay;

        fifoQueue.push({ id, role: "WRITER", seat, delay: effDelay });
        emit(
          "QUEUE_JOIN",
          id,
          "WRITER",
          seat,
          "QUEUED",
          QUANTUM,
          0,
          "none",
          "info",
          true,
          `Person ${id} joined the waiting list for Seat ${seat} (First-Come, First-Served).`
        );
        processQueue();
      }

      function runDemo() {
        if (demoRunning) {
          emit("KERNEL_BUSY", 0, "KERNEL", 0, "BUSY", 0, 0, "none", "warning", true, "Demo is already running right now.");
          return;
        }
        demoRunning = true;
        emit("SIM_STARTED", 0, "KERNEL", 0, "RUNNING", 0, 0, "none", "info", true, "Starting live Theater demo! Watch viewers browse, a ticket sell, and a live queue form for a seat being reserved.");

        enqueueReader();
        trackTimeout(() => enqueueReader(), 120);
        trackTimeout(() => enqueueWriter(2, 3), 280);

        trackTimeout(() => {
          enqueueWriter(3, 999);
          trackTimeout(() => enqueueWriter(3, 999), 160);
          trackTimeout(() => enqueueWriter(3, 999), 320);
          trackTimeout(() => {
            demoRunning = false;
            emit(
              "SIM_COMPLETE",
              0,
              "KERNEL",
              0,
              "RUNNING",
              QUANTUM,
              0,
              "none",
              "success",
              true,
              "Demo ready! Person 4 is reserving Seat 3 (2-min timer) with Person 5 & Person 6 waiting in line. Click 'Cancel Booking' or let 2 minutes run out to see Person 5 get the seat next!"
            );
          }, 480);
        }, 4350);
      }

      function resetAll() {
        if (activeCount > 0 || demoRunning) {
          emit(
            "KERNEL_BUSY",
            0,
            "KERNEL",
            0,
            "BUSY",
            0,
            0,
            "none",
            "warning",
            true,
            `There are ${activeCount} active/waiting requests right now — confirm or cancel them first before resetting.`
          );
          return;
        }
        clearAllTimers();
        seats = [0, 0, 0, 0, 0];
        seatOwners = [0, 0, 0, 0, 0];
        readcnt = 0;
        wrtLockedBy = null;
        activeWriter = null;
        turnstileId = 0;
        turnstileRole = "NONE";
        nextId = 1;
        stats = { readers: 0, writers: 0, success: 0, timeouts: 0, conflicts: 0, cancelled: 0, allotted: 0 };
        emit("KERNEL_RESET", 0, "KERNEL", 0, "READY", 0, 0, "none", "info", true, "Theater reset! All 5 seats are open again.");
      }

      return {
        start() {
          emit("KERNEL_INIT", 0, "KERNEL", 0, "READY", 0, 0, "none", "info", true, "Browser simulation engine started! Buyers get 120 seconds (2 minutes) to pay or cancel.");
          runDemo();
        },
        handleCommand(payload) {
          const action = String(payload.action || "").toUpperCase();
          if (action === "DEMO") runDemo();
          else if (action === "READ") enqueueReader();
          else if (action === "WRITE") enqueueWriter(Number(payload.seat || 0), Number(payload.delay || 999));
          else if (action === "PAY") {
            if (activeWriter) {
              emit("PAYMENT_CONFIRMED", activeWriter.id, "WRITER", activeWriter.seat, "PAYING", 0, 0, "wrt", "cyan", true, `Payment received for Person ${activeWriter.id} on Seat ${activeWriter.seat}!`);
              finishActiveWriter("SUCCESS");
            }
          } else if (action === "CANCEL_ACTIVE") {
            if (activeWriter) finishActiveWriter("CANCELLED");
          } else if (action === "CANCEL_SEAT") {
            const seatNum = Number(payload.seat || 0);
            if (seatNum >= 1 && seatNum <= 5) {
              activeCount++;
              pendingRefunds.push(seatNum);
              processQueue();
            }
          } else if (action === "RESET") {
            resetAll();
          }
        },
      };
    }

    function activateBrowserKernel() {
      if (usingBrowserKernel) return;
      usingBrowserKernel = true;
      if (wsFallbackTimer) {
        clearTimeout(wsFallbackTimer);
        wsFallbackTimer = null;
      }
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (ws) {
        try { ws.close(); } catch {}
        ws = null;
      }

      resetLocalVisualization(true);
      setWsStatus(true, "Live · Web Engine");
      browserKernel = createBrowserKernel((ev) => handleKernelEvent(ev, false));
      browserKernel.start();
    }

    function sendCommand(payload) {
      if (usingBrowserKernel && browserKernel) {
        browserKernel.handleCommand(payload);
        return;
      }
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        appendLog("warning", 0, "Bridge not running — switching to built-in Browser Engine...");
        activateBrowserKernel();
        if (browserKernel) browserKernel.handleCommand(payload);
        return;
      }
      ws.send(JSON.stringify(payload));
    }

    function setWsStatus(connected, label) {
      el.wsStatus.classList.toggle("connected", connected);
      el.wsStatusText.textContent = label;
    }

    function connect() {
      if (usingBrowserKernel) return;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }

      const wsUrl = getConfiguredWsUrl();
      if (!wsUrl) {
        activateBrowserKernel();
        return;
      }

      setWsStatus(false, "Connecting");
      let opened = false;
      ws = new WebSocket(wsUrl);

      /* If local WebSocket doesn't respond within 1.5s, fall back cleanly to Browser Engine */
      wsFallbackTimer = setTimeout(() => {
        if (!opened && !usingBrowserKernel) {
          activateBrowserKernel();
        }
      }, 1500);

      ws.addEventListener("open", () => {
        opened = true;
        if (wsFallbackTimer) {
          clearTimeout(wsFallbackTimer);
          wsFallbackTimer = null;
        }
        setWsStatus(true, "Live · Connected");
      });

      ws.addEventListener("message", (evt) => {
        let msg;
        try {
          msg = JSON.parse(evt.data);
        } catch {
          return;
        }
        if (msg.event === "BRIDGE_SNAPSHOT") {
          handleSnapshot(msg);
        } else {
          handleKernelEvent(msg, false);
        }
      });

      ws.addEventListener("close", () => {
        if (usingBrowserKernel) return;
        if (!opened) {
          activateBrowserKernel();
          return;
        }
        setWsStatus(false, "Reconnecting");
        reconnectTimer = setTimeout(connect, 2000);
      });

      ws.addEventListener("error", () => {
        if (!opened && !usingBrowserKernel) {
          activateBrowserKernel();
        }
      });
    }

    function handleSnapshot(snapshot) {
      resetLocalVisualization(false);
      const history = Array.isArray(snapshot.history) ? snapshot.history : [];
      for (const item of history) {
        handleKernelEvent(item, true);
      }
      if (snapshot.latest_state) {
        syncSnapshotFields(snapshot.latest_state);
        if (snapshot.latest_state.time_left !== undefined) {
          state.timeLeft = snapshot.latest_state.time_left;
        }
        if (snapshot.latest_state.elapsed !== undefined) {
          state.elapsed = snapshot.latest_state.elapsed;
        }
        renderAll();
      }
    }

    function resetLocalVisualization(clearLogs = true) {
      state.seats = [0, 0, 0, 0, 0];
      state.seatOwners = [0, 0, 0, 0, 0];
      state.pendingSeat = 0;
      state.activeWriterId = 0;
      state.wrtLocked = false;
      state.wrtHolder = "NONE";
      state.turnstileId = 0;
      state.turnstileRole = "NONE";
      state.readcnt = 0;
      state.quantum = 120;
      state.timeLeft = 0;
      state.elapsed = 0;
      state.stats = {
        readers: 0,
        writers: 0,
        success: 0,
        timeouts: 0,
        conflicts: 0,
        cancelled: 0,
        allotted: 0,
      };
      state.processes.clear();
      state.turnstilePulse = null;
      state.story = "Theater reset! All 5 seats are open to book.";
      seqCounter = 0;
      hideOverlay();

      if (clearLogs) {
        el.terminalWindow.innerHTML = "";
      }
      renderAll();
    }

    function syncSnapshotFields(ev) {
      if (Array.isArray(ev.seats) && ev.seats.length === 5) state.seats = ev.seats.slice();
      if (Array.isArray(ev.seat_owners) && ev.seat_owners.length === 5) state.seatOwners = ev.seat_owners.slice();
      if (typeof ev.pending_seat === "number") state.pendingSeat = ev.pending_seat;
      if (typeof ev.active_writer_id === "number") state.activeWriterId = ev.active_writer_id;
      if (typeof ev.wrt_locked === "boolean") state.wrtLocked = ev.wrt_locked;
      if (typeof ev.wrt_holder === "string") state.wrtHolder = ev.wrt_holder;
      if (typeof ev.turnstile_id === "number") state.turnstileId = ev.turnstile_id;
      if (typeof ev.turnstile_role === "string") state.turnstileRole = ev.turnstile_role;
      if (typeof ev.readcnt === "number") state.readcnt = ev.readcnt;
      if (typeof ev.quantum === "number" && ev.quantum > 0) state.quantum = ev.quantum;
      if (ev.stats) state.stats = { ...state.stats, ...ev.stats };
    }

    function updateStoryFromEvent(ev) {
      const name = ev.event;
      const id = ev.id || 0;
      const seat = ev.seat || 0;

      if (name === "WRITER_LOCKED") {
        state.story = ev.log || `Person ${id} is reserving Seat ${seat} (${formatMMSS(ev.time_left)} left). Click Confirm Payment, Cancel Booking, or + Join Waiting List.`;
      } else if (name === "TICK" && state.activeWriterId > 0) {
        const queued = Array.from(state.processes.values()).filter(
          (p) => p.role === "WRITER" && p.status !== "EXECUTING" && p.seat === state.pendingSeat
        ).length;
        state.story = queued > 0
          ? `Person ${state.activeWriterId} is paying for Seat ${state.pendingSeat} (${formatMMSS(ev.time_left)} left) — ${queued} waiting in line for Seat ${state.pendingSeat}.`
          : `Person ${state.activeWriterId} is paying for Seat ${state.pendingSeat} (${formatMMSS(ev.time_left)} left before 2-minute timeout).`;
      } else if (name === "WRITER_SUCCESS") {
        state.story = `Booked! Person ${id} confirmed payment for Seat ${seat}. Seat ${seat} is now sold.`;
      } else if (name === "WRITER_CANCELLED" || name === "WRITER_TIMEOUT" || name === "WRITER_CONFLICT" || name === "TICKET_CANCELLED") {
        state.story = ev.log || state.story;
      } else if (name === "READER_READING") {
        state.story =
          state.readcnt > 1
            ? `${state.readcnt} viewers are looking at the theater seats together.`
            : `Person ${id} is viewing which seats are open.`;
      } else if (name === "SIM_COMPLETE" || name === "KERNEL_RESET" || name === "KERNEL_INIT") {
        state.story = ev.log || state.story;
      }
    }

    function handleKernelEvent(ev, isReplay) {
      const eventName = ev.event;
      if (eventName === "KERNEL_RESET") {
        resetLocalVisualization(true);
      }

      syncSnapshotFields(ev);

      const id = ev.id || 0;
      const role = ev.role || "KERNEL";
      const seat = ev.seat || 0;

      switch (eventName) {
        case "QUEUE_JOIN":
          state.processes.set(id, { id, role, seat, status: "QUEUED", seq: ++seqCounter });
          break;

        case "SEM_WAIT": {
          const proc = state.processes.get(id) || { id, role, seat, seq: ++seqCounter };
          proc.status = ev.status || "WAITING";
          state.processes.set(id, proc);
          break;
        }

        case "TURNSTILE_PASS": {
          const proc = state.processes.get(id) || { id, role, seat, seq: ++seqCounter };
          proc.status = "AT_TURNSTILE";
          state.processes.set(id, proc);

          if (!isReplay && role === "READER") {
            state.turnstilePulse = { id, role, seat };
            if (turnstilePulseTimer) clearTimeout(turnstilePulseTimer);
            turnstilePulseTimer = setTimeout(() => {
              state.turnstilePulse = null;
              renderSemaphores();
              renderQueue();
            }, 320);
          }
          break;
        }

        case "READER_READING": {
          const proc = state.processes.get(id) || { id, role: "READER", seat: 0, seq: ++seqCounter };
          proc.status = "READING";
          state.processes.set(id, proc);
          break;
        }

        case "READER_DONE":
          state.processes.delete(id);
          break;

        case "WRITER_LOCKED": {
          const proc = state.processes.get(id) || { id, role: "WRITER", seat, seq: ++seqCounter };
          proc.status = "EXECUTING";
          state.processes.set(id, proc);
          state.timeLeft = ev.time_left ?? state.quantum;
          state.elapsed = ev.elapsed ?? 0;
          if (!isReplay) hideOverlay();
          break;
        }

        case "TICK":
          state.timeLeft = ev.time_left ?? state.timeLeft;
          state.elapsed = ev.elapsed ?? state.elapsed;
          break;

        case "WRITER_SUCCESS":
          state.processes.delete(id);
          state.timeLeft = 0;
          state.elapsed = ev.elapsed ?? 0;
          if (!isReplay) {
            showOverlay("success", "BOOKING CONFIRMED", `Person ${id} paid in ${ev.elapsed}s and booked Seat ${seat}.`);
          }
          break;

        case "WRITER_CANCELLED":
          state.processes.delete(id);
          state.timeLeft = 0;
          state.elapsed = 0;
          if (!isReplay) {
            showOverlay("cancelled", "BOOKING CANCELLED", ev.log || `Person ${id} cancelled Seat ${seat}. Passing turn next.`);
          }
          break;

        case "WRITER_TIMEOUT":
          state.processes.delete(id);
          state.timeLeft = 0;
          state.elapsed = state.quantum;
          if (!isReplay) {
            showOverlay("timeout", "TIME'S UP (2 MINUTES)", ev.log || `Person ${id} timed out on Seat ${seat}.`);
          }
          break;

        case "WRITER_WAITLISTED":
        case "WRITER_CONFLICT":
          state.processes.delete(id);
          break;

        default:
          break;
      }

      updateStoryFromEvent(ev);

      if (ev.log && ev.log_to_feed !== false) {
        appendLog(ev.log_level || "info", ev.timestamp_ms || 0, ev.log);
      }

      if (!isReplay) {
        renderAll();
      }
    }

    function renderAll() {
      renderSemaphores();
      renderStory();
      renderSeats();
      renderQueue();
      renderScheduler();
      renderStats();
    }

    function renderStory() {
      el.storyText.textContent = state.story;
    }

    function renderSemaphores() {
      el.semWrtPill.classList.remove("locked-writer", "locked-readers");
      if (state.wrtLocked && state.wrtHolder === "WRITER") {
        el.semWrtVal.textContent = `Person ${state.activeWriterId} Paying`;
        el.semWrtPill.classList.add("locked-writer");
      } else if (state.wrtLocked && state.wrtHolder === "READERS") {
        el.semWrtVal.textContent = `${state.readcnt} Viewing`;
        el.semWrtPill.classList.add("locked-readers");
      } else {
        el.semWrtVal.textContent = "Free";
      }

      const turnHolder =
        state.turnstileId > 0
          ? { id: state.turnstileId, role: state.turnstileRole }
          : state.turnstilePulse;

      if (turnHolder && turnHolder.id > 0) {
        el.semTurnstileVal.textContent = `Person ${turnHolder.id}`;
        el.semTurnstilePill.classList.add("active-turnstile");
      } else {
        el.semTurnstileVal.textContent = "Open";
        el.semTurnstilePill.classList.remove("active-turnstile");
      }

      el.semReadcntVal.textContent = String(state.readcnt);
    }

    function renderSeats() {
      const frozenByWriter = state.wrtLocked && state.wrtHolder === "WRITER";
      el.seatGridWrapper.classList.toggle("frozen", frozenByWriter);

      if (frozenByWriter) {
        el.freezeDetail.textContent = `Person ${state.activeWriterId} is currently paying for Seat ${state.pendingSeat} — others wait in line so nobody gets double-booked.`;
      }

      el.viewerIndicator.classList.toggle("active", state.readcnt > 0);
      el.viewerText.textContent =
        state.readcnt === 0
          ? "Nobody is viewing seats right now"
          : state.readcnt === 1
          ? "1 person is viewing seats right now"
          : `${state.readcnt} people are viewing seats together`;

      const waitingBuyers = Array.from(state.processes.values()).filter(
        (p) => p.role === "WRITER" && p.status !== "EXECUTING"
      );

      const fragment = document.createDocumentFragment();

      for (let i = 0; i < 5; i++) {
        const seatNum = i + 1;
        const isBooked = state.seats[i] === 1;
        const ownerId = state.seatOwners[i] || 0;
        const isPaying = !isBooked && state.pendingSeat === seatNum;
        const seatQueueCount = waitingBuyers.filter((p) => p.seat === seatNum).length;

        const card = document.createElement("div");
        card.className = "seat-card ";

        if (isBooked) {
          /* Already booked/sold seat: NO waiting list! Just Sold owner + optional Refund */
          card.className += "seat-booked";
          card.innerHTML = `
            <span class="seat-number">Seat ${seatNum}</span>
            <span class="seat-status-label">Booked</span>
            <span class="seat-subnote">${ownerId > 0 ? `By Person ${ownerId}` : "Sold"}</span>
            <div class="seat-actions">
              <button type="button" class="seat-mini-btn seat-mini-waitlist" data-action="refund-seat">
                Refund Ticket
              </button>
            </div>
          `;
          card.querySelector('[data-action="refund-seat"]').addEventListener("click", (e) => {
            e.stopPropagation();
            sendCommand({ action: "CANCEL_SEAT", seat: seatNum });
          });
        } else if (isPaying) {
          /* Seat currently being reserved (Yellow): people can join its FCFS waiting list! */
          card.className += "seat-paying";
          card.innerHTML = `
            ${seatQueueCount > 0 ? `<span class="seat-wait-badge">${seatQueueCount} in waiting list</span>` : ""}
            <span class="seat-number">Seat ${seatNum}</span>
            <span class="seat-status-label">Person ${state.activeWriterId} Paying</span>
            <span class="seat-subnote">${formatMMSS(state.timeLeft)} left</span>
            <div class="seat-actions">
              <button type="button" class="seat-mini-btn seat-mini-waitlist" data-action="join-queue">
                + Join Waiting List
              </button>
              <button type="button" class="seat-mini-btn seat-mini-cancel" data-action="cancel-active">
                Cancel
              </button>
            </div>
          `;
          card.querySelector('[data-action="join-queue"]').addEventListener("click", (e) => {
            e.stopPropagation();
            const delay = Number(el.writerDelayMode.value || 999);
            sendCommand({ action: "WRITE", seat: seatNum, delay });
          });
          card.querySelector('[data-action="cancel-active"]').addEventListener("click", (e) => {
            e.stopPropagation();
            sendCommand({ action: "CANCEL_ACTIVE" });
          });
        } else {
          card.className += "seat-free";
          card.title = `Click to start reserving Seat ${seatNum}`;
          card.innerHTML = `
            ${seatQueueCount > 0 ? `<span class="seat-wait-badge">${seatQueueCount} queued</span>` : ""}
            <span class="seat-number">Seat ${seatNum}</span>
            <span class="seat-status-label">Open</span>
            <span class="seat-subnote">Click to reserve</span>
          `;
          card.addEventListener("click", () => {
            const delay = Number(el.writerDelayMode.value || 999);
            sendCommand({ action: "WRITE", seat: seatNum, delay });
          });
        }

        fragment.appendChild(card);
      }

      el.seatGrid.replaceChildren(fragment);
    }

    function renderQueue() {
      const allProcs = Array.from(state.processes.values()).sort((a, b) => a.seq - b.seq);
      const activeReaders = allProcs.filter((p) => p.status === "READING");
      const waitingProcs = allProcs.filter((p) => p.status !== "READING" && p.status !== "EXECUTING");

      let turnstileProc = null;
      if (state.turnstileId > 0) {
        turnstileProc = allProcs.find((p) => p.id === state.turnstileId) || {
          id: state.turnstileId,
          role: state.turnstileRole,
          seat: 0,
          status: "AT_TURNSTILE",
        };
      } else if (state.turnstilePulse) {
        turnstileProc = { ...state.turnstilePulse, status: "AT_TURNSTILE" };
      } else if (waitingProcs.length > 0) {
        turnstileProc = waitingProcs[0];
      }

      el.turnstileZone.classList.toggle("occupied", Boolean(turnstileProc));
      if (turnstileProc) {
        el.turnstileSlot.innerHTML = "";
        el.turnstileSlot.appendChild(createProcessToken(turnstileProc, 1));
      } else {
        el.turnstileSlot.innerHTML = '<span class="muted-text">Gate is open — nobody waiting right now</span>';
      }

      const lineProcs = waitingProcs.filter((p) => !turnstileProc || p.id !== turnstileProc.id);
      if (lineProcs.length === 0) {
        el.fcfsQueueList.innerHTML = '<div class="empty-msg">Nobody else waiting in line right now</div>';
      } else {
        const frag = document.createDocumentFragment();
        lineProcs.forEach((proc, idx) => {
          frag.appendChild(createProcessToken(proc, idx + 2));
        });
        el.fcfsQueueList.replaceChildren(frag);
      }

      if (activeReaders.length === 0) {
        el.activeReadersChips.innerHTML = '<span class="muted-text">None</span>';
      } else {
        const frag = document.createDocumentFragment();
        for (const r of activeReaders) {
          const chip = document.createElement("span");
          chip.className = "reader-chip";
          chip.textContent = `Person ${r.id} (Viewing)`;
          frag.appendChild(chip);
        }
        el.activeReadersChips.replaceChildren(frag);
      }

      el.queueWaitingCount.textContent = String(waitingProcs.length);
    }

    function createProcessToken(proc, position) {
      const token = document.createElement("div");
      const isWriter = proc.role === "WRITER";
      token.className = `proc-token ${isWriter ? "role-writer" : "role-reader"}`;

      const posPrefix = position ? `#${position} · ` : "";
      const label = isWriter ? `${posPrefix}Person ${proc.id} (Buyer)` : `${posPrefix}Person ${proc.id} (Viewer)`;
      const avatar = isWriter ? "B" : "V";

      const statusMap = {
        QUEUED: "Waiting in FCFS line",
        WAITING_TURNSTILE: "Waiting in FCFS line",
        AT_TURNSTILE: isWriter ? "Next in line at front gate" : "Walking through gate",
        WAITING_MUTEX: "Checking viewer count",
        WAITING_WRT: "Next to go when buyer finishes",
        WAITING_MUTEX_EXIT: "Finishing viewing",
      };

      const sub = (isWriter && proc.seat ? `For Seat ${proc.seat} · ` : "") + (statusMap[proc.status] || proc.status);

      token.innerHTML = `
        <span class="proc-avatar">${avatar}</span>
        <span class="proc-meta">
          <span class="proc-name">${label}</span>
          <span class="proc-state">${sub}</span>
        </span>
      `;
      return token;
    }

    function renderScheduler() {
      const isPaying = state.activeWriterId > 0 && state.pendingSeat > 0;
      const quantum = state.quantum || 120;

      el.circularTimer.classList.toggle("paying", isPaying);
      el.circularTimer.classList.toggle("critical", isPaying && state.timeLeft <= 15);
      el.timerUnit.textContent = `${Math.round(quantum / 60)}-MIN LIMIT`;

      if (isPaying) {
        const ratio = Math.max(0, Math.min(1, state.timeLeft / quantum));
        const offset = CIRCUMFERENCE * (1 - ratio);
        el.timerProgress.style.strokeDashoffset = offset.toFixed(2);
        el.timerSeconds.textContent = formatMMSS(state.timeLeft);

        const elapsedRatio = Math.max(0, Math.min(100, (state.elapsed / quantum) * 100));
        el.quantumBarFill.style.width = `${elapsedRatio}%`;
        el.quantumFraction.textContent = `${formatMMSS(state.elapsed)} / ${formatMMSS(quantum)}`;

        el.cpuStatePill.textContent = "PAYING NOW";
        el.cpuStatePill.className = "cpu-status-tag running";
        el.cpuSeatTag.textContent = `Holding Seat ${state.pendingSeat}`;
        el.cpuThreadName.textContent = `Person ${state.activeWriterId} is paying for Seat ${state.pendingSeat}`;
        el.cpuSubtext.innerHTML =
          `They have <strong>${formatMMSS(state.timeLeft)}</strong> left to finish paying, or click <strong>Cancel Booking</strong> to pass the turn to the next person in line.`;
        el.btnPayNow.disabled = false;
        el.btnCancelActive.disabled = false;
      } else {
        el.timerProgress.style.strokeDashoffset = CIRCUMFERENCE.toFixed(2);
        el.timerSeconds.textContent = formatMMSS(quantum);
        el.quantumBarFill.style.width = "0%";
        el.quantumFraction.textContent = `00:00 / ${formatMMSS(quantum)}`;

        el.cpuStatePill.textContent = "IDLE";
        el.cpuStatePill.className = "cpu-status-tag";
        el.cpuSeatTag.textContent = "No active payment";
        el.cpuThreadName.textContent = "Waiting for someone to start booking...";
        el.cpuSubtext.innerHTML =
          `Each buyer gets <strong>2 minutes (${quantum}s)</strong> to pay or cancel. If time runs out, the seat is freed for the next person in line.`;
        el.btnPayNow.disabled = true;
        el.btnCancelActive.disabled = true;
      }
    }

    function renderStats() {
      el.statReaders.textContent = String(state.stats.readers || 0);
      el.statWriters.textContent = String(state.stats.writers || 0);
      el.statSuccess.textContent = String(state.stats.success || 0);
      el.statCancelled.textContent = String(state.stats.cancelled || 0);
      el.statAllotted.textContent = String(state.stats.allotted || 0);
      el.statTimeouts.textContent = String(state.stats.timeouts || 0);
    }

    function showOverlay(kind, title, desc) {
      if (overlayTimer) clearTimeout(overlayTimer);
      el.csTitle.textContent = title;
      el.csDesc.textContent = desc;
      const cls =
        kind === "timeout"
          ? "visible-timeout"
          : kind === "cancelled"
          ? "visible-cancelled"
          : "visible-success";
      el.contextSwitchOverlay.className = `context-switch-overlay ${cls}`;
      overlayTimer = setTimeout(hideOverlay, kind === "success" ? 1300 : 2100);
    }

    function hideOverlay() {
      if (overlayTimer) {
        clearTimeout(overlayTimer);
        overlayTimer = null;
      }
      el.contextSwitchOverlay.className = "context-switch-overlay";
    }

    function appendLog(level, timestampMs, message) {
      const line = document.createElement("div");
      line.className = `log-line log-${level}`;

      const tsSec = (Number(timestampMs || 0) / 1000).toFixed(2).padStart(5, "0");
      const tsSpan = document.createElement("span");
      tsSpan.className = "log-ts";
      tsSpan.textContent = `+${tsSec}s`;

      const msgSpan = document.createElement("span");
      msgSpan.className = "log-msg";
      msgSpan.textContent = message;

      line.append(tsSpan, msgSpan);
      el.terminalWindow.appendChild(line);

      while (el.terminalWindow.childElementCount > MAX_TERMINAL_LINES) {
        el.terminalWindow.removeChild(el.terminalWindow.firstElementChild);
      }

      if (el.chkAutoscroll.checked) {
        el.terminalWindow.scrollTop = el.terminalWindow.scrollHeight;
      }
    }

    el.btnDemo.addEventListener("click", () => sendCommand({ action: "DEMO" }));
    el.btnRead.addEventListener("click", () => sendCommand({ action: "READ" }));
    el.btnWriteRandom.addEventListener("click", () => {
      const delay = Number(el.writerDelayMode.value || 999);
      sendCommand({ action: "WRITE", seat: 0, delay });
    });
    el.btnPayNow.addEventListener("click", () => sendCommand({ action: "PAY" }));
    el.btnCancelActive.addEventListener("click", () => sendCommand({ action: "CANCEL_ACTIVE" }));
    el.btnReset.addEventListener("click", () => sendCommand({ action: "RESET" }));
    el.btnClearLogs.addEventListener("click", () => {
      el.terminalWindow.innerHTML = "";
    });

    el.timerProgress.style.strokeDasharray = CIRCUMFERENCE.toFixed(2);
    el.timerProgress.style.strokeDashoffset = CIRCUMFERENCE.toFixed(2);
    renderAll();
    connect();
  }

  /* ==========================================================================
     BOOT
     ========================================================================== */
  initReveals();
  initSimulator();

  window.addEventListener("load", () => {
    measureWordmarkHalves();
    applyScrollTransforms();
  });
  window.addEventListener("resize", () => {
    measureWordmarkHalves();
    onScrollOrResize();
  });
  window.addEventListener("scroll", onScrollOrResize, { passive: true });

  measureWordmarkHalves();
  applyScrollTransforms();
})();
