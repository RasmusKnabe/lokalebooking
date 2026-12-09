"use strict";
/*
  Lokalebooking EK Firskovvej · klikbar prototype
  - Alt JavaScript ligger i én fil (én request, ingen frameworks).
  - Data gemmes kun i browseren (localStorage): ingen server, ingen cookies, ingen tracking.
  - Hver side vælger sin funktion via <body data-page="...">.
*/

/* ---------- Data (eksempeldata til prototypen) ---------- */

const ROOMS = [
  { id: "0.12", etage: "Stueetage", placering: "Stueetage, ved hovedindgangen", pladser: 4, stille: true, skaerm: false, trinfri: true, optaget: [[8, 10]] },
  { id: "1.05", etage: "1. sal", placering: "1. sal, gangen mod kantinen", pladser: 8, stille: false, skaerm: true, trinfri: true, optaget: [[14, 16]] },
  // 1.12 bliver altid "snuppet" af en anden ved bekræftelse: viser edge casen "Lokalet blev booket undervejs"
  { id: "1.12", etage: "1. sal", placering: "1. sal, opgang A", pladser: 6, stille: false, skaerm: true, trinfri: true, optaget: [], snuppes: true },
  { id: "2.08", etage: "2. sal", placering: "2. sal, opgang A", pladser: 4, stille: true, skaerm: false, trinfri: false, optaget: [[12, 14]] },
  { id: "2.14", etage: "2. sal", placering: "2. sal, opgang B, ved trappen", pladser: 6, stille: true, skaerm: false, trinfri: true, optaget: [[14, 16]] },
  { id: "2.16", etage: "2. sal", placering: "2. sal, opgang B", pladser: 6, stille: false, skaerm: true, trinfri: true, optaget: [[8, 10]] },
  { id: "3.02", etage: "3. sal", placering: "3. sal, for enden af gangen", pladser: 12, stille: false, skaerm: true, trinfri: true, optaget: [[10, 12]] },
  { id: "3.10", etage: "3. sal", placering: "3. sal, opgang A", pladser: 2, stille: true, skaerm: false, trinfri: false, optaget: [] },
];

const SLOTS = [[8, 10], [10, 12], [12, 14], [14, 16]];
const PERSONER = [2, 4, 6, 8, 12];

// Marks konflikter. Dobbeltbookinger forhindres i koden, så konflikterne handler om
// skemaændringer og lukkede lokaler. Mark ser rolle og behov, ikke navne.
const CONFLICTS = {
  1: {
    titel: "Skemaændring: undervisning skal bruge lokale 2.14",
    rum: "2.14", dag: 1, fra: 600, til: 720,
    aarsag: "Hold DAT2 er flyttet til lokale 2.14. Undervisning har forrang for gruppebookinger.",
    berort: "Studerende · 4 personer · stille lokale",
    besked: "Lokalet skal bruges til undervisning.",
    mia: true, // konflikten berører Mias booking (b5), så hun får beskeden i Mine bookinger
    alternativer: [
      { rum: "2.08", note: "Samme etage · 4 pladser · stille · kun trapper" },
      { rum: "0.12", note: "Stueetage · 4 pladser · stille · trinfri adgang" },
    ],
  },
  2: {
    titel: "Lokale 3.02 er lukket: projektoren repareres",
    rum: "3.02", dag: 2, fra: 780, til: 900,
    aarsag: "Lokalet er lukket hele dagen.",
    berort: "Underviser · 10 personer · skærm",
    besked: "Lokalet er lukket på grund af en reparation.",
    alternativer: [
      { rum: "1.05", note: "1. sal · 8 pladser · skærm · 2 pladser for lidt" },
    ],
  },
};

/* ---------- Hjælpere ---------- */

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const pad = (n) => String(n).padStart(2, "0");
const hm = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const isoDate = (d) => d.toLocaleDateString("sv-SE"); // giver ÅÅÅÅ-MM-DD i lokal tid
const today = () => isoDate(new Date());
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoDate(d); };
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const room = (id) => ROOMS.find((r) => r.id === id);
const validIso = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "") && !isNaN(new Date(d + "T00:00"));

const dateFmt = new Intl.DateTimeFormat("da-DK", { weekday: "long", day: "numeric", month: "long" });
const fmtDate = (iso) => (iso === today() ? "i dag, " : "") + dateFmt.format(new Date(iso + "T00:00"));
// \u2060 (ordsammenbinder) om tankestregen: et tidsrum som 10:00–12:00 knækker aldrig over to linjer
const span = (fra, til) => `${hm(fra)}\u2060–\u2060${hm(til)}`;
const fmtWhen = (b) => `${cap(fmtDate(b.dato))} · ${span(b.fra, b.til)}`;

