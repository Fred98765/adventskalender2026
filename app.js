(() => {
  "use strict";

  // ---------- Daten entschlüsseln ----------
  const KEY = "Lebkuchen-Zimtstern-Spekulatius";
  const K = (() => {
    const bin = atob(window.KALENDER);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i) ^ KEY.charCodeAt(i % KEY.length);
    return JSON.parse(new TextDecoder().decode(bytes));
  })();

  const $ = (id) => document.getElementById(id);
  const DOORS = {};
  K.d.forEach((d) => (DOORS[d.t] = d));
  const N = K.d.length;
  const WORDS = K.l;
  const START_IDX = []; // Index in der Leiste für jeden Wortanfang
  { let p = 0; WORDS.forEach((w) => { START_IDX.push(p); p += w.length; }); }
  const SLOT_COUNT = WORDS.join("").length;

  // ---------- Vorschau-Modus (für dich zum Testen) ----------
  const params = new URLSearchParams(location.search);
  const codeHash = (s) => { let h = 5381; for (const ch of s.trim().toLowerCase()) h = (Math.imul(h, 33) ^ ch.charCodeAt(0)) >>> 0; return h; };
  const preview = params.has("vorschau") && codeHash(params.get("vorschau")) === K.c;
  const STORE = "advent-" + K.j + (preview ? "-vorschau" : "");

  function today() {
    if (preview && params.get("datum")) {
      const [y, m, d] = params.get("datum").split("-").map(Number);
      return new Date(y, m - 1, d);
    }
    return new Date();
  }
  // Welches Türchen ist heute dran? 0 = noch keins, N = alle
  function openUpTo() {
    const t = today();
    if (t.getFullYear() > K.j) return N;
    if (t.getFullYear() < K.j || t.getMonth() < 11) return 0;
    return Math.min(t.getDate(), N);
  }

  // ---------- Zustand ----------
  let S;
  function load() {
    try { S = JSON.parse(localStorage.getItem(STORE)); } catch (e) { S = null; }
    if (!S || !Array.isArray(S.slots) || S.slots.length !== SLOT_COUNT) {
      S = { solved: {}, wrong: {}, slots: new Array(SLOT_COUNT).fill(null), done: false };
    }
  }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) {} }

  // ---------- Antwort prüfen ----------
  const ARTIKEL = /^(der|die|das|ein|eine|einen|den|dem|des|ne|n|so|ein paar)\s+/i;
  function norm(s) {
    s = s.trim().toLowerCase().replace(ARTIKEL, "");
    s = s.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
    return s.replace(/[^a-z]/g, "");
  }
  function lev(a, b) {
    const m = a.length, n = b.length; if (Math.abs(m - n) > 1) return 2;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  function isCorrect(door, input) {
    const x = norm(input); if (!x) return false;
    return door.a.some((a) => a === x || (a.length >= 5 && lev(a, x) <= 1));
  }

  // ---------- Leiste ----------
  function placeTile(day) {
    const door = DOORS[day];
    if (door.w !== null && door.w !== undefined) { S.slots[START_IDX[door.w]] = day; return START_IDX[door.w]; }
    for (let i = 0; i < SLOT_COUNT; i++) if (S.slots[i] === null && !START_IDX.includes(i)) { S.slots[i] = day; return i; }
    return -1;
  }
  let selected = -1, lastNew = -1;
  function renderBar() {
    const bar = $("leiste"); bar.innerHTML = "";
    let p = 0;
    WORDS.forEach((w) => {
      const row = document.createElement("div"); row.className = "wort";
      for (let k = 0; k < w.length; k++, p++) {
        const i = p, day = S.slots[i], isStart = START_IDX.includes(i);
        const b = document.createElement("button");
        b.className = "slot" + (isStart ? " start" : "") + (day ? " voll" : "") + (i === selected ? " gewaehlt" : "") + (i === lastNew ? " neu" : "");
        b.textContent = day ? DOORS[day].b : "";
        b.setAttribute("aria-label", day ? "Buchstabe " + DOORS[day].b : (isStart ? "Wortanfang, noch leer" : "leeres Feld"));
        b.addEventListener("click", () => tapSlot(i));
        row.appendChild(b);
      }
      bar.appendChild(row);
    });
    lastNew = -1;
    const count = S.slots.filter(Boolean).length;
    $("leisteInfo").textContent = S.done ? "Gelöst! 🎉 (antippen für die Überraschung)"
      : count === 0 ? "Hier sammeln sich deine Buchstaben."
      : count < SLOT_COUNT ? `${count} von ${SLOT_COUNT} Buchstaben – antippen und tauschen, um zu sortieren.`
      : "Alle Buchstaben da! Sortiere sie zur Lösung.";
    document.querySelector(".leiste").classList.toggle("richtig", !!S.done);
  }
  function tapSlot(i) {
    if (S.done || START_IDX.includes(i)) { if (START_IDX.includes(i) && S.slots[i]) toast("Wortanfänge stehen fest 🕯️"); return; }
    if (selected === -1) { if (S.slots[i]) selected = i; }
    else if (selected === i) selected = -1;
    else { [S.slots[selected], S.slots[i]] = [S.slots[i], S.slots[selected]]; selected = -1; save(); checkSolution(); }
    renderBar();
  }
  // ---------- Sprachnachricht zum Schluss (verschlüsselt abgelegt) ----------
  const schlussAudio = new Audio(); schlussAudio.preload = "auto";
  let audioBereit = null;
  function ladeSchlussAudio() {
    if (!K.sa || audioBereit) return audioBereit;
    audioBereit = fetch(K.sa.f).then((r) => r.arrayBuffer()).then((buf) => {
      const b = new Uint8Array(buf);
      for (let i = 0; i < b.length; i++) b[i] ^= KEY.charCodeAt(i % KEY.length);
      schlussAudio.src = URL.createObjectURL(new Blob([b], { type: K.sa.t }));
      return true;
    }).catch(() => { audioBereit = null; return false; });
    return audioBereit;
  }
  function spieleSchlussAudio() {
    if (!K.sa || !schlussAudio.src) return;
    schlussAudio.currentTime = 0;
    const p = schlussAudio.play();
    if (p && p.catch) p.catch(() => { $("sAudio").textContent = "▶ Botschaft anhören"; });
  }
  if ($("sAudio")) $("sAudio").addEventListener("click", () => {
    $("sAudio").textContent = "🔊 Nochmal anhören";
    if (schlussAudio.src) spieleSchlussAudio(); else ladeSchlussAudio()?.then(spieleSchlussAudio);
  });
  schlussAudio.addEventListener("play", () => { $("sAudio").textContent = "🔊 Nochmal anhören"; });

  function checkSolution() {
    if (S.slots.some((x) => !x)) return;
    const guess = S.slots.map((d) => DOORS[d].b).join("");
    if (guess === WORDS.join("")) {
      S.done = true; save(); renderBar(); konfetti();
      spieleSchlussAudio(); // direkt im Tipp starten, sonst blockieren Handys den Ton
      setTimeout(showFinal, 700);
      return true;
    }
    return false;
  }
  function showFinal() {
    $("sLoesung").textContent = WORDS.join(" ");
    $("sText").textContent = K.m;
    $("sAudio").hidden = !K.sa;
    show("schluss");
  }

  // ---------- Raster ----------
  // Feste, „zufällige“ Anordnung der Türchen
  const ORDER = [17, 4, 22, 9, 13, 1, 20, 7, 24, 11, 15, 3, 25, 6, 18, 10, 21, 2, 14, 8, 23, 12, 5, 19, 16].filter((n) => n <= N);
  for (let n = 1; n <= N; n++) if (!ORDER.includes(n)) ORDER.push(n);

  function renderGrid() {
    const g = $("raster"); g.innerHTML = "";
    const upTo = openUpTo();
    ORDER.forEach((day) => {
      const d = DOORS[day], sol = S.solved[day];
      const b = document.createElement("button");
      const locked = day > upTo;
      const big = day === N;
      b.className = "tuer" + (big ? " gold" : "") + (locked ? " gesperrt" : "") + (sol ? " offen" : "") + (sol && d.w != null ? " wortanfang" : "")
        + (sol && sol.r ? " aufgeloest" : "") + (!sol && day === upTo ? " zu-heute" : "");
      if (big) b.innerHTML = sol
        ? `<span class="nr">${day}</span>${d.b}`
        : `${day}<span class="sym">${locked ? "🔒" : "★"}</span>`;
      else if (sol) b.innerHTML = `<span class="nr">${day}</span>${d.b}`;
      else b.innerHTML = `${day}<span class="sym">${locked ? "🔒" : d.w != null ? "🕯️" : ""}</span>`;
      b.dataset.tag = day;
      b.setAttribute("aria-label", `Türchen ${day}` + (locked ? ", noch verschlossen" : sol ? ", gelöst" : ""));
      b.addEventListener("click", () => tapDoor(day, b));
      g.appendChild(b);
    });
    const solvedCount = Object.keys(S.solved).length;
    $("status").textContent = upTo === 0 ? countdownText()
      : S.done ? "Frohe Weihnachten! 🎄"
      : `${solvedCount} von ${upTo} offenen Türchen gelöst`;
  }
  function countdownText() {
    const t = today(), start = new Date(K.j, 11, 1);
    const days = Math.ceil((start - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5);
    return days === 1 ? "Morgen geht's los! ✨" : `Noch ${days} Tage bis zum ersten Türchen ✨`;
  }

  // ---------- Türchen-Dialog ----------
  const RUHIG = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, RUHIG ? 0 : ms));
  let current = null, busy = false, player = null, wingTimer = null;

  // ---------- Glöckchen (synthetisch, ohne Audiodatei) ----------
  let audio = null;
  const tonAn = () => { try { return localStorage.getItem("advent-ton") !== "aus"; } catch (e) { return true; } };
  function glocke() {
    if (!tonAn()) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const out = audio.createGain(); out.gain.value = 0.14; out.connect(audio.destination);
      const ding = (f, t0) => {
        // Glockenklang: Grundton + unharmonische Obertöne, schnell an, lang aus
        [[1, 1], [2.76, .45], [5.4, .25], [8.93, .12]].forEach(([m, a]) => {
          const o = audio.createOscillator(), g = audio.createGain();
          o.type = "sine"; o.frequency.value = f * m;
          const t = audio.currentTime + t0, d = 1.6 / Math.sqrt(m);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(a, t + 0.005);
          g.gain.exponentialRampToValueAtTime(0.0001, t + d);
          o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.05);
        });
      };
      ding(1318.5, 0); ding(1760, 0.14); ding(2093, 0.28);
    } catch (e) {}
  }
  // Erfolgs-Klang: kurzes aufsteigendes Xylofon-Arpeggio (C–E–G–C)
  function erfolg() {
    if (!tonAn()) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const out = audio.createGain(); out.gain.value = 0.13; out.connect(audio.destination);
      [[1046.5, 0, .35], [1318.5, .09, .35], [1568, .18, .35], [2093, .27, .9]].forEach(([f, t0, d]) => {
        [[1, 1, "triangle"], [4, .18, "sine"]].forEach(([m, a, typ]) => {
          const o = audio.createOscillator(), g = audio.createGain();
          o.type = typ; o.frequency.value = f * m;
          const t = audio.currentTime + t0, dd = d / Math.sqrt(m);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(a, t + 0.006);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dd);
          o.connect(g); g.connect(out); o.start(t); o.stop(t + dd + 0.05);
        });
      });
    } catch (e) {}
  }
  function tonKnopf() { $("tonKnopf").textContent = tonAn() ? "🔔 Ton an" : "🔕 Ton aus"; }
  $("tonKnopf").addEventListener("click", () => {
    try { localStorage.setItem("advent-ton", tonAn() ? "aus" : "an"); } catch (e) {}
    tonKnopf(); if (tonAn()) glocke();
  });
  tonKnopf();

  async function tapDoor(day, el) {
    if (busy) return;
    if (day > openUpTo()) return openDoor(day);
    busy = true;
    glocke();
    el.classList.add("klappt-auf");
    await wait(520);
    openDoor(day);
    busy = false;
  }

  // YouTube-Player mit Ende-Erkennung (Fallback: einfaches iframe)
  let ytReady = null;
  function loadYT() {
    if (ytReady) return ytReady;
    ytReady = new Promise((resolve) => {
      if (window.YT && YT.Player) return resolve(true);
      window.onYouTubeIframeAPIReady = () => resolve(true);
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api"; s.onerror = () => resolve(false);
      document.head.appendChild(s);
      setTimeout(() => resolve(!!(window.YT && YT.Player)), 6000);
    });
    return ytReady;
  }
  function freshVideoSlot() {
    const old = $("dVideo"); const div = document.createElement("div"); div.id = "dVideo";
    old.replaceWith(div); return div;
  }
  async function startVideo(id) {
    const slot = freshVideoSlot();
    const ok = await loadYT();
    if (current === null || $("dVideo") !== slot) return; // Dialog schon wieder zu
    if (ok) {
      player = new YT.Player(slot, {
        host: "https://www.youtube.com", videoId: id,
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
        events: { onStateChange: (e) => { if (e.data === 0) wingsClose(true); } },
      });
    } else {
      const f = document.createElement("iframe");
      f.id = "dVideo"; f.title = "Video"; f.allowFullscreen = true;
      f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      f.referrerPolicy = "strict-origin-when-cross-origin";
      f.src = `https://www.youtube.com/embed/${encodeURIComponent(id)}?playsinline=1&rel=0&modestbranding=1`;
      slot.replaceWith(f);
    }
  }
  function stopVideo() {
    if (player) { try { player.destroy(); } catch (e) {} player = null; }
    freshVideoSlot();
  }
  function wingsOpen() { $("dNochmal").hidden = true; $("dVideoBox").classList.add("offen"); }
  function wingsClose(ended) { $("dVideoBox").classList.remove("offen"); $("dNochmal").hidden = !ended; }
  $("dNochmal").addEventListener("click", () => {
    wingsOpen();
    if (player && player.seekTo) { player.seekTo(0, true); player.playVideo(); }
  });

  async function closeDoor() {
    if (busy || current === null) return;
    busy = true;
    const day = current;
    clearTimeout(wingTimer);
    if ($("dVideoBox").classList.contains("offen")) { wingsClose(false); await wait(450); }
    hide("dialog");
    const el = document.querySelector(`.tuer[data-tag="${day}"]`);
    if (el && !RUHIG) { el.classList.add("klappt-zu"); setTimeout(() => el.classList.remove("klappt-zu"), 600); }
    busy = false;
  }

  const ytLink = (id) => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
  function openDoor(day) {
    const upTo = openUpTo();
    if (day > upTo) {
      toast(upTo === 0 ? `Geduld! Los geht's am 1. Dezember.` : `Türchen ${day} öffnet am ${day}. Dezember.`);
      return;
    }
    current = day;
    const d = DOORS[day];
    $("dTitel").textContent = `Türchen ${day}`;
    $("dSonntag").hidden = d.w == null;
    $("dFlNr").textContent = day;
    $("dLink").href = ytLink(d.v);
    wingsClose(false);
    startVideo(d.v);
    wingTimer = setTimeout(wingsOpen, RUHIG ? 0 : 550);
    $("dMeldung").textContent = ""; $("dMeldung").className = "meldung";
    $("dEingabe").value = "";
    fillDoor();
    show("dialog");
  }
  function fillDoor() {
    const day = current, d = DOORS[day], sol = S.solved[day];
    $("dFrage").hidden = !!sol; $("dGeloest").hidden = !sol;
    if (sol) {
      $("dBuchstabe").textContent = d.b;
      $("dGeloest").classList.toggle("start", d.w != null);
      $("dAntwort").innerHTML = (sol.r ? "Aufgelöst: " : "Richtig: ") + `<b>${escapeHtml(d.z)}</b>`;
      return;
    }
    const wrong = S.wrong[day] || 0;
    $("dTipp").hidden = !(wrong >= 3 && d.h);
    $("dTipp").textContent = "💡 Tipp: " + d.h;
  }
  function solve(revealed) {
    const day = current;
    S.solved[day] = { r: revealed ? 1 : 0 };
    lastNew = placeTile(day);
    save(); fillDoor(); renderGrid(); renderBar();
    if (!revealed) konfetti(day);
    // Erfolgs-Klang nur, wenn nicht gerade das ganze Rätsel gelöst wurde (dann spricht die Sprachnachricht)
    if (!checkSolution() && !revealed) erfolg();
  }
  $("dForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const day = current, d = DOORS[day], val = $("dEingabe").value;
    if (!val.trim()) return;
    if (isCorrect(d, val)) { $("dEingabe").blur(); solve(false); }
    else {
      S.wrong[day] = (S.wrong[day] || 0) + 1; save();
      const m = $("dMeldung"); m.className = "meldung falsch";
      m.textContent = ["Leider nicht – schau nochmal genau hin!", "Hmm, nein. Noch ein Versuch?", "Knapp daneben ist auch vorbei 😉"][(S.wrong[day] - 1) % 3];
      const f = $("dForm"); f.classList.remove("wackeln"); void f.offsetWidth; f.classList.add("wackeln");
      fillDoor();
    }
  });

  // ---------- Dialoge allgemein ----------
  function show(id) {
    $(id).hidden = false; document.body.style.overflow = "hidden";
    if (id === "hilfe" && K.wv) {
      $("hVideoBox").hidden = false; $("hLink").hidden = false; $("hLink").href = ytLink(K.wv);
      $("hVideo").src = `https://www.youtube.com/embed/${encodeURIComponent(K.wv)}?playsinline=1&rel=0&modestbranding=1`;
    }
  }
  function hide(id) {
    if (id === "schluss") { try { schlussAudio.pause(); } catch (e) {} }
    $(id).hidden = true; document.body.style.overflow = "";
    if (id === "dialog") { stopVideo(); current = null; renderGrid(); }
    if (id === "hilfe") $("hVideo").src = "about:blank";
  }
  $("dZu").addEventListener("click", closeDoor);
  document.querySelectorAll("[data-zu]").forEach((b) => b.addEventListener("click", () => hide(b.closest(".dialog").id)));
  document.querySelectorAll(".dialog").forEach((dlg) => dlg.addEventListener("click", (e) => { if (e.target === dlg) (dlg.id === "dialog" ? closeDoor() : hide(dlg.id)); }));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.querySelectorAll(".dialog:not([hidden])").forEach((d) => (d.id === "dialog" ? closeDoor() : hide(d.id))); });
  $("hilfeKnopf").addEventListener("click", () => show("hilfe"));

  let toastTimer;
  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.add("zeigen");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("zeigen"), 2600);
  }
  function escapeHtml(s) { return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  // ---------- Schnee ----------
  (function snow() {
    const c = $("schnee"), x = c.getContext("2d");
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let W, H, flakes;
    function size() {
      const r = devicePixelRatio || 1; W = innerWidth; H = innerHeight;
      c.width = W * r; c.height = H * r; x.setTransform(r, 0, 0, r, 0, 0);
      flakes = Array.from({ length: Math.round(W * H / 9000) }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 2 + .6, s: Math.random() * .5 + .25, d: Math.random() * 6.28 }));
    }
    size(); addEventListener("resize", size);
    (function tick() {
      x.clearRect(0, 0, W, H); x.fillStyle = "rgba(255,255,255,.75)";
      for (const f of flakes) {
        f.y += f.s; f.d += .01; f.x += Math.sin(f.d) * .3;
        if (f.y > H + 3) { f.y = -3; f.x = Math.random() * W; }
        x.beginPath(); x.arc(f.x, f.y, f.r, 0, 6.28); x.fill();
      }
      requestAnimationFrame(tick);
    })();
  })();

  // ---------- Konfetti ----------
  function konfetti() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const c = $("konfetti"), x = c.getContext("2d"), r = devicePixelRatio || 1;
    const W = innerWidth, H = innerHeight; c.width = W * r; c.height = H * r; x.setTransform(r, 0, 0, r, 0, 0);
    const cols = ["#e8c16a", "#d6434a", "#2f7d4f", "#ffffff", "#6aa0e8"];
    const ps = Array.from({ length: 140 }, () => ({ x: W / 2, y: H * .45, vx: (Math.random() - .5) * 12, vy: -Math.random() * 13 - 3, s: Math.random() * 6 + 4, a: Math.random() * 6, va: (Math.random() - .5) * .3, c: cols[(Math.random() * cols.length) | 0] }));
    let t = 0;
    (function tick() {
      x.clearRect(0, 0, W, H);
      for (const p of ps) {
        p.vy += .35; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va;
        x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore();
      }
      if (++t < 150) requestAnimationFrame(tick); else x.clearRect(0, 0, W, H);
    })();
  }

  // ---------- Installations-Hinweis (nur im Browser, nicht in der installierten App) ----------
  const STANDALONE = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const UA = navigator.userAgent;
  const IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const ANDROID = /Android/.test(UA);
  function installHinweis() {
    const standalone = STANDALONE;
    if (standalone) return;
    try { if (sessionStorage.getItem("install-weg")) return; } catch (e) {}
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const android = /Android/.test(ua);
    if (!ios && !android) return;
    const schritte = ios ? [
      "Diese Seite in <b>Safari</b> öffnen (nicht in WhatsApp).",
      "Auf das <b>Teilen-Symbol</b> tippen (Quadrat mit Pfeil ⬆︎). Falls nicht zu sehen: erst unten rechts auf <b>•••</b> tippen.",
      "<b>„Zum Home-Bildschirm“</b> wählen (evtl. etwas nach unten scrollen) und <b>„Hinzufügen“</b> tippen.",
      "Ab jetzt den Kalender immer über das neue <b>App-Symbol</b> öffnen."
    ] : [
      "Diese Seite in <b>Chrome</b> öffnen.",
      "Oben rechts auf <b>⋮</b> tippen.",
      "<b>„App installieren“</b> oder <b>„Zum Startbildschirm hinzufügen“</b> wählen und bestätigen.",
      "Ab jetzt den Kalender immer über das neue <b>App-Symbol</b> öffnen."
    ];
    $("installSchritte").innerHTML = schritte.map((t) => `<li>${t}</li>`).join("");
    $("install").hidden = false;
    $("installZu").addEventListener("click", () => { $("install").hidden = true; try { sessionStorage.setItem("install-weg", "1"); } catch (e) {} });
  }
  let installEvent = null;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; $("installKnopf").hidden = false; });
  $("installKnopf").addEventListener("click", async () => {
    if (!installEvent) return;
    installEvent.prompt(); await installEvent.userChoice.catch(() => {}); installEvent = null;
    $("installKnopf").hidden = true;
  });
  addEventListener("appinstalled", () => { $("install").hidden = true; });

  // ---------- Start ----------
  document.title = K.ti; $("titel").textContent = K.ti;
  load();
  if (preview) {
    const v = $("vorschauInfo"); v.hidden = false;
    v.innerHTML = `Vorschau-Modus · Datum ${today().toLocaleDateString("de-DE")} <button id="reset">Fortschritt löschen</button> <button id="schlussTest">Schluss testen</button>`;
    $("reset").addEventListener("click", () => { localStorage.removeItem(STORE); localStorage.removeItem(STORE + "-willkommen"); location.reload(); });
  }
  renderGrid(); renderBar();
  $("leisteInfo").addEventListener("click", () => { if (S.done) showFinal(); });
  // Sprachnachricht erst laden, wenn alle Türchen offen sind (spart Daten)
  if (K.sa && (preview || openUpTo() >= N)) ladeSchlussAudio();
  if (preview) $("schlussTest").addEventListener("click", () => {
    konfetti(); spieleSchlussAudio(); setTimeout(showFinal, 700);
  });
  setInterval(() => { if (K.sa && openUpTo() >= N) ladeSchlussAudio(); }, 60000);
  if (K.wv) { $("hTitel").textContent = "Willkommen! 🎄"; $("hilfeKnopf").textContent = "Willkommensvideo & Anleitung"; }
  installHinweis();
  // Begrüßung: in der installierten App (bzw. am Computer) einmal automatisch,
  // im Handy-Browser noch nicht – dort steht erst der Installations-Hinweis.
  // Im Vorschau-Modus immer, solange nicht weggeklickt (zurücksetzen mit „Fortschritt löschen“).
  const WK = STORE + "-willkommen";
  let gesehen = false; try { gesehen = !!localStorage.getItem(WK); } catch (e) {}
  if (!gesehen && (preview || STANDALONE || !(IOS || ANDROID))) {
    show("hilfe"); try { localStorage.setItem(WK, "1"); } catch (e) {}
  }
  // Um Mitternacht neues Türchen freischalten
  let lastUpTo = openUpTo();
  setInterval(() => { const u = openUpTo(); if (u !== lastUpTo) { lastUpTo = u; renderGrid(); } }, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) renderGrid(); });

  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");
})();
