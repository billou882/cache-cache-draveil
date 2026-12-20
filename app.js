import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase, ref, set, get, update, onValue, push,
  onDisconnect, remove
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import {
  getStorage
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

const state = {
  playerId: "p_" + Math.random().toString(36).slice(2, 9),
  name: "",
  color: "#ef4444",
  role: "cat",
  roomCode: null,
  players: {},
  gameStarted: false,
  timerSec: 180,
  timerHandle: null,
  map: null,
  playerMarkers: {},
  catCircle: null,
  coords: [48.6854, 2.4086],
  challenges: [],
  photos: [],
  menuTrigger: null,
  bwMode: false
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

function showToast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove("show"), 2800);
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

// Effet 1 : Interrupteur écrasé
const roleSwitch = $("#role-switch");
roleSwitch.addEventListener("click", () => {
  state.role = state.role === "cat" ? "mouse" : "cat";
  roleSwitch.classList.add("squashing");
  roleSwitch.classList.toggle("mouse", state.role === "mouse");
  roleSwitch.setAttribute("aria-checked", String(state.role === "mouse"));
  $$("#role-switch .squash-label").forEach((lbl) => lbl.classList.toggle("active", lbl.dataset.role === state.role));
  setTimeout(() => roleSwitch.classList.remove("squashing"), 220);
});

// Effet 2 : Maintenir pour confirmer
function bindHoldButton(el, durationMs, onConfirm) {
  let timer = null;
  let start = 0;
  const fill = el.querySelector(".hold-fill");
  const cancel = () => {
    clearInterval(timer);
    timer = null;
    if (fill) fill.style.width = "0%";
  };
  const begin = (e) => {
    e.preventDefault();
    start = Date.now();
    timer = setInterval(() => {
      const pct = Math.min(1, (Date.now() - start) / durationMs);
      if (fill) fill.style.width = `${pct * 100}%`;
      if (pct >= 1) { cancel(); onConfirm(); }
    }, 20);
  };
  el.addEventListener("pointerdown", begin);
  el.addEventListener("pointerup", cancel);
  el.addEventListener("pointerleave", cancel);
  el.addEventListener("pointercancel", cancel);
}

// Effet 3 : Magnétique
$$(".btn-magnetic").forEach((btn) => {
  const txt = btn.querySelector(".btn-text");
  btn.addEventListener("pointermove", (e) => {
    const r = btn.getBoundingClientRect();
    const x = (e.clientX - r.left - r.width / 2) * 0.2;
    const y = (e.clientY - r.top - r.height / 2) * 0.2;
    btn.style.transform = `translate(${x}px, ${y}px)`;
    if (txt) txt.style.transform = `translate(${x * 0.35}px, ${y * 0.35}px)`;
  });
  btn.addEventListener("pointerleave", () => {
    btn.style.transform = "";
    if (txt) txt.style.transform = "";
  });
});

// Effet 6 : Barre
function morphButton(btn, action) {
  btn.classList.add("loading");
  btn.disabled = true;
  setTimeout(async () => {
    await action();
    btn.classList.remove("loading");
    btn.disabled = false;
  }, 550);
}

// Effet 7 : Menu toggle réel
const originMenu = $("#origin-menu");
function toggleOriginMenu(trigger) {
  const isSameOpen = !originMenu.classList.contains("hidden") && state.menuTrigger === trigger;
  if (isSameOpen) {
    originMenu.classList.add("hidden");
    state.menuTrigger = null;
    return;
  }
  const r = trigger.getBoundingClientRect();
  originMenu.style.top = `${r.bottom + 8}px`;
  originMenu.style.left = `${Math.max(12, r.right - 225)}px`;
  originMenu.classList.remove("hidden");
  state.menuTrigger = trigger;
}

$("#btn-wait-menu").addEventListener("click", (e) => { e.stopPropagation(); toggleOriginMenu(e.currentTarget); });
$("#btn-game-menu").addEventListener("click", (e) => { e.stopPropagation(); toggleOriginMenu(e.currentTarget); });
document.addEventListener("click", (e) => {
  if (!originMenu.contains(e.target)) {
    originMenu.classList.add("hidden");
    state.menuTrigger = null;
  }
});

$("#menu-copy-code").addEventListener("click", () => {
  if (!state.roomCode) return;
  navigator.clipboard?.writeText(state.roomCode);
  showToast(`Code ${state.roomCode} copié`);
  originMenu.classList.add("hidden");
});

$("#menu-bw").addEventListener("click", () => {
  state.bwMode = !state.bwMode;
  document.body.classList.toggle("bw-mode", state.bwMode);
  showToast(state.bwMode ? "Mode noir et blanc activé" : "Couleurs rétablies");
  originMenu.classList.add("hidden");
});

$("#menu-request-leave").addEventListener("click", async () => {
  originMenu.classList.add("hidden");
  if (!state.roomCode) return;
  await update(ref(db, `rooms/${state.roomCode}/leaveVotes`), { [state.playerId]: true });
  showToast("Demande de départ envoyée à l'autre joueur");
});

$("#menu-force-end").addEventListener("click", async () => {
  originMenu.classList.add("hidden");
  if (!state.roomCode) return;
  await update(ref(db, `rooms/${state.roomCode}`), { status: "review" });
});

// Accueil
$$("#color-picker .color-dot").forEach((dot) => {
  dot.addEventListener("click", () => {
    $$("#color-picker .color-dot").forEach((d) => d.classList.remove("active"));
    dot.classList.add("active");
    state.color = dot.dataset.color;
  });
});
$("#cfg-step").addEventListener("input", (e) => { $("#cfg-step-val").textContent = `${e.target.value} m`; });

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

// Création & rejointe Firebase
$("#btn-create").addEventListener("click", () => {
  if (!validateName()) return;
  morphButton($("#btn-create"), async () => {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    const roomData = {
      config: {
        hideMin: Number($("#cfg-hide").value) || 3,
        intervalMin: Number($("#cfg-interval").value) || 5,
        stepM: Number($("#cfg-step").value) || 50
      },
      players: {
        [state.playerId]: {
          name: state.name, color: state.color, role: state.role,
          ready: false, score: 0, lat: state.coords[0], lng: state.coords[1]
        }
      },
      status: "waiting"
    };
    try {
      await set(ref(db, `rooms/${code}`), roomData);
      state.roomCode = code;
      attachDisconnect(code);
      listenRoom(code);
      $("#wait-code").textContent = code;
      showScreen("screen-wait");
    } catch (err) {
      showToast(`Erreur Firebase : ${err.message}`);
    }
  });
});

$("#btn-join").addEventListener("click", async () => {
  if (!validateName()) return;
  const code = $("#input-code").value.trim();
  if (!/^\d{4}$/.test(code)) return showToast("Code à 4 chiffres requis.");

  try {
    const snap = await get(ref(db, `rooms/${code}`));
    if (!snap.exists()) return showToast("Salon introuvable.");
    state.roomCode = code;
    await update(ref(db, `rooms/${code}/players/${state.playerId}`), {
      name: state.name, color: state.color, role: state.role,
      ready: false, score: 0, lat: state.coords[0], lng: state.coords[1]
    });
    attachDisconnect(code);
    listenRoom(code);
    $("#wait-code").textContent = code;
    showScreen("screen-wait");
  } catch (err) {
    showToast(`Erreur Firebase : ${err.message}`);
  }
});

function attachDisconnect(code) {
  onDisconnect(ref(db, `rooms/${code}/players/${state.playerId}`)).remove();
}

function listenRoom(code) {
  onValue(ref(db, `rooms/${code}/players`), (snap) => {
    state.players = snap.val() || {};
    renderPlayers(state.players);
    syncMapPlayers();

    // Démarrage uniquement quand tous les joueurs (min 2) sont prêts
    const list = Object.values(state.players);
    const allReady = list.length >= 2 && list.every((p) => p.ready);
    $("#wait-status").textContent = allReady
      ? "Tous les joueurs sont prêts !"
      : `Prêts : ${list.filter((p) => p.ready).length}/${list.length} (2 joueurs min.)`;

    if (allReady && !state.gameStarted) {
      update(ref(db, `rooms/${code}`), { status: "playing" });
    }
  });

  onValue(ref(db, `rooms/${code}/status`), (snap) => {
    const status = snap.val();
    if (status === "playing" && !state.gameStarted) startGame();
    if (status === "review") {
      clearInterval(state.timerHandle);
      renderReview();
      showScreen("screen-review");
    }
    if (status === "ended") {
      clearInterval(state.timerHandle);
      showEndScreen();
    }
  });

  onValue(ref(db, `rooms/${code}/challenges`), (snap) => {
    state.challenges = Object.values(snap.val() || {});
    renderChallenges();
  });

  // Confirmation de capture à 2
  onValue(ref(db, `rooms/${code}/capture`), (snap) => {
    const cap = snap.val();
    const box = $("#capture-confirm-box");
    if (!cap || cap.confirmed) {
      box.classList.add("hidden");
      if (cap?.confirmed) update(ref(db, `rooms/${code}`), { status: "review" });
      return;
    }
    box.classList.remove("hidden");
    $("#capture-status-msg").textContent =
      cap.by === state.playerId
        ? "En attente de la confirmation de l'autre joueur…"
        : "L'autre joueur a déclaré une capture. Confirme pour terminer.";
  });

  // Vote pour quitter à 2
  onValue(ref(db, `rooms/${code}/leaveVotes`), async (snap) => {
    const votes = snap.val() || {};
    const ids = Object.keys(votes);
    const banner = $("#leave-vote-banner");
    const playerIds = Object.keys(state.players);

    if (!ids.length) {
      banner.classList.add("hidden");
      return;
    }
    banner.classList.remove("hidden");
    const alreadyVoted = Boolean(votes[state.playerId]);
    $("#btn-accept-leave").classList.toggle("hidden", alreadyVoted);
    $("#leave-vote-text").textContent = `Accord départ : ${ids.length}/${Math.max(2, playerIds.length)}`;

    if (playerIds.length >= 2 && playerIds.every((id) => votes[id])) {
      await remove(ref(db, `rooms/${code}/leaveVotes`));
      clearInterval(state.timerHandle);
      state.gameStarted = false;
      state.roomCode = null;
      showScreen("screen-home");
      showToast("Départ accepté par les deux joueurs.");
    }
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

$("#btn-ready").addEventListener("click", () => {
  morphButton($("#btn-ready"), async () => {
    await update(ref(db, `rooms/${state.roomCode}/players/${state.playerId}`), { ready: true });
    showToast("Tu es marqué comme prêt !");
  });
});

$("#btn-accept-leave").addEventListener("click", async () => {
  if (!state.roomCode) return;
  await update(ref(db, `rooms/${state.roomCode}/leaveVotes`), { [state.playerId]: true });
});

bindHoldButton($("#btn-wait-leave"), 1000, async () => {
  if (state.roomCode) await remove(ref(db, `rooms/${state.roomCode}/players/${state.playerId}`));
  state.roomCode = null;
  showScreen("screen-home");
});

// Jeu
function startGame() {
  state.gameStarted = true;
  state.timerSec = (Number($("#cfg-hide").value) || 3) * 60;
  $("#game-role-badge").textContent = state.role === "cat" ? "🐱 Chat" : "🐭 Souris";
  $("#cat-challenge-form").classList.toggle("hidden", state.role !== "cat");
  $("#capture-btn-text").textContent =
    state.role === "cat" ? "Maintenir pour déclarer la capture" : "Maintenir pour signaler ma capture";

  showScreen("screen-game");
  if (state.role === "cat") $("#hiding-overlay").classList.remove("hidden");

  startGeoWatch();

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

function startGeoWatch() {
  if (!navigator.geolocation) return;
  navigator.geolocation.watchPosition(
    async (pos) => {
      state.coords = [pos.coords.latitude, pos.coords.longitude];
      if (state.roomCode) {
        await update(ref(db, `rooms/${state.roomCode}/players/${state.playerId}`), {
          lat: state.coords[0],
          lng: state.coords[1]
        });
      }
      syncMapPlayers();
    },
    () => {},
    { enableHighAccuracy: true, maximumAge: 3000 }
  );
}

function initMap() {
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

  // Cercle GPS UNIQUEMENT visible par le Chat, suit sa position et prend sa couleur
  if (state.role === "cat") {
    state.catCircle = L.circle(state.coords, {
      radius: 350,
      color: state.color,
      fillColor: state.color,
      fillOpacity: 0.14
    }).addTo(state.map);
  }
  syncMapPlayers();
}

function syncMapPlayers() {
  if (!state.map) return;
  Object.entries(state.players).forEach(([id, p]) => {
    if (typeof p.lat !== "number" || typeof p.lng !== "number") return;
    const latlng = [p.lat, p.lng];
    if (!state.playerMarkers[id]) {
      state.playerMarkers[id] = L.circleMarker(latlng, {
        radius: 10, color: "#fff", weight: 2, fillColor: p.color, fillOpacity: 1
      }).addTo(state.map).bindTooltip(p.name);
    } else {
      state.playerMarkers[id].setLatLng(latlng);
      state.playerMarkers[id].setStyle({ fillColor: p.color });
    }
    if (id === state.playerId && state.role === "cat" && state.catCircle) {
      state.catCircle.setLatLng(latlng);
      state.catCircle.setStyle({ color: p.color, fillColor: p.color });
    }
  });
}

$("#btn-recenter").addEventListener("click", () => {
  if (state.map) state.map.setView(state.coords, 16, { animate: true });
});

// Effet 4 : Onglet glissant
const navTabs = $$(".nav-tab");
const navIndicator = $("#nav-indicator");
navTabs.forEach((tab, idx) => {
  tab.addEventListener("click", () => {
    navTabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    navIndicator.style.transform = `translateX(${idx * 100}%)`;
    $$(".tab-panel").forEach((p) => p.classList.remove("active"));
    $(`#${tab.dataset.tab}`).classList.add("active");
    if (tab.dataset.tab === "tab-map" && state.map) setTimeout(() => state.map.invalidateSize(), 100);
  });
});

// Défis
$("#btn-send-challenge").addEventListener("click", () => {
  const text = $("#challenge-text").value.trim();
  const pts = Number($("#challenge-pts").value) || 10;
  if (!text) return showToast("Écris un défi avant d'envoyer.");
  morphButton($("#btn-send-challenge"), async () => {
    const item = { text, pts, createdAt: Date.now() };
    await push(ref(db, `rooms/${state.roomCode}/challenges`), item);
    $("#challenge-text").value = "";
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

// Capture avec confirmation de l'autre joueur
bindHoldButton($("#btn-capture-action"), 1200, async () => {
  if (!state.roomCode) return;
  await set(ref(db, `rooms/${state.roomCode}/capture`), { by: state.playerId, confirmed: false });
  showToast("Déclaration envoyée, en attente de confirmation.");
});

$("#btn-confirm-capture").addEventListener("click", async () => {
  if (!state.roomCode) return;
  await update(ref(db, `rooms/${state.roomCode}/capture`), { confirmed: true });
});

// Révision & Fin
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
    await update(ref(db, `rooms/${state.roomCode}`), { status: "ended" });
  });
});

function showEndScreen() {
  $("#end-survival").textContent = formatTime(state.timerSec);
  const scores = Object.values(state.players)
    .map((p) => `<div class="score-row row-between"><strong>${p.name}</strong><span>${p.score || 0} pts</span></div>`)
    .join("");
  $("#end-scores").innerHTML = scores || `<div class="score-row">Aucun score</div>`;
  showScreen("screen-end");
}

$("#btn-back-home").addEventListener("click", () => {
  state.gameStarted = false;
  state.roomCode = null;
  showScreen("screen-home");
});