// Placering og egenskaber på én linje uden at gentage etagen: "2. sal, opgang A · 4 pladser · stille · kun trapper"
function placeAndFeatures(r) {
  return [r.placering, `${r.pladser} pladser`, r.stille && "stille", r.skaerm && "skærm", r.trinfri ? "trinfri adgang" : "kun trapper"]
    .filter(Boolean).join(" · ");
}

function features(r) {
  return [r.etage, `${r.pladser} pladser`, r.stille && "stille", r.skaerm && "skærm", r.trinfri ? "trinfri adgang" : "kun trapper"]
    .filter(Boolean).join(" · ");
}

/* ---------- Lager (kun i browseren) ---------- */

const store = {
  get() {
    let list;
    try { list = JSON.parse(localStorage.getItem("lb-bookinger")); } catch { list = null; }
    if (!Array.isArray(list)) { list = seed(); this.set(list); }
    return list;
  },
  set(list) { localStorage.setItem("lb-bookinger", JSON.stringify(list)); },
  find(id) { return this.get().find((b) => b.id === id); },
  add(booking) {
    const list = this.get();
    booking.id = "b" + Date.now();
    list.push(booking);
    this.set(list);
    return booking.id;
  },
  update(id, changes) {
    const list = this.get();
    const b = list.find((x) => x.id === id);
    if (b) { Object.assign(b, changes); this.set(list); }
    return b;
  },
  settings() {
    try { return { paamindelser: true, ...JSON.parse(localStorage.getItem("lb-indstillinger") || "{}") }; }
    catch { return { paamindelser: true }; }
  },
  saveSettings(s) { localStorage.setItem("lb-indstillinger", JSON.stringify(s)); },
  // Løste konflikter (Marks side)
  resolved() {
    try { return JSON.parse(localStorage.getItem("lb-konflikter")) || {}; } catch { return {}; }
  },
  resolve(id) { localStorage.setItem("lb-konflikter", JSON.stringify({ ...this.resolved(), [id]: true })); },
};

// Eksempelbookinger. Den første starter om ca. 15 minutter, så påmindelsen (P3) kan vises.
function seed() {
  const start = Math.min(Math.ceil((nowMin() + 15) / 5) * 5, 21 * 60);
  return [
    { id: "b1", rum: "2.14", dato: today(), fra: start, til: start + 120, status: "aktiv" },
    // b5 er Mias booking i Marks konflikt 1 (skemaændring i lokale 2.14)
    { id: "b5", rum: "2.14", dato: addDays(1), fra: 600, til: 720, personer: 4, status: "aktiv" },
    { id: "b2", rum: "1.05", dato: addDays(2), fra: 780, til: 900, status: "aktiv" },
    { id: "b3", rum: "2.16", dato: addDays(-5), fra: 600, til: 720, status: "aktiv" },
    { id: "b4", rum: "0.12", dato: addDays(-12), fra: 840, til: 960, status: "frigivet" },
  ];
}

const isPast = (b) => b.dato < today() || (b.dato === today() && b.til <= nowMin());
const byTime = (a, b) => (a.dato + hm(a.fra)).localeCompare(b.dato + hm(b.fra));

// "?nulstil" i adressen starter demoen forfra
if (new URLSearchParams(location.search).has("nulstil")) {
  localStorage.removeItem("lb-bookinger");
  localStorage.removeItem("lb-indstillinger");
  localStorage.removeItem("lb-konflikter");
  localStorage.removeItem("lb-soegning");
  location.replace(location.pathname);
}

/* ---------- Søgning ---------- */

// Første ledige tidsrum, man kan booke: næste hele time, ellers i morgen kl. 8
function defaultSlot() {
  const next = Math.ceil(nowMin() / 60);
  if (next > 16) return { dato: addDays(1), fra: 8, til: 10 };
  const fra = Math.max(next, 8);
  return { dato: today(), fra, til: Math.min(fra + 2, 17) };
}

// Sidste søgning huskes kun i denne browser: antal personer og behov, ikke tid og sted
const lastSearch = {
  get() { try { return JSON.parse(localStorage.getItem("lb-soegning")) || {}; } catch { return {}; } },
  save(s) { localStorage.setItem("lb-soegning", JSON.stringify({ personer: s.personer, stille: s.stille, skaerm: s.skaerm, trinfri: s.trinfri })); },
  clear() { localStorage.removeItem("lb-soegning"); },
};

function readSearch(p) {
  const int = (k, def, min, max) => {
    const v = parseInt(p.get(k), 10);
    return Number.isInteger(v) && v >= min && v <= max ? v : def;
  };
  const personer = parseInt(p.get("personer"), 10);
  const d = defaultSlot();
  return {
    dato: validIso(p.get("dato")) ? p.get("dato") : d.dato,
    fra: int("fra", d.fra, 8, 16),
    til: int("til", d.til, 9, 17),
    personer: PERSONER.includes(personer) ? personer : 4,
    stille: p.has("stille"),
    skaerm: p.has("skaerm"),
    trinfri: p.has("trinfri"),
  };
}

