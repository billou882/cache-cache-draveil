import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase, ref, set, get, update, onValue, push,
  onDisconnect, runTransaction, remove
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import {
  getStorage, ref as storageRef, uploadBytes, getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyBcxudeQK91giQA5kzSa6wnFZzJIgODjq8",
  authDomain: "cache-cache-draveil.firebaseapp.com",
  databaseURL: "https://cache-cache-draveil-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "cache-cache-draveil",
  storageBucket: "cache-cache-draveil.firebasestorage.app",
  messagingSenderId: "809078029731",
  appId: "1:809078029731:web:83e384a38ce01254016e16"
};

export const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
export const storage = getStorage(app);

// ---------------- ÉTAT GLOBAL ----------------
const state = {
  playerId: "p_" + Math.random().toString(36).slice(2, 9),
  name: "",
  color: "#ef4444",
  role: "cat",
  roomCode: null,
  ready: false,
  oozSimulated: false,
  timerSec: 180,
  timerHandle: null,
  map: null,
  marker: null,
  circle: null,
  coords: [48.6854, 2.4086], // Draveil
  challenges: [],
  photos: []
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// ---------------- UTILITAIRES ----------------
function showToast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove("show"), 2600);
}

function showScreen(id) {
  $$(".screen").forEach((s) => s.classList.remove("active"));
  $(`#${id}`).classList.add("active");
  if (id === "screen-game") initMap();
}

