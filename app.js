'use strict';

/* =========================================================
   Gymlogg – en enkel träningslogg som fungerar offline.
   All data sparas lokalt i IndexedDB (med localStorage som reserv).
   ========================================================= */

const APP_VERSION = '1.0.0';
const LS_KEY = 'gymlogg-workouts';
const LS_LAST_EXPORT = 'gymlogg-last-export';
const SS_COLORS = ['#5aa9ff', '#f5a524', '#c084fc', '#f472b6', '#2dd4bf', '#a3e635'];

/* ---------- Hjälpfunktioner ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Tolkar "22,5" eller "22.5" till 22.5. Tom/ogiltig text ger null. */
function parseWeight(v) {
  if (v == null) return null;
  const t = String(v).trim().replace(/\s/g, '').replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n < 10000 ? Math.round(n * 1000) / 1000 : null;
}

function parseReps(v) {
  if (v == null) return null;
  const t = String(v).replace(/\D/g, '');
  if (!t) return null;
  const n = parseInt(t, 10);
  return Number.isFinite(n) && n < 10000 ? n : null;
}

const fmtNum = (n) => (n == null ? '' : String(n).replace('.', ','));

function fmtDate(iso, opts) {
  const d = new Date(iso + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('sv-SE', opts || { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function fmtShortDate(iso) {
  const sameYear = iso.slice(0, 4) === String(new Date().getFullYear());
  return fmtDate(iso, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

function fmtSet(s) {
  let t = `${s.weight == null ? '–' : fmtNum(s.weight)} × ${s.reps == null ? '–' : s.reps}`;
  if (s.drop) t += ' D';
  if (s.failure) t += ' F';
  return t;
}

let toastTimer;
function toast(msg, ms = 2400) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/* ---------- Datamodell & validering ---------- */
function normalizeSet(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
    weight: parseWeight(raw.weight),
    reps: parseReps(raw.reps),
    drop: !!raw.drop,
    failure: !!raw.failure
  };
}

function normalizeExercise(raw) {
  if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
    name: raw.name.trim().slice(0, 80),
    linkPrev: !!raw.linkPrev,
    sets: Array.isArray(raw.sets) ? raw.sets.map(normalizeSet).filter(Boolean) : []
  };
}

function normalizeWorkout(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date)) return null;
  const exercises = Array.isArray(raw.exercises) ? raw.exercises.map(normalizeExercise).filter(Boolean) : [];
  if (exercises[0]) exercises[0].linkPrev = false;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
    date: raw.date,
    createdAt: Number(raw.createdAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Date.now(),
    exercises
  };
}

/* ---------- Lagring ---------- */
const Store = {
  db: null,
  useLS: false,

  async init() {
    try {
      if (!('indexedDB' in window)) throw new Error('IndexedDB saknas');
      this.db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('gymlogg', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('workouts', { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('IndexedDB blockerad'));
      });
    } catch (e) {
      console.warn('IndexedDB kunde inte öppnas, använder localStorage.', e);
      this.useLS = true;
    }
  },

  tx(mode, fn) {
    return new Promise((resolve, reject) => {
      const t = this.db.transaction('workouts', mode);
      const req = fn(t.objectStore('workouts'));
      t.oncomplete = () => resolve(req ? req.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  },

  lsWrite(list) {
    localStorage.setItem(LS_KEY, JSON.stringify(list));
    return Promise.resolve();
  },

  async all() {
    if (this.useLS) return JSON.parse(localStorage.getItem(LS_KEY) || '[]');
    return this.tx('readonly', (st) => st.getAll());
  },
  put(w) {
    if (this.useLS) return this.lsWrite(state.workouts);
    return this.tx('readwrite', (st) => st.put(w));
  },
  del(id) {
    if (this.useLS) return this.lsWrite(state.workouts);
    return this.tx('readwrite', (st) => st.delete(id));
  },
  replaceAll(list) {
    if (this.useLS) return this.lsWrite(list);
    return this.tx('readwrite', (st) => { st.clear(); list.forEach((w) => st.put(w)); });
  }
};

/* ---------- Tillstånd ---------- */
const state = {
  workouts: [],
  route: { name: 'home' },
  menuOpen: null,   // id för övning vars meny är öppen
  query: '',        // text i "lägg till övning"
  armed: null       // id för set som väntar på andra trycket för radering
};

const getWorkout = (id) => state.workouts.find((w) => w.id === id);
const currentWorkout = () => (state.route.name === 'workout' ? getWorkout(state.route.id) : null);
const sortedWorkouts = () => [...state.workouts].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
const countSets = (w) => w.exercises.reduce((n, e) => n + e.sets.length, 0);

/* Sparande: textfält sparas med kort fördröjning, allt annat direkt. */
const pending = new Map();

function persist(w) {
  if (!state.workouts.includes(w)) return;
  Store.put(w).catch((e) => { console.error(e); toast('Kunde inte spara!'); });
}
function saveSoon(w) {
  w.updatedAt = Date.now();
  const p = pending.get(w.id);
  if (p) clearTimeout(p.t);
  pending.set(w.id, { w, t: setTimeout(() => { pending.delete(w.id); persist(w); }, 400) });
}
function saveNow(w) {
  w.updatedAt = Date.now();
  const p = pending.get(w.id);
  if (p) { clearTimeout(p.t); pending.delete(w.id); }
  persist(w);
}
function flushSaves() {
  for (const p of pending.values()) { clearTimeout(p.t); persist(p.w); }
  pending.clear();
}

function removeWorkout(id) {
  const p = pending.get(id);
  if (p) { clearTimeout(p.t); pending.delete(id); }
  state.workouts = state.workouts.filter((w) => w.id !== id);
  Store.del(id).catch((e) => { console.error(e); toast('Kunde inte ta bort passet'); });
}

/* ---------- Övningsstatistik ---------- */

/** Alla övningsnamn som använts, senast använda först. */
function knownExercises() {
  const map = new Map();
  for (const w of sortedWorkouts()) {
    for (const e of w.exercises) {
      const k = e.name.toLowerCase();
      if (!map.has(k)) map.set(k, { name: e.name, count: 0 });
      map.get(k).count++;
    }
  }
  return [...map.values()];
}

const isFilled = (s) => s.weight != null || s.reps != null;

/** Senaste tillfälle (före passet `cur`) då övningen kördes med minst ett set. */
function lastPerformance(name, cur) {
  const k = name.toLowerCase();
  for (const w of sortedWorkouts()) {
    if (w.id === cur.id) continue;
    if (w.date > cur.date || (w.date === cur.date && w.createdAt > cur.createdAt)) continue;
    const e = w.exercises.find((x) => x.name.toLowerCase() === k && x.sets.some(isFilled));
    if (e) return { date: w.date, sets: e.sets.filter(isFilled) };
  }
  return null;
}

/** Delar upp övningarna i grupper; övningar med linkPrev hör ihop med den ovanför (superset). */
function groupExercises(list) {
  const groups = [];
  list.forEach((e, i) => {
    if (i > 0 && e.linkPrev) groups[groups.length - 1].push({ e, i });
    else groups.push([{ e, i }]);
  });
  return groups;
}

/* ---------- Routing ---------- */
function parseRoute() {
  const [a, b] = location.hash.replace(/^#\/?/, '').split('/');
  if (a === 'pass' && b && getWorkout(b)) return { name: 'workout', id: b };
  if (a === 'backup') return { name: 'backup' };
  return { name: 'home' };
}

function navigate(hash) {
  if (location.hash === hash) onRoute();
  else location.hash = hash;
}

function onRoute() {
  flushSaves();
  const prev = state.route;
  const next = parseRoute();
  // Ett pass utan övningar behöver inte sparas när man lämnar det.
  if (prev.name === 'workout' && prev.id !== next.id) {
    const w = getWorkout(prev.id);
    if (w && w.exercises.length === 0) removeWorkout(w.id);
  }
  state.route = parseRoute();
  state.menuOpen = null;
  state.query = '';
  state.armed = null;
  document.body.classList.remove('kbd');
  render();
  window.scrollTo(0, 0);
}

/* ---------- Rendering ---------- */
function setTopbar(left, title, right) {
  $('#topbar').innerHTML = `
    <div class="tb-left">${left}</div>
    <div class="tb-title">${esc(title)}</div>
    <div class="tb-right">${right}</div>`;
}

function render() {
  const r = state.route;
  if (r.name === 'workout') renderWorkout(getWorkout(r.id));
  else if (r.name === 'backup') renderBackup();
  else renderHome();
}

function renderHome() {
  setTopbar('', 'Gymlogg', '<button class="tb-btn" data-act="go-backup">Backup</button>');
  const list = sortedWorkouts();
  const lastExport = localStorage.getItem(LS_LAST_EXPORT);
  const daysSince = lastExport ? (Date.now() - new Date(lastExport + 'T12:00:00')) / 864e5 : Infinity;
  const reminder = list.length >= 3 && daysSince > 14
    ? `<button class="hint" data-act="go-backup">💾 Det var ${lastExport ? 'länge sedan' : 'aldrig'} du tog backup. Tryck här för att exportera.</button>`
    : '';

  $('#app').innerHTML = `
    <button class="btn btn-primary btn-xl" data-act="new-workout">＋ Starta nytt pass</button>
    ${reminder}
    <h2 class="section-title">Historik</h2>
    ${list.length
      ? `<ul class="history">${list.map(historyItem).join('')}</ul>`
      : '<p class="empty">Inga pass ännu. Tryck på ”Starta nytt pass” för att börja logga.</p>'}`;
}

function historyItem(w) {
  const names = w.exercises.map((e) => e.name).join(' · ');
  return `<li>
    <button class="hist-item" data-act="open-workout" data-id="${esc(w.id)}">
      <span class="hist-date">${esc(cap(fmtDate(w.date)))}</span>
      <span class="hist-meta">${w.exercises.length} övn · ${countSets(w)} set</span>
      <span class="hist-names">${esc(names) || 'Tomt pass'}</span>
    </button></li>`;
}

function renderWorkout(w) {
  setTopbar('<button class="tb-btn" data-act="go-home">‹ Alla pass</button>', 'Pass', '');
  const groups = groupExercises(w.exercises);
  let letter = 0;
  let html = '';
  groups.forEach((g, gi) => {
    if (gi > 0) html += linkButton(g[0].e, false);
    if (g.length > 1) {
      const L = String.fromCharCode(65 + (letter % 26));
      const color = SS_COLORS[letter % SS_COLORS.length];
      letter++;
      html += `<div class="ss-group" style="--ss:${color}">
        <div class="ss-label">Superset ${L}</div>
        ${g.map(({ e, i }, k) => (k > 0 ? linkButton(e, true) : '') + exerciseCard(w, e, i, `${L}${k + 1}`)).join('')}
      </div>`;
    } else {
      html += exerciseCard(w, g[0].e, g[0].i, null);
    }
  });

  $('#app').innerHTML = `
    <label class="date-row"><span>Datum</span>
      <input type="date" class="in-date" data-field="date" value="${esc(w.date)}" required></label>
    <div class="exercises">${html || '<p class="empty">Lägg till din första övning nedan.</p>'}</div>
    <section class="add-ex" id="addEx">
      <h2 class="section-title">Lägg till övning</h2>
      <div class="add-row">
        <input id="exInput" type="text" data-field="query" placeholder="Sök eller skriv ny övning"
          autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="sentences"
          enterkeyhint="done" maxlength="80" value="${esc(state.query)}">
        <button class="btn btn-primary" data-act="add-ex">Lägg till</button>
      </div>
      <div class="suggest" id="suggest">${suggestionsHtml(w)}</div>
    </section>
    <button class="btn btn-danger-outline" data-act="delete-workout">Ta bort passet</button>
    <div class="bottom-spacer"></div>
    <nav class="bottombar">
      <button class="btn" data-act="focus-add">＋ Övning</button>
      <button class="btn btn-primary" data-act="go-home">Klar</button>
    </nav>`;
}

function linkButton(e, linked) {
  return `<button class="link-btn${linked ? ' linked' : ''}" data-act="toggle-ss" data-ex="${esc(e.id)}">
    ${linked ? '⛓ Superset · tryck för att koppla isär' : '⛓ Kör som superset med övningen ovanför'}</button>`;
}

function exerciseCard(w, e, i, tag) {
  const last = lastPerformance(e.name, w);
  const lastHtml = last
    ? `<div class="last"><span class="last-label">Senast ${esc(fmtShortDate(last.date))}:</span> ${last.sets.map((s) => esc(fmtSet(s))).join(' · ')}</div>`
    : '<div class="last">Första gången – ingen tidigare logg.</div>';
  const menu = state.menuOpen === e.id ? `
    <div class="ex-menu">
      <label class="field"><span>Namn</span>
        <input type="text" class="in-name" data-field="name" value="${esc(e.name)}" maxlength="80"
          autocomplete="off" enterkeyhint="done"></label>
      <div class="menu-row">
        <button class="btn" data-act="move-up" ${i === 0 ? 'disabled' : ''}>↑ Flytta upp</button>
        <button class="btn" data-act="move-down" ${i === w.exercises.length - 1 ? 'disabled' : ''}>↓ Flytta ned</button>
      </div>
      <button class="btn btn-danger-outline" data-act="del-ex">Ta bort övningen</button>
    </div>` : '';

  const prevSets = last ? last.sets : [];
  return `<section class="ex" data-ex="${esc(e.id)}">
    <div class="ex-head">
      <h3 class="ex-name">${tag ? `<span class="ss-tag">${tag}</span>` : ''}${esc(e.name)}</h3>
      <button class="icon-btn" data-act="toggle-menu" aria-label="Fler val för ${esc(e.name)}" aria-expanded="${state.menuOpen === e.id}">⋯</button>
    </div>
    ${menu}
    ${lastHtml}
    ${e.sets.length ? `<div class="sets">
      <div class="set-row set-head" aria-hidden="true"><span>Set</span><span>kg</span><span>Reps</span><span>Drop</span><span>Fail</span><span></span></div>
      ${e.sets.map((s, j) => setRow(s, j, prevSets[j])).join('')}
    </div>` : ''}
    <div class="ex-actions">
      <button class="btn" data-act="add-set">＋ Set</button>
      <button class="btn btn-primary" data-act="copy-set" ${e.sets.length ? '' : 'disabled'}>Kopiera förra setet</button>
    </div>
  </section>`;
}

function setRow(s, j, prev) {
  const n = j + 1;
  const armed = state.armed === s.id;
  return `<div class="set-row" data-set="${esc(s.id)}">
    <span class="set-no">${n}</span>
    <input class="in-w" data-field="weight" type="text" inputmode="decimal" autocomplete="off"
      placeholder="${prev && prev.weight != null ? esc(fmtNum(prev.weight)) : 'kg'}" value="${esc(fmtNum(s.weight))}" aria-label="Vikt i kg, set ${n}">
    <input class="in-r" data-field="reps" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off"
      placeholder="${prev && prev.reps != null ? prev.reps : 'reps'}" value="${s.reps ?? ''}" aria-label="Reps, set ${n}">
    <button class="tog${s.drop ? ' on' : ''}" data-act="tog-drop" aria-pressed="${s.drop}" aria-label="Drop-set">D</button>
    <button class="tog tog-f${s.failure ? ' on' : ''}" data-act="tog-fail" aria-pressed="${s.failure}" aria-label="Till failure">F</button>
    <button class="del-btn${armed ? ' armed' : ''}" data-act="del-set" aria-label="Ta bort set ${n}">${armed ? 'Ta<br>bort' : '✕'}</button>
  </div>`;
}

function suggestionsHtml(w) {
  const inPass = new Set(w.exercises.map((e) => e.name.toLowerCase()));
  const q = state.query.trim().toLowerCase();
  let list = knownExercises().filter((x) => !inPass.has(x.name.toLowerCase()));
  if (q) {
    list = list.filter((x) => x.name.toLowerCase().includes(q));
    list.sort((a, b) => (b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)));
  }
  list = list.slice(0, q ? 12 : 10);
  if (!list.length) {
    return q ? '<p class="muted small">Ny övning – tryck ”Lägg till”.</p>'
      : (knownExercises().length ? '' : '<p class="muted small">Övningar du lägger till dyker upp här som snabbval nästa gång.</p>');
  }
  return list.map((x) => `<button class="chip" data-act="add-ex-name" data-name="${esc(x.name)}">${esc(x.name)}</button>`).join('');
}

function renderBackup() {
  setTopbar('<button class="tb-btn" data-act="go-home">‹ Tillbaka</button>', 'Backup', '');
  const sets = state.workouts.reduce((n, w) => n + countSets(w), 0);
  const le = localStorage.getItem(LS_LAST_EXPORT);
  $('#app').innerHTML = `
    <div class="card">
      <p>All data sparas bara i den här telefonen. Exportera regelbundet och spara filen i t.ex. <b>Filer → iCloud Drive</b>.</p>
      <p class="muted">${state.workouts.length} pass · ${sets} set sparade.<br>Senaste export: ${le ? esc(fmtDate(le)) : 'aldrig'}</p>
    </div>
    <button class="btn btn-primary btn-xl" data-act="export">Exportera data (JSON)</button>
    <button class="btn btn-xl" data-act="import">Importera från fil</button>
    <p class="muted small">Importen ersätter all data som finns i appen nu. Du får en fråga innan något skrivs över.</p>
    <p class="muted small center">Gymlogg ${APP_VERSION}${Store.useLS ? ' · lagring: localStorage' : ''}</p>`;
}

/* ---------- Åtgärder ---------- */
function newWorkout() {
  const now = Date.now();
  const w = { id: uid(), date: todayISO(), createdAt: now, updatedAt: now, exercises: [] };
  state.workouts.push(w);
  persist(w);
  navigate('#/pass/' + w.id);
}

function addExercise(w, rawName) {
  const name = String(rawName || '').trim().slice(0, 80);
  if (!name) { $('#exInput')?.focus(); return; }
  // Använd samma stavning som tidigare om övningen finns sedan förut.
  const known = knownExercises().find((x) => x.name.toLowerCase() === name.toLowerCase());
  const e = { id: uid(), name: known ? known.name : name, linkPrev: false, sets: [] };
  w.exercises.push(e);
  state.query = '';
  saveNow(w);
  document.activeElement?.blur();
  render();
  const card = document.querySelector(`[data-ex="${CSS.escape(e.id)}"].ex`);
  card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function addSet(w, e, copy) {
  const src = copy ? e.sets[e.sets.length - 1] : null;
  const s = { id: uid(), weight: src ? src.weight : null, reps: src ? src.reps : null, drop: false, failure: false };
  e.sets.push(s);
  saveNow(w);
  render();
  const row = document.querySelector(`[data-set="${CSS.escape(s.id)}"]`);
  if (!copy) row?.querySelector('.in-w')?.focus();
  else row?.scrollIntoView({ block: 'nearest' });
  if (copy) toast(`Set ${e.sets.length}: ${fmtSet(s)}`, 1400);
}

function disarm() {
  if (!state.armed) return;
  state.armed = null;
  document.querySelectorAll('.del-btn.armed').forEach((b) => { b.classList.remove('armed'); b.innerHTML = '✕'; });
}

/* ---------- Backup ---------- */
function backupFileName() {
  return `gymlogg-backup-${todayISO()}.json`;
}

function exportData() {
  flushSaves();
  const data = { app: 'gymlogg', version: 1, exportedAt: new Date().toISOString(), workouts: sortedWorkouts() };
  const json = JSON.stringify(data, null, 2);
  const name = backupFileName();
  const markDone = () => { localStorage.setItem(LS_LAST_EXPORT, todayISO()); if (state.route.name === 'backup') renderBackup(); };

  const download = () => {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    markDone();
    toast('Backupfilen laddas ned');
  };

  let file = null;
  try { file = new File([json], name, { type: 'application/json' }); } catch (e) { file = null; }
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: 'Gymlogg-backup' })
      .then(() => { markDone(); toast('Backup exporterad'); })
      .catch((err) => { if (err && err.name === 'AbortError') return; download(); });
  } else {
    download();
  }
}

async function importFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch (e) {
    toast('Filen kunde inte läsas. Är det en JSON-fil?');
    return;
  }
  const arr = Array.isArray(data) ? data : data && data.workouts;
  if (!Array.isArray(arr)) { toast('Filen är ingen giltig Gymlogg-backup'); return; }
  const ids = new Set();
  const list = arr.map(normalizeWorkout).filter(Boolean).map((w) => {
    if (ids.has(w.id)) w.id = uid();
    ids.add(w.id);
    return w;
  });
  if (!list.length) { toast('Inga pass hittades i filen'); return; }

  if (state.workouts.length && !confirm(
    `Importen ersätter all nuvarande data (${state.workouts.length} pass) med ${list.length} pass från filen.\n\nVill du fortsätta?`)) return;

  flushSaves();
  try {
    await Store.replaceAll(list);
  } catch (e) {
    console.error(e);
    toast('Importen misslyckades');
    return;
  }
  state.workouts = list;
  toast(`Importerade ${list.length} pass`);
  render();
}

/* ---------- Händelser ---------- */
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) { disarm(); return; }
  const act = el.dataset.act;
  if (act !== 'del-set') disarm();

  const w = currentWorkout();
  const exEl = el.closest('[data-ex]');
  const e = w && exEl ? w.exercises.find((x) => x.id === exEl.dataset.ex) : null;
  const setEl = el.closest('[data-set]');
  const s = e && setEl ? e.sets.find((x) => x.id === setEl.dataset.set) : null;

  switch (act) {
    case 'go-home': navigate('#/'); break;
    case 'go-backup': navigate('#/backup'); break;
    case 'new-workout': newWorkout(); break;
    case 'open-workout': navigate('#/pass/' + el.dataset.id); break;

    case 'focus-add': {
      const input = $('#exInput');
      $('#addEx').scrollIntoView({ behavior: 'smooth', block: 'start' });
      input?.focus({ preventScroll: true });
      break;
    }
    case 'add-ex': addExercise(w, $('#exInput').value); break;
    case 'add-ex-name': addExercise(w, el.dataset.name); break;

    case 'delete-workout':
      if (w && confirm(`Ta bort passet från ${fmtDate(w.date)}?\n\nDet går inte att ångra.`)) {
        removeWorkout(w.id);
        toast('Passet togs bort');
        navigate('#/');
      }
      break;

    case 'toggle-menu':
      if (!e) break;
      state.menuOpen = state.menuOpen === e.id ? null : e.id;
      render();
      break;

    case 'toggle-ss':
      if (!e) break;
      e.linkPrev = !e.linkPrev;
      saveNow(w);
      render();
      break;

    case 'move-up':
    case 'move-down': {
      if (!e) break;
      const i = w.exercises.indexOf(e);
      const j = act === 'move-up' ? i - 1 : i + 1;
      if (j < 0 || j >= w.exercises.length) break;
      [w.exercises[i], w.exercises[j]] = [w.exercises[j], w.exercises[i]];
      w.exercises[0].linkPrev = false;
      saveNow(w);
      render();
      document.querySelector(`.ex[data-ex="${CSS.escape(e.id)}"]`)?.scrollIntoView({ block: 'center' });
      break;
    }

    case 'del-ex':
      if (e && confirm(`Ta bort övningen ”${e.name}” och dess ${e.sets.length} set?`)) {
        w.exercises = w.exercises.filter((x) => x !== e);
        if (w.exercises[0]) w.exercises[0].linkPrev = false;
        state.menuOpen = null;
        saveNow(w);
        render();
      }
      break;

    case 'add-set': if (e) addSet(w, e, false); break;
    case 'copy-set': if (e && e.sets.length) addSet(w, e, true); break;

    case 'tog-drop':
    case 'tog-fail': {
      if (!s) break;
      const key = act === 'tog-drop' ? 'drop' : 'failure';
      s[key] = !s[key];
      el.classList.toggle('on', s[key]);
      el.setAttribute('aria-pressed', String(s[key]));
      saveNow(w);
      break;
    }

    case 'del-set':
      if (!s) break;
      if (state.armed === s.id) {
        e.sets = e.sets.filter((x) => x !== s);
        state.armed = null;
        saveNow(w);
        render();
      } else {
        disarm();
        state.armed = s.id;
        el.classList.add('armed');
        el.innerHTML = 'Ta<br>bort';
        toast('Tryck igen för att ta bort setet', 1800);
      }
      break;

    case 'export': exportData(); break;
    case 'import': $('#importFile').click(); break;
  }
});

