'use strict';

/* =========================================================
   Gymlogg – en enkel träningslogg som fungerar offline.
   All data sparas lokalt i IndexedDB (med localStorage som reserv).
   ========================================================= */

const APP_VERSION = '1.3.0';
const LS_KEYS = { workouts: 'gymlogg-workouts', templates: 'gymlogg-templates' };
const LS_LAST_EXPORT = 'gymlogg-last-export';
const SS_COLORS = ['#5aa9ff', '#f5a524', '#c084fc', '#f472b6', '#2dd4bf', '#a3e635'];

/* Dagens pepp – ett nytt talesätt varje dag (på engelska, 60 st, sedan börjar listan om). */
const QUOTES = [
  'When God wanted to make David a king, he didn\'t send a crown, he sent Goliath.',
  'You can\'t complain about having too much on your plate when the goal was to eat.',
  'To conduct an orchestra, you have to turn your back on the audience.',
  'If they stand behind you, show them protection. If they stand beside you, show them respect. If they stand against you, show them no mercy.',
  'A lion doesn\'t lose sleep over the opinion of sheep.',
  'A smooth sea never made a skilled sailor.',
  'Diamonds are made under pressure. Coal that complains stays coal.',
  'The wolf on the hill is never as hungry as the wolf climbing it.',
  'Nobody is coming to save you. Get up.',
  'They laughed when you started. They\'ll ask how you did it when you finish.',
  'Discipline weighs ounces. Regret weighs tons.',
  'Eagles don\'t fly with crows.',
  'Work in silence. Let the results make the noise.',
  'You didn\'t get strong by having it easy.',
  'Steel is forged in fire, not on the couch.',
  'Become someone your old self wouldn\'t recognize.',
  'A tree with deep roots laughs at the storm.',
  'Comfort is the most expensive debt you\'ll ever take on.',
  'Rest when you\'re done, not when you\'re tired.',
  'While they sleep, you train. While they talk, you deliver.',
  'Sweat more in training, bleed less in war.',
  'A knife doesn\'t get sharp sitting in the drawer.',
  'Better scarred than never tested.',
  'Do it for the person you were the day you decided to start.',
  'Be so good they can\'t ignore you.',
  'The monster you fear is the version of you that never tried.',
  'Everyone wants the result. Nobody wants the work. Don\'t be everyone.',
  'You\'re not tired. You\'re uncomfortable. There\'s a difference.',
  'The storm didn\'t come to break you. It came to show you who you are.',
  'Calm mind. Savage body.',
  'It\'s not a sacrifice if you get back more than you gave.',
  'An arrow has to be pulled back before it can fly forward.',
  'One day, or day one. You decide.',
  'You haven\'t pushed hard enough until the voice in your head begs you to stop.',
  'Water cuts stone not through strength, but through persistence.',
  'Kings aren\'t born. They\'re built, one set at a time.',
  'Nobody cares. Work harder.',
  'Don\'t chase motivation. Chase results.',
  'Your biggest opponent is in the mirror. Beat them every day.',
  'The grass is greener where you water it.',
  'You can\'t build a reputation on what you\'re going to do.',
  'If it were easy, everyone would be strong.',
  'Put so much distance between you and your old self that it needs a passport to visit.',
  'The dog that barks rarely bites. Be the one that bites.',
  'Keep your plans quiet. Let the results talk.',
  'Nobody ever built a statue of a critic.',
  'Your excuses are someone else\'s motivation.',
  'You\'re not competing with them. You\'re competing with who you were yesterday, and they want their spot back.',
  'Pain is temporary. Quitting lasts forever.',
  'Hunger beats talent when talent gets full.',
  'Burn the boats. There\'s no way back, only forward.',
  'Those who say it can\'t be done shouldn\'t interrupt the ones doing it.',
  'Fire tests gold. Adversity tests character.',
  'Nobody becomes a legend on the days they felt good.',
  'Easy times make weak people. Choose hard.',
  'You don\'t climb a mountain by staring at it.',
  'Pressure is a privilege.',
  'Be the hardest worker in the room, or find a harder room.',
  'Train like you\'ve never won. Perform like you\'ve never lost.',
  'The iron never lies.'
];

/* ---------- Hjälpfunktioner ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => toISO(new Date());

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

/** Måndag i veckan som innehåller datumet d (lokal tid). */
function mondayOf(d) {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

/** ISO-veckonummer (svensk standard). */
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - yearStart) / 864e5 + 1) / 7);
}