function searchQuery(s) {
  const q = new URLSearchParams({ dato: s.dato, fra: s.fra, til: s.til, personer: s.personer });
  if (s.stille) q.set("stille", "1");
  if (s.skaerm) q.set("skaerm", "1");
  if (s.trinfri) q.set("trinfri", "1");
  return q.toString();
}

function validate(s) {
  const errors = [];
  if (s.dato < today()) errors.push({ field: "dato", msg: "Vælg en dato fra i dag og frem." });
  if (s.til <= s.fra) errors.push({ field: "til", msg: "Sluttidspunktet skal være efter starttidspunktet." });
  else if (s.dato === today() && s.til * 60 <= nowMin()) errors.push({ field: "fra", msg: "Tidsrummet er allerede passeret. Vælg et senere tidspunkt." });
  return errors;
}

function freeRooms(s) {
  const mine = store.get().filter((b) => b.status === "aktiv" && b.dato === s.dato);
  return ROOMS.filter((r) =>
    r.pladser >= s.personer &&
    (!s.stille || r.stille) && (!s.skaerm || r.skaerm) && (!s.trinfri || r.trinfri) &&
    !r.optaget.some(([a, b]) => a < s.til && s.fra < b) &&
    !mine.some((b) => b.rum === r.id && b.fra < s.til * 60 && s.fra * 60 < b.til));
}

const roomUrl = (r, s) => `lokale.html?rum=${r.id}&${searchQuery(s)}`;

/* ---------- Fælles: statusbeskeder og frigiv-dialog (P4) ---------- */

const statusRegion = $("#status-region");

function announce(html, moveFocus = false) {
  if (!statusRegion) return;
  statusRegion.innerHTML = `<div class="notice notice-success">${html}</div>`;
  if (moveFocus) {
    statusRegion.setAttribute("tabindex", "-1");
    statusRegion.focus();
  }
}

function focusHeading(el) {
  if (!el) return;
  el.setAttribute("tabindex", "-1");
  el.focus();
}

const releaseButton = (b, label = "Frigiv lokale") =>
  `<button class="btn btn-secondary" type="button" data-release="${esc(b.id)}">${label}<span class="visually-hidden"> ${esc(b.rum)}, ${esc(fmtDate(b.dato))} kl. ${hm(b.fra)}</span></button>`;

const releasedMessage = (rum) =>
  `<h2>Lokale ${esc(rum)} er frigivet</h2><p>Det kan nu bookes af andre.</p><p><a href="index.html">Find et nyt lokale</a></p>`;

const dialog = $("#release-dialog");
let trigger = null;
let afterRelease = null; // sættes af den enkelte side

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-release]");
  if (!button || !dialog) return;
  trigger = button;
  const b = button.dataset.release ? store.find(button.dataset.release) : null;
  dialog.dataset.booking = b ? b.id : "";
  dialog.dataset.room = b ? b.rum : button.dataset.room;
  $("#release-title", dialog).textContent = `Frigiv lokale ${dialog.dataset.room}?`;
  $("#release-time", dialog).textContent = b ? fmtWhen(b) : button.dataset.time;
  dialog.showModal();
});

dialog?.addEventListener("close", () => {
  if (dialog.returnValue === "release") {
    const b = dialog.dataset.booking ? store.update(dialog.dataset.booking, { status: "frigivet" }) : null;
    if (b && afterRelease) {
      afterRelease(b);
    } else {
      trigger?.setAttribute("disabled", "");
      announce(releasedMessage(dialog.dataset.room), true);
    }
  } else {
    trigger?.focus();
  }
  dialog.returnValue = "";
});

/* ---------- Fælles: ulæste beskeder i menuen ---------- */

function updateBadge() {
  const link = $('.site-nav a[href="mine-bookinger.html"]');
  if (!link) return;
  const n = store.get().filter((b) => b.besked && !b.set).length;
  const label = $(".nav-label", link) || link;
  label.innerHTML = n ? `Mine bookinger <span class="badge">${n}<span class="visually-hidden"> ${n === 1 ? "ny besked" : "nye beskeder"}</span></span>` : "Mine bookinger";
}

/* ---------- Side: Find et lokale (index.html) ---------- */