function fieldContext(t) {
  const w = currentWorkout();
  const exEl = t.closest('[data-ex]');
  const e = w && exEl ? w.exercises.find((x) => x.id === exEl.dataset.ex) : null;
  const setEl = t.closest('[data-set]');
  const s = e && setEl ? e.sets.find((x) => x.id === setEl.dataset.set) : null;
  return { w, e, s };
}

document.addEventListener('input', (ev) => {
  const t = ev.target;
  const f = t.dataset && t.dataset.field;
  if (!f) return;
  const { w, e, s } = fieldContext(t);
  if (f === 'query') {
    state.query = t.value;
    if (w) $('#suggest').innerHTML = suggestionsHtml(w);
  } else if (f === 'weight' && s) {
    s.weight = parseWeight(t.value);
    saveSoon(w);
  } else if (f === 'reps' && s) {
    s.reps = parseReps(t.value);
    saveSoon(w);
  } else if (f === 'name' && e && t.value.trim()) {
    e.name = t.value.trim().slice(0, 80);
    saveSoon(w);
  }
});

document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.id === 'importFile') {
    const file = t.files && t.files[0];
    t.value = '';
    if (file) importFile(file);
    return;
  }
  const f = t.dataset && t.dataset.field;
  if (!f) return;
  const { w, e } = fieldContext(t);
  if (!w) return;
  if (f === 'date') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(t.value)) {
      w.date = t.value;
      saveNow(w);
      render();
    } else {
      t.value = w.date;
    }
  } else if (f === 'name' && e) {
    if (!t.value.trim()) t.value = e.name;
    saveNow(w);
    render();
  } else if (f === 'weight' || f === 'reps') {
    saveNow(w);
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter') return;
  const t = ev.target;
  const f = t.dataset && t.dataset.field;
  if (f === 'query') {
    ev.preventDefault();
    addExercise(currentWorkout(), t.value);
  } else if (f === 'name' || f === 'weight' || f === 'reps') {
    ev.preventDefault();
    t.blur();
  }
});

