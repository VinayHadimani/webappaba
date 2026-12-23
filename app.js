(() => {
  "use strict";

  const CIRCUMFERENCE = 2 * Math.PI * 58;
  const MAX_LOG_LINES = 250;
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ==========================================================================
     1. SCROLL REVEAL ANIMATIONS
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
     2. PORTAL HERO & OVERVIEW SCROLL ANIMATION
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

  const overviewFold = document.getElementById("overview");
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

    const titleScale = 1 + 0.18 * p;
    const tracking = 0.035 - 0.06 * p;
    const availMargin = Math.max(18, (window.innerWidth - (leftHalfW + rightHalfW) * titleScale) * 0.5 - 24);
    const maxUnscaledShift = availMargin / titleScale;
    const leftTravel = Math.min(leftHalfW * 0.48, maxUnscaledShift) * p;
    const rightTravel = Math.min(rightHalfW * 0.48, maxUnscaledShift) * p;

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

    if (overviewFold && statementOrbit) {
      const rect = overviewFold.getBoundingClientRect();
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
     3. LIVE MOVIE THEATER BOOKING APP (WebSocket -> Java Backend + Web Demo)
     ========================================================================== */
  function initBookingApp() {
    const el = {
      liveStatus: document.getElementById("live-status"),
      liveStatusText: document.getElementById("live-status-text"),

      gatePill: document.getElementById("gate-pill"),
      gateVal: document.getElementById("gate-val"),
      holdPill: document.getElementById("hold-pill"),
      holdVal: document.getElementById("hold-val"),
      browsingVal: document.getElementById("browsing-val"),
      statusText: document.getElementById("status-text"),

      btnDemo: document.getElementById("btn-demo"),
      btnBrowse: document.getElementById("btn-browse"),
      btnReserveRandom: document.getElementById("btn-reserve-random"),
      durationMode: document.getElementById("checkout-duration-mode"),
      btnReset: document.getElementById("btn-reset"),
      btnPayNow: document.getElementById("btn-pay-now"),
      btnCancelHold: document.getElementById("btn-cancel-hold"),
      btnClearLogs: document.getElementById("btn-clear-logs"),
      chkAutoscroll: document.getElementById("chk-autoscroll"),

      seatGridWrapper: document.getElementById("seat-grid-wrapper"),
      seatGrid: document.getElementById("seat-grid"),
      pauseDetail: document.getElementById("checkout-pause-detail"),
      browserIndicator: document.getElementById("browser-indicator"),
      browserText: document.getElementById("browser-text"),

      nextGuestZone: document.getElementById("next-guest-zone"),
      nextGuestSlot: document.getElementById("next-guest-slot"),
      waitingQueueList: document.getElementById("waiting-queue-list"),
      activeBrowsingChips: document.getElementById("active-browsing-chips"),
      queueWaitingCount: document.getElementById("queue-waiting-count"),

      circularTimer: document.getElementById("circular-timer"),
      timerProgress: document.getElementById("timer-progress"),
      timerSeconds: document.getElementById("timer-seconds"),
      timerUnit: document.getElementById("timer-unit"),
      checkoutStatePill: document.getElementById("checkout-state-pill"),
      checkoutSeatTag: document.getElementById("checkout-seat-tag"),
      checkoutGuestName: document.getElementById("checkout-guest-name"),
      checkoutSubtext: document.getElementById("checkout-subtext"),
      holdFraction: document.getElementById("hold-fraction"),
      holdBarFill: document.getElementById("hold-bar-fill"),
      resultOverlay: document.getElementById("result-overlay"),
      resultTitle: document.getElementById("result-title"),
      resultDesc: document.getElementById("result-desc"),

      statBrowsers: document.getElementById("stat-browsers"),
      statBuyers: document.getElementById("stat-buyers"),
      statBooked: document.getElementById("stat-booked"),
      statCancelled: document.getElementById("stat-cancelled"),
      statAssigned: document.getElementById("stat-assigned"),
      statExpired: document.getElementById("stat-expired"),

      activityLog: document.getElementById("activity-log"),
    };

    let ws = null;
    let reconnectTimer = null;
    let fallbackTimer = null;
    let usingWebDemo = false;
    let localService = null;
    let overlayTimer = null;
    let gatePulseTimer = null;
    let seqCounter = 0;

    const state = {
      seats: [0, 0, 0, 0, 0],
      seatOwners: [0, 0, 0, 0, 0],
      holdSeat: 0,
      holdGuestId: 0,
      holdLocked: false,
      holdHolder: "NONE",
      nextGuestId: 0,
      nextGuestType: "NONE",
      activeBrowsing: 0,
      holdLimit: 120,
      timeLeft: 0,
      elapsed: 0,
      stats: {
        browsers: 0,
        buyers: 0,
        booked: 0,
        expired: 0,
        unavailable: 0,
        cancelled: 0,
        assigned_next: 0,
      },
      guests: new Map(),
      gatePulse: null,
      statusMessage: "CineBook is ready. Click any open seat to start a 2-minute checkout hold.",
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
      return null;
    }

    /* Client-side live booking service used on static hosts like Vercel */
    function createLocalBookingService(onEvent) {
      const HOLD_LIMIT = 120;
      const bootTs = performance.now();

      let seats = [0, 0, 0, 0, 0];
      let seatOwners = [0, 0, 0, 0, 0];
      let activeBrowsing = 0;
      let lockHolder = null; /* null | "BROWSERS" | "BUYER" */
      let activeCheckout = null;
      let nextGuestId = 0;
      let nextGuestType = "NONE";
      let seqId = 1;
      let activeCount = 0;
      let demoRunning = false;
      let waitingQueue = [];
      let pendingRefunds = [];
      const timers = new Set();

      let stats = {
        browsers: 0,
        buyers: 0,
        booked: 0,
        expired: 0,
        unavailable: 0,
        cancelled: 0,
        assigned_next: 0,
      };

      function schedule(fn, ms) {
        const id = setTimeout(() => {
          timers.delete(id);
          fn();
        }, ms);
        timers.add(id);
        return id;
      }

      function clearTimers() {
        for (const t of timers) {
          clearTimeout(t);
          clearInterval(t);
        }
        timers.clear();
      }

      function emit(event, guestId, guestType, seat, status, timeLeft, elapsed, logLevel, logToFeed, log) {
        onEvent({
          event,
          guest_id: guestId,
          guest_type: guestType,
          seat,
          status,
          time_left: timeLeft,
          elapsed,
          hold_limit: HOLD_LIMIT,
          active_browsing: activeBrowsing,
          hold_seat: activeCheckout ? activeCheckout.seat : 0,
          hold_guest_id: activeCheckout ? activeCheckout.id : 0,
          hold_locked: lockHolder !== null,
          hold_holder: lockHolder || "NONE",
          next_guest_id: nextGuestId,
          next_guest_type: nextGuestType,
          seats: seats.slice(),
          seat_owners: seatOwners.slice(),
          stats: { ...stats },
          active_requests: activeCount,
          log_level: logLevel,
          log_to_feed: logToFeed,
          log,
          timestamp_ms: Math.round(performance.now() - bootTs),
        });
      }

      function finishCheckout(outcome) {
        if (!activeCheckout) return;
        const c = activeCheckout;
        if (c.intervalId) {
          clearInterval(c.intervalId);
          timers.delete(c.intervalId);
        }
        activeCheckout = null;
        lockHolder = null;
        if (activeCount > 0) activeCount--;

        if (outcome === "BOOKED") {
          seats[c.seat - 1] = 1;
          seatOwners[c.seat - 1] = c.id;
          stats.booked++;
          emit(
            "BOOKING_CONFIRMED", c.id, "BUYER", c.seat, "BOOKED",
            HOLD_LIMIT - c.elapsed, c.elapsed, "success", true,
            `Booking confirmed! Guest ${c.id} paid in ${c.elapsed}s and booked Seat ${c.seat}.`
          );
        } else if (outcome === "CANCELLED") {
          stats.cancelled++;
          emit(
            "HOLD_CANCELLED", c.id, "BUYER", c.seat, "CANCELLED",
            HOLD_LIMIT - c.elapsed, c.elapsed, "warning", true,
            `Guest ${c.id} cancelled their hold on Seat ${c.seat}! Offering Seat ${c.seat} to the next guest in line.`
          );
        } else {
          stats.expired++;
          emit(
            "HOLD_EXPIRED", c.id, "BUYER", c.seat, "EXPIRED",
            0, HOLD_LIMIT, "danger", true,
            `Hold expired (2 minutes passed)! Seat ${c.seat} was released for the next guest in line.`
          );
        }

        advanceQueue();
      }

      function advanceQueue() {
        while (pendingRefunds.length > 0 && lockHolder === null) {
          const seatNum = pendingRefunds.shift();
          const idx = seatNum - 1;
          if (activeCount > 0) activeCount--;
          if (seats[idx] === 1) {
            const owner = seatOwners[idx];
            seats[idx] = 0;
            seatOwners[idx] = 0;
            stats.cancelled++;
            emit(
              "TICKET_REFUNDED", owner, "SYSTEM", seatNum, "REFUNDED", 0, 0, "info", true,
              `Guest ${owner} refunded their ticket for Seat ${seatNum}. Seat ${seatNum} is open again.`
            );
          } else {
            emit("REFUND_NOOP", 0, "SYSTEM", seatNum, "READY", 0, 0, "info", true, `Seat ${seatNum} is already open.`);
          }
        }

        while (waitingQueue.length > 0) {
          const head = waitingQueue[0];

          if (head.type === "BROWSER") {
            if (lockHolder === "BUYER") break;
            waitingQueue.shift();
            nextGuestId = 0;
            nextGuestType = "NONE";

            activeBrowsing++;
            lockHolder = "BROWSERS";
            emit(
              "VIEW_START", head.id, "BROWSER", 0, "BROWSING", 0, 0, "success", true,
              activeBrowsing === 1
                ? `Guest ${head.id} is browsing open seats (1 guest viewing).`
                : `Guest ${head.id} is browsing open seats (${activeBrowsing} guests viewing together).`
            );

            schedule(() => {
              activeBrowsing = Math.max(0, activeBrowsing - 1);
              if (activeBrowsing === 0) lockHolder = null;
              if (activeCount > 0) activeCount--;
              emit(
                "VIEW_END", head.id, "BROWSER", 0, "DONE", 0, 0, "info", true,
                activeBrowsing === 0
                  ? `Guest ${head.id} finished browsing seats. Checkout is open for waiting guests.`
                  : `Guest ${head.id} finished browsing seats (${activeBrowsing} guest(s) still viewing).`
              );
              advanceQueue();
            }, 1000);
          } else {
            if (lockHolder !== null) {
              if (nextGuestId !== head.id) {
                nextGuestId = head.id;
                nextGuestType = "BUYER";
                emit(
                  "QUEUE_NEXT", head.id, "BUYER", head.seat, "NEXT_UP", HOLD_LIMIT, 0, "cyan", true,
                  `Guest ${head.id} is next in line for Seat ${head.seat}.`
                );
              }
              break;
            }

            waitingQueue.shift();
            nextGuestId = 0;
            nextGuestType = "NONE";

            if (seats[head.seat - 1] === 1) {
              const owner = seatOwners[head.seat - 1];
              stats.unavailable++;
              if (activeCount > 0) activeCount--;
              emit(
                "SEAT_UNAVAILABLE", head.id, "BUYER", head.seat, "SOLD", 0, 0, "warning", true,
                `Sorry Guest ${head.id} — Seat ${head.seat} is already booked by Guest ${owner}, so it is no longer available.`
              );
              continue;
            }

            lockHolder = "BUYER";
            const handedOff = head.id > 1 && (stats.cancelled + stats.expired > 0);
            if (handedOff) stats.assigned_next++;

            activeCheckout = {
              id: head.id,
              seat: head.seat,
              duration: head.duration,
              elapsed: 0,
              intervalId: null,
            };

            emit(
              "HOLD_STARTED", head.id, "BUYER", head.seat, "CHECKOUT", HOLD_LIMIT, 0, "warning", true,
              handedOff
                ? `Your turn! Guest ${head.id} received Seat ${head.seat} and has ${HOLD_LIMIT} seconds (2 minutes) to complete payment or cancel.`
                : `Seat ${head.seat} is held for Guest ${head.id}! They have ${HOLD_LIMIT} seconds (2 minutes) to pay or cancel before the hold expires.`
            );

            const intervalId = setInterval(() => {
              if (!activeCheckout || activeCheckout.id !== head.id) {
                clearInterval(intervalId);
                timers.delete(intervalId);
                return;
              }
              activeCheckout.elapsed += 1;
              const sec = activeCheckout.elapsed;
              const timeLeft = Math.max(0, HOLD_LIMIT - sec);
              const milestone = timeLeft === 90 || timeLeft === 60 || timeLeft === 30 || timeLeft === 10 || timeLeft === 5;

              emit(
                "HOLD_TICK", head.id, "BUYER", head.seat, "CHECKOUT", timeLeft, sec, "muted", milestone,
                timeLeft === 60
                  ? `1 minute left for Guest ${head.id} to complete payment for Seat ${head.seat}.`
                  : `Reminder: ${timeLeft} seconds left for Guest ${head.id} to pay for Seat ${head.seat}.`
              );

              if (head.duration <= HOLD_LIMIT && sec >= head.duration) {
                finishCheckout("BOOKED");
              } else if (sec >= HOLD_LIMIT) {
                finishCheckout("EXPIRED");
              }
            }, 1000);
            timers.add(intervalId);
            activeCheckout.intervalId = intervalId;
            break;
          }
        }
      }

      function addBrowserGuest() {
        const id = seqId++;
        stats.browsers++;
        activeCount++;
        waitingQueue.push({ id, type: "BROWSER", seat: 0, duration: 1 });
        emit("QUEUE_JOIN", id, "BROWSER", 0, "QUEUED", 0, 0, "info", true, `Guest ${id} opened the seat map to check open seats.`);
        advanceQueue();
      }

      function addBuyerGuest(requestedSeat, duration) {
        const id = seqId++;
        stats.buyers++;
        activeCount++;

        let seat = requestedSeat;
        if (!seat || seat < 1 || seat > 5) {
          const untouched = [];
          for (let i = 0; i < 5; i++) {
            if (seats[i] === 0 && (!activeCheckout || activeCheckout.seat !== i + 1)) {
              untouched.push(i + 1);
            }
          }
          if (untouched.length > 0) {
            seat = untouched[Math.floor(Math.random() * untouched.length)];
          } else if (activeCheckout) {
            seat = activeCheckout.seat;
          } else {
            seat = 1 + Math.floor(Math.random() * 5);
          }
        }
        const effDuration = !duration || duration <= 0 ? HOLD_LIMIT + 5 : duration;

        waitingQueue.push({ id, type: "BUYER", seat, duration: effDuration });
        emit("QUEUE_JOIN", id, "BUYER", seat, "QUEUED", HOLD_LIMIT, 0, "info", true, `Guest ${id} joined the waiting list for Seat ${seat}.`);
        advanceQueue();
      }

      function startDemo() {
        if (demoRunning) {
          emit("BOOKING_BUSY", 0, "SYSTEM", 0, "BUSY", 0, 0, "warning", true, "A live demo is already running.");
          return;
        }
        demoRunning = true;
        emit("DEMO_STARTED", 0, "SYSTEM", 0, "RUNNING", 0, 0, "info", true, "Starting live booking demo! Watch guests browse seats, complete a booking, and join a live waiting list.");

        addBrowserGuest();
        schedule(() => addBrowserGuest(), 120);
        schedule(() => addBuyerGuest(2, 3), 280);

        schedule(() => {
          addBuyerGuest(3, 999);
          schedule(() => addBuyerGuest(3, 999), 160);
          schedule(() => addBuyerGuest(3, 999), 320);
          schedule(() => {
            demoRunning = false;
            emit(
              "DEMO_READY", 0, "SYSTEM", 0, "RUNNING", HOLD_LIMIT, 0, "success", true,
              "Demo ready! Guest 4 is holding Seat 3 (2-min checkout) with Guest 5 & Guest 6 waiting in line. Cancel the hold or let the timer expire to see Guest 5 get Seat 3 next!"
            );
          }, 480);
        }, 4350);
      }

      function resetAll() {
        if (activeCount > 0 || demoRunning) {
          emit(
            "BOOKING_BUSY", 0, "SYSTEM", 0, "BUSY", 0, 0, "warning", true,
            `There are ${activeCount} active or waiting guests right now — finish or cancel them before resetting.`
          );
          return;
        }
        clearTimers();
        seats = [0, 0, 0, 0, 0];
        seatOwners = [0, 0, 0, 0, 0];
        activeBrowsing = 0;
        lockHolder = null;
        activeCheckout = null;
        nextGuestId = 0;
        nextGuestType = "NONE";
        seqId = 1;
        stats = { browsers: 0, buyers: 0, booked: 0, expired: 0, unavailable: 0, cancelled: 0, assigned_next: 0 };
        emit("BOOKING_RESET", 0, "SYSTEM", 0, "READY", 0, 0, "info", true, "Show reset! All 5 seats are open for booking again.");
      }

      return {
        start() {
          emit("BOOKING_INIT", 0, "SYSTEM", 0, "READY", 0, 0, "info", true, "CineBook live web app ready! Each checkout hold lasts 120 seconds (2 minutes).");
          startDemo();
        },
        handleAction(payload) {
          const action = String(payload.action || "").toUpperCase();
          if (action === "DEMO") startDemo();
          else if (action === "BROWSE") addBrowserGuest();
          else if (action === "RESERVE") addBuyerGuest(Number(payload.seat || 0), Number(payload.duration || 999));
          else if (action === "PAY") {
            if (activeCheckout) {
              emit("PAYMENT_CONFIRMED", activeCheckout.id, "BUYER", activeCheckout.seat, "CHECKOUT", 0, 0, "cyan", true, `Payment received for Guest ${activeCheckout.id} on Seat ${activeCheckout.seat}!`);
              finishCheckout("BOOKED");
            }
          } else if (action === "CANCEL_HOLD") {
            if (activeCheckout) finishCheckout("CANCELLED");
          } else if (action === "REFUND_SEAT") {
            const seatNum = Number(payload.seat || 0);
            if (seatNum >= 1 && seatNum <= 5) {
              activeCount++;
              pendingRefunds.push(seatNum);
              advanceQueue();
            }
          } else if (action === "RESET") {
            resetAll();
          }
        },
      };
    }

    function activateWebDemo() {
      if (usingWebDemo) return;
      usingWebDemo = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (ws) {
        try { ws.close(); } catch {}
        ws = null;
      }

      resetView(true);
      setLiveStatus(true, "Live · Web Demo");
      localService = createLocalBookingService((ev) => handleBookingEvent(ev, false));
      localService.start();
    }

    function sendAction(payload) {
      if (usingWebDemo && localService) {
        localService.handleAction(payload);
        return;
      }
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        activateWebDemo();
        if (localService) localService.handleAction(payload);
        return;
      }
      ws.send(JSON.stringify(payload));
    }

    function setLiveStatus(connected, label) {
      el.liveStatus.classList.toggle("connected", connected);
      el.liveStatusText.textContent = label;
    }

    function connect() {
      if (usingWebDemo) return;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }

      const wsUrl = getConfiguredWsUrl();
      if (!wsUrl) {
        activateWebDemo();
        return;
      }

      setLiveStatus(false, "Connecting");
      let opened = false;
      ws = new WebSocket(wsUrl);

      fallbackTimer = setTimeout(() => {
        if (!opened && !usingWebDemo) {
          activateWebDemo();
        }
      }, 1500);

      ws.addEventListener("open", () => {
        opened = true;
        if (fallbackTimer) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        setLiveStatus(true, "Live · Connected");
      });

      ws.addEventListener("message", (evt) => {
        let msg;
        try {
          msg = JSON.parse(evt.data);
        } catch {
          return;
        }
        if (msg.event === "BOOKING_SNAPSHOT") {
          handleSnapshot(msg);
        } else {
          handleBookingEvent(msg, false);
        }
      });

      ws.addEventListener("close", () => {
        if (usingWebDemo) return;
        if (!opened) {
          activateWebDemo();
          return;
        }
        setLiveStatus(false, "Reconnecting");
        reconnectTimer = setTimeout(connect, 2000);
      });

      ws.addEventListener("error", () => {
        if (!opened && !usingWebDemo) {
          activateWebDemo();
        }
      });
    }

    function handleSnapshot(snapshot) {
      resetView(false);
      const history = Array.isArray(snapshot.history) ? snapshot.history : [];
      for (const item of history) {
        handleBookingEvent(item, true);
      }
      if (snapshot.latest_state) {
        syncState(snapshot.latest_state);
        if (snapshot.latest_state.time_left !== undefined) {
          state.timeLeft = snapshot.latest_state.time_left;
        }
        if (snapshot.latest_state.elapsed !== undefined) {
          state.elapsed = snapshot.latest_state.elapsed;
        }
        renderAll();
      }
    }

    function resetView(clearLogs = true) {
      state.seats = [0, 0, 0, 0, 0];
      state.seatOwners = [0, 0, 0, 0, 0];
      state.holdSeat = 0;
      state.holdGuestId = 0;
      state.holdLocked = false;
      state.holdHolder = "NONE";
      state.nextGuestId = 0;
      state.nextGuestType = "NONE";
      state.activeBrowsing = 0;
      state.holdLimit = 120;
      state.timeLeft = 0;
      state.elapsed = 0;
      state.stats = {
        browsers: 0,
        buyers: 0,
        booked: 0,
        expired: 0,
        unavailable: 0,
        cancelled: 0,
        assigned_next: 0,
      };
      state.guests.clear();
      state.gatePulse = null;
      state.statusMessage = "Show reset! All 5 seats are open for booking.";
      seqCounter = 0;
      hideResultOverlay();

      if (clearLogs) {
        el.activityLog.innerHTML = "";
      }
      renderAll();
    }

    function syncState(ev) {
      if (Array.isArray(ev.seats) && ev.seats.length === 5) state.seats = ev.seats.slice();
      if (Array.isArray(ev.seat_owners) && ev.seat_owners.length === 5) state.seatOwners = ev.seat_owners.slice();
      if (typeof ev.hold_seat === "number") state.holdSeat = ev.hold_seat;
      if (typeof ev.hold_guest_id === "number") state.holdGuestId = ev.hold_guest_id;
      if (typeof ev.hold_locked === "boolean") state.holdLocked = ev.hold_locked;
      if (typeof ev.hold_holder === "string") state.holdHolder = ev.hold_holder;
      if (typeof ev.next_guest_id === "number") state.nextGuestId = ev.next_guest_id;
      if (typeof ev.next_guest_type === "string") state.nextGuestType = ev.next_guest_type;
      if (typeof ev.active_browsing === "number") state.activeBrowsing = ev.active_browsing;
      if (typeof ev.hold_limit === "number" && ev.hold_limit > 0) state.holdLimit = ev.hold_limit;
      if (ev.stats) state.stats = { ...state.stats, ...ev.stats };
    }

    function updateStatusMessage(ev) {
      const name = ev.event;
      const id = ev.guest_id || 0;
      const seat = ev.seat || 0;

      if (name === "HOLD_STARTED") {
        state.statusMessage = ev.log || `Guest ${id} is checking out Seat ${seat} (${formatMMSS(ev.time_left)} left).`;
      } else if (name === "HOLD_TICK" && state.holdGuestId > 0) {
        const waiting = Array.from(state.guests.values()).filter(
          (g) => g.type === "BUYER" && g.status !== "CHECKOUT" && g.seat === state.holdSeat
        ).length;
        state.statusMessage = waiting > 0
          ? `Guest ${state.holdGuestId} is paying for Seat ${state.holdSeat} (${formatMMSS(ev.time_left)} left) — ${waiting} waiting in line for Seat ${state.holdSeat}.`
          : `Guest ${state.holdGuestId} is paying for Seat ${state.holdSeat} (${formatMMSS(ev.time_left)} left before 2-minute hold expires).`;
      } else if (name === "BOOKING_CONFIRMED") {
        state.statusMessage = `Booked! Guest ${id} completed payment for Seat ${seat}.`;
      } else if (
        name === "HOLD_CANCELLED" ||
        name === "HOLD_EXPIRED" ||
        name === "SEAT_UNAVAILABLE" ||
        name === "TICKET_REFUNDED" ||
        name === "DEMO_READY" ||
        name === "BOOKING_RESET" ||
        name === "BOOKING_INIT"
      ) {
        state.statusMessage = ev.log || state.statusMessage;
      } else if (name === "VIEW_START") {
        state.statusMessage =
          state.activeBrowsing > 1
            ? `${state.activeBrowsing} guests are browsing open seats together.`
            : `Guest ${id} is browsing open seats.`;
      }
    }

    function handleBookingEvent(ev, isReplay) {
      const eventName = ev.event;
      if (eventName === "BOOKING_RESET") {
        resetView(true);
      }

      syncState(ev);

      const id = ev.guest_id || 0;
      const type = ev.guest_type || "SYSTEM";
      const seat = ev.seat || 0;

      switch (eventName) {
        case "QUEUE_JOIN":
          state.guests.set(id, { id, type, seat, status: "QUEUED", seq: ++seqCounter });
          break;

        case "WAITING_VIEW": {
          const guest = state.guests.get(id) || { id, type, seat, seq: ++seqCounter };
          guest.status = "WAITING";
          state.guests.set(id, guest);
          break;
        }

        case "QUEUE_NEXT": {
          const guest = state.guests.get(id) || { id, type, seat, seq: ++seqCounter };
          guest.status = "NEXT_UP";
          state.guests.set(id, guest);

          if (!isReplay && type === "BROWSER") {
            state.gatePulse = { id, type, seat };
            if (gatePulseTimer) clearTimeout(gatePulseTimer);
            gatePulseTimer = setTimeout(() => {
              state.gatePulse = null;
              renderHeaderStatus();
              renderQueue();
            }, 320);
          }
          break;
        }

        case "VIEW_START": {
          const guest = state.guests.get(id) || { id, type: "BROWSER", seat: 0, seq: ++seqCounter };
          guest.status = "BROWSING";
          state.guests.set(id, guest);
          break;
        }

        case "VIEW_END":
          state.guests.delete(id);
          break;

        case "HOLD_STARTED": {
          const guest = state.guests.get(id) || { id, type: "BUYER", seat, seq: ++seqCounter };
          guest.status = "CHECKOUT";
          state.guests.set(id, guest);
          state.timeLeft = ev.time_left ?? state.holdLimit;
          state.elapsed = ev.elapsed ?? 0;
          if (!isReplay) hideResultOverlay();
          break;
        }

        case "HOLD_TICK":
          state.timeLeft = ev.time_left ?? state.timeLeft;
          state.elapsed = ev.elapsed ?? state.elapsed;
          break;

        case "BOOKING_CONFIRMED":
          state.guests.delete(id);
          state.timeLeft = 0;
          state.elapsed = ev.elapsed ?? 0;
          if (!isReplay) {
            showResultOverlay("booked", "BOOKING CONFIRMED", `Guest ${id} paid in ${ev.elapsed}s and booked Seat ${seat}.`);
          }
          break;

        case "HOLD_CANCELLED":
          state.guests.delete(id);
          state.timeLeft = 0;
          state.elapsed = 0;
          if (!isReplay) {
            showResultOverlay("cancelled", "HOLD CANCELLED", ev.log || `Guest ${id} cancelled Seat ${seat}. Passing seat to the next guest.`);
          }
          break;

        case "HOLD_EXPIRED":
          state.guests.delete(id);
          state.timeLeft = 0;
          state.elapsed = state.holdLimit;
          if (!isReplay) {
            showResultOverlay("expired", "HOLD EXPIRED (2 MIN)", ev.log || `Guest ${id}'s 2-minute hold expired on Seat ${seat}.`);
          }
          break;

        case "SEAT_UNAVAILABLE":
          state.guests.delete(id);
          break;

        default:
          break;
      }

      updateStatusMessage(ev);

      if (ev.log && ev.log_to_feed !== false) {
        appendLog(ev.log_level || "info", ev.timestamp_ms || 0, ev.log);
      }

      if (!isReplay) {
        renderAll();
      }
    }

    function renderAll() {
      renderHeaderStatus();
      renderStatusBanner();
      renderSeats();
      renderQueue();
      renderCheckout();
      renderStats();
    }

    function renderStatusBanner() {
      el.statusText.textContent = state.statusMessage;
    }

    function renderHeaderStatus() {
      el.holdPill.classList.remove("is-checkout", "is-browsing");
      if (state.holdLocked && state.holdHolder === "BUYER") {
        el.holdVal.textContent = `Guest ${state.holdGuestId} Paying`;
        el.holdPill.classList.add("is-checkout");
      } else if (state.holdLocked && state.holdHolder === "BROWSERS") {
        el.holdVal.textContent = `${state.activeBrowsing} Browsing`;
        el.holdPill.classList.add("is-browsing");
      } else {
        el.holdVal.textContent = "Available";
      }

      const nextHolder =
        state.nextGuestId > 0
          ? { id: state.nextGuestId, type: state.nextGuestType }
          : state.gatePulse;

      if (nextHolder && nextHolder.id > 0) {
        el.gateVal.textContent = `Guest ${nextHolder.id}`;
        el.gatePill.classList.add("is-active-gate");
      } else {
        el.gateVal.textContent = "Open";
        el.gatePill.classList.remove("is-active-gate");
      }

      el.browsingVal.textContent = String(state.activeBrowsing);
    }

    function renderSeats() {
      const checkoutPaused = state.holdLocked && state.holdHolder === "BUYER";
      el.seatGridWrapper.classList.toggle("is-paused", checkoutPaused);

      if (checkoutPaused) {
        el.pauseDetail.textContent = `Guest ${state.holdGuestId} is currently paying for Seat ${state.holdSeat} — other guests wait in line so nobody gets double-booked.`;
      }

      el.browserIndicator.classList.toggle("active", state.activeBrowsing > 0);
      el.browserText.textContent =
        state.activeBrowsing === 0
          ? "No guests browsing right now"
          : state.activeBrowsing === 1
          ? "1 guest is browsing open seats"
          : `${state.activeBrowsing} guests are browsing open seats together`;

      const waitingBuyers = Array.from(state.guests.values()).filter(
        (g) => g.type === "BUYER" && g.status !== "CHECKOUT"
      );

      const fragment = document.createDocumentFragment();

      for (let i = 0; i < 5; i++) {
        const seatNum = i + 1;
        const isBooked = state.seats[i] === 1;
        const ownerId = state.seatOwners[i] || 0;
        const isHolding = !isBooked && state.holdSeat === seatNum;
        const seatWaitCount = waitingBuyers.filter((g) => g.seat === seatNum).length;

        const card = document.createElement("div");
        card.className = "seat-card ";

        if (isBooked) {
          card.className += "seat-booked";
          card.innerHTML = `
            <span class="seat-number">Seat ${seatNum}</span>
            <span class="seat-status-label">Booked</span>
            <span class="seat-subnote">${ownerId > 0 ? `By Guest ${ownerId}` : "Sold"}</span>
            <div class="seat-actions">
              <button type="button" class="seat-mini-btn seat-mini-waitlist" data-action="refund-seat">
                Refund Ticket
              </button>
            </div>
          `;
          card.querySelector('[data-action="refund-seat"]').addEventListener("click", (e) => {
            e.stopPropagation();
            sendAction({ action: "REFUND_SEAT", seat: seatNum });
          });
        } else if (isHolding) {
          card.className += "seat-holding";
          card.innerHTML = `
            ${seatWaitCount > 0 ? `<span class="seat-wait-badge">${seatWaitCount} waiting</span>` : ""}
            <span class="seat-number">Seat ${seatNum}</span>
            <span class="seat-status-label">Guest ${state.holdGuestId} Holding</span>
            <span class="seat-subnote">${formatMMSS(state.timeLeft)} left</span>
            <div class="seat-actions">
              <button type="button" class="seat-mini-btn seat-mini-waitlist" data-action="join-waitlist">
                + Join Waitlist
              </button>
              <button type="button" class="seat-mini-btn seat-mini-cancel" data-action="cancel-hold">
                Cancel Hold
              </button>
            </div>
          `;
          card.querySelector('[data-action="join-waitlist"]').addEventListener("click", (e) => {
            e.stopPropagation();
            const duration = Number(el.durationMode.value || 999);
            sendAction({ action: "RESERVE", seat: seatNum, duration });
          });
          card.querySelector('[data-action="cancel-hold"]').addEventListener("click", (e) => {
            e.stopPropagation();
            sendAction({ action: "CANCEL_HOLD" });
          });
        } else {
          card.className += "seat-open";
          card.title = `Click to reserve Seat ${seatNum}`;
          card.innerHTML = `
            ${seatWaitCount > 0 ? `<span class="seat-wait-badge">${seatWaitCount} in line</span>` : ""}
            <span class="seat-number">Seat ${seatNum}</span>
            <span class="seat-status-label">Open</span>
            <span class="seat-subnote">Click to reserve</span>
          `;
          card.addEventListener("click", () => {
            const duration = Number(el.durationMode.value || 999);
            sendAction({ action: "RESERVE", seat: seatNum, duration });
          });
        }

        fragment.appendChild(card);
      }

      el.seatGrid.replaceChildren(fragment);
    }

    function renderQueue() {
      const allGuests = Array.from(state.guests.values()).sort((a, b) => a.seq - b.seq);
      const activeBrowsers = allGuests.filter((g) => g.status === "BROWSING");
      const waitingGuests = allGuests.filter((g) => g.status !== "BROWSING" && g.status !== "CHECKOUT");

      let nextGuest = null;
      if (state.nextGuestId > 0) {
        nextGuest = allGuests.find((g) => g.id === state.nextGuestId) || {
          id: state.nextGuestId,
          type: state.nextGuestType,
          seat: 0,
          status: "NEXT_UP",
        };
      } else if (state.gatePulse) {
        nextGuest = { ...state.gatePulse, status: "NEXT_UP" };
      } else if (waitingGuests.length > 0) {
        nextGuest = waitingGuests[0];
      }

      el.nextGuestZone.classList.toggle("occupied", Boolean(nextGuest));
      if (nextGuest) {
        el.nextGuestSlot.innerHTML = "";
        el.nextGuestSlot.appendChild(createGuestToken(nextGuest, 1));
      } else {
        el.nextGuestSlot.innerHTML = '<span class="muted-text">Line is empty — nobody waiting right now</span>';
      }

      const rest = waitingGuests.filter((g) => !nextGuest || g.id !== nextGuest.id);
      if (rest.length === 0) {
        el.waitingQueueList.innerHTML = '<div class="empty-msg">No other guests waiting right now</div>';
      } else {
        const frag = document.createDocumentFragment();
        rest.forEach((guest, idx) => {
          frag.appendChild(createGuestToken(guest, idx + 2));
        });
        el.waitingQueueList.replaceChildren(frag);
      }

      if (activeBrowsers.length === 0) {
        el.activeBrowsingChips.innerHTML = '<span class="muted-text">None</span>';
      } else {
        const frag = document.createDocumentFragment();
        for (const g of activeBrowsers) {
          const chip = document.createElement("span");
          chip.className = "browsing-chip";
          chip.textContent = `Guest ${g.id} (Browsing)`;
          frag.appendChild(chip);
        }
        el.activeBrowsingChips.replaceChildren(frag);
      }

      el.queueWaitingCount.textContent = String(waitingGuests.length);
    }

    function createGuestToken(guest, position) {
      const token = document.createElement("div");
      const isBuyer = guest.type === "BUYER";
      token.className = `guest-token ${isBuyer ? "type-buyer" : "type-browser"}`;

      const posPrefix = position ? `#${position} · ` : "";
      const label = isBuyer ? `${posPrefix}Guest ${guest.id} (Buyer)` : `${posPrefix}Guest ${guest.id} (Browsing)`;
      const avatar = isBuyer ? "B" : "V";

      const stateText =
        guest.status === "NEXT_UP"
          ? isBuyer
            ? "Next to check out when hold ends"
            : "Opening seat map"
          : guest.status === "WAITING"
          ? "Waiting for checkout to finish"
          : "Waiting in arrival order";

      const sub = (isBuyer && guest.seat ? `For Seat ${guest.seat} · ` : "") + stateText;

      token.innerHTML = `
        <span class="guest-avatar">${avatar}</span>
        <span class="guest-meta">
          <span class="guest-name">${label}</span>
          <span class="guest-state">${sub}</span>
        </span>
      `;
      return token;
    }

    function renderCheckout() {
      const isHolding = state.holdGuestId > 0 && state.holdSeat > 0;
      const limit = state.holdLimit || 120;

      el.circularTimer.classList.toggle("is-holding", isHolding);
      el.circularTimer.classList.toggle("is-urgent", isHolding && state.timeLeft <= 15);
      el.timerUnit.textContent = `${Math.round(limit / 60)}-MIN HOLD`;

      if (isHolding) {
        const ratio = Math.max(0, Math.min(1, state.timeLeft / limit));
        const offset = CIRCUMFERENCE * (1 - ratio);
        el.timerProgress.style.strokeDashoffset = offset.toFixed(2);
        el.timerSeconds.textContent = formatMMSS(state.timeLeft);

        const elapsedRatio = Math.max(0, Math.min(100, (state.elapsed / limit) * 100));
        el.holdBarFill.style.width = `${elapsedRatio}%`;
        el.holdFraction.textContent = `${formatMMSS(state.elapsed)} / ${formatMMSS(limit)}`;

        el.checkoutStatePill.textContent = "CHECKING OUT";
        el.checkoutStatePill.className = "checkout-status-tag running";
        el.checkoutSeatTag.textContent = `Holding Seat ${state.holdSeat}`;
        el.checkoutGuestName.textContent = `Guest ${state.holdGuestId} is paying for Seat ${state.holdSeat}`;
        el.checkoutSubtext.innerHTML =
          `They have <strong>${formatMMSS(state.timeLeft)}</strong> left to complete payment, or click <strong>Cancel Hold</strong> to pass Seat ${state.holdSeat} to the next guest.`;
        el.btnPayNow.disabled = false;
        el.btnCancelHold.disabled = false;
      } else {
        el.timerProgress.style.strokeDashoffset = CIRCUMFERENCE.toFixed(2);
        el.timerSeconds.textContent = formatMMSS(limit);
        el.holdBarFill.style.width = "0%";
        el.holdFraction.textContent = `00:00 / ${formatMMSS(limit)}`;

        el.checkoutStatePill.textContent = "IDLE";
        el.checkoutStatePill.className = "checkout-status-tag";
        el.checkoutSeatTag.textContent = "No active checkout";
        el.checkoutGuestName.textContent = "Waiting for a guest to select a seat...";
        el.checkoutSubtext.innerHTML =
          `Each guest gets <strong>2 minutes (${limit}s)</strong> to complete payment or cancel. If time runs out, the seat goes to the next guest in line.`;
        el.btnPayNow.disabled = true;
        el.btnCancelHold.disabled = true;
      }
    }

    function renderStats() {
      el.statBrowsers.textContent = String(state.stats.browsers || 0);
      el.statBuyers.textContent = String(state.stats.buyers || 0);
      el.statBooked.textContent = String(state.stats.booked || 0);
      el.statCancelled.textContent = String(state.stats.cancelled || 0);
      el.statAssigned.textContent = String(state.stats.assigned_next || 0);
      el.statExpired.textContent = String(state.stats.expired || 0);
    }

    function showResultOverlay(kind, title, desc) {
      if (overlayTimer) clearTimeout(overlayTimer);
      el.resultTitle.textContent = title;
      el.resultDesc.textContent = desc;
      const cls =
        kind === "expired"
          ? "visible-expired"
          : kind === "cancelled"
          ? "visible-cancelled"
          : "visible-booked";
      el.resultOverlay.className = `result-overlay ${cls}`;
      overlayTimer = setTimeout(hideResultOverlay, kind === "booked" ? 1300 : 2100);
    }

    function hideResultOverlay() {
      if (overlayTimer) {
        clearTimeout(overlayTimer);
        overlayTimer = null;
      }
      el.resultOverlay.className = "result-overlay";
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
      el.activityLog.appendChild(line);

      while (el.activityLog.childElementCount > MAX_LOG_LINES) {
        el.activityLog.removeChild(el.activityLog.firstElementChild);
      }

      if (el.chkAutoscroll.checked) {
        el.activityLog.scrollTop = el.activityLog.scrollHeight;
      }
    }

    el.btnDemo.addEventListener("click", () => sendAction({ action: "DEMO" }));
    el.btnBrowse.addEventListener("click", () => sendAction({ action: "BROWSE" }));
    el.btnReserveRandom.addEventListener("click", () => {
      const duration = Number(el.durationMode.value || 999);
      sendAction({ action: "RESERVE", seat: 0, duration });
    });
    el.btnPayNow.addEventListener("click", () => sendAction({ action: "PAY" }));
    el.btnCancelHold.addEventListener("click", () => sendAction({ action: "CANCEL_HOLD" }));
    el.btnReset.addEventListener("click", () => sendAction({ action: "RESET" }));
    el.btnClearLogs.addEventListener("click", () => {
      el.activityLog.innerHTML = "";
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
  initBookingApp();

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