function initFind() {
  const p = new URLSearchParams(location.search);
  // Uden søgning i adressen: brug sidste søgnings antal personer og behov
  const s = p.has("dato") ? readSearch(p) : { ...readSearch(p), ...lastSearch.get() };
  const form = $("#search");
  const out = $("#results");
  const btn = $("button[type=submit]", form);
  const formError = $("#search-error");
  const count = $("#results-count");
  form.dato.min = today();
  form.dato.value = s.dato;
  form.fra.value = s.fra;
  form.til.value = s.til;
  form.personer.value = s.personer;
  form.stille.checked = s.stille;
  form.skaerm.checked = s.skaerm;
  form.trinfri.checked = s.trinfri;

  // Demo af edge casen "data midlertidigt utilgængelige": tilføj &fejl=data
  let dataError = p.get("fejl") === "data";
  let valid = true;

  // Brugertest: listen skal følge filtrene. Resultaterne tegnes ved hver ændring,
  // og knappen viser antallet. Returnerer den tekst, skærmlæsere skal høre.
  function render(s) {
    form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
    const when = `${fmtDate(s.dato)} kl. ${hm(s.fra * 60)}–${hm(s.til * 60)}`;

    const errors = validate(s);
    valid = !errors.length;
    formError.hidden = valid;
    if (!valid) {
      errors.forEach((e) => form[e.field].setAttribute("aria-invalid", "true"));
      formError.innerHTML = `<ul>${errors.map((e) => `<li>${e.msg}</li>`).join("")}</ul>`;
      out.innerHTML = "";
      btn.textContent = "Tjek din søgning";
      document.title = "Find et lokale · Lokalebooking";
      return `Tjek din søgning. ${errors.map((e) => e.msg).join(" ")}`;
    }

    if (dataError) {
      out.innerHTML = `<div class="notice notice-error">
        <h2>Vi kan ikke hente ledige lokaler lige nu</h2>
        <p>Det skyldes en fejl hos os, ikke noget du har gjort. Dine søgekriterier er gemt.</p>
        <p class="muted">Sidst opdateret: i dag kl. ${hm(Math.max(nowMin() - 7, 0))}</p>
        <p><a class="btn btn-secondary" href="index.html?${searchQuery(s)}">Prøv igen</a></p></div>`;
      btn.textContent = "Søg ledige lokaler";
      return "Vi kan ikke hente ledige lokaler lige nu.";
    }

    lastSearch.save(s);
    const rooms = freeRooms(s);
    if (!rooms.length) {
      const alternatives = SLOTS
        .filter(([a, b]) => (a !== s.fra || b !== s.til) && !(s.dato === today() && b * 60 <= nowMin()))
        .map(([a, b]) => ({ a, b, n: freeRooms({ ...s, fra: a, til: b }).length }))
        .filter((x) => x.n > 0);
      out.innerHTML = `<div class="notice notice-error">
        <h2>Ingen ledige lokaler ${esc(when)}</h2>
        ${alternatives.length
          ? `<p>Der er ledige lokaler på disse tidspunkter:</p><ul>${alternatives.map((x) =>
              `<li><a href="index.html?${searchQuery({ ...s, fra: x.a, til: x.b })}">Kl. ${span(x.a * 60, x.b * 60)}: ${x.n} ${x.n === 1 ? "lokale" : "lokaler"}</a></li>`).join("")}</ul>`
          : `<p>Prøv en anden dag, eller fjern nogle af dine behov.</p>`}
        <p><a href="#dato">Ret din søgning</a></p></div>`;
      btn.textContent = alternatives.length ? "Ingen ledige: se andre tider" : "Ingen ledige lokaler";
      document.title = "Ingen ledige lokaler · Lokalebooking";
      return `Ingen ledige lokaler ${when}.`;
    }

    const label = `${rooms.length} ${rooms.length === 1 ? "ledigt lokale" : "ledige lokaler"}`;
    document.title = `${label} · Lokalebooking`;
    out.innerHTML = `<h2>${label}</h2>
      <p class="muted">${esc(cap(when))}</p>
      <ul class="room-list">${rooms.map((r) => `
        <li class="room room-sign room-link">
          <h3><a href="${esc(roomUrl(r, s))}">Lokale <span class="room-no">${r.id}</span></a></h3>
          <div class="room-info">
            <p class="room-meta">${esc(features(r))}</p>
            <p class="status status-free"><span aria-hidden="true">✓</span> Ledig ${span(s.fra * 60, s.til * 60)}</p>
          </div>
        </li>`).join("")}
      </ul>`;
    btn.textContent = `Vis ${label}`;
    return `${label}.`;
  }

  // Brugertest: resultaterne lå under skærmkanten. Scroll, så overskriften står øverst.
  function showResults() {
    const target = valid ? $("h2", out) : formError;
    if (!target) return;
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
  }

  const current = () => readSearch(new FormData(form));
  let timer;
  function update() {
    dataError = false;
    const s = current();
    const msg = render(s);
    // Adressen følger søgningen, så "Tilbage" fra et lokale husker den
    history.replaceState(null, "", `index.html?${searchQuery(s)}`);
    count.textContent = msg;
  }
  // Kort forsinkelse: skærmlæsere skal ikke afbrydes ved hvert klik,
  // og i et rigtigt system sparer det kald til serveren
  const onChange = () => { clearTimeout(timer); timer = setTimeout(update, 400); };
  form.addEventListener("input", onChange);
  form.addEventListener("change", onChange);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    clearTimeout(timer);
    render(current());
    history.replaceState(null, "", `index.html?${searchQuery(current())}`);
    showResults();
  });

  // Resultaterne vises fra start. Kom man fra et link med en søgning, scrolles der til dem.
  render(s);
  const nav = performance.getEntriesByType("navigation")[0];
  if (p.has("dato") && nav?.type !== "back_forward") showResults();
}