function formatTime(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

// ---------------- EFFET 1 : INTERRUPTEUR ÉCRASÉ ----------------
const roleSwitch = $("#role-switch");
roleSwitch.addEventListener("click", () => {
  state.role = state.role === "cat" ? "mouse" : "cat";
  roleSwitch.classList.add("squashing");
  roleSwitch.classList.toggle("mouse", state.role === "mouse");
  roleSwitch.setAttribute("aria-checked", String(state.role === "mouse"));
  $$("#role-switch .squash-label").forEach((lbl) => {
    lbl.classList.toggle("active", lbl.dataset.role === state.role);
  });
  setTimeout(() => roleSwitch.classList.remove("squashing"), 220);
});

// ---------------- EFFET 2 : MAINTENIR POUR CONFIRMER ----------------
function bindHoldButton(el, durationMs, onConfirm, isRound = false) {
  let timer = null;
  let start = 0;
  const fill = el.querySelector(isRound ? ".hold-fill-round" : ".hold-fill");

  const cancel = () => {
    clearInterval(timer);
    timer = null;
    if (fill) {
      if (isRound) fill.style.transform = "scale(0)";
      else fill.style.width = "0%";
    }
  };

  const begin = (e) => {
    e.preventDefault();
    start = Date.now();
    timer = setInterval(() => {
      const pct = Math.min(1, (Date.now() - start) / durationMs);
      if (fill) {
        if (isRound) fill.style.transform = `scale(${pct})`;
        else fill.style.width = `${pct * 100}%`;
      }
      if (pct >= 1) {
        cancel();
        onConfirm();
      }
    }, 25);
  };

  el.addEventListener("pointerdown", begin);
  el.addEventListener("pointerup", cancel);
  el.addEventListener("pointerleave", cancel);
  el.addEventListener("pointercancel", cancel);
}

// ---------------- EFFET 3 : BOUTON MAGNÉTIQUE ----------------
$$(".btn-magnetic").forEach((btn) => {
  const txt = btn.querySelector(".btn-text");
  btn.addEventListener("pointermove", (e) => {
    const r = btn.getBoundingClientRect();
    const x = (e.clientX - r.left - r.width / 2) * 0.22;
    const y = (e.clientY - r.top - r.height / 2) * 0.22;
    btn.style.transform = `translate(${x}px, ${y}px)`;
    if (txt) txt.style.transform = `translate(${x * 0.4}px, ${y * 0.4}px)`;
  });
  btn.addEventListener("pointerleave", () => {
    btn.style.transform = "";
    if (txt) txt.style.transform = "";
  });
});

// ---------------- EFFET 6 : BOUTON QUI DEVIENT UNE BARRE ----------------
function morphButton(btn, action) {
  btn.classList.add("loading");
  btn.disabled = true;
  setTimeout(async () => {
    await action();
    btn.classList.remove("loading");
    btn.disabled = false;
  }, 650);
}

// ---------------- EFFET 7 : MENU QUI SAIT D'OÙ IL VIENT ----------------
const originMenu = $("#origin-menu");
function openOriginMenu(trigger) {
  const r = trigger.getBoundingClientRect();
  originMenu.style.top = `${r.bottom + 8}px`;
  originMenu.style.left = `${Math.max(12, r.right - 210)}px`;
  originMenu.classList.remove("hidden");
}
$("#btn-wait-menu").addEventListener("click", (e) => {
  e.stopPropagation();
  openOriginMenu(e.currentTarget);
});
$("#btn-game-menu").addEventListener("click", (e) => {
  e.stopPropagation();
  openOriginMenu(e.currentTarget);
});
document.addEventListener("click", () => originMenu.classList.add("hidden"));

$("#menu-copy-code").addEventListener("click", () => {
  if (!state.roomCode) return;
  navigator.clipboard?.writeText(state.roomCode);
  showToast(`Code ${state.roomCode} copié !`);
});
$("#menu-toggle-gps").addEventListener("click", () => {
  state.oozSimulated = !state.oozSimulated;
  $("#ooz-banner").classList.toggle("hidden", !state.oozSimulated);
  showToast(state.oozSimulated ? "Hors zone simulée" : "Retour dans la zone");
});
$("#menu-force-end").addEventListener("click", () => {
  clearInterval(state.timerHandle);
  renderReview();
  showScreen("screen-review");
});

// ---------------- CONFIGURATION ACCUEIL ----------------
$$("#color-picker .color-dot").forEach((dot) => {
  dot.addEventListener("click", () => {
    $$("#color-picker .color-dot").forEach((d) => d.classList.remove("active"));
    dot.classList.add("active");
    state.color = dot.dataset.color;
  });
});

$("#cfg-step").addEventListener("input", (e) => {
  $("#cfg-step-val").textContent = `${e.target.value} m`;
});

function validateName() {
  const val = $("#input-name").value.trim();
  const err = $("#home-error");
  if (!val) {
    err.textContent = "Merci de saisir un pseudo.";
    err.classList.remove("hidden");
    return false;
  }
  err.classList.add("hidden");
  state.name = val;
  return true;
}

// ---------------- CRÉER / REJOINDRE SALON ----------------
$("#btn-create").addEventListener("click", () => {
  if (!validateName()) return;
  morphButton($("#btn-create"), async () => {
    state.roomCode = String(Math.floor(1000 + Math.random() * 9000));
    const roomData = {
      config: {
        hideMin: Number($("#cfg-hide").value),
        intervalMin: Number($("#cfg-interval").value),
        stepM: Number($("#cfg-step").value)
      },
      players: {
        [state.playerId]: {
          name: state.name, color: state.color, role: state.role, ready: false, score: 0
        }
      },
      status: "waiting"
    };
    try {
      await set(ref(db, `rooms/${state.roomCode}`), roomData);
      listenRoom(state.roomCode);
    } catch {
      showToast("Mode local actif (Firebase indisponible)");
      renderPlayers(roomData.players);
    }
    $("#wait-code").textContent = state.roomCode;
    showScreen("screen-wait");
  });
});

$("#btn-join").addEventListener("click", async () => {
  if (!validateName()) return;
  const code = $("#input-code").value.trim();
  if (!/^\d{4}$/.test(code)) {
    showToast("Saisis un code à 4 chiffres.");
    return;
  }
  state.roomCode = code;
  try {
    await update(ref(db, `rooms/${code}/players/${state.playerId}`), {
      name: state.name, color: state.color, role: state.role, ready: false, score: 0
    });
    listenRoom(code);
  } catch {
    renderPlayers({ [state.playerId]: { name: state.name, color: state.color, role: state.role, ready: false } });
  }
  $("#wait-code").textContent = code;
  showScreen("screen-wait");
});

function listenRoom(code) {
  onValue(ref(db, `rooms/${code}/players`), (snap) => {
    renderPlayers(snap.val() || {});
  });
  onValue(ref(db, `rooms/${code}/challenges`), (snap) => {
    const val = snap.val() || {};
    state.challenges = Object.values(val);
    renderChallenges();
  });
}

function renderPlayers(players) {
  const list = $("#player-list");
  list.innerHTML = "";
  Object.values(players).forEach((p) => {
    const li = document.createElement("li");
    li.className = "player-item";
    li.innerHTML = `
      <div class="player-left">
        <span class="player-dot" style="background:${p.color}"></span>
        <strong>${p.name}</strong>
        <small class="muted">${p.role === "cat" ? "🐱 Chat" : "🐭 Souris"}</small>
      </div>
      <span>${p.ready ? "✅ Prêt" : "⏳"}</span>
    `;
    list.appendChild(li);
  });
}

// ---------------- SALLE D'ATTENTE ----------------
$("#btn-ready").addEventListener("click", () => {
  state.ready = true;
  morphButton($("#btn-ready"), async () => {
    try {
      await update(ref(db, `rooms/${state.roomCode}/players/${state.playerId}`), { ready: true });
    } catch {}
    startGame();
  });
});

bindHoldButton($("#btn-wait-leave"), 1000, () => {
  state.roomCode = null;
  showScreen("screen-home");
  showToast("Tu as quitté le salon.");
});

bindHoldButton($("#btn-game-leave"), 1000, () => {
  clearInterval(state.timerHandle);
  showScreen("screen-home");
  showToast("Partie quittée.");
}, true);

// ---------------- JEU & CARTE LEAFLET ----------------
function startGame() {
  state.timerSec = Number($("#cfg-hide").value) * 60;
  $("#game-role-badge").textContent = state.role === "cat" ? "🐱 Chat" : "🐭 Souris";
  $("#cat-challenge-form").classList.toggle("hidden", state.role !== "cat");
  $("#capture-btn-text").textContent =
    state.role === "cat" ? "Maintenir pour déclarer la capture" : "Signaler ma capture";
  $("#capture-confirm-box").classList.toggle("hidden", state.role === "cat");

  showScreen("screen-game");
  if (state.role === "cat") $("#hiding-overlay").classList.remove("hidden");

  clearInterval(state.timerHandle);
  state.timerHandle = setInterval(() => {
    state.timerSec = Math.max(0, state.timerSec - 1);
    const txt = formatTime(state.timerSec);
    $("#game-timer").textContent = txt;
    $("#hiding-countdown").textContent = txt;
    if (state.timerSec === 0) {
      $("#hiding-overlay").classList.add("hidden");
      $("#game-phase").textContent = "Chasse";
    }
  }, 1000);
}

function initMap() {
  // Effet 5 : Chargement qui passe le relais
  const relay = $("#map-relay");
  relay.classList.remove("hidden");
  setTimeout(() => relay.classList.add("hidden"), 750);

  if (state.map) {
    setTimeout(() => state.map.invalidateSize(), 150);
    return;
  }
  state.map = L.map("map", { zoomControl: false }).setView(state.coords, 15);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap"
  }).addTo(state.map);

  state.circle = L.circle(state.coords, {
    radius: 350, color: "#3b82f6", fillOpacity: 0.1
  }).addTo(state.map);

  state.marker = L.circleMarker(state.coords, {
    radius: 10, color: "#fff", weight: 2, fillColor: state.color, fillOpacity: 1
  }).addTo(state.map);
}

