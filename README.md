# CineBook — Real-Time Movie Theater Seat Booking Web App

A real-time movie theater seat booking web application built with **HTML**, **CSS**, **JavaScript**, and **pure Java** (zero external libraries or frameworks).

---

## Tech Stack
- **Frontend:**
  - [`index.html`](index.html) — Semantic HTML5 layout (Animated Portal Hero, App Overview, 4-Panel Booking Dashboard, Footer)
  - [`style.css`](style.css) — Pure CSS dark cinema design, responsive grid layout, and scroll-linked portal animations
  - [`app.js`](app.js) — Vanilla JavaScript managing live seat updates, WebSocket streaming, checkout timers, waiting list UI, and automatic static-host mode (for Vercel)
- **Backend (Zero-Dependency Pure Java):**
  - [`BookingService.java`](BookingService.java) — Java booking service handling live seat availability, concurrent browsing guests, 2-minute checkout holds, arrival-order waiting lists, ticket refunds, and automatic handoff
  - [`Server.java`](Server.java) — Pure Java HTTP static file server + WebSocket server on port `8765`

---

## Features
- **Live Theater Seat Map (`5` Seats):** Open seats, seats currently checking out (`2-minute hold`), and booked seats with owner labels and optional **Refund Ticket**.
- **Checkout Waiting List (Arrival Order):** Guests can join a waiting list on any seat currently being held at checkout (`+ Join Waitlist`). If the current guest cancels or the 2-minute hold expires, the next guest in line automatically gets the seat.
- **Zero Double-Bookings:** While one guest completes checkout on a seat, conflicting requests wait cleanly in order and are informed if the seat sells out.
- **2-Minute Checkout Hold Timer:** Live circular `02:00` countdown clock, progress bar, **Complete Payment**, and **Cancel Hold** controls.
- **Live Booking Activity Log:** Real-time plain-English status updates streamed over WebSockets.

---

## Run Locally (Java Backend)

### 1. Prerequisites
- **Java JDK 11 or newer** (JDK 17 / 21 LTS recommended)

```bash
java -version
javac -version
```

### 2. Compile & Start
```bash
javac BookingService.java Server.java
java Server
```

Open **`http://localhost:8765/`** in your browser.
- The top status badge shows **`Live · Connected`** when connected to `Server.java`.
- Optional CLI flags: `java Server --host localhost --port 8765 --hold-seconds 120`

---

## Hosting on Vercel
Vercel serves static frontend files (`index.html`, `style.css`, `app.js`, `assets/*`).
- **Works out of the box:** On Vercel, `app.js` automatically runs in **`Live · Web Demo`** mode with the full interactive booking flow, 2-minute hold timer, waiting list handoff, refunds, and live activity log.
- **Optional remote Java server (`?ws=`):** If you host `Server.java` + `BookingService.java` on a WebSocket host (such as Render, Railway, or Fly.io), visit `https://<your-vercel-app>/?ws=wss://<your-java-server>` to connect to it.