function quoteOfTheDay() {
  const d = new Date();
  const dayNo = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  return QUOTES[dayNo % QUOTES.length];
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

function normalizeExercise(raw, withSets = true) {
  if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) return null;
  const e = {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
    name: raw.name.trim().slice(0, 80),
    linkPrev: !!raw.linkPrev
  };
  if (withSets) e.sets = Array.isArray(raw.sets) ? raw.sets.map(normalizeSet).filter(Boolean) : [];
  return e;
}

function normalizeWorkout(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date)) return null;
  const exercises = Array.isArray(raw.exercises) ? raw.exercises.map((e) => normalizeExercise(e)).filter(Boolean) : [];
  if (exercises[0]) exercises[0].linkPrev = false;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
    date: raw.date,
    createdAt: Number(raw.createdAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Date.now(),
    exercises
  };
}

function normalizeTemplate(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const exercises = Array.isArray(raw.exercises) ? raw.exercises.map((e) => normalizeExercise(e, false)).filter(Boolean) : [];
  if (exercises[0]) exercises[0].linkPrev = false;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 60) : 'Mall',
    createdAt: Number(raw.createdAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Date.now(),
    exercises
  };
}

/** Normaliserar en lista och ser till att alla id är unika. */
function normalizeList(arr, fn) {
  const ids = new Set();
  return (Array.isArray(arr) ? arr : []).map(fn).filter(Boolean).map((x) => {
    if (ids.has(x.id)) x.id = uid();
    ids.add(x.id);
    return x;
  });
}

/* ---------- Lagring ---------- */
const STORES = ['workouts', 'templates'];