/* ---------- Side: Lokale og bekræft booking (lokale.html) ---------- */

function initRoom() {
  const p = new URLSearchParams(location.search);
  const r = room(p.get("rum"));
  const s = readSearch(p);
  const main = $("#room");
  const back = `index.html?${searchQuery(s)}`;

  if (!r || validate(s).length) {
    main.innerHTML = `<h1>Lokalet blev ikke fundet</h1>
      <p>Linket er måske forældet. Søg igen for at se ledige lokaler.</p>
      <p><a class="btn btn-primary" href="index.html">Find et lokale</a></p>`;
    return;
  }

  const booking = { rum: r.id, dato: s.dato, fra: s.fra * 60, til: s.til * 60, personer: s.personer };
  document.title = `Lokale ${r.id} · Lokalebooking`;
  main.innerHTML = `
    <h1>Lokale ${r.id}</h1>
    <dl class="details">
      <dt>Placering</dt><dd>${esc(r.placering)}</dd>
      <dt>Pladser</dt><dd>${r.pladser}</dd>
      <dt>Lokalet</dt><dd>${[r.stille ? "Stille lokale" : "Alm. lokale", r.skaerm ? "skærm" : "ingen skærm"].join(" · ")}</dd>
      <dt>Adgang</dt><dd>${r.trinfri ? "Trinfri adgang (elevator)" : "Kun trapper"}</dd>
    </dl>
    <div class="notice">
      <h2>Din booking</h2>
      <p>${esc(fmtWhen(booking))}</p>
    </div>
    <p class="muted">Hvis I ikke skal bruge lokalet alligevel, kan du frigive det under Mine bookinger, så andre kan booke det.</p>
    <div id="room-error"></div>
    <div class="actions" id="room-actions">
      <button class="btn btn-primary" type="button" id="confirm">Bekræft booking</button>
      <a class="btn btn-secondary" href="${esc(back)}">Tilbage til ledige lokaler</a>
    </div>`;

  // Lokalet er ikke (længere) ledigt, fx hvis brugeren går tilbage efter at have booket
  if (!freeRooms(s).some((x) => x.id === r.id)) {
    const own = store.get().some((b) => b.status === "aktiv" && b.rum === r.id && b.dato === s.dato && b.fra < booking.til && booking.fra < b.til);
    $("#room-error").innerHTML = `<div class="notice notice-error"><h2>${own ? "Du har allerede booket lokalet" : "Lokalet er ikke ledigt"}</h2>
      <p>${own ? "Du finder bookingen under Mine bookinger." : "Vælg et andet lokale eller tidspunkt."}</p></div>`;
    $("#confirm").remove();
    return;
  }

  $("#confirm").addEventListener("click", () => {
    if (r.snuppes) {
      // Edge case: lokalet blev booket af en anden undervejs
      const alternatives = freeRooms(s).filter((x) => x.id !== r.id && !x.snuppes).slice(0, 3);
      $("#room-error").innerHTML = `<div class="notice notice-error" role="alert">
        <h2>Lokale ${r.id} blev netop booket af en anden</h2>
        <p>Din booking er ikke gennemført. Dine søgekriterier er gemt.</p>
        ${alternatives.length
          ? `<p>Disse lokaler er stadig ledige ${hm(booking.fra)}–${hm(booking.til)}:</p>
             <ul>${alternatives.map((x) => `<li><a href="${esc(roomUrl(x, s))}">Lokale ${x.id}</a> · ${esc(features(x))}</li>`).join("")}</ul>`
          : `<p><a href="${esc(back)}">Vælg et andet tidspunkt</a></p>`}
      </div>`;
      $("#confirm").remove();
      focusHeading($("#room-error h2"));
      return;
    }
    const id = store.add({ ...booking, status: "aktiv" });
    location.href = `bekraeftet.html?id=${encodeURIComponent(id)}`;
  });
}

/* ---------- Side: Booking bekræftet (bekraeftet.html, P1) ---------- */