// Dölj nedre knappraden när tangentbordet är uppe (iOS hanterar fasta element dåligt då).
document.addEventListener('focusin', (ev) => {
  if (ev.target.matches('input:not([type=file])')) document.body.classList.add('kbd');
});
document.addEventListener('focusout', () => {
  setTimeout(() => {
    if (!document.activeElement || !document.activeElement.matches('input')) document.body.classList.remove('kbd');
  }, 50);
});

// Spara allt innan appen stängs eller hamnar i bakgrunden.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSaves(); });
window.addEventListener('pagehide', flushSaves);
window.addEventListener('hashchange', onRoute);

/* ---------- Start ---------- */
async function init() {
  await Store.init();
  let raw = [];
  try {
    raw = await Store.all();
  } catch (e) {
    console.error(e);
    toast('Kunde inte läsa sparad data');
  }
  const ids = new Set();
  state.workouts = (Array.isArray(raw) ? raw : []).map(normalizeWorkout).filter(Boolean)
    .filter((w) => !ids.has(w.id) && ids.add(w.id));
  // Städa bort tomma pass som blivit kvar (t.ex. om appen stängdes direkt).
  state.workouts.filter((w) => !w.exercises.length).forEach((w) => removeWorkout(w.id));

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  state.route = parseRoute();
  render();
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch((e) => console.warn('Service worker kunde inte registreras', e));
  });
}

init();