const Store = {
  db: null,
  useLS: false,

  async init() {
    try {
      if (!('indexedDB' in window)) throw new Error('IndexedDB saknas');
      this.db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('gymlogg', 2);
        req.onupgradeneeded = () => {
          for (const s of STORES) {
            if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => {
          // Låt en nyare version av appen uppgradera databasen utan att blockeras.
          req.result.onversionchange = () => req.result.close();
          resolve(req.result);
        };
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('IndexedDB blockerad'));
      });
    } catch (e) {
      console.warn('IndexedDB kunde inte öppnas, använder localStorage.', e);
      this.useLS = true;
    }
  },

  tx(stores, mode, fn) {
    return new Promise((resolve, reject) => {
      const t = this.db.transaction(stores, mode);
      const req = fn(t);
      t.oncomplete = () => resolve(req ? req.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  },

  lsWrite(store, list) {
    localStorage.setItem(LS_KEYS[store], JSON.stringify(list));
    return Promise.resolve();
  },

  async all(store) {
    if (this.useLS) return JSON.parse(localStorage.getItem(LS_KEYS[store]) || '[]');
    return this.tx(store, 'readonly', (t) => t.objectStore(store).getAll());
  },
  put(store, obj) {
    if (this.useLS) return this.lsWrite(store, state[store]);
    return this.tx(store, 'readwrite', (t) => t.objectStore(store).put(obj));
  },
  del(store, id) {
    if (this.useLS) return this.lsWrite(store, state[store]);
    return this.tx(store, 'readwrite', (t) => t.objectStore(store).delete(id));
  },
  /** Ersätter innehållet i flera lager i en och samma transaktion. data = { workouts: [...], templates: [...] } */
  replace(data) {
    const stores = Object.keys(data);
    if (this.useLS) { stores.forEach((s) => this.lsWrite(s, data[s])); return Promise.resolve(); }
    return this.tx(stores, 'readwrite', (t) => {
      for (const s of stores) {
        const st = t.objectStore(s);
        st.clear();
        data[s].forEach((x) => st.put(x));
      }
    });
  }
};

/* ---------- Tillstånd ---------- */
const state = {
  workouts: [],
  templates: [],
  route: { name: 'home' },
  menuOpen: null,   // id för övning vars meny är öppen
  query: '',        // text i "lägg till övning"
  armed: null       // id för set som väntar på andra trycket för radering
};

const getWorkout = (id) => state.workouts.find((w) => w.id === id);
const getTemplate = (id) => state.templates.find((t) => t.id === id);
const currentWorkout = () => (state.route.name === 'workout' ? getWorkout(state.route.id) : null);
const currentTemplate = () => (state.route.name === 'template' ? getTemplate(state.route.id) : null);
const sortedWorkouts = () => [...state.workouts].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
const sortedTemplates = () => [...state.templates].sort((a, b) => a.name.localeCompare(b.name, 'sv'));
const nMallar = (n) => `${n} ${n === 1 ? 'mall' : 'mallar'}`;
const countSets = (w) => w.exercises.reduce((n, e) => n + e.sets.length, 0);

/* Sparande: textfält sparas med kort fördröjning, allt annat direkt.
   Fungerar för både pass och mallar. */
const pending = new Map();

function storeOf(obj) {
  if (state.workouts.includes(obj)) return 'workouts';
  if (state.templates.includes(obj)) return 'templates';
  return null;
}
function persist(obj) {
  const store = storeOf(obj);
  if (!store) return;
  Store.put(store, obj).catch((e) => { console.error(e); toast('Kunde inte spara!'); });
}
function saveSoon(obj) {
  obj.updatedAt = Date.now();
  const p = pending.get(obj.id);
  if (p) clearTimeout(p.t);
  pending.set(obj.id, { obj, t: setTimeout(() => { pending.delete(obj.id); persist(obj); }, 400) });
}
function saveNow(obj) {
  obj.updatedAt = Date.now();
  const p = pending.get(obj.id);
  if (p) { clearTimeout(p.t); pending.delete(obj.id); }
  persist(obj);
}
function flushSaves() {
  for (const p of pending.values()) { clearTimeout(p.t); persist(p.obj); }
  pending.clear();
}

function removeItem(store, id) {
  const p = pending.get(id);
  if (p) { clearTimeout(p.t); pending.delete(id); }
  state[store] = state[store].filter((x) => x.id !== id);
  Store.del(store, id).catch((e) => { console.error(e); toast('Kunde inte ta bort'); });
}
const removeWorkout = (id) => removeItem('workouts', id);
const removeTemplate = (id) => removeItem('templates', id);

/* ---------- Övningsstatistik ---------- */
const isFilled = (s) => s.weight != null || s.reps != null;

/** Alla övningsnamn som använts (i pass och mallar), senast använda först. */
function knownExercises() {
  const map = new Map();
  const add = (name) => {
    const k = name.toLowerCase();
    if (!map.has(k)) map.set(k, { name, count: 0 });
    map.get(k).count++;
  };
  for (const w of sortedWorkouts()) w.exercises.forEach((e) => add(e.name));
  for (const t of state.templates) t.exercises.forEach((e) => add(e.name));
  return [...map.values()];
}

/** Senaste tillfälle (före passet `cur`) då övningen kördes med minst ett ifyllt set. */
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
  if (a === 'mall' && b && getTemplate(b)) return { name: 'template', id: b };
  if (a === 'historik') return { name: 'history' };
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
  // Pass och mallar utan övningar behöver inte sparas när man lämnar dem.
  if (prev.id && prev.id !== next.id) {
    if (prev.name === 'workout') {
      const w = getWorkout(prev.id);
      if (w && w.exercises.length === 0) removeWorkout(w.id);
    } else if (prev.name === 'template') {
      const t = getTemplate(prev.id);
      if (t && t.exercises.length === 0) removeTemplate(t.id);
    }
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

const backHome = '<button class="tb-btn" data-act="go-home">‹ Hem</button>';

function render() {
  const r = state.route;
  if (r.name === 'workout') renderWorkout(getWorkout(r.id));
  else if (r.name === 'template') renderTemplate(getTemplate(r.id));
  else if (r.name === 'history') renderHistory();
  else if (r.name === 'backup') renderBackup();
  else renderDashboard();
}

/* --- Dashboard --- */
function weekStats() {
  const now = new Date();
  const mon = mondayOf(now);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(mon);
    d.setDate(mon.getDate() + i);
    days.push(toISO(d));
  }
  const prevMon = new Date(mon);
  prevMon.setDate(mon.getDate() - 7);
  const prevStart = toISO(prevMon);
  // Bara pass där minst ett set är loggat räknas.
  const done = state.workouts.filter((w) => w.exercises.some((e) => e.sets.some(isFilled)));
  const thisWeek = done.filter((w) => w.date >= days[0] && w.date <= days[6]);
  const lastWeek = done.filter((w) => w.date >= prevStart && w.date < days[0]);
  const trainedDays = new Set(thisWeek.map((w) => w.date));
  return { week: isoWeek(now), days, today: toISO(now), count: thisWeek.length, lastWeek: lastWeek.length, trainedDays };
}

function renderDashboard() {
  setTopbar('', 'Gymlogg', '<button class="tb-btn" data-act="go-backup">Backup</button>');
  const ws = weekStats();
  const dayLetters = ['M', 'T', 'O', 'T', 'F', 'L', 'S'];
  const dots = ws.days.map((d, i) => `<span class="day${ws.trainedDays.has(d) ? ' done' : ''}${d === ws.today ? ' today' : ''}" title="${esc(fmtDate(d))}">${dayLetters[i]}</span>`).join('');

  const list = sortedWorkouts();
  const todays = list.find((w) => w.date === ws.today);
  const templates = sortedTemplates();

  const lastExport = localStorage.getItem(LS_LAST_EXPORT);
  const daysSince = lastExport ? (Date.now() - new Date(lastExport + 'T12:00:00')) / 864e5 : Infinity;
  const reminder = list.length >= 3 && daysSince > 14
    ? `<button class="hint" data-act="go-backup">💾 Det var ${lastExport ? 'länge sedan' : 'aldrig'} du tog backup. Tryck här för att exportera.</button>`
    : '';

  $('#app').innerHTML = `
    <figure class="quote">
      <figcaption>Dagens pepp</figcaption>
      <blockquote lang="en">${esc(quoteOfTheDay())}</blockquote>
    </figure>

    <section class="week card">
      <div class="week-top">
        <div>
          <div class="week-label">Vecka ${ws.week}</div>
          <div class="week-count"><b>${ws.count}</b> pass denna vecka</div>
        </div>
        <div class="week-prev">Förra veckan<br><b>${ws.lastWeek}</b></div>
      </div>
      <div class="days">${dots}</div>
    </section>

    ${todays ? `<button class="btn btn-primary btn-xl" data-act="open-workout" data-id="${esc(todays.id)}">Fortsätt dagens pass ›</button>` : ''}
    <button class="btn ${todays ? '' : 'btn-primary '}btn-xl" data-act="new-workout">＋ Starta tomt pass</button>

    <h2 class="section-title">Starta från mall</h2>
    ${templates.length ? `<ul class="tpl-list">${templates.map(templateItem).join('')}</ul>`
      : '<p class="muted small">Med en mall får du alla övningar ifyllda direkt – du loggar bara set och reps. Skapa en här, eller spara ett pass som mall.</p>'}
    <button class="btn btn-block" data-act="new-template">＋ Ny mall</button>

    ${reminder}

    <h2 class="section-title">Senaste pass</h2>
    ${list.length
      ? `<ul class="history">${list.slice(0, 3).map(historyItem).join('')}</ul>
         ${list.length > 3 ? `<button class="btn btn-block" data-act="go-history">Visa alla pass (${list.length})</button>` : ''}`
      : '<p class="empty">Inga pass ännu. Starta ditt första pass ovan!</p>'}`;
}

function templateItem(t) {
  const names = t.exercises.map((e) => e.name).join(' · ');
  return `<li class="tpl-card">
    <button class="tpl-start" data-act="start-template" data-id="${esc(t.id)}">
      <span class="tpl-name">${esc(t.name)}</span>
      <span class="tpl-go">Starta ›</span>
      <span class="hist-names">${t.exercises.length} övn · ${esc(names)}</span>
    </button>
    <button class="icon-btn tpl-edit" data-act="edit-template" data-id="${esc(t.id)}" aria-label="Ändra mallen ${esc(t.name)}">✎</button>
  </li>`;
}

/* --- Historik --- */
function renderHistory() {
  setTopbar(backHome, 'Historik', '');
  const list = sortedWorkouts();
  $('#app').innerHTML = list.length
    ? `<ul class="history">${list.map(historyItem).join('')}</ul>`
    : '<p class="empty">Inga pass ännu.</p>';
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

/* --- Gemensamt: lägg till övning --- */
function addExerciseSection(exercises) {
  return `<section class="add-ex" id="addEx">
      <h2 class="section-title">Lägg till övning</h2>
      <div class="add-row">
        <input id="exInput" type="text" data-field="query" placeholder="Sök eller skriv ny övning"
          autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="sentences"
          enterkeyhint="done" maxlength="80" value="${esc(state.query)}">
        <button class="btn btn-primary" data-act="add-ex">Lägg till</button>
      </div>
      <div class="suggest" id="suggest">${suggestionsHtml(exercises)}</div>
    </section>`;
}

function suggestionsHtml(exercises) {
  const inList = new Set(exercises.map((e) => e.name.toLowerCase()));
  const q = state.query.trim().toLowerCase();
  const known = knownExercises();
  let list = known.filter((x) => !inList.has(x.name.toLowerCase()));
  if (q) {
    list = list.filter((x) => x.name.toLowerCase().includes(q));
    list.sort((a, b) => (b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)));
  }
  list = list.slice(0, q ? 12 : 10);
  if (!list.length) {
    return q ? '<p class="muted small">Ny övning – tryck ”Lägg till”.</p>'
      : (known.length ? '' : '<p class="muted small">Övningar du lägger till dyker upp här som snabbval nästa gång.</p>');
  }
  return list.map((x) => `<button class="chip" data-act="add-ex-name" data-name="${esc(x.name)}">${esc(x.name)}</button>`).join('');
}

function linkButton(e, linked) {
  return `<button class="link-btn${linked ? ' linked' : ''}" data-act="toggle-ss" data-ex="${esc(e.id)}">
    ${linked ? '⛓ Superset · tryck för att koppla isär' : '⛓ Kör som superset med övningen ovanför'}</button>`;
}

/** Ritar övningar grupperade i superset. cardFn(e, i, tag) ger html för en övning. */
function renderGrouped(exercises, cardFn) {
  let letter = 0;
  let html = '';
  groupExercises(exercises).forEach((g, gi) => {
    if (gi > 0) html += linkButton(g[0].e, false);
    if (g.length > 1) {
      const L = String.fromCharCode(65 + (letter % 26));
      const color = SS_COLORS[letter % SS_COLORS.length];
      letter++;
      html += `<div class="ss-group" style="--ss:${color}">
        <div class="ss-label">Superset ${L}</div>
        ${g.map(({ e, i }, k) => (k > 0 ? linkButton(e, true) : '') + cardFn(e, i, `${L}${k + 1}`)).join('')}
      </div>`;
    } else {
      html += cardFn(g[0].e, g[0].i, null);
    }
  });
  return html;
}

/* --- Pass --- */
function renderWorkout(w) {
  setTopbar(backHome, 'Pass', '');
  const html = renderGrouped(w.exercises, (e, i, tag) => exerciseCard(w, e, i, tag));

  $('#app').innerHTML = `
    <label class="date-row"><span>Datum</span>
      <input type="date" class="in-date" data-field="date" value="${esc(w.date)}" required></label>
    <div class="exercises">${html || '<p class="empty">Lägg till din första övning nedan.</p>'}</div>
    ${addExerciseSection(w.exercises)}
    ${w.exercises.length ? '<button class="btn btn-block btn-spaced" data-act="save-as-template">Spara passet som mall</button>' : ''}
    <button class="btn btn-danger-outline" data-act="delete-workout">Ta bort passet</button>
    <div class="bottom-spacer"></div>
    <nav class="bottombar">
      <button class="btn" data-act="focus-add">＋ Övning</button>
      <button class="btn btn-primary" data-act="go-home">Klar</button>
    </nav>`;
}

function exerciseCard(w, e, i, tag) {
  const last = lastPerformance(e.name, w);
  const lastHtml = last
    ? `<div class="last"><span class="last-label">Senast ${esc(fmtShortDate(last.date))}:</span> ${last.sets.map((s) => esc(fmtSet(s))).join(' · ')}</div>`
    : '<div class="last">Första gången – ingen tidigare logg.</div>';
  const menu = state.menuOpen === e.id ? exerciseMenu(e, i, w.exercises.length) : '';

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

function exerciseMenu(e, i, total) {
  return `<div class="ex-menu">
      <label class="field"><span>Namn</span>
        <input type="text" class="in-name" data-field="name" value="${esc(e.name)}" maxlength="80"
          autocomplete="off" enterkeyhint="done"></label>
      <div class="menu-row">
        <button class="btn" data-act="move-up" ${i === 0 ? 'disabled' : ''}>↑ Flytta upp</button>
        <button class="btn" data-act="move-down" ${i === total - 1 ? 'disabled' : ''}>↓ Flytta ned</button>
      </div>
      <button class="btn btn-danger-outline" data-act="del-ex">Ta bort övningen</button>
    </div>`;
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

/* --- Mall --- */
function renderTemplate(t) {
  setTopbar(backHome, 'Mall', '');
  const html = renderGrouped(t.exercises, (e, i, tag) => `
    <section class="ex tpl-ex" data-ex="${esc(e.id)}">
      <div class="ex-head">
        <h3 class="ex-name">${tag ? `<span class="ss-tag">${tag}</span>` : ''}${esc(e.name)}</h3>
        <button class="icon-btn" data-act="move-up" ${i === 0 ? 'disabled' : ''} aria-label="Flytta upp">↑</button>
        <button class="icon-btn" data-act="move-down" ${i === t.exercises.length - 1 ? 'disabled' : ''} aria-label="Flytta ned">↓</button>
        <button class="icon-btn" data-act="tpl-del-ex" aria-label="Ta bort ${esc(e.name)}">✕</button>
      </div>
    </section>`);

  $('#app').innerHTML = `
    <label class="field tpl-name-field"><span>Mallens namn</span>
      <input type="text" data-field="tname" value="${esc(t.name)}" maxlength="60" autocomplete="off"
        enterkeyhint="done" placeholder="T.ex. Överkropp A"></label>
    <div class="exercises">${html || '<p class="empty">Lägg till övningarna som ska ingå i mallen.</p>'}</div>
    ${addExerciseSection(t.exercises)}
    <button class="btn btn-danger-outline" data-act="delete-template">Ta bort mallen</button>
    <div class="bottom-spacer"></div>
    <nav class="bottombar">
      <button class="btn" data-act="go-home">Klar</button>
      <button class="btn btn-primary" data-act="start-template" data-id="${esc(t.id)}" ${t.exercises.length ? '' : 'disabled'}>Starta pass ›</button>
    </nav>`;
}

/* --- Backup --- */
function renderBackup() {
  setTopbar('<button class="tb-btn" data-act="go-home">‹ Tillbaka</button>', 'Backup', '');
  const sets = state.workouts.reduce((n, w) => n + countSets(w), 0);
  const le = localStorage.getItem(LS_LAST_EXPORT);
  $('#app').innerHTML = `
    <div class="card">
      <p>All data sparas bara i den här telefonen. Exportera regelbundet och spara filen i t.ex. <b>Filer → iCloud Drive</b>.</p>
      <p class="muted">${state.workouts.length} pass · ${sets} set · ${nMallar(state.templates.length)} sparade.<br>Senaste export: ${le ? esc(fmtDate(le)) : 'aldrig'}</p>
    </div>
    <button class="btn btn-primary btn-xl" data-act="export">Exportera data (JSON)</button>
    <button class="btn btn-xl" data-act="import">Importera från fil</button>
    <p class="muted small">Importen ersätter all data som finns i appen nu. Du får en fråga innan något skrivs över.</p>
    <p class="muted small center">Gymlogg ${APP_VERSION}${Store.useLS ? ' · lagring: localStorage' : ''}</p>`;
}

/* ---------- Åtgärder ---------- */
function newWorkout(template) {
  const now = Date.now();
  const w = {
    id: uid(), date: todayISO(), createdAt: now, updatedAt: now,
    exercises: template ? template.exercises.map((e) => ({ id: uid(), name: e.name, linkPrev: e.linkPrev, sets: [] })) : []
  };
  state.workouts.push(w);
  persist(w);
  navigate('#/pass/' + w.id);
}

function newTemplate(fromWorkout) {
  const now = Date.now();
  const t = {
    id: uid(),
    name: fromWorkout ? `Pass ${fmtShortDate(fromWorkout.date)}` : `Mall ${state.templates.length + 1}`,
    createdAt: now, updatedAt: now,
    exercises: fromWorkout ? fromWorkout.exercises.map((e) => ({ id: uid(), name: e.name, linkPrev: e.linkPrev })) : []
  };
  state.templates.push(t);
  persist(t);
  navigate('#/mall/' + t.id);
  if (fromWorkout) toast('Mallen sparades – ge den gärna ett namn');
}

/** Lägger till en övning i aktuellt pass eller aktuell mall. */
function addExercise(rawName) {
  const target = currentWorkout() || currentTemplate();
  if (!target) return;
  const name = String(rawName || '').trim().slice(0, 80);
  if (!name) { $('#exInput')?.focus(); return; }
  // Använd samma stavning som tidigare om övningen finns sedan förut.
  const known = knownExercises().find((x) => x.name.toLowerCase() === name.toLowerCase());
  const e = { id: uid(), name: known ? known.name : name, linkPrev: false };
  if (state.route.name === 'workout') e.sets = [];
  target.exercises.push(e);
  state.query = '';
  saveNow(target);
  document.activeElement?.blur();
  render();
  const card = document.querySelector(`.ex[data-ex="${CSS.escape(e.id)}"]`);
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

function moveExercise(target, e, dir) {
  const i = target.exercises.indexOf(e);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= target.exercises.length) return;
  [target.exercises[i], target.exercises[j]] = [target.exercises[j], target.exercises[i]];
  target.exercises[0].linkPrev = false;
  saveNow(target);
  render();
  document.querySelector(`.ex[data-ex="${CSS.escape(e.id)}"]`)?.scrollIntoView({ block: 'center' });
}

function removeExercise(target, e) {
  target.exercises = target.exercises.filter((x) => x !== e);
  if (target.exercises[0]) target.exercises[0].linkPrev = false;
  state.menuOpen = null;
  saveNow(target);
  render();
}

function disarm() {
  if (!state.armed) return;
  state.armed = null;
  document.querySelectorAll('.del-btn.armed').forEach((b) => { b.classList.remove('armed'); b.innerHTML = '✕'; });
}

/* ---------- Backup ---------- */
function exportData() {
  flushSaves();
  const data = {
    app: 'gymlogg', version: 2, exportedAt: new Date().toISOString(),
    workouts: sortedWorkouts(), templates: sortedTemplates()
  };
  const json = JSON.stringify(data, null, 2);
  const name = `gymlogg-backup-${todayISO()}.json`;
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
  const workouts = normalizeList(arr, normalizeWorkout);
  // Äldre backuper saknar mallar – då behålls de mallar som finns.
  const hasTemplates = data && Array.isArray(data.templates);
  const templates = hasTemplates ? normalizeList(data.templates, normalizeTemplate) : null;
  if (!workouts.length && !(templates && templates.length)) { toast('Inga pass hittades i filen'); return; }

  const what = `${workouts.length} pass${hasTemplates ? ` och ${nMallar(templates.length)}` : ''}`;
  const current = hasTemplates
    ? `${state.workouts.length} pass och ${nMallar(state.templates.length)}`
    : `${state.workouts.length} pass`;
  if ((state.workouts.length || (hasTemplates && state.templates.length)) && !confirm(
    `Importen ersätter nuvarande data (${current}) med ${what} från filen.\n\nVill du fortsätta?`)) return;

  flushSaves();
  const data2 = { workouts };
  if (hasTemplates) data2.templates = templates;
  try {
    await Store.replace(data2);
  } catch (e) {
    console.error(e);
    toast('Importen misslyckades');
    return;
  }
  state.workouts = workouts;
  if (hasTemplates) state.templates = templates;
  toast(`Importerade ${what}`);
  render();
}

/* ---------- Händelser ---------- */
function context(el) {
  const target = currentWorkout() || currentTemplate();
  const exEl = el.closest('[data-ex]');
  const e = target && exEl ? target.exercises.find((x) => x.id === exEl.dataset.ex) : null;
  const setEl = el.closest('[data-set]');
  const s = e && e.sets && setEl ? e.sets.find((x) => x.id === setEl.dataset.set) : null;
  return { target, w: currentWorkout(), t: currentTemplate(), e, s };
}

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) { disarm(); return; }
  const act = el.dataset.act;
  if (act !== 'del-set') disarm();
  const { target, w, t, e, s } = context(el);

  switch (act) {
    case 'go-home': navigate('#/'); break;
    case 'go-backup': navigate('#/backup'); break;
    case 'go-history': navigate('#/historik'); break;
    case 'new-workout': newWorkout(null); break;
    case 'open-workout': navigate('#/pass/' + el.dataset.id); break;

    case 'new-template': newTemplate(null); break;
    case 'edit-template': navigate('#/mall/' + el.dataset.id); break;
    case 'save-as-template': if (w) newTemplate(w); break;
    case 'start-template': {
      const tpl = getTemplate(el.dataset.id);
      if (tpl && tpl.exercises.length) { flushSaves(); newWorkout(tpl); }
      break;
    }
    case 'delete-template':
      if (t && confirm(`Ta bort mallen ”${t.name}”?\n\nDina loggade pass påverkas inte.`)) {
        removeTemplate(t.id);
        toast('Mallen togs bort');
        navigate('#/');
      }
      break;
    case 'tpl-del-ex': if (t && e) removeExercise(t, e); break;

    case 'focus-add': {
      const input = $('#exInput');
      $('#addEx').scrollIntoView({ behavior: 'smooth', block: 'start' });
      input?.focus({ preventScroll: true });
      break;
    }
    case 'add-ex': addExercise($('#exInput').value); break;
    case 'add-ex-name': addExercise(el.dataset.name); break;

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
      saveNow(target);
      render();
      break;

    case 'move-up':
    case 'move-down':
      if (e) moveExercise(target, e, act === 'move-up' ? -1 : 1);
      break;

    case 'del-ex':
      if (w && e && confirm(`Ta bort övningen ”${e.name}” och dess ${e.sets.length} set?`)) removeExercise(w, e);
      break;

    case 'add-set': if (w && e) addSet(w, e, false); break;
    case 'copy-set': if (w && e && e.sets.length) addSet(w, e, true); break;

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

document.addEventListener('input', (ev) => {
  const el = ev.target;
  const f = el.dataset && el.dataset.field;
  if (!f) return;
  const { target, w, t, e, s } = context(el);
  if (f === 'query') {
    state.query = el.value;
    if (target) $('#suggest').innerHTML = suggestionsHtml(target.exercises);
  } else if (f === 'weight' && s) {
    s.weight = parseWeight(el.value);
    saveSoon(w);
  } else if (f === 'reps' && s) {
    s.reps = parseReps(el.value);
    saveSoon(w);
  } else if (f === 'name' && e && el.value.trim()) {
    e.name = el.value.trim().slice(0, 80);
    saveSoon(target);
  } else if (f === 'tname' && t && el.value.trim()) {
    t.name = el.value.trim().slice(0, 60);
    saveSoon(t);
  }
});

document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.id === 'importFile') {
    const file = el.files && el.files[0];
    el.value = '';
    if (file) importFile(file);
    return;
  }
  const f = el.dataset && el.dataset.field;
  if (!f) return;
  const { target, w, t, e } = context(el);
  if (!target) return;
  if (f === 'date' && w) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) {
      w.date = el.value;
      saveNow(w);
      render();
    } else {
      el.value = w.date;
    }
  } else if (f === 'name' && e) {
    if (!el.value.trim()) el.value = e.name;
    saveNow(target);
    render();
  } else if (f === 'tname' && t) {
    if (!el.value.trim()) el.value = t.name;
    saveNow(t);
  } else if (f === 'weight' || f === 'reps') {
    saveNow(target);
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter') return;
  const el = ev.target;
  const f = el.dataset && el.dataset.field;
  if (f === 'query') {
    ev.preventDefault();
    addExercise(el.value);
  } else if (f) {
    ev.preventDefault();
    el.blur();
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
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushSaves();
  // Ny dag sedan appen öppnades? Rita om dashboarden (nytt citat, ny vecka).
  else if (state.route.name === 'home') render();
});
window.addEventListener('pagehide', flushSaves);
window.addEventListener('hashchange', onRoute);

/* ---------- Start ---------- */
async function init() {
  await Store.init();
  let rawW = [];
  let rawT = [];
  try {
    [rawW, rawT] = await Promise.all([Store.all('workouts'), Store.all('templates')]);
  } catch (e) {
    console.error(e);
    toast('Kunde inte läsa sparad data');
  }
  state.workouts = normalizeList(rawW, normalizeWorkout);
  state.templates = normalizeList(rawT, normalizeTemplate);
  // Städa bort tomma pass och mallar som blivit kvar (t.ex. om appen stängdes direkt).
  state.workouts.filter((w) => !w.exercises.length).forEach((w) => removeWorkout(w.id));
  state.templates.filter((t) => !t.exercises.length).forEach((t) => removeTemplate(t.id));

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