function initConfirmed() {
  const b = store.find(new URLSearchParams(location.search).get("id"));
  const main = $("#confirmed");
  if (!b) {
    main.innerHTML = `<h1>Bookingen blev ikke fundet</h1>
      <p><a class="btn btn-primary" href="mine-bookinger.html">Se mine bookinger</a></p>`;
    return;
  }
  const r = room(b.rum);
  main.innerHTML = `
    <div class="notice notice-success">
      <h1>Lokalet er booket</h1>
      <p><strong>Lokale ${r.id} · ${esc(fmtWhen(b))}</strong><br>
      ${esc(r.placering)} · ${r.pladser} pladser${r.stille ? " · stille lokale" : ""}${r.trinfri ? " · trinfri adgang" : ""}</p>
      <p>Husk at slukke lyset og lukke vinduet, når I går.</p>
    </div>
    <p class="muted">Du kan altid finde bookingen under Mine bookinger.</p>
    <div class="actions">
      <a class="btn btn-primary" href="mine-bookinger.html">Se mine bookinger</a>
      ${b.status === "aktiv" ? releaseButton(b) : ""}
    </div>`;
  afterRelease = (released) => {
    $("[data-release]", main)?.remove();
    $("h1", main).textContent = "Bookingen er frigivet";
    announce(releasedMessage(released.rum), true);
  };
}

/* ---------- Side: Mine bookinger (mine-bookinger.html, P2 + P3) ---------- */

// Det, der er dårligere i det nye lokale end i det gamle, så Mia kan tage stilling med det samme
function worseThan(nytId, gammeltId, personer) {
  const n = room(nytId), o = room(gammeltId);
  if (!n || !o) return [];
  return [
    personer && n.pladser < personer && `kun ${n.pladser} pladser (du har booket til op til ${personer})`,
    o.stille && !n.stille && `ikke et stille lokale (${o.id} var stille)`,
    o.skaerm && !n.skaerm && `ingen skærm (${o.id} havde skærm)`,
    o.trinfri && !n.trinfri && `kun trapper (${o.id} havde trinfri adgang)`,
  ].filter(Boolean);
}

const unread = (b) => (b.besked && !b.set ? 1 : 0);