$("#btn-recenter").addEventListener("click", () => {
  if (state.map) state.map.setView(state.coords, 16, { animate: true });
});

// ---------------- EFFET 4 : ONGLET GLISSANT ----------------
const navTabs = $$(".nav-tab");
const navIndicator = $("#nav-indicator");
navTabs.forEach((tab, idx) => {
  tab.addEventListener("click", () => {
    navTabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    navIndicator.style.transform = `translateX(${idx * 100}%)`;
    $$(".tab-panel").forEach((p) => p.classList.remove("active"));
    $(`#${tab.dataset.tab}`).classList.add("active");
    if (tab.dataset.tab === "tab-map" && state.map) {
      setTimeout(() => state.map.invalidateSize(), 100);
    }
  });
});

// ---------------- DÉFIS ----------------
$("#btn-send-challenge").addEventListener("click", () => {
  const text = $("#challenge-text").value.trim();
  const pts = Number($("#challenge-pts").value) || 10;
  if (!text) return showToast("Écris un défi avant d'envoyer.");
  morphButton($("#btn-send-challenge"), async () => {
    const item = { text, pts, createdAt: Date.now() };
    state.challenges.unshift(item);
    try {
      await push(ref(db, `rooms/${state.roomCode}/challenges`), item);
    } catch {}
    $("#challenge-text").value = "";
    renderChallenges();
    showToast("Défi envoyé !");
  });
});

function renderChallenges() {
  const list = $("#challenge-list");
  if (!state.challenges.length) {
    list.innerHTML = `<p class="muted">Aucun défi pour le moment.</p>`;
    return;
  }
  list.innerHTML = state.challenges
    .map((c) => `<div class="challenge-item"><strong>+${c.pts} pts</strong><p class="mt-8">${c.text}</p></div>`)
    .join("");
}

// ---------------- CAPTURE ----------------
bindHoldButton($("#btn-capture-action"), 1200, () => {
  clearInterval(state.timerHandle);
  showToast("Capture déclarée !");
  renderReview();
  showScreen("screen-review");
});

$("#btn-confirm-capture").addEventListener("click", () => {
  clearInterval(state.timerHandle);
  renderReview();
  showScreen("screen-review");
});

// ---------------- RÉVISION & FIN ----------------
function renderReview() {
  const gal = $("#review-gallery");
  if (!state.photos.length) {
    gal.innerHTML = `<div class="review-item muted">Aucune photo envoyée durant cette partie.</div>`;
    return;
  }
  gal.innerHTML = state.photos
    .map((p) => `<div class="review-item"><strong>${p.title}</strong><img src="${p.url}" alt="Preuve défi" /></div>`)
    .join("");
}

$("#btn-show-results").addEventListener("click", () => {
  morphButton($("#btn-show-results"), async () => {
    $("#end-survival").textContent = formatTime(state.timerSec);
    $("#end-scores").innerHTML = `<div class="score-row row-between"><strong>${state.name}</strong><span>${state.challenges.length * 10} pts</span></div>`;
    showScreen("screen-end");
  });
});

$("#btn-back-home").addEventListener("click", () => {
  showScreen("screen-home");
});
