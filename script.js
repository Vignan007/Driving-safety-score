/* ===========================
   Driver Safety App Skeleton
   HTML/CSS/JS only, no libs
   =========================== */

(() => {
  // ----- Constants / Config -----
  const LS_TRIPS = "driverTrips.v1";
  const LS_CONTACTS = "emergencyContacts.v1";

  const TICK_MS = 1000;            // update loop
  const SPEED_LIMIT = 60;          // km/h
  const MAX_SPEED = 140;           // km/h (dial max visual)
  const ACCEL_STEP = 12;           // km/h per click
  const BRAKE_STEP = 16;           // km/h per click
  const RAPID_ACCEL_THRESHOLD = 20; // km/h change within 1s
  const HARD_BRAKE_THRESHOLD = 22;  // km/h change within 1s
  const VIOLATION_PENALTY = 8;     // points per violation (trip)
  const SCORE_MIN = 0, SCORE_MAX = 100;

  // ----- DOM -----
  const views = {
    dashboard: document.getElementById("view-dashboard"),
    history: document.getElementById("view-history"),
    settings: document.getElementById("view-settings"),
  };
  const navBtns = {
    dashboard: document.getElementById("nav-dashboard"),
    history: document.getElementById("nav-history"),
    settings: document.getElementById("nav-settings"),
  };

  // Dashboard
  const speedValueEl = document.getElementById("speed-value");
  const needleEl = document.getElementById("needle");
  const ind = {
    speeding: document.getElementById("ind-speeding"),
    brake: document.getElementById("ind-brake"),
    accel: document.getElementById("ind-accel"),
    distract: document.getElementById("ind-distract"),
  };
  const btnStart = document.getElementById("btn-start");
  const btnEnd = document.getElementById("btn-end");
  const btnAccel = document.getElementById("btn-accel");
  const btnBrake = document.getElementById("btn-brake");
  const btnDistract = document.getElementById("btn-distract");
  const btnAccident = document.getElementById("btn-accident");

  const statDuration = document.getElementById("stat-duration");
  const statDistance = document.getElementById("stat-distance");
  const statViolations = document.getElementById("stat-violations");

  // Score
  const scoreProgress = document.getElementById("score-progress");
  const overallScoreEl = document.getElementById("overall-score");

  // Report
  const reportWrap = document.getElementById("report");
  const reportEmpty = document.getElementById("report-empty");
  const rDate = document.getElementById("r-date");
  const rDuration = document.getElementById("r-duration");
  const rDistance = document.getElementById("r-distance");
  const rViolations = document.getElementById("r-violations");
  const rScore = document.getElementById("r-score");
  const rViolationsList = document.getElementById("r-violations-list");
  const routeCanvas = document.getElementById("route-canvas");

  // History
  const historyEmpty = document.getElementById("history-empty");
  const historyList = document.getElementById("history-list");

  // Settings
  const contactsForm = document.getElementById("contacts-form");
  const c1n = document.getElementById("c1-name");
  const c1p = document.getElementById("c1-phone");
  const c2n = document.getElementById("c2-name");
  const c2p = document.getElementById("c2-phone");
  const c3n = document.getElementById("c3-name");
  const c3p = document.getElementById("c3-phone");

  // Toasts & Modal
  const toasts = document.getElementById("toasts");
  const accidentModal = document.getElementById("accident-modal");
  const emergencyList = document.getElementById("emergency-list");

  // ----- State -----
  let state = {
    tripActive: false,
    startTs: 0,
    elapsedSec: 0,
    speed: 0,
    lastSpeed: 0,
    lastDelta: 0,
    distanceKm: 0,
    violations: [], // { type, ts }
    timerId: null,
  };

  // ----- Utilities -----
  const clamp = (val, min, max) => Math.min(max, Math.max(min, val));
  const formatTime = (sec) => {
    const m = Math.floor(sec / 60).toString().padStart(2, "0");
    const s = Math.floor(sec % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  function loadTrips() {
    try { return JSON.parse(localStorage.getItem(LS_TRIPS)) ?? []; }
    catch { return []; }
  }
  function saveTrips(trips) {
    localStorage.setItem(LS_TRIPS, JSON.stringify(trips));
  }

  function loadContacts() {
    try {
      const c = JSON.parse(localStorage.getItem(LS_CONTACTS));
      if (Array.isArray(c) && c.length === 3) return c;
    } catch {}
    // defaults
    const d = [
      { name: "Mom", phone: "+91 90000 00001" },
      { name: "Dad", phone: "+91 90000 00002" },
      { name: "Friend", phone: "+91 90000 00003" },
    ];
    localStorage.setItem(LS_CONTACTS, JSON.stringify(d));
    return d;
  }
  function saveContacts(list) {
    localStorage.setItem(LS_CONTACTS, JSON.stringify(list));
  }

  // Toasts
  function pushToast(msg, type = "") {
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = msg;
    toasts.appendChild(el);
    setTimeout(() => el.remove(), 2800);
  }

  // ----- Navigation -----
  function showView(name) {
    Object.values(views).forEach(v => v.classList.remove("is-visible"));
    views[name].classList.add("is-visible");
    Object.entries(navBtns).forEach(([key, btn]) => {
      const active = key === name;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    if (name === "history") renderHistory();
    if (name === "settings") hydrateContacts();
  }

  navBtns.dashboard.addEventListener("click", () => showView("dashboard"));
  navBtns.history.addEventListener("click", () => showView("history"));
  navBtns.settings.addEventListener("click", () => showView("settings"));

  // ----- Speedometer Render -----
  function renderSpeedometer(speed) {
    speedValueEl.textContent = Math.round(speed);
    // dial range: -135deg (0) to +135deg (MAX_SPEED)
    const deg = -135 + (270 * clamp(speed, 0, MAX_SPEED)) / MAX_SPEED;
    needleEl.setAttribute("transform", `rotate(${deg} 100 100)`);
    // indicator for speeding
    ind.speeding.classList.toggle("is-on", speed > SPEED_LIMIT);
  }

  // ----- Score Gauge Render -----
  function renderOverallScore() {
    const trips = loadTrips();
    const penalties = trips.reduce((acc, t) => acc + (t.violations?.length || 0) * VIOLATION_PENALTY, 0);
    const raw = SCORE_MAX - penalties;
    const score = clamp(raw, SCORE_MIN, SCORE_MAX);
    overallScoreEl.textContent = score;
    // circle progress dashoffset
    const C = 2 * Math.PI * 50; // r=50
    const pct = score / 100;
    scoreProgress.style.strokeDasharray = `${C}`;
    scoreProgress.style.strokeDashoffset = String(C * (1 - pct));
  }

  // ----- Trip Control Logic -----
  function startTrip() {
    if (state.tripActive) return;
    state = { ...state, tripActive: true, startTs: Date.now(), elapsedSec: 0, distanceKm: 0, violations: [] };
    btnStart.disabled = true;
    btnEnd.disabled = false;
    pushToast("Trip started", "warn");
    state.timerId = setInterval(tick, TICK_MS);
  }

  function endTrip() {
    if (!state.tripActive) return;
    clearInterval(state.timerId);
    state.timerId = null;
    state.tripActive = false;
    btnStart.disabled = false;
    btnEnd.disabled = true;
    // Create trip payload
    const durationSec = state.elapsedSec;
    const trip = {
      id: crypto.randomUUID(),
      date: new Date().toISOString(),
      durationSec,
      distanceKm: Number(state.distanceKm.toFixed(2)),
      violations: state.violations.slice(),
      score: clamp(100 - state.violations.length * VIOLATION_PENALTY, 0, 100),
      // minimal route seed for demo
      routeSeed: Math.floor(Math.random() * 100000),
    };
    const trips = loadTrips();
    trips.unshift(trip);
    saveTrips(trips);
    pushToast("Trip ended. Report generated.");
    renderReport(trip);
    renderOverallScore();
  }

  function tick() {
    if (!state.tripActive) return;
    state.elapsedSec += 1;

    // Distance = (speed km/h) * (1/3600 h per sec)
    state.distanceKm += state.speed / 3600;

    // Update stats UI
    statDuration.textContent = formatTime(state.elapsedSec);
    statDistance.textContent = state.distanceKm.toFixed(2);
    statViolations.textContent = String(state.violations.length);

    // Speeding violation (sample rule: sustained for current tick)
    if (state.speed > SPEED_LIMIT) {
      recordViolation("speeding");
      flashIndicator(ind.speeding);
      pushToast("Speeding detected!", "danger");
    }

    renderSpeedometer(state.speed);
  }

  // ----- Driving Actions -----
  function accelerate() {
    const newSpeed = clamp(state.speed + ACCEL_STEP, 0, MAX_SPEED);
    registerAccelDecel(newSpeed);
    if (!state.tripActive) return;
    // Rapid acceleration check
    if (state.lastDelta >= RAPID_ACCEL_THRESHOLD) {
      recordViolation("rapid_acceleration");
      flashIndicator(ind.accel);
      pushToast("Rapid acceleration!", "warn");
    }
  }

  function brake() {
    const newSpeed = clamp(state.speed - BRAKE_STEP, 0, MAX_SPEED);
    registerAccelDecel(newSpeed);
    if (!state.tripActive) return;
    // Hard brake check
    if (state.lastDelta <= -HARD_BRAKE_THRESHOLD) {
      recordViolation("hard_brake");
      flashIndicator(ind.brake);
      pushToast("Hard brake!", "warn");
    }
  }

  function registerAccelDecel(newSpeed) {
    const delta = newSpeed - state.speed;
    state.lastDelta = delta;
    state.lastSpeed = state.speed;
    state.speed = newSpeed;
    renderSpeedometer(state.speed);
  }

  function distraction() {
    // Only counts while trip active
    if (!state.tripActive) return;
    recordViolation("phone_use");
    flashIndicator(ind.distract);
    pushToast("Phone use while driving detected.", "warn");
  }

  // ----- Violations -----
  function recordViolation(type) {
    // You can deduplicate within a window if desired; skeleton logs per event/tick
    state.violations.push({ type, ts: Date.now() });
    statViolations.textContent = String(state.violations.length);
  }

  function flashIndicator(el) {
    el.classList.add("is-on");
    setTimeout(() => el.classList.remove("is-on"), 1200);
  }

  // ----- Accident Simulation -----
  function simulateAccident() {
    const contacts = loadContacts();
    // Fill modal list
    emergencyList.innerHTML = contacts.map(c => `<li><strong>${escapeHtml(c.name)}</strong> — ${escapeHtml(c.phone)}</li>`).join("");
    accidentModal.showModal();
    accidentModal.addEventListener("close", () => {
      if (accidentModal.returnValue === "confirm") {
        // Simulate sending alerts
        pushToast("Emergency alerts sent to contacts.", "danger");
        // (Optional) auto-end trip on accident
        if (state.tripActive) endTrip();
      }
    }, { once: true });
  }

  // ----- Report Rendering -----
  function renderReport(trip) {
    reportEmpty.classList.add("is-hidden");
    reportWrap.classList.remove("is-hidden");

    rDate.textContent = new Date(trip.date).toLocaleString();
    rDuration.textContent = formatTime(trip.durationSec);
    rDistance.textContent = trip.distanceKm.toFixed(2);
    rViolations.textContent = String(trip.violations.length);
    rScore.textContent = String(trip.score);

    // Violations list
    rViolationsList.innerHTML = trip.violations.map(v => {
      const label = violationLabel(v.type);
      return `<li>${label} <small class="muted">(${new Date(v.ts).toLocaleTimeString()})</small></li>`;
    }).join("") || "<li>No violations</li>";

    drawRoute(routeCanvas, trip.routeSeed);
  }

  function violationLabel(type) {
    switch (type) {
      case "speeding": return "Speeding";
      case "hard_brake": return "Hard Braking";
      case "rapid_acceleration": return "Rapid Acceleration";
      case "phone_use": return "Phone Use / Distraction";
      default: return type;
    }
  }

  // Simple conceptual route renderer
  function drawRoute(canvas, seed = 1) {
    const ctx = canvas.getContext("2d");
    const { width, height } = canvas;
    // Clear
    ctx.clearRect(0, 0, width, height);
    // Grid bg
    ctx.fillStyle = "#0b0f14";
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "#1d2630";
    ctx.lineWidth = 1;
    for (let x = 20; x < width; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
    }
    for (let y = 20; y < height; y += 40) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }
    // Route polyline
    const rand = mulberry32(seed);
    const points = [];
    const steps = 12;
    let px = 20, py = height - 20;
    for (let i = 0; i < steps; i++) {
      px += 20 + rand() * 60;
      py += (rand() - 0.5) * 60;
      px = clamp(px, 10, width - 10);
      py = clamp(py, 10, height - 10);
      points.push([px, py]);
    }
    ctx.strokeStyle = "#6dcff6";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(20, height - 20);
    points.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.stroke();
  }

  // ----- History Rendering -----
  function renderHistory() {
    const trips = loadTrips();
    if (!trips.length) {
      historyEmpty.style.display = "block";
      historyList.innerHTML = "";
      return;
    }
    historyEmpty.style.display = "none";
    historyList.innerHTML = trips.map(t => {
      return `
        <article class="history-card" data-id="${t.id}">
          <h3>${new Date(t.date).toLocaleString()}</h3>
          <div class="meta">
            Duration: ${formatTime(t.durationSec)} • Distance: ${t.distanceKm.toFixed(2)} km
          </div>
          <div class="meta">Violations: ${t.violations.length}</div>
          <div class="score">Trip Score: ${t.score}</div>
          <div style="margin-top:8px;">
            <button class="btn" data-view="report">View Report</button>
            <button class="btn danger" data-delete="trip">Delete</button>
          </div>
        </article>
      `;
    }).join("");

    // Wire up buttons
    historyList.querySelectorAll("[data-view='report']").forEach(btn => {
      btn.addEventListener("click", (e) => {
        const id = e.target.closest(".history-card").dataset.id;
        const trip = loadTrips().find(t => t.id === id);
        if (trip) {
          showView("dashboard");
          renderReport(trip);
          pushToast("Loaded trip report.");
        }
      });
    });
    historyList.querySelectorAll("[data-delete='trip']").forEach(btn => {
      btn.addEventListener("click", (e) => {
        const id = e.target.closest(".history-card").dataset.id;
        const trips = loadTrips().filter(t => t.id !== id);
        saveTrips(trips);
        renderHistory();
        renderOverallScore();
        pushToast("Trip deleted.");
      });
    });
  }

  // ----- Settings (Contacts) -----
  function hydrateContacts() {
    const c = loadContacts();
    c1n.value = c[0].name; c1p.value = c[0].phone;
    c2n.value = c[1].name; c2p.value = c[1].phone;
    c3n.value = c[2].name; c3p.value = c[2].phone;
  }

  contactsForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const contacts = [
      { name: c1n.value.trim(), phone: c1p.value.trim() },
      { name: c2n.value.trim(), phone: c2p.value.trim() },
      { name: c3n.value.trim(), phone: c3p.value.trim() },
    ];
    saveContacts(contacts);
    pushToast("Contacts saved.", "warn");
  });

  // ----- Accessibility helpers -----
  function escapeHtml(s){ return s.replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])); }

  // ----- PRNG for route drawing -----
  function mulberry32(a) {
    return function() {
      let t = a += 0x6D2B79F5;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    }
  }

  // ----- Wire up controls -----
  btnStart.addEventListener("click", startTrip);
  btnEnd.addEventListener("click", endTrip);
  btnAccel.addEventListener("click", accelerate);
  btnBrake.addEventListener("click", brake);
  btnDistract.addEventListener("click", distraction);
  btnAccident.addEventListener("click", simulateAccident);

  // Keyboard shortcuts (optional)
  document.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.key === "a" || e.key === "ArrowUp") accelerate();
    if (e.key === "z" || e.key === "ArrowDown") brake();
    if (e.key === "d") distraction();
    if (e.key === "s") startTrip();
    if (e.key === "e") endTrip();
  });

  // ----- Init -----
  renderSpeedometer(0);
  renderOverallScore();
  showView("dashboard");

})();

let speed = 0;
let needle = document.getElementById("needle");
let speedDisplay = document.getElementById("speed-display");
let logBox = document.getElementById("log");

function updateSpeedometer() {
  let angle = -90 + (speed * 1.8); // max 180° (100 km/h)
  needle.style.transform = `rotate(${angle}deg)`;
  speedDisplay.textContent = `${speed} km/h`;
}

// Simulate driving automatically
setInterval(() => {
  let eventChance = Math.random();

  if (eventChance < 0.6) {
    // Accelerate
    if (speed < 100) speed += 5;
    log("Accelerating...");
  } else if (eventChance < 0.8) {
    // Brake
    if (speed > 0) speed -= 5;
    log("Braking...");
  } else if (eventChance < 0.95) {
    // Distraction
    log("⚠ Distracted Driving Event!");
  } else {
    // Accident
    log("🚨 Accident! Emergency Alert Activated!");
    speed = 0;
  }

  updateSpeedometer();
}, 2000);

function log(message) {
  let p = document.createElement("p");
  p.textContent = message;
  logBox.prepend(p);
}