function initMine() {
  const render = () => {
    const all = store.get();
    // Kommende: aktive bookinger + aflyste bookinger, hvis beskeden endnu ikke er læst
    const upcoming = all.filter((b) => !isPast(b) && (b.status === "aktiv" || (b.status === "annulleret" && !b.set)))
      .sort((a, b) => unread(b) - unread(a) || byTime(a, b)); // ulæste beskeder øverst
    const past = all.filter((b) => !upcoming.includes(b) && (isPast(b) || b.status !== "aktiv") && b.dato >= addDays(-30)).sort(byTime).reverse();

    // P3: påmindelsen vises i selve bookingkortet, når bookingen starter inden for 30 minutter
    const remind = store.settings().paamindelser;
    const isSoon = (b) => remind && b.dato === today() && b.fra - nowMin() <= 30 && !b.svaret;
    const seenButton = (b, label = "OK") => `<button class="btn btn-secondary" type="button" data-seen="${esc(b.id)}">${label}</button>`;

    const card = (b) => {
      // Besked fra administrationen: bookingen kunne ikke flyttes
      if (b.status === "annulleret") {
        return `
          <li class="room room-changed">
            <p class="tag"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 7l9 7 9-7"/></svg> Ny besked fra administrationen</p>
            <h3>Lokale ${esc(b.rum)} kan ikke bruges</h3>
            <p class="room-meta">${esc(fmtWhen(b))}</p>
            <p><strong>Besked fra administrationen:</strong> ${esc(b.besked)} Vi fandt ikke et andet ledigt lokale, der passer.</p>
            <div class="actions">
              <a class="btn btn-primary" href="index.html?${searchQuery({ dato: b.dato, fra: Math.floor(b.fra / 60), til: Math.ceil(b.til / 60), personer: 4 })}">Find et nyt lokale</a>
              ${seenButton(b)}
            </div>
          </li>`;
      }
      // Besked fra administrationen: bookingen er flyttet
      if (b.besked && !b.set) {
        return `
          <li class="room room-changed">
            <p class="tag"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 7l9 7 9-7"/></svg> Ny besked fra administrationen</p>
            <h3>Din booking er flyttet til lokale ${esc(b.rum)}</h3>
            <p class="room-meta">${esc(fmtWhen(b))}</p>
            <p>${esc(placeAndFeatures(room(b.rum)))}</p>
            ${(() => {
              const w = worseThan(b.rum, b.flyttetFra, b.personer);
              return w.length ? `<p><strong>Bemærk:</strong> ${esc(w.join(", "))}.</p>` : "";
            })()}
            <p class="muted">Den var booket i lokale ${esc(b.flyttetFra)}. ${esc(b.besked)}</p>
            <div class="actions">
              ${seenButton(b, `Behold lokale ${esc(b.rum)}`)}
              <a class="btn btn-secondary" href="index.html?${searchQuery({ dato: b.dato, fra: Math.floor(b.fra / 60), til: Math.ceil(b.til / 60), personer: 4 })}">Find et andet lokale</a>
            </div>
          </li>`;
      }
      const soon = isSoon(b);
      const min = b.fra - nowMin();
      return `
          <li class="room room-sign${soon ? " room-soon" : ""}">
            <h3>Lokale <span class="room-no">${esc(b.rum)}</span></h3>
            <div class="room-info">
              <p class="room-meta">${esc(cap(fmtDate(b.dato)))}</p>
              <p class="room-time">${span(b.fra, b.til)}</p>
              <p class="room-meta">${esc(room(b.rum).placering)}</p>
              ${b.flyttetFra ? `<p class="room-meta">Flyttet fra lokale ${esc(b.flyttetFra)} af administrationen</p>` : ""}
            </div>
            ${soon ? `<p><strong>${min > 0 ? `Starter om ${min} min.` : "Er startet."} Skal du stadig bruge lokalet?</strong></p>` : ""}
            <div class="actions">
              ${soon ? `<button class="btn btn-primary" type="button" data-keep="${esc(b.id)}">Ja, jeg kommer</button>` : ""}
              ${releaseButton(b)}
            </div>
            ${soon ? `<p class="muted">Du kan slå påmindelser fra under <a href="indstillinger.html">Indstillinger</a>.</p>` : ""}
          </li>`;
    };

    $("#upcoming").innerHTML = upcoming.length
      ? `<ul class="room-list">${upcoming.map(card).join("")}</ul>`
      : `<p>Du har ingen kommende bookinger.</p><p><a class="btn btn-primary" href="index.html">Find et lokale</a></p>`;

    const label = { frigivet: "Frigivet", annulleret: "Aflyst af administrationen" };
    $("#past").innerHTML = past.length
      ? `<ul class="plain-list">${past.map((b) =>
          `<li>Lokale ${esc(b.rum)} · ${esc(fmtWhen(b))} · <span class="muted">${label[b.status] || "Afsluttet"}</span></li>`).join("")}</ul>`
      : `<p class="muted">Ingen tidligere bookinger.</p>`;

    updateBadge();
  };

  render();
  afterRelease = (b) => { render(); announce(releasedMessage(b.rum), true); };

  document.addEventListener("click", (event) => {
    const keep = event.target.closest("[data-keep]");
    const seen = event.target.closest("[data-seen]");
    if (keep) {
      const b = store.update(keep.dataset.keep, { svaret: true });
      render();
      announce(`<p>Tak. Lokale ${esc(b.rum)} er stadig booket til dig.</p>`, true);
    } else if (seen) {
      const b = store.update(seen.dataset.seen, { set: true });
      render();
      announce(b.status === "aktiv"
        ? `<p>Lokale ${esc(b.rum)} er booket til dig.</p>`
        : "<p>Beskeden er markeret som læst.</p>", true);
    }
  });
}

/* ---------- Side: Indstillinger (indstillinger.html) ---------- */

function initSettings() {
  const checkbox = $("#paamindelser");
  checkbox.checked = store.settings().paamindelser;
  checkbox.addEventListener("change", () => {
    store.saveSettings({ ...store.settings(), paamindelser: checkbox.checked });
    announce(`<p>Påmindelser er slået ${checkbox.checked ? "til" : "fra"}.</p>`);
  });
  $("#slet-historik").addEventListener("click", () => {
    store.set(store.get().filter((b) => b.status === "aktiv" && !isPast(b)));
    lastSearch.clear();
    announce("<p>Din historik og din seneste søgning er slettet. Dine kommende bookinger er bevaret.</p>", true);
  });
}

/* ---------- Side: Konflikt (admin/konflikt.html) ---------- */

// Når Mark flytter eller aflyser, ændres den berørte booking, og den berørte får en besked
function notifyAffected(c, nytRum) {
  if (!c.mia) return;
  const list = store.get();
  const dato = addDays(c.dag);
  let b = list.find((x) => x.rum === c.rum && x.dato === dato && x.fra === c.fra);
  if (b && b.status !== "aktiv") return; // allerede frigivet: ingen besked nødvendig
  if (!b) {
    b = { id: "b" + Date.now(), rum: c.rum, dato, fra: c.fra, til: c.til, personer: 4, status: "aktiv" };
    list.push(b);
  }
  Object.assign(b, nytRum ? { rum: nytRum, flyttetFra: c.rum } : { status: "annulleret" }, { besked: c.besked, set: false });
  store.set(list);
}

