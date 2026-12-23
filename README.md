# Reader-Writer Problem — Real-Time Web App (HTML, CSS, JavaScript & Java)

A full-stack, real-time web application demonstrating the **Reader-Writer Problem** using a **Movie Theater Seat Booking System**. Built exclusively with **HTML**, **CSS**, **JavaScript**, and **pure Java** (zero external libraries or frameworks).

---

## Tech Stack
- **Frontend:**
  - [`index.html`](index.html) — Semantic HTML5 structure (Portal Hero, Overview, 4-Panel Live Simulator, Close)
  - [`style.css`](style.css) — Pure CSS styling, responsive layout, and scroll-linked portal animations
  - [`app.js`](app.js) — Vanilla JavaScript handling scroll physics, WebSocket streaming, live UI updates, and automatic static-host Browser Engine fallback (for Vercel)
- **Backend (Zero-Dependency Pure Java):**
  - [`TheaterKernel.java`](TheaterKernel.java) — Multithreaded Java concurrency kernel using `Thread`, `Semaphore` (`mutex`, `wrt`, `turnstile`), and a strict FIFO ticket gate (`ReentrantLock` + `Condition`)
  - [`Server.java`](Server.java) — Pure Java HTTP static file server + RFC 6455 WebSocket server on port `8765`

---

## Concurrency Features Implemented
| Concept | Implementation in `TheaterKernel.java` | Live UI Visualization |
| :--- | :--- | :--- |
| **Reader-Writer Problem** | Multiple Viewers (`Reader`) browse simultaneously when `readcnt >= 1`; Buyers (`Writer`) hold exclusive `wrt` lock. | Concurrent viewers strip + seat selection pause notice while a buyer is paying. |
| **Strict FCFS Waiting List** | Buyers queuing for a seat currently being reserved wait behind a strict FIFO ticket gate (`#1 → #2 → #3`). No waiting list is created on already-booked seats. | Yellow paying seat shows **`+ Join Waiting List`** and count badge; Panel 2 displays `#1`, `#2`, `#3` in arrival order. |
| **Round Robin (Q = 120s / 2 min)** | Active buyer gets a 2-minute (`02:00`) payment window. Timing out or cancelling releases `wrt` so the next person in line immediately gets the seat. | Panel 3 circular `02:00` countdown clock, progress bar, **`Confirm Payment`**, and **`Cancel Booking`** buttons. |
| **Sold-Seat Protection** | Once payment completes (`seats[i] == 1`), double-booking is blocked and remaining queued buyers are notified in simple English. | Booked seats show owner + optional **`Refund Ticket`** button (no waitlist). |

---

## How to Compile & Run Locally (Java)

### 1. Prerequisites
- **Java JDK 11 or newer** (JDK 17 / 21 LTS recommended)

Verify installation:
```bash
java -version
javac -version
```

### 2. Compile the Java Backend
```bash
javac TheaterKernel.java Server.java
```

*(Optional)* Run the kernel standalone in CLI mode:
```bash
java TheaterKernel --quantum 2
```

### 3. Start the Java HTTP + WebSocket Server
```bash
java Server
```
Optional flags:
```bash
java Server --host localhost --port 8765 --quantum 120
```

### 4. Open the Web App
Open **`http://localhost:8765/`** in your browser.
- The status pill shows **`Live · Connected`** when connected to `Server.java`.
- An automatic live demonstration runs immediately: Viewers 1 & 2 browse together, Person 3 books **Seat 2**, and Person 4 holds **Seat 3** on a **2-minute (`02:00`)** timer with **#1 Person 5** and **#2 Person 6** waiting in line.

---

## Interactive Controls
- **▶ Run Demo:** Replays the showcase wave.
- **+ Add Viewer:** Spawns a Viewer (`Reader`) thread browsing for 1 second.
- **+ Book Seat / Click Any Open Seat:** Spawns a Buyer (`Writer`) thread using the selected payment timer (`2 Min`, `Quick Pay 4s`, `Medium 12s`, or `Too Slow >2 min`).
- **+ Join Waiting List (on Seat Being Reserved):** Adds another buyer behind the current payer in strict FCFS order.
- **💳 Confirm Payment / ❌ Cancel Booking:** Completes payment immediately or cancels so the next person in line gets the seat.
- **Refund Ticket (on Booked Seat):** Frees a booked seat back to Open.
- **↺ Reset Theater:** Clears all seats once active requests finish.

---

## Deploying to Vercel (Static Hosting)
Vercel serves static files (`index.html`, `style.css`, `app.js`, `assets/*`) and does not run persistent Java WebSocket servers.
- **Out-of-the-Box on Vercel:** `app.js` automatically activates its built-in **Browser Simulation Engine (`Live · Web Engine`)** with matching Reader-Writer, strict FCFS, and 2-minute Round Robin behavior.
- **Optional Remote Java Backend (`?ws=`):** If you host `Server.java` + `TheaterKernel.java` on a WebSocket-capable server (e.g., Render, Railway, or Fly.io), open `https://<your-vercel-app>/?ws=wss://<your-java-host>` to connect Vercel to the live Java backend.