function initConflict() {
  const p = new URLSearchParams(location.search);
  const c = CONFLICTS[p.get("id")];
  const main = $("#conflict");
  if (!c) {
    main.innerHTML = `<h1>Konflikten blev ikke fundet</h1><p><a href="index.html">Til oversigten</a></p>`;
    return;
  }
  const when = fmtWhen({ dato: addDays(c.dag), fra: c.fra, til: c.til });
  document.title = `${c.titel} · Administration`;

  if (store.resolved()[p.get("id")]) {
    main.innerHTML = `<h1>${esc(c.titel)}</h1>
      <div class="notice notice-success"><h2>Konflikten er allerede løst</h2>
      <p><a href="index.html">Til oversigten</a></p></div>`;
    return;
  }

  const message = (rum) => `
    <p><strong>Din booking af lokale ${c.rum} er flyttet</strong></p>
    <p>${esc(when)}<br>${esc(c.besked)} Vi har flyttet din booking til lokale ${esc(rum)}.</p>
    <p class="muted">[Se booking] [Find et andet lokale]</p>`;

  main.innerHTML = `
    <p><a href="index.html">Til oversigten</a></p>
    <h1>${esc(c.titel)}</h1>
    <dl class="details">
      <dt>Hvornår</dt><dd>${esc(when)}</dd>
      <dt>Årsag</dt><dd>${esc(c.aarsag)}</dd>
      <dt>Berørt booking</dt><dd>${esc(c.berort)}</dd>
    </dl>
    <div id="conflict-result"></div>
    <form id="conflict-form">
      <fieldset>
        <legend>Vælg et andet lokale</legend>
        <div class="check-group">${c.alternativer.map((a, i) => `
          <label class="check">
            <input type="radio" name="rum" value="${esc(a.rum)}"${i === 0 ? " checked" : ""}>
            <span><strong>Lokale ${esc(a.rum)}</strong> · ${esc(a.note)}</span>
          </label>`).join("")}</div>
      </fieldset>
      <details>
        <summary>Se beskeden, der sendes til den berørte</summary>
        <div class="notice" id="message-preview">${message(c.alternativer[0].rum)}</div>
      </details>
      <div class="actions">
        <button class="btn btn-primary" type="submit">Gem ændring og informér</button>
        <button class="btn btn-secondary" type="button" id="no-solution">Ingen egnet løsning</button>
      </div>
    </form>`;

  const form = $("#conflict-form");
  const result = $("#conflict-result");
  const show = (html) => {
    result.innerHTML = html;
    focusHeading($("h2", result));
  };

  form.addEventListener("change", () => { $("#message-preview").innerHTML = message(form.rum.value); });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    // Demo af fejl ved gem: tilføj &fejl=gem
    if (p.get("fejl") === "gem") {
      show(`<div class="notice notice-error"><h2>Ændringen kunne ikke gemmes</h2>
        <p>Den oprindelige booking er bevaret, og ingen har fået besked. Prøv igen, eller vælg et andet lokale.</p></div>`);
      return;
    }
    const nytRum = form.rum.value;
    notifyAffected(c, nytRum);
    store.resolve(p.get("id"));
    form.remove();
    show(`<div class="notice notice-success"><h2>Konflikten er løst</h2>
      <p>Bookingen er flyttet til lokale ${esc(nytRum)}. Den berørte har fået besked.</p>
      <p><a class="btn btn-primary" href="index.html">Til oversigten</a></p></div>`);
  });

  $("#no-solution").addEventListener("click", () => {
    notifyAffected(c, null);
    form.remove();
    show(`<div class="notice"><h2>Konflikten er stadig åben</h2>
      <p>Den berørte har fået besked om, at lokale ${esc(c.rum)} ikke kan bruges, med et link til at finde et nyt lokale.
      Konflikten står fortsat på oversigten.</p>
      <p><a class="btn btn-primary" href="index.html">Til oversigten</a></p></div>`);
  });
}

/* ---------- Side: Marks oversigt (admin/index.html) ---------- */

function initAdmin() {
  const resolved = store.resolved();
  document.querySelectorAll("[data-conflict]").forEach((li) => {
    if (resolved[li.dataset.conflict]) li.remove();
  });
  const left = document.querySelectorAll("[data-conflict]").length;
  $("#conflict-count").textContent = left;
  if (!left) $("#conflict-list").outerHTML = "<p>Der er ingen konflikter lige nu.</p>";
}

/* ---------- Start ---------- */

({
  find: initFind,
  room: initRoom,
  confirmed: initConfirmed,
  mine: initMine,
  settings: initSettings,
  conflict: initConflict,
  admin: initAdmin,
})[document.body.dataset.page]?.();
updateBadge();
