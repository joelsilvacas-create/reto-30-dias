/* Reto 21 Días — PWA 100 % local (localStorage) */
'use strict';

/* ============================ Utilidades ============================ */
const KEY = 'reto30_v1'; // NO cambiar: es donde están guardados los datos del usuario
const DAYS = 21;                    // duración del reto
const RETO_START = '2027-01-03';    // Día 1 del primer reto de 21 días
const APP_NAME = 'Reto 21 Días';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');

/** Acepta "12,5" y "12.5". Devuelve null si está vacío o no es número. */
function numOrNull(v) {
  const s = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (!s) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}
const num = (v) => numOrNull(v) ?? 0;
/** Muestra números con coma decimal (formato es). */
function fmtN(n, dec = 1) {
  if (n == null || !Number.isFinite(n)) return '';
  const r = Math.round(n * 10 ** dec) / 10 ** dec;
  return String(r).replace('.', ',');
}
/** Texto sin tildes y en minúsculas, para buscar. */
const normTxt = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const foodMatches = (f) => !ui.foodQuery || normTxt(f.name).includes(normTxt(ui.foodQuery));
/* Factores de porción: "2/3", "1 1/2", "1,5", "0.5" → número (o null si no es válido). */
const FACTORS = ['1/2', '2/3', '3/4', '1', '1.5', '2'];
function parseFactor(txt) {
  const t = String(txt ?? '').trim().replace(/\s*x$/i, '').replace(',', '.');
  if (!t) return 1;
  let m = t.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);            // 1 1/2
  if (m) return +m[3] ? +m[1] + +m[2] / +m[3] : null;
  m = t.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);   // 2/3
  if (m) return +m[2] ? +m[1] / +m[2] : null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
const validFactor = (f) => f != null && f > 0 && f <= 20;
/** Etiqueta legible del factor: 0.666… → "2/3", 1.5 → "1,5". */
function factorLabel(f) {
  const fr = [[1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [1, 5], [1, 8]].find(([a, b]) => Math.abs(f - a / b) < 0.005);
  return fr ? `${fr[0]}/${fr[1]}` : fmtN(f, 2);
}
const r1 = (v) => Math.round(v * 10) / 10;
const kcalOf = (pt, ch, gr) => num(pt) * 4 + num(ch) * 4 + num(gr) * 9;

const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const diffDays = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
const fmtDate = (s, opts = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  parseYmd(s).toLocaleDateString('es', opts);
const fmtShort = (s) => { const d = parseYmd(s); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; };

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ============================ Estado ============================ */
const DEFAULT_MOMENTS = ['Desayuno', 'Almuerzo', 'Pre-entreno', 'Post-entreno', 'Cena', 'Snacks'];
const CARDIO_TYPES = ['Bicicleta estática', 'Caminata inclinada', 'Elíptica', 'Cinta (trote)', 'Remo', 'Escaladora', 'HIIT'];

function defaults() {
  return {
    version: 1,
    settings: {
      startDate: null,
      goals: { kcal: 2000, pt: 150, ch: 200, gr: 60 },
      moments: [...DEFAULT_MOMENTS],
    },
    routines: [],   // [{id, name, exercises:[{id, name}]}]
    logs: [],       // [{id, date, routineId, routineName, exerciseId, exName, sets:[{kg, clean, forced}], notes}]
    cardio: [],     // [{id, date, type, minutes, zone, kcal}]
    meals: [],      // [{id, date, moment, name, pt, ch, gr}]
    foods: [],      // [{id, name, pt, ch, gr}]
    weights: [],    // [{id, date, kg, fat, muscle, visceral}]  (mediciones corporales)
    checks: {},     // { 'YYYY-MM-DD': { train: bool?, macros: bool? } }  (anulaciones manuales)
    dayRoutine: {}, // { 'YYYY-MM-DD': routineId | null }  (rutina elegida para cada fecha)
    habits: {},     // { 'YYYY-MM-DD': { alcoholConsumido: bool, frutosSecosConsumido: bool } }  (sin dato = no se consumió)
    ultimasSesiones: {},        // { exerciseId: registro }  última sesión de cada ejercicio, independiente del reto
    ayunoActivo: null,          // { inicio: ISO } | null  (ayuno en curso)
    ayunos: [],                 // [{ id, inicio: ISO, fin: ISO, minutos, date }]  date = día en que se rompió
    archivoRetosAnteriores: [], // [{ id, inicio, fin, archivadoEl, metas, logs, cardio, meals, checks, dayRoutine, habits }]
  };
}

/* Rutinas predefinidas (Heavy Duty). IDs fijos para conservar el historial entre versiones. */
const HD = (id, name, list) => ({
  id, name, preset: true,
  exercises: list.map(([eid, n, block, reps, ss, cad]) => {
    const e = { id: eid, name: n, block, reps, ss: !!ss, sets: 1 };
    if (typeof ss === 'string') e.ssg = ss;   // grupo de súper serie (puede abarcar 2 bloques)
    if (cad) e.cad = cad;
    return e;
  }),
});
const PRESET_ROUTINES = [
  // Versión Sana (definitiva)
  HD('hds-pe', 'Heavy Duty Pecho y Espalda (Sana)', [
    ['hds-pe-1', 'Pec Deck', 'Pecho', '6 a 10', 'A', '4-2-4'],
    ['hds-pe-2', 'Press Inclinado', 'Pecho', '6 a 10', 'A', '1-1-3'],
    ['hds-pe-3', 'Pullover', 'Dorsal', '6 a 10', 'B', '4-2-4'],
    ['hds-pe-4', 'Jalón Polea Supino', 'Dorsal', '6 a 10', 'B', '1-1-3'],
    ['hds-pe-5', 'Remo con barra o mancuerna apoyado en banca', 'Espalda Media', '6 a 10', 0, '1-1-3'],
  ]),
  HD('hds-pa', 'Heavy Duty Piernas y Abdominales (Sana)', [
    ['hds-pa-1', 'Extensiones de cuádriceps', 'Cuádriceps', '8 a 15', 'A', '4-2-4'],
    ['hds-pa-2', 'Sentadillas con barra', 'Cuádriceps', '8 a 15', 'A', '1-1-3'],
    ['hds-pa-3', 'Curl femoral tumbado en banca', 'Isquiotibiales', '8 a 12', 0, '4-2-4'],
    ['hds-pa-4', 'Peso muerto rumano', 'Isquiotibiales', '8 a 12', 0, '1-1-3'],
    ['hds-pa-5', 'Elevaciones de talones de pie', 'Gemelos', '10 a 15', 0, '4-2-4'],
    ['hds-pa-6', 'Crunch abdominal', 'Abdominales', '12 a 15', 0, '4-2-4'],
  ]),
  HD('hds-hb', 'Heavy Duty Hombros y Brazos (Sana)', [
    ['hds-hb-1', 'Laterales con mancuerna', 'Deltoides Medio', '8 a 12', 'A', '4-2-4'],
    ['hds-hb-2', 'Pájaros con mancuerna', 'Deltoides Posterior', '8 a 12', 'A', '4-2-4'],
    ['hds-hb-3', 'Curl de bíceps con barra Z o mancuernas', 'Bíceps', '6 a 10', 0, '4-2-4'],
    ['hds-hb-4', 'Extensiones de tríceps en polea alta', 'Tríceps', '6 a 10', 'B', '4-2-4'],
    ['hds-hb-5', 'Press francés en banca o Fondos en paralela', 'Tríceps', '6 a 10', 'B', '4-2-4'],
  ]),
];
/* Equivalencias con las rutinas Heavy Duty anteriores (ya eliminadas): permiten ver
   en las rutinas Sana lo que se hizo la última vez con el mismo ejercicio. No se modifica ningún registro. */
const ALIASES = {
  'hds-pe': ['hd-pe'], 'hds-pa': ['hd-pa'], 'hds-hb': ['hd-hb'],
  'hds-pe-1': ['hd-pe-1'], 'hds-pe-2': ['hd-pe-2'], 'hds-pe-3': ['hd-pe-3'], 'hds-pe-4': ['hd-pe-4'],
  'hds-pa-1': ['hd-pa-1'], 'hds-pa-2': ['hd-pa-2'], 'hds-pa-5': ['hd-pa-3'], 'hds-pa-6': ['hd-pa-4'],
  'hds-hb-1': ['hd-hb-1'], 'hds-hb-2': ['hd-hb-2'], 'hds-hb-3': ['hd-hb-3'], 'hds-hb-4': ['hd-hb-4'], 'hds-hb-5': ['hd-hb-5'],
};
const idsOf = (id) => [id, ...(ALIASES[id] || [])];
/** Id actual que reemplaza a un id antiguo (o el mismo id). */
const currentId = (id) => Object.keys(ALIASES).find((k) => ALIASES[k].includes(id)) || id;
const DEFAULT_CAD = '4-2-4';
const cadOf = (ex) => ex?.cad || DEFAULT_CAD;
/** Agrega las rutinas predefinidas que falten. Devuelve cuántas agregó. */
function addPresets(s) {
  let n = 0;
  for (const p of PRESET_ROUTINES) {
    if (!s.routines.some((r) => r.id === p.id)) { s.routines.push(JSON.parse(JSON.stringify(p))); n++; }
  }
  return n;
}

/** "Día 5/21"; vacío fuera del reto. */
const dayLabel = (n, total = DAYS) => (n != null && n >= 1 && n <= total ? `Día ${n}/${total}` : '');
const fmtFull = (d) => `${fmtShort(d)}/${d.slice(0, 4)}`;

const setHasData = (s) => s && (s.kg != null || s.clean != null || s.forced != null);
const logHasData = (l) => Array.isArray(l.sets) && l.sets.some(setHasData);

/**
 * Copia persistente de la última sesión de cada ejercicio, independiente del calendario del reto.
 * Cada ejercicio pertenece a una sola rutina (ids propios), así que cada rutina conserva lo suyo por separado.
 */
function refreshLastSessions(s) {
  const last = {};
  for (const l of s.logs) {
    if (l.exerciseId && logHasData(l) && (!last[l.exerciseId] || l.date > last[l.exerciseId].date)) last[l.exerciseId] = l;
  }
  for (const [id, l] of Object.entries(last)) s.ultimasSesiones[id] = JSON.parse(JSON.stringify(l));
}

/**
 * Inicia un reto nuevo en `newStart` sin perder nada: NINGÚN registro sale del historial.
 * Solo cambia la fecha de inicio; en archivoRetosAnteriores queda una copia exportable de lo anterior.
 */
function startNewChallenge(s, newStart, controlLimpio = true) {
  const arch = s.archivoRetosAnteriores;
  const a = {};
  for (const k of ['logs', 'cardio', 'meals', 'ayunos']) {
    const done = new Set(arch.flatMap((r) => (r[k] || []).map((x) => x.id)));
    a[k] = s[k].filter((x) => typeof x.date === 'string' && x.date < newStart && !done.has(x.id));
  }
  for (const k of ['checks', 'dayRoutine', 'habits']) {
    a[k] = Object.fromEntries(Object.entries(s[k]).filter(([d]) => d < newStart && !arch.some((r) => d in (r[k] || {}))));
  }
  const dates = [...a.logs, ...a.cardio, ...a.meals].map((x) => x.date)
    .concat(Object.keys(a.checks), Object.keys(a.habits)).sort();
  const prev = s.settings.startDate;
  if (dates.length || (prev && prev < newStart)) {
    arch.push(JSON.parse(JSON.stringify({
      id: uid(), inicio: prev && prev < newStart ? prev : dates[0], fin: addDays(newStart, -1), dias: s.settings.diasReto || 30,
      archivadoEl: today(), metas: s.settings.goals, controlLimpio, ...a,
    })));
  }
  s.settings.startDate = newStart;
  s.settings.diasReto = DAYS;
  refreshLastSessions(s);
}

function normalize(raw) {
  const d = defaults();
  const s = Object.assign(d, raw || {});
  s.settings = Object.assign(defaults().settings, raw?.settings || {});
  s.settings.goals = Object.assign(defaults().settings.goals, raw?.settings?.goals || {});
  if (!Array.isArray(s.settings.moments) || !s.settings.moments.length) s.settings.moments = [...DEFAULT_MOMENTS];
  for (const k of ['routines', 'logs', 'cardio', 'meals', 'foods', 'weights', 'ayunos']) if (!Array.isArray(s[k])) s[k] = [];
  if (!s.checks || typeof s.checks !== 'object') s.checks = {};
  if (!s.dayRoutine || typeof s.dayRoutine !== 'object') s.dayRoutine = {};
  s.routines.forEach((r) => { if (!Array.isArray(r.exercises)) r.exercises = []; });
  // Cada rutina predefinida se agrega UNA sola vez (si el usuario la borra, no vuelve sola).
  // Nunca se modifican rutinas ni registros existentes.
  if (!Array.isArray(s.seededPresets)) s.seededPresets = s.presetsSeeded ? ['hd-pe', 'hd-pa', 'hd-hb'] : [];
  const fresh = PRESET_ROUTINES.filter((p) => !s.seededPresets.includes(p.id) && !s.routines.some((r) => r.id === p.id));
  if (fresh.length) s.routines = [...fresh.map((p) => JSON.parse(JSON.stringify(p))), ...s.routines];
  PRESET_ROUTINES.forEach((p) => { if (!s.seededPresets.includes(p.id)) s.seededPresets.push(p.id); });
  s.presetsSeeded = 1;
  if (!Array.isArray(s.archivedRoutines)) s.archivedRoutines = [];
  // Una sola vez: dejar solo las rutinas Sana. Las demás se archivan (ocultas, recuperables desde el respaldo JSON).
  if (!s.onlySana) {
    const isSana = (r) => String(r.id).startsWith('hds-');
    s.archivedRoutines.push(...s.routines.filter((r) => !isSana(r)));
    s.routines = s.routines.filter(isSana);
    s.onlySana = 1;
  }
  const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
  if (!isObj(s.habits)) s.habits = {};
  if (!isObj(s.ayunoActivo) || Number.isNaN(Date.parse(s.ayunoActivo.inicio))) s.ayunoActivo = null;
  if (!isObj(s.ultimasSesiones)) s.ultimasSesiones = {};
  if (!Array.isArray(s.archivoRetosAnteriores)) s.archivoRetosAnteriores = [];
  // Una sola vez: el reto en curso pasa a Día 1 el 01/01/2027 y lo anterior queda archivado.
  if (!s.reto2027) {
    const START = '2027-01-01';
    const used = s.settings.startDate || s.logs.length || s.meals.length || s.cardio.length;
    if (used && !(s.settings.startDate > START)) { startNewChallenge(s, START, false); s.settings.diasReto = 30; }
    s.reto2027 = 1;
  }
  // Una sola vez: la v11 sacó los entrenamientos anteriores del historial; aquí vuelven completos desde el archivo.
  if (!s.historialRestaurado) {
    for (const r of s.archivoRetosAnteriores) {
      for (const k of ['logs', 'cardio']) {
        const have = new Set(s[k].map((x) => x.id));
        s[k].push(...JSON.parse(JSON.stringify((r[k] || []).filter((x) => !have.has(x.id)))));
      }
      for (const [d, id] of Object.entries(r.dayRoutine || {})) if (!(d in s.dayRoutine)) s.dayRoutine[d] = id;
    }
    s.historialRestaurado = 1;
  }
  // Una sola vez: Reto 21 Días con Día 1 el 03/01/2027. Las comidas y marcas archivadas vuelven también al historial.
  if (!s.reto21) {
    for (const r of s.archivoRetosAnteriores) {
      const have = new Set(s.meals.map((x) => x.id));
      s.meals.push(...JSON.parse(JSON.stringify((r.meals || []).filter((x) => !have.has(x.id)))));
      for (const k of ['checks', 'habits']) for (const [d, v] of Object.entries(r[k] || {})) if (!(d in s[k])) s[k][d] = { ...v };
    }
    const cur = s.settings.startDate;
    if (cur ? cur < RETO_START : today() < addDays(RETO_START, DAYS)) startNewChallenge(s, RETO_START);
    s.settings.diasReto = DAYS;
    s.reto21 = 1;
  }
  return s;
}

let state;
const savedRaw = localStorage.getItem(KEY);
try { state = normalize(JSON.parse(savedRaw)); } catch (e) {
  // Nunca perder datos: si no se pueden leer, se conserva una copia exacta antes de empezar de cero.
  console.error('No se pudieron leer los datos guardados', e);
  try { localStorage.setItem(KEY + '_recuperacion', savedRaw); } catch { /* sin espacio */ }
  state = normalize(null);
}
save();

function save() {
  refreshLastSessions(state);
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { toast('⚠️ No se pudo guardar: ' + e.message); }
}

const ui = {
  tab: 'hoy',
  trainDate: today(),
  editing: false,
  chartMetric: 'kg',
  open: new Set(),
  nutDate: today(),
  moment: null,
  foodQuery: '',
  mult: 1,
};

/* ============================ Lógica de dominio ============================ */
const challengeDay = (date = today()) => state.settings.startDate ? diffDays(state.settings.startDate, date) + 1 : null;

function findEx(exId) {
  for (const r of state.routines) {
    const ex = r.exercises.find((e) => e.id === exId);
    if (ex) return { routine: r, ex };
  }
  return null;
}
const findLog = (date, exId) => { const ids = idsOf(exId); return state.logs.find((l) => l.date === date && ids.includes(l.exerciseId)); };
function prevLog(date, exId) {
  let best = null;
  const ids = idsOf(exId);
  // El historial manda; la copia de la última sesión es solo un respaldo.
  for (const src of [state.logs, Object.values(state.ultimasSesiones)]) {
    for (const l of src) if (ids.includes(l.exerciseId) && l.date < date && logHasData(l) && (!best || l.date > best.date)) best = l;
    if (best) break;
  }
  return best;
}
function defaultSetCount(date, exId) {
  const p = prevLog(date, exId);
  const base = findEx(exId)?.ex.sets || 3;
  let pn = p ? p.sets.length : 0;
  while (pn > 0 && !setHasData(p.sets[pn - 1])) pn--;
  return Math.max(base, pn);
}
/** "6 a 10" → [6, 10] */
function parseRange(txt) {
  const m = String(txt || '').match(/(\d+)\s*(?:a|-|–|al)\s*(\d+)/i);
  return m ? [+m[1], +m[2]] : null;
}
/** Aviso al abrir la sesión: compara las reps limpias de la vez anterior con el rango objetivo. */
function rangeAdvice(ex, s) {
  const rg = parseRange(ex.reps);
  if (!rg || !s || s.clean == null) return null;
  if (s.clean > rg[1]) return ['up', `🔥 Superaste el tope anterior (${s.kg != null ? fmtN(s.kg, 2) : '—'} kg x ${s.clean} reps) → Subir peso hoy`];
  if (s.clean < rg[0]) return ['down', `⬇️ La vez anterior hiciste ${s.clean} reps (mínimo ${rg[0]}): mantén o baja el peso`];
  return ['keep', `✅ En rango (${s.clean} de ${rg[0]}–${rg[1]}): mantén el peso e intenta sumar reps`];
}
/** Aviso en vivo al registrar: reps limpias por encima del tope del rango. */
function liveBadge(ex, clean) {
  const rg = parseRange(ex?.reps);
  return rg && clean != null && clean > rg[1] ? '<span class="live-up">⬆️ ¡Superaste el rango! Subir peso la próxima sesión</span>' : '';
}
const fmtRange = (ex) => { const rg = parseRange(ex.reps); return rg ? `${rg[0]}–${rg[1]}` : ex.reps || ''; };
function ensureLog(date, exId) {
  let l = findLog(date, exId);
  if (!l) {
    const f = findEx(exId);
    const n = defaultSetCount(date, exId);
    l = {
      id: uid(), date, exerciseId: exId,
      routineId: f?.routine.id ?? null, routineName: f?.routine.name ?? '', exName: f?.ex.name ?? '',
      sets: Array.from({ length: n }, () => ({ kg: null, clean: null, forced: null })), notes: '',
    };
    state.logs.push(l);
  }
  return l;
}
/** Elimina registros vacíos (sin series con datos y sin notas). */
function pruneLogs() {
  const before = state.logs.length;
  state.logs = state.logs.filter((l) => logHasData(l) || (l.notes || '').trim());
  if (state.logs.length !== before) save();
}

const trainedAuto = (date) =>
  state.logs.some((l) => l.date === date && logHasData(l)) || state.cardio.some((c) => c.date === date);

function totals(date) {
  const t = { pt: 0, ch: 0, gr: 0, kcal: 0 };
  for (const m of state.meals) if (m.date === date) { t.pt += num(m.pt); t.ch += num(m.ch); t.gr += num(m.gr); }
  t.kcal = kcalOf(t.pt, t.ch, t.gr);
  return t;
}
/** Meta cumplida: kcal entre 90–110 % de la meta y proteína ≥ 90 %. */
function macrosAuto(date) {
  const t = totals(date), g = state.settings.goals;
  if (!t.kcal) return false;
  const okK = g.kcal ? t.kcal >= g.kcal * 0.9 && t.kcal <= g.kcal * 1.1 : true;
  const okP = g.pt ? t.pt >= g.pt * 0.9 : true;
  return okK && okP;
}
/** Control diario: sin dato = no se consumió (meta cumplida). */
function habitsOf(date) {
  const h = state.habits[date] || {};
  return { alcohol: h.alcoholConsumido === true, nuts: h.frutosSecosConsumido === true };
}
function setHabits(date, alcohol, nuts) {
  state.habits[date] = { alcoholConsumido: !!alcohol, frutosSecosConsumido: !!nuts };
}
const cleanDay = (date) => { const h = habitsOf(date); return !h.alcohol && !h.nuts; };
/** Días limpios seguidos del reto actual, contando desde `date` hacia atrás. null = el reto aún no empieza. */
function cleanStreak(date = today()) {
  const start = state.settings.startDate;
  if (!start) return null;
  let d = [date, today(), addDays(start, DAYS - 1)].sort()[0];
  if (d < start) return null;
  let n = 0;
  while (d >= start && cleanDay(d)) { n++; d = addDays(d, -1); }
  return n;
}
function streakBadge(date) {
  const n = cleanStreak(date);
  const txt = n == null ? (state.settings.startDate ? `parte el ${fmtShort(state.settings.startDate)}` : '—') : `${n} ${n === 1 ? 'día' : 'días'}`;
  return `<div class="streak ${n ? 'on' : n === 0 ? 'zero' : ''}" data-streak="${date}"><span>${n ? '🔥' : n === 0 ? '↺' : '⏳'} Racha limpia: <b>${txt}</b></span>${n == null ? '' : `<span class="small muted">${n}/${DAYS}</span>`}</div>`;
}

/* ============================ Ayuno intermitente ============================ */
const fmtDur = (min) => `${Math.floor(min / 60)} h ${min % 60} min`;
const minutesBetween = (a, b) => Math.max(0, Math.floor((new Date(b) - new Date(a)) / 60000));
const hhmm = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dmhm = (iso) => `${fmtShort(ymd(new Date(iso)))} ${hhmm(iso)}`;
const fastsOf = (date) => state.ayunos.filter((f) => f.date === date).sort((a, b) => (a.fin < b.fin ? -1 : 1));
const lastFast = () => state.ayunos.reduce((best, f) => (!best || f.fin > best.fin ? f : best), null);
const fastElapsed = () => `En ayuno: ${fmtDur(minutesBetween(state.ayunoActivo.inicio, new Date()))}`;
function fastCard(date) {
  const act = state.ayunoActivo, last = lastFast(), done = fastsOf(date);
  const top = act
    ? `<div class="fast-live" id="fast-live">${fastElapsed()}</div>
      <p class="small muted">Iniciado el ${fmtShort(ymd(new Date(act.inicio)))} a las ${hhmm(act.inicio)}</p>
      <button class="btn primary block" data-action="fast-stop">🍽️ Romper ayuno</button>
      <button class="link-btn" data-action="fast-cancel">Cancelar este ayuno</button>`
    : '<button class="btn primary block" data-action="fast-start">⏱️ Iniciar ayuno</button>';
  const list = done.map((f) => `<div class="fast-done"><div class="grow"><b class="ok">✅ ${fmtDur(f.minutos)}</b>
      <div class="small muted">${dmhm(f.inicio)} → ${dmhm(f.fin)}</div></div>
      ${!act && f === last ? '<button class="link-btn" data-action="fast-undo">Deshacer</button>' : ''}</div>`).join('');
  return `<div class="card fast ${act ? 'active' : ''}" id="fast-card"><h2>Ayuno intermitente</h2>${top}${list}</div>`;
}
/** Redibuja solo la tarjeta, para no borrar lo que se esté escribiendo en «Registrar». */
function paintFast() {
  const c = $('#fast-card');
  if (c) c.outerHTML = fastCard(ui.nutDate);
}
function fastTick() {
  const el = $('#fast-live');
  if (el && state.ayunoActivo) el.textContent = fastElapsed();
}
let fastTap = 0; // evita que un doble toque inicie y rompa (o rompa e inicie) a la vez
function fastGuard() {
  const now = Date.now();
  if (Math.abs(now - fastTap) < 1500) return false;
  fastTap = now;
  return true;
}
const fastActions = {
  'fast-start': () => {
    if (!fastGuard() || state.ayunoActivo) return;
    state.ayunoActivo = { inicio: new Date().toISOString() };
    save(); paintFast(); toast(`Ayuno iniciado a las ${hhmm(state.ayunoActivo.inicio)}`);
  },
  'fast-stop': () => {
    if (!fastGuard() || !state.ayunoActivo) return;
    const fin = new Date(), { inicio } = state.ayunoActivo;
    const minutos = minutesBetween(inicio, fin);
    if (minutos < 1) return toast('Recién iniciado. Si fue un error, usa «Cancelar este ayuno»');
    const date = ymd(fin);
    state.ayunos.push({ id: uid(), inicio, fin: fin.toISOString(), minutos, date });
    state.ayunoActivo = null;
    save();
    // El ayuno queda en el día en que se rompe: si se estaba mirando otra fecha, se muestra esa.
    if (ui.nutDate !== date) { ui.nutDate = date; render(); } else paintFast();
    toast(`Ayuno completado: ${fmtDur(minutos)}`);
  },
  'fast-cancel': () => {
    if (!state.ayunoActivo || !confirm('¿Cancelar el ayuno en curso? No se guardará en el historial.')) return;
    state.ayunoActivo = null;
    save(); paintFast(); toast('Ayuno cancelado');
  },
  'fast-undo': () => {
    const f = lastFast();
    if (state.ayunoActivo || !f || !confirm(`¿Deshacer? El ayuno de ${fmtDur(f.minutos)} volverá a estar en curso desde el ${dmhm(f.inicio)}.`)) return;
    state.ayunos = state.ayunos.filter((x) => x !== f);
    state.ayunoActivo = { inicio: f.inicio };
    save(); paintFast(); toast('El ayuno sigue en curso');
  },
};
setInterval(fastTick, 10000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) fastTick(); });

/** "cumplida" o "no cumplida (consumí alcohol y frutos secos)" */
function cleanText(date) {
  const h = habitsOf(date);
  const what = [h.alcohol && 'alcohol', h.nuts && 'frutos secos'].filter(Boolean).join(' y ');
  return what ? `no cumplida (consumí ${what})` : 'cumplida';
}
function dayStatus(date) {
  const o = state.checks[date] || {};
  return {
    clean: cleanDay(date),
    train: o.train ?? trainedAuto(date),
    macros: o.macros ?? macrosAuto(date),
    manual: o.train != null || o.macros != null,
  };
}

/** Rutina elegida para una fecha. Si nunca se eligió, se deduce de lo registrado ese día. */
function dayRoutine(date) {
  const exists = (id) => state.routines.find((r) => r.id === currentId(id)) || null;
  if (date in state.dayRoutine) return exists(state.dayRoutine[date]);
  const l = state.logs.find((x) => x.date === date && logHasData(x) && exists(x.routineId));
  return l ? exists(l.routineId) : null;
}
/** Última fecha (anterior a `date`) en que se registró esta rutina. */
function lastRoutineDate(routineId, date) {
  let best = null;
  const ids = idsOf(routineId);
  for (const src of [state.logs, Object.values(state.ultimasSesiones)]) {
    for (const l of src) if (ids.includes(l.routineId) && l.date < date && logHasData(l) && (!best || l.date > best)) best = l.date;
    if (best) break;
  }
  return best;
}
const fmtSet = (s) => `${s.kg != null ? fmtN(s.kg, 2) + ' kg' : '—'} × ${s.clean ?? 0}${s.forced ? ` + ${s.forced}F` : ''}`;

/* ============================ Composición corporal ============================ */
const METRICS = {
  kg: { label: 'Peso', unit: 'kg', min: 20, max: 400 },
  fat: { label: '% Grasa', unit: '%', min: 1, max: 80 },
  muscle: { label: '% Músculo', unit: '%', min: 1, max: 90 },
  visceral: { label: 'Grasa visceral', unit: '', min: 1, max: 60 },
};
const CLASSIFY = {
  fat: (v) => (v < 12 ? ['Bajo', 'info'] : v < 22 ? ['En Forma', 'ok'] : v < 27 ? ['Alta', 'warn'] : ['Muy Alta', 'bad']),
  muscle: (v) => (v < 40 ? ['Insuficiente', 'bad'] : v <= 60 ? ['En Forma', 'ok'] : ['Excelente', 'info']),
  visceral: (v) => (v < 9 ? ['En Forma', 'ok'] : v <= 14 ? ['Alerta', 'warn'] : ['Peligro', 'bad']),
};
const THRESHOLDS = { fat: [12, 22, 27], muscle: [40, 60], visceral: [9, 14] };
const classify = (m, v) => (v == null || !CLASSIFY[m] ? null : CLASSIFY[m](v));
function pill(m, v) {
  const c = classify(m, v);
  return c ? `<span class="pill ${c[1]}">${c[0]}</span>` : '';
}
const fmtMetric = (m, v) => (v == null ? '—' : `${fmtN(v)}${METRICS[m].unit ? ' ' + METRICS[m].unit : ''}`);
/** Tarjetas con el último valor de cada métrica y su clasificación. */
function bodyStats() {
  if (!state.weights.length) return '<p class="muted">Sin mediciones. Registra tu peso y los datos de tu balanza.</p>';
  return `<div class="stat-grid">${Object.keys(METRICS).map((m) => {
    const l = latestMetric(m);
    let extra = '';
    if (m === 'kg' && l) {
      // Base: última medición hasta el inicio del reto actual (o la primera que exista).
      const all = state.weights.filter((w) => w.kg != null).sort((a, b) => (a.date < b.date ? -1 : 1));
      const first = all.filter((w) => state.settings.startDate && w.date <= state.settings.startDate).pop() || all[0];
      const d = l.v - first.kg;
      if (first.date !== l.date) extra = `<div class="small ${d <= 0 ? 'ok' : 'warn'}">${d > 0 ? '+' : ''}${fmtN(d)} kg desde el inicio del reto</div>`;
    }
    return `<div class="stat"><span class="muted small">${METRICS[m].label}</span>
      <b>${l ? fmtMetric(m, l.v) : '—'}</b>${l ? pill(m, l.v) : ''}${extra}
      ${l ? `<div class="small muted">${esc(fmtShort(l.date))}</div>` : ''}</div>`;
  }).join('')}</div>`;
}
/** Último valor registrado de una métrica: {date, v} */
function latestMetric(m) {
  let best = null;
  for (const w of state.weights) if (w[m] != null && (!best || w.date > best.date)) best = { date: w.date, v: w[m] };
  return best;
}

/* ============================ Navegación ============================ */
const TITLES = { hoy: 'Hoy', entrenar: 'Entrenar', nutricion: 'Nutrición', progreso: 'Progreso y ajustes' };

function setTab(tab) {
  pruneLogs();
  ui.tab = tab;
  $$('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  render();
  window.scrollTo(0, 0);
}

function render() {
  $('#title').textContent = TITLES[ui.tab];
  const n = challengeDay();
  $('#badge').textContent = n == null ? '' : n < 1 ? `Inicia el ${fmtShort(state.settings.startDate)}` : n > DAYS ? `¡${DAYS}/${DAYS}!` : dayLabel(n);
  const showTimer = ui.tab === 'entrenar';
  $('#timer').classList.toggle('hidden', !showTimer);
  document.body.classList.toggle('with-timer', showTimer);
  const v = $('#view');
  v.innerHTML = { hoy: viewHoy, entrenar: viewEntrenar, nutricion: viewNutricion, progreso: viewProgreso }[ui.tab]();
  if (ui.tab === 'progreso') drawWeightChart();
}

/* ============================ Componentes ============================ */
/** greenFrom/greenTo: rango (en fracción de la meta) en que la barra se pinta verde. */
function macroBar(label, val, goal, unit = 'g', extra = '', greenFrom = 0.9, greenTo = 1.1) {
  const pct = goal ? Math.round((val / goal) * 100) : 0;
  const ratio = goal ? val / goal : 0;
  const rest = goal - val;
  const cls = !goal ? '' : ratio >= greenFrom && ratio <= greenTo ? 'done' : ratio > greenTo ? 'over' : '';
  const restTxt = !goal ? '' : rest >= 0
    ? `<span class="muted">Faltan ${fmtN(rest, 0)} ${unit}</span>`
    : `<span class="warn">Exceso ${fmtN(-rest, 0)} ${unit}</span>`;
  return `<div class="macro">
    <div class="row between"><span><b>${label}</b> ${fmtN(val, 0)} / ${fmtN(goal, 0)} ${unit}</span><span>${restTxt} · <b>${pct}%</b></span></div>
    <div class="bar ${cls}"><i style="width:${Math.min(pct, 100)}%"></i></div>${extra}
  </div>`;
}

/** Resumen del cardio de una fecha: { min, kcal, items } o null. */
function cardioOf(date) {
  const items = state.cardio.filter((c) => c.date === date);
  if (!items.length) return null;
  return { items, min: items.reduce((a, c) => a + num(c.minutes), 0), kcal: items.reduce((a, c) => a + num(c.kcal), 0) };
}
function macroBars(date) {
  const t = totals(date), g = state.settings.goals;
  const gk = num(g.kcal);
  // Misma regla que el calendario: macros "completo" si kcal entre 90–110 % de la meta y proteína ≥ 90 %.
  let extra = gk ? `<div class="bar-note">Zona verde (90–110%): ${fmtN(Math.round(gk * 0.9), 0)}–${fmtN(Math.round(gk * 1.1), 0)} kcal</div>` : '';
  const cd = cardioOf(date);
  if (cd) extra += `<div class="bar-note cardio-note">🏃 Cardio ${date === today() ? 'hoy' : 'este día'}: ${fmtN(cd.min, 0)} min (~${fmtN(cd.kcal, 0)} kcal estimadas) · solo informativo, no cambia tu meta</div>`;
  return macroBar('Calorías', t.kcal, gk, 'kcal', extra) +
    macroBar('Proteínas', t.pt, num(g.pt), 'g', '', 0.9, Infinity) +
    macroBar('Carbohidratos', t.ch, num(g.ch)) +
    macroBar('Grasas', t.gr, num(g.gr));
}

/* ============================ Vista: Hoy ============================ */
function viewHoy() {
  const d = today();
  const n = challengeDay(d);
  let reto;
  if (n == null) {
    reto = `<div class="card"><h2>🏁 Configura tu reto</h2>
      <p class="muted">Define la fecha de inicio para activar el contador de ${DAYS} días.</p>
      <label class="f">Fecha de inicio<input type="date" data-field="startDate" value="${d}"></label>
      <button class="btn primary block" data-action="start-today">Empezar hoy</button></div>`;
  } else if (n < 1) {
    const sd = state.settings.startDate, left = 1 - n;
    reto = `<div class="card prep"><div class="muted small">${esc(fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
      <h2 class="mt">🚀 Inicia el ${fmtFull(sd)} — ${APP_NAME}</h2>
      <p>${left === 1 ? '<b>Mañana es tu Día 1.</b>' : `Faltan <b>${left} días</b> para tu Día 1.`} El Día ${DAYS} será el ${fmtFull(addDays(sd, DAYS - 1))}.</p>
      <p class="small muted">Mientras tanto puedes registrar con normalidad: queda en tu historial, pero no cuenta para el reto.</p></div>`;
  } else {
    const shown = Math.min(n, DAYS);
    const msg = n > DAYS ? '¡Reto completado! 🎉' : n === DAYS ? 'Último día' : `${DAYS - n} ${DAYS - n === 1 ? 'día restante' : 'días restantes'}`;
    reto = `<div class="card">
      <div class="row between"><div><div class="small"><b class="accent-t">${APP_NAME}</b> <span class="muted">· ${esc(fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' }))}</span></div>
      <div class="big">Día ${shown}<span class="muted" style="font-size:18px">/${DAYS}</span></div></div>
      <div class="right small muted">${msg}</div></div>
      <div class="bar mt"><i style="width:${(shown / DAYS) * 100}%"></i></div></div>`;
  }

  const st = dayStatus(d);
  const status = `<div class="card"><h2>Cumplimiento de hoy</h2><div class="stat-grid">
    <div class="stat"><span class="muted small">Entrenamiento</span><b class="${st.train ? 'ok' : 'muted'}">${st.train ? '✅ Hecho' : '— Pendiente'}</b></div>
    <div class="stat"><span class="muted small">Meta de macros</span><b class="${st.macros ? 'ok' : 'muted'}">${st.macros ? '✅ Cumplida' : '— Pendiente'}</b></div>
    <div class="stat" style="grid-column:1/-1"><span class="muted small">Meta limpia (sin alcohol ni frutos secos)</span><b class="${st.clean ? 'ok' : 'bad'}">${st.clean ? '✅ Cumplida' : '❌ No cumplida'}</b></div>
  </div></div>`;

  const r = dayRoutine(d);
  const done = r ? r.exercises.filter((e) => { const l = findLog(d, e.id); return l && logHasData(l); }).length : 0;
  const cardioToday = state.cardio.filter((c) => c.date === d);
  const train = `<div class="card"><h2>🏋️ Entrenamiento del día</h2>${r
    ? `<div class="row between mb"><div><b>${esc(r.name)}</b><div class="small muted">${done}/${r.exercises.length} ejercicios registrados</div></div></div>
       <button class="btn primary block" data-action="go-train">Ir a entrenar</button>`
    : cardioToday.length
      ? `<p class="ok" style="margin:0 0 6px"><b>✅ Cardio completado hoy</b> <span class="muted">(pesas opcionales)</span></p>
       <ul class="list cardio-sum">${cardioToday.map((c) => `<li class="small">❤️ ${esc(c.type)} · ${fmtN(c.minutes, 0)} min · ${esc(c.zone)}${num(c.kcal) ? ` · ~${fmtN(c.kcal, 0)} kcal` : ''}</li>`).join('')}</ul>
       <button class="btn sm block mt" data-action="${state.routines.length ? 'go-pick' : 'go-edit'}">${state.routines.length ? '📋 Elegir rutina de pesas' : 'Crear rutina de pesas'}</button>`
    : state.routines.length
      ? `<p class="muted">Aún no eliges rutina para hoy.</p>
       <button class="btn primary block" data-action="go-pick">📋 Elegir rutina</button>`
      : `<p class="muted">Aún no tienes rutinas. Crea tu librería de rutinas.</p>
       <button class="btn primary block" data-action="go-edit">Crear rutina</button>`}
    ${r && cardioToday.length ? `<p class="small muted mt">Cardio hoy: ${cardioToday.map((c) => `${esc(c.type)} ${fmtN(c.minutes, 0)} min`).join(', ')}</p>` : ''}
  </div>`;

  const nut = `<div class="card"><h2>🍽️ Macros de hoy</h2>${macroBars(d)}
    <button class="btn block" data-action="go-nut">Registrar comida</button></div>`;

  const weight = `<div class="card"><div class="row between mb"><h2 style="margin:0">⚖️ Cuerpo</h2>
    <button class="btn sm" data-action="weight-modal">+ Medición</button></div>${bodyStats()}</div>`;

  const ai = `<div class="card"><h2>🤖 Resumen del día</h2>
    <p class="small muted">Texto limpio con comidas, macros, fuerza, cardio y peso de hoy, listo para pegar en Gemini u otra IA.</p>${aiButtons(d)}</div>`;
  return reto + status + train + nut + weight + ai;
}

/* ============================ Vista: Entrenar ============================ */
function viewEntrenar() {
  const date = ui.trainDate;
  const r = ui.editing ? null : dayRoutine(date);

  const header = `<div class="card">
    <label class="f">Fecha de la sesión<input type="date" data-field="trainDate" value="${date}"></label>
    ${ui.editing ? '' : `<button class="btn primary block" data-action="pick-modal">${r ? '🔄 Cambiar rutina' : '📋 ELEGIR RUTINA'}</button>`}
    <button class="btn sm block mt" data-action="edit-toggle">${ui.editing ? '✔ Terminar edición' : '📚 Mi librería de rutinas (crear / editar)'}</button>
  </div>`;

  let body;
  if (ui.editing) body = viewEditRoutines();
  else if (!state.routines.length) body = `<div class="card empty">Tu librería de rutinas está vacía.<br><br>
      <button class="btn primary" data-action="go-edit">Crear mi primera rutina</button></div>`;
  else if (!r) body = `<div class="card empty">No hay rutina elegida para el <b>${esc(fmtDate(date))}</b>.<br>
      Pulsa «ELEGIR RUTINA» para escoger una de tu librería.</div>`;
  else {
    const last = lastRoutineDate(r.id, date);
    body = `<div class="card"><h2>${esc(r.name)} <span class="tag">${esc(fmtDate(date))}</span></h2>
      ${viewPrevSummary(r, date, last)}
      ${r.exercises.length ? viewExerciseList(date, r)
        : '<p class="empty">Esta rutina no tiene ejercicios. Agrégalos en «Mi librería de rutinas».</p>'}</div>`;
  }
  return header + body + viewCardio(date);
}

/** Resumen de lo que se hizo la última vez con esta rutina (pesos y reps por ejercicio). */
function viewPrevSummary(r, date, last) {
  if (!last) return '<p class="small muted">Primera vez con esta rutina: aún no hay registros anteriores.</p>';
  const rows = r.exercises.map((ex) => {
    const p = prevLog(date, ex.id);
    if (!p) return `<li><div class="grow"><b>${esc(ex.name)}</b><div class="small muted">Sin registros anteriores</div></div></li>`;
    const a = rangeAdvice(ex, p.sets.find(setHasData));
    return `<li><div class="grow"><b>${esc(ex.name)}</b> <span class="small muted">${esc(fmtShort(p.date))}${ex.reps ? ` · obj. ${esc(ex.reps)}` : ''}</span>
      <div class="small accent-t">${p.sets.filter(setHasData).map(fmtSet).join(' · ')}</div>
      ${a ? `<div class="advice ${a[0]}">${esc(a[1])}</div>` : ''}</div></li>`;
  }).join('');
  return `<details class="prev-box" ${ui.prevOpen ? 'open' : ''}><summary>📊 Última vez: <b>${esc(fmtDate(last))}</b> (hace ${diffDays(last, date)} días) — ver pesos y reps</summary>
    <ul class="list">${rows}</ul>
    <p class="small muted">Formato: peso × reps limpias + forzadas (F). También verás el dato anterior encima de cada serie.</p></details>`;
}

function pickRoutineModal(date) {
  if (!state.routines.length) { ui.editing = true; actions.radd(); return setTab('entrenar'); }
  const cur = dayRoutine(date);
  openModal(`<h2>Elegir rutina · ${esc(fmtDate(date))}</h2>
    <div class="pick-list">${state.routines.map((r) => {
      const last = lastRoutineDate(r.id, date);
      return `<label class="pick"><input type="radio" name="rid" value="${r.id}" ${cur?.id === r.id ? 'checked' : ''}>
        <span class="grow"><b>${esc(r.name)}</b><span class="small muted" style="display:block">${r.exercises.length} ejercicios · ${last ? `última vez ${esc(fmtShort(last))}` : 'nunca realizada'}</span></span></label>`;
    }).join('')}
      <label class="pick"><input type="radio" name="rid" value="" ${cur ? '' : 'checked'}><span class="grow muted">Sin rutina / descanso</span></label>
    </div>${modalButtons('Elegir')}`, (b) => {
    const id = b.querySelector('[name=rid]:checked')?.value || null;
    if (cur && cur.id !== id && cur.exercises.some((e) => { const l = findLog(date, e.id); return l && logHasData(l); })
      && !confirm(`Ya registraste series de «${cur.name}» este día. Esos datos se conservan en el historial, pero dejarás de verlos aquí. ¿Cambiar de rutina?`)) return;
    state.dayRoutine[date] = id;
    ui.open.clear();
    save(); render();
    if (id) toast(`Rutina para el ${fmtShort(date)}: ${state.routines.find((r) => r.id === id).name}`);
  });
}

/** Lista de ejercicios con encabezados de bloque y súper series agrupadas. */
function viewExerciseList(date, r) {
  let html = '', lastBlock = null;
  const ex = r.exercises;
  // Dos ejercicios SS seguidos van juntos si comparten grupo (ssg) o, sin grupo, el mismo bloque.
  const same = (a, b) => a && b && a.ss && b.ss && (a.ssg || b.ssg ? a.ssg === b.ssg : (a.block || '') === (b.block || ''));
  ex.forEach((e, i) => {
    const ssPrev = same(ex[i - 1], e), ssNext = same(e, ex[i + 1]);
    if (!ssPrev) {
      // Encabezado: si la súper serie abarca varios bloques, se muestran juntos ("Deltoides Medio + Deltoides Posterior").
      const group = [e];
      for (let j = i; same(ex[j], ex[j + 1]); j++) group.push(ex[j + 1]);
      const label = [...new Set(group.map((g) => g.block).filter(Boolean))].join(' + ');
      if (label && label !== lastBlock) html += `<div class="block-h">${esc(label)}</div>`;
      lastBlock = label || null;
    }
    if (e.ss && !ssPrev && ssNext) html += '<div class="ss-label">🔗 Súper serie: sin descanso entre estos ejercicios</div>';
    html += viewExercise(date, e, e.ss && (ssPrev || ssNext) ? `ss ${ssNext ? 'ss-cont' : ''}` : '');
  });
  return html;
}

function viewExercise(date, ex, extraCls = '') {
  const open = ui.open.has(ex.id);
  const log = findLog(date, ex.id);
  const prev = prevLog(date, ex.id);
  const done = log && logHasData(log);
  const n = log ? log.sets.length : defaultSetCount(date, ex.id);
  const sets = log ? log.sets : Array.from({ length: n }, () => ({}));

  let inner = '';
  if (open) {
    const refTxt = (s) => (setHasData(s)
      ? `Anterior: ${s.kg != null ? fmtN(s.kg, 2) + ' kg' : '—'} · ${s.clean ?? 0} L · ${s.forced ?? 0} F`
      : '');
    inner = `<div class="ex-body">
      <div class="small muted mb">${prev ? `Última sesión: <b>${esc(fmtDate(prev.date))}</b>` : 'Sin sesión anterior registrada'}</div>
      ${prev && prev.notes ? `<div class="prev-note">📝 ${esc(prev.notes)}</div>` : ''}
      <div class="set-labels"><span>#</span><span>Peso (kg)</span><span>Limpias ${esc(cadOf(ex))}</span><span>Forzadas</span></div>
      ${sets.map((s, i) => `<div class="set">
        <div class="ref">${esc(refTxt(prev?.sets[i]))}</div>
        ${(() => { const a = rangeAdvice(ex, prev?.sets[i]); return a ? `<div class="advice ${a[0]}">${esc(a[1])}</div>` : ''; })()}
        <div class="inputs"><span class="n">${i + 1}</span>
          <input inputmode="decimal" autocomplete="off" data-field="set" data-ex="${ex.id}" data-i="${i}" data-k="kg" value="${fmtN(s.kg, 2)}" placeholder="kg">
          <input inputmode="numeric" autocomplete="off" data-field="set" data-ex="${ex.id}" data-i="${i}" data-k="clean" value="${s.clean ?? ''}" placeholder="reps">
          <input inputmode="numeric" autocomplete="off" data-field="set" data-ex="${ex.id}" data-i="${i}" data-k="forced" value="${s.forced ?? ''}" placeholder="reps">
        </div><div class="live" data-live="${ex.id}-${i}">${liveBadge(ex, s.clean)}</div></div>`).join('')}
      <div class="row mb">
        <button class="btn sm grow" data-action="set-add" data-ex="${ex.id}">+ Serie</button>
        <button class="btn sm grow" data-action="set-del" data-ex="${ex.id}" ${n <= 1 ? 'disabled' : ''}>− Serie</button>
      </div>
      <label class="f">Notas del ejercicio
        <textarea data-field="exnote" data-ex="${ex.id}" placeholder="Sensaciones, ajustes de máquina, técnica…">${esc(log?.notes || '')}</textarea></label>
    </div>`;
  }
  const meta = [ex.reps ? `Rango: ${esc(fmtRange(ex))} reps` : '', `Cadencia: ${esc(cadOf(ex))}`].join(' | ')
    + (ex.ss ? ' <span class="tag ss-tag">SS</span>' : '');
  return `<div class="ex ${extraCls}" id="ex-${ex.id}">
    <button class="ex-head" data-action="toggle-ex" data-id="${ex.id}">
      <span class="done-dot ${done ? 'on' : ''}"></span><span class="name">${esc(ex.name)}${meta ? `<span class="ex-meta">${meta}</span>` : ''}</span>
      <span class="muted">${open ? '▴' : '▾'}</span></button>${inner}</div>`;
}

function viewEditRoutines() {
  const rs = state.routines;
  return `<div class="card"><h2>📚 Mi librería de rutinas</h2>
    <p class="small muted">Los cambios se guardan automáticamente. Borrar un ejercicio no elimina su historial.</p>
    ${rs.map((r, i) => `<div class="edit-day">
      <div class="row"><input class="grow" data-field="rname" data-id="${r.id}" value="${esc(r.name)}" aria-label="Nombre de la rutina" placeholder="Ej. Rutina Torso">
        <button class="icon-btn" data-action="rmove" data-id="${r.id}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Subir">↑</button>
        <button class="icon-btn" data-action="rmove" data-id="${r.id}" data-d="1" ${i === rs.length - 1 ? 'disabled' : ''} aria-label="Bajar">↓</button>
        <button class="icon-btn danger" data-action="rdel" data-id="${r.id}" aria-label="Eliminar rutina">🗑</button></div>
      ${r.exercises.map((e, j) => `<div class="edit-ex-wrap"><div class="edit-ex">
        <input class="grow" data-field="exname" data-rid="${r.id}" data-id="${e.id}" value="${esc(e.name)}" aria-label="Nombre del ejercicio">
        <button class="icon-btn" data-action="exmove" data-rid="${r.id}" data-id="${e.id}" data-d="-1" ${j === 0 ? 'disabled' : ''} aria-label="Subir">↑</button>
        <button class="icon-btn" data-action="exmove" data-rid="${r.id}" data-id="${e.id}" data-d="1" ${j === r.exercises.length - 1 ? 'disabled' : ''} aria-label="Bajar">↓</button>
        <button class="icon-btn danger" data-action="exdel" data-rid="${r.id}" data-id="${e.id}" aria-label="Eliminar ejercicio">✕</button></div>
        <div class="edit-props">
          <input data-field="exprop" data-prop="block" data-rid="${r.id}" data-id="${e.id}" value="${esc(e.block || '')}" placeholder="Bloque (opcional)" aria-label="Bloque">
          <input data-field="exprop" data-prop="reps" data-rid="${r.id}" data-id="${e.id}" value="${esc(e.reps || '')}" placeholder="Reps: 6 a 10" aria-label="Rango de repeticiones">
          <input data-field="exprop" data-prop="cad" data-rid="${r.id}" data-id="${e.id}" value="${esc(e.cad || '')}" placeholder="Cadencia 4-2-4" aria-label="Cadencia">
          <input data-field="exprop" data-prop="sets" data-rid="${r.id}" data-id="${e.id}" value="${e.sets ?? ''}" inputmode="numeric" placeholder="Series" aria-label="Series por defecto">
          <label class="ss-check"><input type="checkbox" data-field="exprop" data-prop="ss" data-rid="${r.id}" data-id="${e.id}" ${e.ss ? 'checked' : ''}> SS</label>
        </div></div>`).join('')}
      <button class="btn sm mt" data-action="exadd" data-rid="${r.id}">+ Ejercicio</button>
    </div>`).join('')}
    <button class="btn primary block" data-action="radd">+ Nueva rutina</button>
    ${PRESET_ROUTINES.some((p) => !rs.some((r) => r.id === p.id)) ? '<button class="btn block mt" data-action="presets-restore">↺ Restaurar rutinas Heavy Duty (Sana)</button>' : ''}
    <p class="small muted mt">Bloque, rango de reps (ej. «6 a 10»), cadencia (por defecto 4-2-4), series y SS (súper serie) son opcionales.</p></div>`;
}

function viewCardio(date) {
  const list = state.cardio.filter((c) => c.date === date);
  const types = [...new Set([...CARDIO_TYPES, ...state.cardio.map((c) => c.type)])];
  return `<div class="card"><h2>❤️ Cardio</h2>
    <label class="f">Tipo de actividad<input id="c-type" list="cardio-types" placeholder="Ej. Bicicleta estática"></label>
    <datalist id="cardio-types">${types.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
    <div class="grid3">
      <label class="f">Duración (min)<input id="c-min" inputmode="decimal" placeholder="30"></label>
      <label class="f">Zona<select id="c-zone">${['Z1', 'Z2', 'Z3', 'Z4', 'Z5'].map((z) => `<option ${z === 'Z2' ? 'selected' : ''}>${z}</option>`).join('')}</select></label>
      <label class="f">kcal estimadas<input id="c-kcal" inputmode="decimal" placeholder="250"></label>
    </div>
    <button class="btn primary block" data-action="cardio-add">Añadir cardio</button>
    ${list.length ? `<ul class="list mt">${list.map((c) => `<li><div class="grow"><b>${esc(c.type)}</b>
      <div class="small muted">${fmtN(c.minutes, 0)} min · ${esc(c.zone)} · ${fmtN(c.kcal, 0)} kcal</div></div>
      <button class="icon-btn danger" data-action="cardio-del" data-id="${c.id}" aria-label="Eliminar">🗑</button></li>`).join('')}</ul>` : ''}
  </div>`;
}

/* ============================ Vista: Nutrición ============================ */
function mealPreview(pt, ch, gr, f) {
  if (!validFactor(f)) return '<span class="warn">Factor no válido. Usa por ejemplo 1, 2/3, 1,5 o 0.5</span>';
  const k = (v) => r1(num(v) * f);
  return `<div class="row between"><span class="muted small">A registrar${f !== 1 ? ` (× ${factorLabel(f)})` : ''}</span>
    <span class="kcal-live">${fmtN(kcalOf(k(pt), k(ch), k(gr)), 0)} kcal</span></div>
    <div class="small">PT <b>${fmtN(k(pt))}</b> · CH <b>${fmtN(k(ch))}</b> · GR <b>${fmtN(k(gr))}</b> g</div>`;
}
function refreshMealPreview() {
  const out = $('#m-preview');
  if (!out) return;
  const f = parseFactor($('#m-factor').value);
  out.innerHTML = mealPreview($('#m-pt').value, $('#m-ch').value, $('#m-gr').value, f);
  $$('.factor-chips .chip').forEach((c) => c.classList.toggle('active', validFactor(f) && Math.abs(parseFactor(c.dataset.f) - f) < 0.005));
}
const habitChecks = (date) => {
  const h = habitsOf(date);
  return `<div class="habits">
    <label class="habit"><input type="checkbox" name="alcohol" data-field="habit" data-date="${date}" ${h.alcohol ? 'checked' : ''}> Consumí alcohol</label>
    <label class="habit"><input type="checkbox" name="nuts" data-field="habit" data-date="${date}" ${h.nuts ? 'checked' : ''}> Consumí frutos secos</label></div>`;
};
const habitStatus = (date) => (cleanDay(date)
  ? '<span class="ok"><b>✅ Meta limpia cumplida</b></span> <span class="muted">· sin alcohol ni frutos secos</span>'
  : `<span class="bad"><b>❌ Meta limpia ${esc(cleanText(date))}</b></span>`);
function viewNutricion() {
  const date = ui.nutDate;
  const moments = state.settings.moments;
  if (!ui.moment || !moments.includes(ui.moment)) ui.moment = moments[0];
  const g = state.settings.goals;
  const meals = state.meals.filter((m) => m.date === date);
  const groups = [...new Set([...moments, ...meals.map((m) => m.moment)])];

  const head = `<div class="card">
    <label class="f">Fecha<input type="date" data-field="nutDate" value="${date}"></label>
    ${streakBadge(date)}
    ${macroBars(date)}
    <h3>Control diario</h3>
    ${habitChecks(date)}
    <p class="small habit-status" id="habit-status">${habitStatus(date)}</p>
    ${aiButtons(date)}</div>`;

  const form = `<div class="card" data-kcalform><h2>➕ Registrar</h2>
    <div class="grid2">
      <label class="f">Momento<select data-field="moment">${moments.map((m) => `<option ${m === ui.moment ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></label>
      <label class="f">Alimento / preparación<input name="name" id="m-name" placeholder="Opcional"></label>
    </div>
    <div class="grid3">
      <label class="f">PT (g)<input name="pt" id="m-pt" inputmode="decimal" placeholder="0"></label>
      <label class="f">CH (g)<input name="ch" id="m-ch" inputmode="decimal" placeholder="0"></label>
      <label class="f">GR (g)<input name="gr" id="m-gr" inputmode="decimal" placeholder="0"></label>
    </div>
    <p class="small muted" style="margin:-2px 0 8px">Ingresa los macros de 1 porción (como en la etiqueta) y elige cuánto comiste.</p>
    <div class="grid2">
      <label class="f">Tamaño de porción (opcional)<input id="m-portion" placeholder="Ej. 3 galletas, 100 g"></label>
      <label class="f">Cantidad consumida / factor<input id="m-factor" inputmode="decimal" value="1" placeholder="1, 2/3, 1,5" autocomplete="off"></label>
    </div>
    <div class="chips factor-chips mb">${FACTORS.map((f) => `<button class="chip ${f === '1' ? 'active' : ''}" data-action="factor" data-f="${f}">${f.replace('.', ',')}</button>`).join('')}</div>
    <div class="preview" id="m-preview">${mealPreview(0, 0, 0, 1)}</div>
    <label class="row small mb" style="gap:10px"><input type="checkbox" id="m-save" style="width:22px;min-height:22px"> Guardar también en el catálogo (1 porción)</label>
    <button class="btn primary block" data-action="meal-add">Añadir al registro</button>
  </div>`;

  const catalog = `<div class="card"><div class="row between"><h2 style="margin:0">⭐ Catálogo frecuente</h2>
      <button class="btn sm" data-action="food-modal">+ Nuevo</button></div>
    <p class="small muted">Toca <b>+</b> para añadirlo a «<span id="moment-hint">${esc(ui.moment)}</span>».</p>
    ${state.foods.length ? `<div class="cat-tools">
      <input type="search" data-field="foodq" value="${esc(ui.foodQuery)}" placeholder="🔍 Buscar alimento…" aria-label="Buscar en el catálogo" autocomplete="off">
    </div>
    <div class="chips mult mb" role="group" aria-label="Porción a añadir"><span class="small muted mult-l">Porción:</span>${FACTORS.map((m) => `<button class="chip ${Math.abs(ui.mult - parseFactor(m)) < 0.005 ? 'active' : ''}" data-action="mult" data-m="${m}">${m.replace('.', ',')}</button>`).join('')}</div>
    <ul class="list" id="food-list">${state.foods.map((f) => `<li data-name="${esc(normTxt(f.name))}" ${foodMatches(f) ? '' : 'hidden'}>
      <button class="icon-btn" style="color:var(--accent);font-size:20px" data-action="food-add" data-id="${f.id}" aria-label="Añadir">+</button>
      <div class="grow"><b>${esc(f.name)}</b><div class="small muted">PT ${fmtN(num(f.pt))} · CH ${fmtN(num(f.ch))} · GR ${fmtN(num(f.gr))} · ${fmtN(kcalOf(f.pt, f.ch, f.gr), 0)} kcal</div></div>
      <button class="icon-btn" data-action="food-modal" data-id="${f.id}" aria-label="Editar">✏️</button>
      <button class="icon-btn danger" data-action="food-del" data-id="${f.id}" aria-label="Eliminar">🗑</button></li>`).join('')}</ul>
      <p class="empty small" id="food-none" ${state.foods.some(foodMatches) ? 'hidden' : ''}>Sin resultados.</p>`
      : '<p class="empty">Guarda aquí tus alimentos o comidas habituales.</p>'}
  </div>`;

  const log = `<div class="card"><h2>📋 Registro del día</h2>${meals.length ? groups.map((gname) => {
    const items = meals.filter((m) => m.moment === gname);
    if (!items.length) return '';
    const k = items.reduce((a, m) => a + kcalOf(m.pt, m.ch, m.gr), 0);
    return `<h3>${esc(gname)} <span class="tag">${fmtN(k, 0)} kcal</span></h3><ul class="list">${items.map((m) => `<li>
      <div class="grow"><b>${esc(m.name || gname)}</b><div class="small muted">PT ${fmtN(num(m.pt))} · CH ${fmtN(num(m.ch))} · GR ${fmtN(num(m.gr))} · ${fmtN(kcalOf(m.pt, m.ch, m.gr), 0)} kcal</div></div>
      <button class="icon-btn danger" data-action="meal-del" data-id="${m.id}" aria-label="Eliminar">🗑</button></li>`).join('')}</ul>`;
  }).join('') : '<p class="empty">Sin comidas registradas este día.</p>'}</div>`;

  const goals = `<details class="card" data-kcalform><summary>🎯 Metas diarias</summary>
    <div class="grid2">
      <label class="f">Proteínas (g)<input name="pt" id="g-pt" inputmode="decimal" value="${fmtN(num(g.pt))}"></label>
      <label class="f">Carbohidratos (g)<input name="ch" id="g-ch" inputmode="decimal" value="${fmtN(num(g.ch))}"></label>
      <label class="f">Grasas (g)<input name="gr" id="g-gr" inputmode="decimal" value="${fmtN(num(g.gr))}"></label>
      <label class="f">Calorías (kcal)<input id="g-kcal" inputmode="decimal" value="${fmtN(num(g.kcal), 0)}"></label>
    </div>
    <p class="small muted">Según macros: <b><span data-kcal-out>${fmtN(kcalOf(g.pt, g.ch, g.gr), 0)}</span> kcal</b>
      <button class="btn sm" data-action="goals-frommacros" style="margin-left:6px">Usar este valor</button></p>
    <label class="f">Momentos del día (separados por coma)<input id="g-moments" value="${esc(moments.join(', '))}"></label>
    <button class="btn primary block" data-action="goals-save">Guardar metas</button>
  </details>`;

  return head + fastCard(date) + form + log + catalog + goals;
}

/* ============================ Vista: Progreso ============================ */
function viewProgreso() {
  const s = state.settings;
  const t = today();
  let cal = '';
  if (s.startDate) {
    let cells = '';
    let full = 0;
    for (let i = 0; i < DAYS; i++) {
      const d = addDays(s.startDate, i);
      const st = dayStatus(d);
      const fut = d > t;
      const all = st.macros && st.train && st.clean;
      if (!fut && all) full++;
      const cls = fut ? 'future' : all ? 'full' : st.train || st.macros ? 'half' : '';
      const yn = (v) => (v ? 'cumplida' : 'no cumplida');
      const label = `Día ${i + 1}, ${fmtShort(d)}${fut ? '' : `: macros ${yn(st.macros)}, ejercicio ${st.train ? 'hecho' : 'pendiente'}, meta limpia ${yn(st.clean)}`}`;
      cells += `<button class="${cls} ${d === t ? 'today' : ''}" data-action="day-modal" data-date="${d}" aria-label="${label}">
        <span class="d">${i + 1}</span><span class="m">${fmtShort(d)}</span><span class="dots">${fut ? '<i></i><i></i><i></i>'
          : `<i class="${st.macros ? 'g-mac' : ''}"></i><i class="${st.train ? 'g-trn' : ''}"></i><i class="${st.clean ? 'g-cln' : 'g-no'}"></i>`}</span>
        ${st.manual ? '<span class="small muted" style="font-size:9px">manual</span>' : ''}</button>`;
    }
    cal = `<div class="card"><div class="row between"><h2 style="margin:0">📅 Calendario del reto</h2><span class="tag">${t < s.startDate ? `Inicia el ${fmtShort(s.startDate)}` : `${full}/${DAYS} completos`}</span></div>
      ${streakBadge(t)}
      <div class="cal mt">${cells}</div>
      <div class="legend"><span class="dots"><i class="g-mac"></i> 1. Macros</span><span class="dots"><i class="g-trn"></i> 2. Ejercicio</span><span class="dots"><i class="g-cln"></i> 3. Meta limpia</span><span class="dots"><i class="g-no"></i> Consumí alcohol o frutos secos</span><span class="ok">■ Las 3 metas</span><span class="warn">■ Parcial</span></div>
      <p class="small muted">Automático: ejercicio si hay series o cardio registrados; macros si las kcal están entre 90–110 % de la meta y la proteína ≥ 90 %; meta limpia si no marcaste alcohol ni frutos secos. Toca un día para marcarlo manualmente.</p></div>`;
  }

  const reto = `<div class="card"><h2>🏁 ${APP_NAME}</h2>
    <label class="f">Fecha de inicio<input type="date" data-field="startDate" value="${s.startDate || ''}"></label>
    ${s.startDate ? `<p class="small muted">Del ${esc(fmtDate(s.startDate, { day: 'numeric', month: 'long' }))} al ${esc(fmtDate(addDays(s.startDate, DAYS - 1), { day: 'numeric', month: 'long', year: 'numeric' }))}</p>` : '<p class="small muted">Elige la fecha de inicio para ver el calendario.</p>'}
    <button class="btn block" data-action="new-challenge">🔄 Iniciar nuevo ${APP_NAME}</button>
  </div>`;

  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const arch = state.archivoRetosAnteriores;
  const archive = arch.length ? `<div class="card"><h2>📦 Retos anteriores</h2>
    <p class="small muted">Copias de tus ciclos anteriores. También van incluidas en el respaldo JSON.</p>
    ${[...arch].reverse().map((a) => {
      const days = new Set([...a.logs.filter(logHasData), ...a.cardio].map((x) => x.date)).size;
      const btn = (k, l, n) => (n ? `<button class="btn sm" data-action="csv" data-k="${k}" data-arch="${a.id}">${l}</button>` : '');
      return `<details class="arch"><summary><b>${esc(fmtDate(a.inicio, { day: 'numeric', month: 'short', year: 'numeric' }))} – ${esc(fmtDate(a.fin, { day: 'numeric', month: 'short', year: 'numeric' }))}</b>
        <span class="small muted" style="display:block">${count(days, 'día con ejercicio', 'días con ejercicio')} · ${count(a.meals.length, 'comida', 'comidas')}</span></summary>
        <div class="row wrap mt">${btn('entrenamiento', 'CSV Entrenamiento', a.logs.length)}${btn('cardio', 'CSV Cardio', a.cardio.length)}${btn('nutricion', 'CSV Nutrición', a.meals.length)}${btn('control', 'CSV Control limpio', a.controlLimpio)}${btn('ayuno', 'CSV Ayuno', a.ayunos?.length)}
        <button class="btn sm" data-action="arch-json" data-arch="${a.id}">JSON</button></div></details>`;
    }).join('')}</div>` : '';

  const ws = [...state.weights].sort((a, b) => (a.date < b.date ? 1 : -1));
  const weight = `<div class="card"><div class="row between mb"><h2 style="margin:0">⚖️ Peso y composición corporal</h2>
      <button class="btn sm primary" data-action="weight-modal">+ Medición</button></div>
    ${bodyStats()}
    <div class="chips mt">${Object.keys(METRICS).map((m) => `<button class="chip ${ui.chartMetric === m ? 'active' : ''}" data-action="chart-metric" data-m="${m}">${METRICS[m].label}</button>`).join('')}</div>
    <div class="chart mt" id="wchart"></div>
    ${ws.length ? `<h3>Historial</h3><ul class="list">${ws.map((w) => {
      const prevKg = ws.find((x) => x.date < w.date && x.kg != null);
      const d = w.kg != null && prevKg ? w.kg - prevKg.kg : null;
      const parts = ['fat', 'muscle', 'visceral'].filter((m) => w[m] != null)
        .map((m) => `<span class="small">${METRICS[m].label}: <b>${fmtMetric(m, w[m])}</b> ${pill(m, w[m])}</span>`).join('');
      return `<li><div class="grow"><div><b>${w.kg != null ? fmtN(w.kg) + ' kg' : '—'}</b> <span class="small muted">${esc(fmtDate(w.date))}</span>
        ${d != null ? `<span class="small ${d <= 0 ? 'ok' : 'warn'}"> ${d > 0 ? '+' : ''}${fmtN(d)}</span>` : ''}</div>
        ${parts ? `<div class="metric-line">${parts}</div>` : ''}</div>
        <button class="icon-btn" data-action="weight-modal" data-id="${w.id}" aria-label="Editar">✏️</button>
        <button class="icon-btn danger" data-action="weight-del" data-id="${w.id}" aria-label="Eliminar">🗑</button></li>`;
    }).join('')}</ul>` : ''}
    <details class="mt"><summary class="small muted">Rangos de referencia</summary>
      <p class="small muted">% Grasa: ≤11 Bajo · 12–21 En Forma · 22–26 Alta · ≥27 Muy Alta<br>
      % Músculo: &lt;40 Insuficiente · 40–60 En Forma · &gt;60 Excelente<br>
      Grasa visceral: &lt;9 En Forma · 9–14 Alerta · &gt;14 Peligro</p></details>
  </div>`;

  const backup = `<div class="card"><h2>💾 Respaldo y exportación</h2>
    <p class="small muted">Todos los datos se guardan solo en este dispositivo. Exporta un respaldo con frecuencia.</p>
    <div class="grid2">
      <button class="btn primary" data-action="export-json">Exportar JSON</button>
      <button class="btn" data-action="import-json">Importar JSON</button>
    </div>
    <h3>Exportar CSV (Excel / Sheets)</h3>
    <div class="grid2">
      <button class="btn" data-action="csv" data-k="entrenamiento">Entrenamiento</button>
      <button class="btn" data-action="csv" data-k="cardio">Cardio</button>
      <button class="btn" data-action="csv" data-k="nutricion">Nutrición</button>
      <button class="btn" data-action="csv" data-k="peso">Peso y composición</button>
      <button class="btn" data-action="csv" data-k="control">Control limpio</button>
      <button class="btn" data-action="csv" data-k="ayuno">Ayuno</button>
    </div>
    <button class="btn danger block mt" data-action="reset-all">Borrar todos los datos</button>
  </div>`;

  return reto + cal + weight + archive + backup;
}

function drawWeightChart() {
  const el = $('#wchart');
  if (!el) return;
  const m = ui.chartMetric, meta = METRICS[m];
  const ws = state.weights.filter((w) => w[m] != null).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (ws.length < 1) { el.innerHTML = `<p class="empty small">Sin datos de ${meta.label.toLowerCase()} todavía.</p>`; return; }
  const sd = state.settings.startDate;
  let x0 = ws[0].date, x1 = ws[ws.length - 1].date;
  if (sd) { if (sd < x0) x0 = sd; const e = addDays(sd, DAYS - 1); if (e > x1) x1 = e; }
  const span = Math.max(diffDays(x0, x1), 1);
  const ys = ws.map((w) => w[m]);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const padY = Math.max((y1 - y0) * 0.15, m === 'kg' ? 0.5 : 1);
  y0 = Math.floor((y0 - padY) * 2) / 2; y1 = Math.ceil((y1 + padY) * 2) / 2;
  const W = 340, H = 190, L = 40, R = 10, T = 12, B = 26;
  const X = (d) => L + (diffDays(x0, d) / span) * (W - L - R);
  const Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const v = y0 + ((y1 - y0) * i) / 4, y = Y(v);
    grid += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#334155" stroke-width="1"/>
      <text x="${L - 6}" y="${y + 4}" fill="#94A3B8" font-size="10" text-anchor="end">${fmtN(v)}</text>`;
  }
  // Líneas de referencia de la clasificación
  const lines = (THRESHOLDS[m] || []).filter((v) => v > y0 && v < y1).map((v) =>
    `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#F59E0B" stroke-width="1" stroke-dasharray="4 4" opacity=".7"/>
     <text x="${W - R}" y="${Y(v) - 3}" fill="#F59E0B" font-size="9" text-anchor="end">${fmtN(v)}</text>`).join('');
  const xt = [x0, addDays(x0, Math.round(span / 2)), x1];
  const xl = xt.map((d) => `<text x="${X(d)}" y="${H - 8}" fill="#94A3B8" font-size="10" text-anchor="middle">${sd && d >= sd ? 'D' + (diffDays(sd, d) + 1) + ' · ' : ''}${fmtShort(d)}</text>`).join('');
  const path = ws.map((w, i) => `${i ? 'L' : 'M'}${X(w.date).toFixed(1)},${Y(w[m]).toFixed(1)}`).join(' ');
  const dots = ws.map((w) => `<circle cx="${X(w.date)}" cy="${Y(w[m])}" r="3.5" fill="#3B82F6" stroke="#0F172A" stroke-width="1.5"><title>${fmtShort(w.date)}: ${fmtMetric(m, w[m])}</title></circle>`).join('');
  const last = ws[ws.length - 1];
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución de ${meta.label}">${grid}${lines}${xl}
    <path d="${path}" fill="none" stroke="#3B82F6" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${dots}
    <text x="${X(last.date)}" y="${Y(last[m]) - 8}" fill="#E2E8F0" font-size="11" font-weight="700" text-anchor="${X(last.date) > W - 50 ? 'end' : 'middle'}">${fmtMetric(m, last[m])}</text></svg>`;
}

/* ============================ Resumen para IA ============================ */
/** Resumen del día en Markdown plano, compacto y fácil de leer por una IA. */
function buildDaySummary(date) {
  const L = [];
  const n = challengeDay(date);
  const d = parseYmd(date);
  const dateTxt = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  L.push(`# ${APP_NAME} — ${dayLabel(n) ? `${dayLabel(n)} — ` : n != null && n < 1 ? `Preparación (inicia el ${fmtFull(state.settings.startDate)}) — ` : ''}${dateTxt} (${fmtDate(date, { weekday: 'long' })})`);

  // Nutrición
  const t = totals(date), g = state.settings.goals;
  const pct = (v, goal) => (num(goal) ? ` (${Math.round((v / num(goal)) * 100)}%)` : '');
  const gk = num(g.kcal);
  L.push('', '## Nutrición');
  if (gk) {
    const lo = Math.round(gk * 0.9), hi = Math.round(gk * 1.1);
    const inZone = t.kcal >= gk * 0.9 && t.kcal <= gk * 1.1;
    L.push(`- Calorías: ${fmtN(t.kcal, 0)} / ${fmtN(gk, 0)} kcal${pct(t.kcal, gk)} — Zona verde ${lo}–${hi} kcal: ${inZone ? 'dentro ✅' : t.kcal < lo ? 'por debajo' : 'por encima'}`);
  } else L.push(`- Calorías: ${fmtN(t.kcal, 0)} kcal`);
  L.push(`- Proteínas: ${fmtN(t.pt)} / ${fmtN(num(g.pt))} g${pct(t.pt, g.pt)}`);
  L.push(`- Carbohidratos: ${fmtN(t.ch)} / ${fmtN(num(g.ch))} g${pct(t.ch, g.ch)}`);
  L.push(`- Grasas: ${fmtN(t.gr)} / ${fmtN(num(g.gr))} g${pct(t.gr, g.gr)}`);
  const st = dayStatus(date);
  L.push(`- Meta de macros del día: ${st.macros ? 'cumplida' : 'no cumplida'} · Entrenamiento: ${st.train ? 'hecho' : 'pendiente'}`);
  L.push(`- Control limpio (Sin alcohol / Sin frutos secos): ${cleanText(date)}`);
  const streak = cleanStreak(date);
  L.push(`- Racha limpia (Sin alcohol / Sin frutos secos): ${streak ?? 0} ${streak === 1 ? 'día' : 'días'}${streak == null && state.settings.startDate ? ` (el reto inicia el ${fmtShort(state.settings.startDate)})` : ''}`);
  for (const f of fastsOf(date)) L.push(`- Ayuno completado: ${fmtDur(f.minutos)} (${dmhm(f.inicio)} → ${dmhm(f.fin)})`);
  const act = state.ayunoActivo;
  if (act && date >= ymd(new Date(act.inicio)) && date <= today()) L.push(`- Ayuno en curso desde: ${dmhm(act.inicio)}`);

  // Comidas
  const meals = state.meals.filter((m) => m.date === date);
  L.push('', '## Comidas');
  if (!meals.length) L.push('- Sin comidas registradas.');
  const groups = [...new Set([...state.settings.moments, ...meals.map((m) => m.moment)])];
  for (const gname of groups) {
    const items = meals.filter((m) => m.moment === gname);
    if (!items.length) continue;
    L.push(`### ${gname} (${fmtN(items.reduce((a, m) => a + kcalOf(m.pt, m.ch, m.gr), 0), 0)} kcal)`);
    items.forEach((m) => L.push(`- ${m.name || gname}: PT ${fmtN(num(m.pt))} · CH ${fmtN(num(m.ch))} · GR ${fmtN(num(m.gr))} · ${fmtN(kcalOf(m.pt, m.ch, m.gr), 0)} kcal`));
  }

  // Fuerza
  const logs = state.logs.filter((l) => l.date === date && logHasData(l));
  L.push('', '## Entrenamiento de fuerza');
  if (!logs.length) L.push('- Sin registro de fuerza.');
  else {
    const r = dayRoutine(date);
    const order = (l) => { const i = r ? r.exercises.findIndex((e) => e.id === currentId(l.exerciseId)) : -1; return i < 0 ? 999 : i; };
    L.push(`Rutina: ${r ? r.name : logs[0].routineName || '—'}`);
    [...logs].sort((a, b) => order(a) - order(b)).forEach((l) => {
      const ex = findEx(currentId(l.exerciseId))?.ex;
      const cad = cadOf(ex);
      const info = [ex?.reps ? `rango ${fmtRange(ex)}` : '', `cadencia ${cad}`].filter(Boolean).join(', ');
      L.push(`- ${ex?.name || l.exName} (${info})`);
      l.sets.forEach((s, i) => {
        if (!setHasData(s)) return;
        L.push(`  - Serie ${i + 1}: ${s.kg != null ? fmtN(s.kg, 2) + ' kg' : 'sin peso'} × ${s.clean ?? 0} limpias (${cad}) + ${s.forced ?? 0} forzadas`);
      });
      if ((l.notes || '').trim()) L.push(`  - Nota: ${l.notes.trim().replace(/\s+/g, ' ')}`);
    });
  }

  // Cardio
  const cardio = state.cardio.filter((c) => c.date === date);
  L.push('', '## Cardio');
  if (!cardio.length) L.push('- Sin cardio.');
  cardio.forEach((c) => L.push(`- ${c.type}: ${fmtN(num(c.minutes), 0)} min · ${c.zone} · ~${fmtN(num(c.kcal), 0)} kcal`));

  // Peso (solo si hay medición ese día)
  const w = state.weights.find((x) => x.date === date);
  if (w) {
    L.push('', '## Peso corporal');
    const parts = Object.keys(METRICS).filter((m) => w[m] != null).map((m) => {
      const c = classify(m, w[m]);
      return `${METRICS[m].label}: ${fmtMetric(m, w[m])}${c ? ` (${c[0]})` : ''}`;
    });
    L.push(`- ${parts.join(' · ')}`);
  }
  return L.join('\n') + '\n';
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Alternativa para navegadores sin permiso de portapapeles
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* sin soporte */ }
    ta.remove();
    return ok;
  }
}
const aiButtons = (date) => `<div class="row ai-row">
  <button class="btn sm grow" data-action="ai-copy" data-date="${date}">📋 Copiar resumen para IA</button>
  <button class="btn sm" data-action="ai-download" data-date="${date}" aria-label="Descargar resumen .md">⬇️ .md</button></div>`;

/* ============================ Modal ============================ */
function openModal(html, onOk) {
  const dlg = $('#modal'), body = $('#modal-body');
  body.innerHTML = html;
  dlg.returnValue = '';
  // Se lee el formulario al enviarlo (síncrono), antes de que el diálogo se cierre.
  body.onsubmit = (e) => { if (e.submitter?.value === 'ok' && onOk) onOk(body); };
  dlg.showModal();
  const f = body.querySelector('input:not([type=checkbox]):not([type=date])');
  if (f) setTimeout(() => f.focus(), 50);
}
const modalButtons = (ok = 'Guardar') => `<div class="modal-actions">
  <button type="button" class="btn" data-action="modal-close">Cancelar</button>
  <button value="ok" class="btn primary">${ok}</button></div>`;

function foodModal(id) {
  const f = state.foods.find((x) => x.id === id) || { name: '', pt: null, ch: null, gr: null };
  openModal(`<div data-kcalform><h2>${id ? 'Editar' : 'Nuevo'} alimento</h2>
    <label class="f">Nombre<input name="fname" value="${esc(f.name)}" placeholder="Ej. Pechuga 150 g + arroz"></label>
    <div class="grid3">
      <label class="f">PT (g)<input name="pt" inputmode="decimal" value="${fmtN(f.pt)}"></label>
      <label class="f">CH (g)<input name="ch" inputmode="decimal" value="${fmtN(f.ch)}"></label>
      <label class="f">GR (g)<input name="gr" inputmode="decimal" value="${fmtN(f.gr)}"></label>
    </div>
    <div class="row between"><span class="muted">Calorías</span><span class="kcal-live"><span data-kcal-out>${fmtN(kcalOf(f.pt, f.ch, f.gr), 0)}</span> kcal</span></div>
    ${modalButtons()}</div>`, (b) => {
    const name = b.querySelector('[name=fname]').value.trim();
    if (!name) return toast('El nombre es obligatorio');
    const data = { name, pt: numOrNull(b.querySelector('[name=pt]').value) ?? 0, ch: numOrNull(b.querySelector('[name=ch]').value) ?? 0, gr: numOrNull(b.querySelector('[name=gr]').value) ?? 0 };
    if (id) Object.assign(state.foods.find((x) => x.id === id), data);
    else state.foods.push({ id: uid(), ...data });
    state.foods.sort((a, b2) => a.name.localeCompare(b2.name, 'es'));
    save(); render(); toast('Catálogo actualizado');
  });
}

function weightModal(id) {
  const w = state.weights.find((x) => x.id === id) || { date: today() };
  const field = (m, ph) => `<label class="f">${METRICS[m].label}${METRICS[m].unit ? ` (${METRICS[m].unit})` : ''}
      <input name="${m}" inputmode="decimal" data-cls="${m}" value="${fmtN(w[m])}" placeholder="${ph}">
      <span class="cls-out">${pill(m, w[m])}</span></label>`;
  openModal(`<h2>${id ? 'Editar' : 'Nueva'} medición</h2>
    <label class="f">Fecha<input type="date" name="wd" value="${w.date}"></label>
    <div class="grid2">${field('kg', 'Ej. 78,4')}${field('fat', 'Ej. 18,5')}${field('muscle', 'Ej. 42')}${field('visceral', 'Ej. 7')}</div>
    <p class="small muted">Completa solo los datos que tengas (los entrega tu balanza de impedancia).</p>
    ${modalButtons()}`, (b) => {
    const date = b.querySelector('[name=wd]').value;
    if (!date) return toast('Indica la fecha');
    const vals = {};
    for (const m of Object.keys(METRICS)) {
      const v = numOrNull(b.querySelector(`[name=${m}]`).value);
      if (v != null && (v < METRICS[m].min || v > METRICS[m].max)) return toast(`${METRICS[m].label}: valor fuera de rango`);
      vals[m] = v;
    }
    if (Object.values(vals).every((v) => v == null)) return toast('Ingresa al menos un dato');
    const other = state.weights.find((x) => x.date === date && x.id !== id);
    if (id) {
      if (other) return toast('Ya existe una medición en esa fecha');
      Object.assign(state.weights.find((x) => x.id === id), { date, ...vals });
    } else if (other) {
      for (const m in vals) if (vals[m] != null) other[m] = vals[m];   // completa la medición del mismo día
    } else state.weights.push({ id: uid(), date, ...vals });
    save(); render(); toast('Medición guardada');
  });
}

function dayModal(date) {
  const st = dayStatus(date), o = state.checks[date] || {};
  const n = challengeDay(date);
  const sel = (k, auto) => `<select name="${k}">
    <option value="auto" ${o[k] == null ? 'selected' : ''}>Automático (${auto ? 'sí' : 'no'})</option>
    <option value="1" ${o[k] === true ? 'selected' : ''}>✅ Cumplido</option>
    <option value="0" ${o[k] === false ? 'selected' : ''}>❌ No cumplido</option></select>`;
  const t = totals(date);
  openModal(`<h2>${dayLabel(n) ? `${dayLabel(n)} · ` : ''}${esc(fmtDate(date))}</h2>
    <label class="f">Entrenamiento${sel('train', trainedAuto(date))}</label>
    <label class="f">Meta de macros${sel('macros', macrosAuto(date))}</label>
    <div class="small muted">Control diario</div>${habitChecks(date).replace(/data-field="habit"/g, '')}
    <p class="small muted">Registrado: ${fmtN(t.kcal, 0)} kcal · PT ${fmtN(t.pt, 0)} g</p>
    ${aiButtons(date)}
    ${modalButtons()}`, (b) => {
    const val = (k) => { const v = b.querySelector(`[name=${k}]`).value; return v === 'auto' ? undefined : v === '1'; };
    const rec = { train: val('train'), macros: val('macros') };
    if (rec.train === undefined && rec.macros === undefined) delete state.checks[date];
    else state.checks[date] = JSON.parse(JSON.stringify(rec));
    const al = b.querySelector('[name=alcohol]').checked, nu = b.querySelector('[name=nuts]').checked;
    if (al || nu || state.habits[date]) setHabits(date, al, nu);
    save(); render();
  });
  void st;
}

function newChallengeModal() {
  const cur = state.settings.startDate;
  openModal(`<h2>Iniciar nuevo ${APP_NAME}</h2>
    <label class="f">Día 1 del nuevo reto<input type="date" name="ns" value="${today()}" max="${today()}"></label>
    <p class="small"><b>Vuelve a cero:</b> contador de días, calendario y cumplimiento diario.</p>
    <p class="small"><b>Se conserva:</b> todo el historial de entrenamientos (peso y reps), rutinas, alimentos frecuentes, peso y mediciones, y metas de macros.</p>
    <p class="small muted">No se borra nada: lo anterior sigue en su fecha y queda una copia en «Retos anteriores».</p>
    ${modalButtons('Iniciar reto')}`, (b) => {
    const ns = b.querySelector('[name=ns]').value;
    if (!ns || ns > today()) return toast('Elige una fecha hasta hoy');
    if (cur && ns <= cur) return toast(`El reto actual tiene como Día 1 el ${fmtShort(cur)}: elige una fecha posterior`);
    startNewChallenge(state, ns);
    ui.trainDate = ui.nutDate = today(); ui.open.clear();
    save(); render(); toast(`¡Nuevo reto! ${dayLabel(challengeDay())}`);
  });
}

/* ============================ Temporizador ============================ */
const timer = { total: 90, remaining: 90, endAt: 0, running: false, iv: null, alarm: false, wake: null };
let audioCtx = null;

function fmtClock(s) { s = Math.max(0, Math.ceil(s)); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; }
function timerPaint() {
  $('#timer-display').textContent = fmtClock(timer.remaining);
  $('#timer').classList.toggle('running', timer.running);
  $('#timer').classList.toggle('alarm', timer.alarm);
  $('#timer-start').textContent = timer.alarm ? '■ Detener' : timer.running ? '❚❚ Pausa' : '▶ Iniciar';
}
async function wakeLock(on) {
  try {
    if (on && 'wakeLock' in navigator && !timer.wake) timer.wake = await navigator.wakeLock.request('screen');
    if (!on && timer.wake) { await timer.wake.release(); timer.wake = null; }
  } catch { /* opcional */ }
}
function timerStart() {
  if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch { /* sin audio */ } }
  audioCtx?.resume?.();
  if (timer.remaining <= 0) timer.remaining = timer.total;
  timer.endAt = Date.now() + timer.remaining * 1000;
  timer.running = true;
  clearInterval(timer.iv);
  timer.iv = setInterval(timerTick, 250);
  wakeLock(true);
  timerPaint();
}
function timerStop() {
  if (timer.running) timer.remaining = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
  timer.running = false;
  clearInterval(timer.iv);
  wakeLock(false);
  timerPaint();
}
function timerTick() {
  if (!timer.running) return;
  const rem = (timer.endAt - Date.now()) / 1000;
  if (rem <= 0) { timer.remaining = 0; timer.running = false; clearInterval(timer.iv); timerAlarm(); }
  else timer.remaining = Math.ceil(rem);
  timerPaint();
}
function timerAlarm() {
  timer.alarm = true;
  wakeLock(false);
  try { navigator.vibrate?.([500, 200, 500, 200, 800]); } catch { /* no soportado */ }
  if (audioCtx) {
    const t0 = audioCtx.currentTime;
    for (let i = 0; i < 3; i++) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'square'; o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t0 + i * 0.45);
      g.gain.exponentialRampToValueAtTime(0.35, t0 + i * 0.45 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.45 + 0.3);
      o.connect(g).connect(audioCtx.destination);
      o.start(t0 + i * 0.45); o.stop(t0 + i * 0.45 + 0.32);
    }
  }
  clearTimeout(timer.alarmT);
  timer.alarmT = setTimeout(() => { timer.alarm = false; timer.remaining = timer.total; timerPaint(); }, 6000);
  timerPaint();
}
function timerClearAlarm() { clearTimeout(timer.alarmT); timer.alarm = false; timer.remaining = timer.total; timerPaint(); }

const timerActions = {
  'timer-toggle': () => { if (timer.alarm) timerClearAlarm(); else if (timer.running) timerStop(); else timerStart(); },
  'timer-set': (el) => { timerClearAlarm(); timerStop(); timer.total = timer.remaining = +el.dataset.v; timerPaint(); },
  'timer-reset': () => { timerClearAlarm(); timerStop(); timer.remaining = timer.total; timerPaint(); },
  'timer-adj': (el) => {
    const d = +el.dataset.v;
    if (timer.alarm) timerClearAlarm();
    if (timer.running) {
      timer.endAt = Math.max(Date.now() + 1000, timer.endAt + d * 1000);
      timerTick();
    } else {
      timer.remaining = Math.max(0, timer.remaining + d);
      if (timer.remaining > 0) timer.total = timer.remaining;
      timerPaint();
    }
  },
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) { timerTick(); if (timer.running) wakeLock(true); } });

/* ============================ Exportar / Importar ============================ */
function download(name, content, type) {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function csvCell(v) {
  if (v == null) return '';
  if (typeof v === 'number') return fmtN(v, 2);
  const s = String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const toCsv = (rows) => '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');

/** archId: exporta un reto archivado; sin él, los datos del reto actual. */
function exportCsv(kind, archId) {
  const src = archId ? state.archivoRetosAnteriores.find((x) => x.id === archId) : state;
  const total = archId ? src.dias || 30 : DAYS;
  const day = (d) => dayLabel(archId ? diffDays(src.inicio, d) + 1 : challengeDay(d), total);
  const by = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  let rows;
  if (kind === 'entrenamiento') {
    rows = [['Fecha', 'Día del reto', 'Rutina', 'Bloque', 'Ejercicio', 'Rango reps', 'Serie', 'Peso (kg)', 'Reps limpias 4-2-4', 'Reps forzadas', 'Notas', 'Cadencia']];
    [...src.logs].filter(logHasData).sort(by).forEach((l) => {
      const f = findEx(l.exerciseId);
      l.sets.forEach((s, i) => {
        if (!setHasData(s)) return;
        rows.push([l.date, day(l.date), f?.routine.name ?? l.routineName, f?.ex.block ?? '', f?.ex.name ?? l.exName, f?.ex.reps ?? '', i + 1, s.kg, s.clean, s.forced, i === 0 ? l.notes : '', f ? cadOf(f.ex) : '']);
      });
    });
  } else if (kind === 'cardio') {
    rows = [['Fecha', 'Día del reto', 'Actividad', 'Duración (min)', 'Zona', 'Calorías (kcal)']];
    [...src.cardio].sort(by).forEach((c) => rows.push([c.date, day(c.date), c.type, c.minutes, c.zone, c.kcal]));
  } else if (kind === 'nutricion') {
    rows = [['Fecha', 'Día del reto', 'Momento', 'Alimento', 'Proteínas (g)', 'Carbohidratos (g)', 'Grasas (g)', 'Calorías (kcal)']];
    [...src.meals].sort(by).forEach((m) => rows.push([m.date, day(m.date), m.moment, m.name, num(m.pt), num(m.ch), num(m.gr), kcalOf(m.pt, m.ch, m.gr)]));
  } else if (kind === 'ayuno') {
    rows = [['Fecha', 'Día del reto', 'Inicio', 'Fin', 'Duración', 'Duración (min)', 'Estado']];
    const full = (iso) => `${ymd(new Date(iso))} ${hhmm(iso)}`;
    [...(src.ayunos || [])].sort((a, b) => (a.fin < b.fin ? -1 : 1)).forEach((f) => rows.push([f.date, day(f.date), full(f.inicio), full(f.fin), fmtDur(f.minutos), f.minutos, 'Completado']));
    if (!archId && state.ayunoActivo) rows.push([ymd(new Date(state.ayunoActivo.inicio)), day(ymd(new Date(state.ayunoActivo.inicio))), full(state.ayunoActivo.inicio), '', '', '', 'En curso']);
  } else if (kind === 'control') {
    rows = [['Fecha', 'Día del reto', 'Consumí alcohol', 'Consumí frutos secos', 'Meta limpia']];
    // Todos los días transcurridos del reto (sin marcar = no se consumió) y cualquier otro día registrado.
    const start = archId ? src.inicio : state.settings.startDate;
    const dates = new Set(Object.keys(src.habits));
    if (start) {
      const end = [addDays(start, total - 1), archId ? src.fin : today()].sort()[0];
      for (let d = start; d <= end; d = addDays(d, 1)) dates.add(d);
    }
    [...dates].sort().forEach((d) => {
      const h = src.habits[d] || {}, al = h.alcoholConsumido === true, nu = h.frutosSecosConsumido === true;
      rows.push([d, day(d), al ? 'Sí' : 'No', nu ? 'Sí' : 'No', al || nu ? 'No cumplida' : 'Cumplida']);
    });
  } else {
    rows = [['Fecha', 'Día del reto', 'Peso (kg)', '% Grasa', 'Clasificación grasa', '% Músculo', 'Clasificación músculo', 'Grasa visceral', 'Clasificación visceral']];
    const cl = (m, v) => classify(m, v)?.[0] ?? '';
    [...state.weights].sort(by).forEach((w) => rows.push([w.date, day(w.date), w.kg ?? null,
      w.fat ?? null, cl('fat', w.fat), w.muscle ?? null, cl('muscle', w.muscle), w.visceral ?? null, cl('visceral', w.visceral)]));
  }
  if (rows.length < 2) return toast('No hay datos para exportar');
  download(`reto21-${kind}-${archId ? `${src.inicio}_a_${src.fin}` : today()}.csv`, toCsv(rows), 'text/csv;charset=utf-8');
}

function exportJson() {
  const data = { app: 'reto21', nombre: APP_NAME, exportedAt: new Date().toISOString(), ...state };
  download(`reto21-respaldo-${today()}.json`, JSON.stringify(data, null, 2), 'application/json');
  toast('Respaldo exportado');
}

$('#file-import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || typeof data !== 'object' || !Array.isArray(data.routines) || !data.settings) throw new Error('El archivo no es un respaldo válido de la app');
    if (!confirm('Importar reemplazará TODOS los datos actuales por los del respaldo. ¿Continuar?')) return;
    delete data.app; delete data.nombre; delete data.exportedAt;
    state = normalize(data);
    ui.open.clear(); ui.editing = false;
    save(); render(); toast('Respaldo restaurado ✅');
  } catch (err) { alert('No se pudo importar: ' + err.message); }
});

/* ============================ Eventos ============================ */
const actions = {
  ...timerActions,
  ...fastActions,
  'modal-close': () => $('#modal').close('cancel'),
  'start-today': () => { state.settings.startDate = today(); save(); render(); toast('¡Reto iniciado! Día 1'); },
  'go-train': () => { ui.trainDate = today(); ui.editing = false; setTab('entrenar'); },
  'go-pick': () => { ui.trainDate = today(); ui.editing = false; setTab('entrenar'); pickRoutineModal(ui.trainDate); },
  'pick-modal': () => pickRoutineModal(ui.trainDate),
  'go-edit': () => { ui.editing = true; if (!state.routines.length) actions.radd(); setTab('entrenar'); },
  'go-nut': () => { ui.nutDate = today(); setTab('nutricion'); },
  'weight-modal': (el) => weightModal(el.dataset.id),

  /* Entrenar */
  'edit-toggle': () => { ui.editing = !ui.editing; render(); },
  'toggle-ex': (el) => {
    const id = el.dataset.id;
    ui.open.has(id) ? ui.open.delete(id) : ui.open.add(id);
    pruneLogs(); render();
    if (ui.open.has(id)) $(`#ex-${CSS.escape(id)}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  },
  'set-add': (el) => {
    const l = ensureLog(ui.trainDate, el.dataset.ex);
    l.sets.push({ kg: null, clean: null, forced: null }); save(); render();
  },
  'set-del': (el) => {
    const l = ensureLog(ui.trainDate, el.dataset.ex);
    if (l.sets.length > 1) { const s = l.sets[l.sets.length - 1]; if (setHasData(s) && !confirm('La última serie tiene datos. ¿Quitarla?')) return; l.sets.pop(); }
    save(); render();
  },
  radd: () => {
    const r = { id: uid(), name: `Rutina ${state.routines.length + 1}`, exercises: [] };
    state.routines.push(r); save(); render();
    const inp = $(`[data-field="rname"][data-id="${r.id}"]`);
    if (inp) { inp.focus(); inp.select(); }
  },
  rmove: (el) => { move(state.routines, el.dataset.id, +el.dataset.d); save(); render(); },
  rdel: (el) => {
    const r = state.routines.find((x) => x.id === el.dataset.id);
    if (!confirm(`¿Eliminar «${r.name}» y sus ejercicios? El historial registrado se conserva.`)) return;
    state.routines = state.routines.filter((x) => x !== r); save(); render();
  },
  exadd: (el) => {
    const r = state.routines.find((x) => x.id === el.dataset.rid);
    const e = { id: uid(), name: 'Nuevo ejercicio' };
    r.exercises.push(e); save(); render();
    const inp = $(`[data-field="exname"][data-id="${e.id}"]`);
    if (inp) { inp.focus(); inp.select(); }
  },
  exmove: (el) => { move(state.routines.find((x) => x.id === el.dataset.rid).exercises, el.dataset.id, +el.dataset.d); save(); render(); },
  exdel: (el) => {
    const r = state.routines.find((x) => x.id === el.dataset.rid);
    const e = r.exercises.find((x) => x.id === el.dataset.id);
    if (!confirm(`¿Eliminar «${e.name}»? El historial registrado se conserva.`)) return;
    r.exercises = r.exercises.filter((x) => x !== e); save(); render();
  },
  'presets-restore': () => { const n = addPresets(state); save(); render(); toast(`${n} rutina(s) Heavy Duty restaurada(s)`); },
  'cardio-add': () => {
    const type = $('#c-type').value.trim(), minutes = numOrNull($('#c-min').value), kcal = numOrNull($('#c-kcal').value);
    if (!type) return toast('Indica el tipo de actividad');
    if (minutes == null || minutes <= 0) return toast('Indica la duración en minutos');
    state.cardio.push({ id: uid(), date: ui.trainDate, type, minutes, zone: $('#c-zone').value, kcal: kcal ?? 0 });
    save(); render(); toast('Cardio registrado');
  },
  'cardio-del': (el) => { if (!confirm('¿Eliminar este registro de cardio?')) return; state.cardio = state.cardio.filter((c) => c.id !== el.dataset.id); save(); render(); },

  /* Nutrición */
  'meal-add': () => {
    const pt = numOrNull($('#m-pt').value) ?? 0, ch = numOrNull($('#m-ch').value) ?? 0, gr = numOrNull($('#m-gr').value) ?? 0;
    if (pt < 0 || ch < 0 || gr < 0 || pt + ch + gr === 0) return toast('Ingresa los gramos de al menos un macro');
    const f = parseFactor($('#m-factor').value);
    if (!validFactor(f)) return toast('Cantidad consumida no válida (ej. 1, 2/3, 1,5)');
    const base = $('#m-name').value.trim();
    const portion = $('#m-portion').value.trim();
    // Nombre con la porción y el factor, p. ej. "Galletas (2/3 de 3 galletas)"
    const detail = f !== 1 && portion ? `${factorLabel(f)} de ${portion}` : f !== 1 ? `× ${factorLabel(f)}` : portion;
    const name = detail ? (base ? `${base} (${detail})` : detail) : base;
    // Se guardan los valores ya multiplicados (1 decimal): mismo formato que los registros anteriores.
    state.meals.push({ id: uid(), date: ui.nutDate, moment: ui.moment, name, pt: r1(pt * f), ch: r1(ch * f), gr: r1(gr * f) });
    if ($('#m-save').checked) {
      const fname = base ? (portion ? `${base} (${portion})` : base) : portion;
      if (!fname) toast('Para guardarlo en el catálogo, ponle un nombre');
      else { state.foods.push({ id: uid(), name: fname, pt, ch, gr }); state.foods.sort((a, b) => a.name.localeCompare(b.name, 'es')); }
    }
    save(); render(); toast(`Añadido a ${ui.moment}`);
  },
  factor: (el) => { $('#m-factor').value = el.dataset.f.replace('.', ','); refreshMealPreview(); },
  'meal-del': (el) => { state.meals = state.meals.filter((m) => m.id !== el.dataset.id); save(); render(); toast('Eliminado'); },
  'food-add': (el) => {
    const f = state.foods.find((x) => x.id === el.dataset.id);
    const m = ui.mult || 1;
    const k = (v) => r1(num(v) * m);
    const name = m === 1 ? f.name : `${f.name} (× ${factorLabel(m)})`;
    state.meals.push({ id: uid(), date: ui.nutDate, moment: ui.moment, name, pt: k(f.pt), ch: k(f.ch), gr: k(f.gr) });
    save(); render(); toast(`${name} → ${ui.moment}`);
  },
  mult: (el) => { ui.mult = parseFactor(el.dataset.m); $$('.mult .chip').forEach((c) => c.classList.toggle('active', c === el)); },
  'food-modal': (el) => foodModal(el.dataset.id),
  'ai-copy': async (el) => {
    const text = buildDaySummary(el.dataset.date);
    if (await copyText(text)) return toast('✅ Resumen copiado');
    // Plan B: mostrar el texto seleccionado para copiarlo a mano.
    if ($('#modal').open) $('#modal').close();
    openModal(`<h2>Resumen para IA</h2>
      <p class="small muted">Mantén pulsado el texto y elige «Copiar».</p>
      <textarea id="ai-text" readonly style="min-height:50vh;font-size:12px">${esc(text)}</textarea>
      <div class="modal-actions"><button type="button" class="btn primary" data-action="modal-close">Cerrar</button></div>`);
    setTimeout(() => { const ta = $('#ai-text'); ta?.focus(); ta?.select(); }, 80);
  },
  'ai-download': (el) => { download(`reto21-resumen-${el.dataset.date}.md`, buildDaySummary(el.dataset.date), 'text/markdown;charset=utf-8'); toast('Resumen descargado'); },
  'food-del': (el) => {
    const f = state.foods.find((x) => x.id === el.dataset.id);
    if (!confirm(`¿Eliminar «${f.name}» del catálogo?`)) return;
    state.foods = state.foods.filter((x) => x !== f); save(); render();
  },
  'goals-frommacros': () => { $('#g-kcal').value = fmtN(kcalOf($('#g-pt').value, $('#g-ch').value, $('#g-gr').value), 0); },
  'goals-save': () => {
    const g = state.settings.goals;
    g.pt = num($('#g-pt').value); g.ch = num($('#g-ch').value); g.gr = num($('#g-gr').value); g.kcal = num($('#g-kcal').value);
    const ms = $('#g-moments').value.split(',').map((s) => s.trim()).filter(Boolean);
    if (ms.length) state.settings.moments = [...new Set(ms)];
    save(); render(); toast('Metas guardadas');
  },

  /* Progreso */
  'day-modal': (el) => dayModal(el.dataset.date),
  'chart-metric': (el) => { ui.chartMetric = el.dataset.m; render(); },
  'weight-del': (el) => { if (!confirm('¿Eliminar esta medición?')) return; state.weights = state.weights.filter((w) => w.id !== el.dataset.id); save(); render(); },
  'export-json': exportJson,
  'import-json': () => $('#file-import').click(),
  csv: (el) => exportCsv(el.dataset.k, el.dataset.arch),
  'arch-json': (el) => {
    const a = state.archivoRetosAnteriores.find((x) => x.id === el.dataset.arch);
    download(`reto21-archivo-${a.inicio}_a_${a.fin}.json`, JSON.stringify({ app: 'reto21-archivo', ...a }, null, 2), 'application/json');
  },
  'new-challenge': newChallengeModal,
  'reset-all': () => {
    if (!confirm('Se borrarán TODOS los datos de este dispositivo (rutinas, registros, catálogo y peso). Esta acción no se puede deshacer. ¿Continuar?')) return;
    if (!confirm('¿Seguro? Te recomendamos exportar un respaldo JSON antes.')) return;
    state = normalize(null); ui.open.clear(); save(); setTab('hoy');
  },
};

function move(arr, id, d) {
  const i = arr.findIndex((x) => x.id === id), j = i + d;
  if (i < 0 || j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

document.addEventListener('click', (e) => {
  const tab = e.target.closest('.tabbar button');
  if (tab) return setTab(tab.dataset.tab);
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (fn) { e.preventDefault(); fn(el); }
});

/* Campos que se guardan al escribir (sin re-render, para no perder el foco). */
document.addEventListener('input', (e) => {
  const el = e.target;
  const form = el.closest('[data-kcalform]');
  if (['m-pt', 'm-ch', 'm-gr', 'm-factor'].includes(el.id)) refreshMealPreview();
  if (form && ['pt', 'ch', 'gr'].includes(el.name)) {
    const v = (n) => form.querySelector(`[name=${n}]`)?.value;
    const out = form.querySelector('[data-kcal-out]');
    if (out) out.textContent = fmtN(kcalOf(v('pt'), v('ch'), v('gr')), 0);
  }
  if (el.dataset.cls) {
    const out = el.parentElement.querySelector('.cls-out');
    if (out) out.innerHTML = pill(el.dataset.cls, numOrNull(el.value));
  }
  switch (el.dataset.field) {
    case 'set': {
      const l = ensureLog(ui.trainDate, el.dataset.ex);
      const i = +el.dataset.i;
      while (l.sets.length <= i) l.sets.push({ kg: null, clean: null, forced: null });
      let v = numOrNull(el.value);
      if (v != null && el.dataset.k !== 'kg') v = Math.max(0, Math.round(v));
      if (v != null && v < 0) v = null;
      l.sets[i][el.dataset.k] = v;
      save();
      if (el.dataset.k === 'clean') {
        const out = document.querySelector(`[data-live="${CSS.escape(el.dataset.ex + '-' + i)}"]`);
        if (out) out.innerHTML = liveBadge(findEx(el.dataset.ex)?.ex, v);
      }
      el.closest('.ex')?.querySelector('.done-dot')?.classList.toggle('on', logHasData(l));
      break;
    }
    case 'foodq': {
      ui.foodQuery = el.value;
      const q = normTxt(el.value);
      let any = false;
      $$('#food-list li').forEach((li) => { const ok = !q || li.dataset.name.includes(q); li.hidden = !ok; any ||= ok; });
      const none = $('#food-none'); if (none) none.hidden = any;
      break;
    }
    case 'exnote': ensureLog(ui.trainDate, el.dataset.ex).notes = el.value; save(); break;
    case 'rname': { const r = state.routines.find((x) => x.id === el.dataset.id); if (r) { r.name = el.value; save(); } break; }
    case 'exprop': {
      const ex = state.routines.find((x) => x.id === el.dataset.rid)?.exercises.find((x) => x.id === el.dataset.id);
      if (!ex) break;
      const k = el.dataset.prop;
      if (k === 'ss') { ex.ss = el.checked; if (!ex.ss) delete ex.ssg; }
      else if (k === 'sets') { const v = numOrNull(el.value); ex.sets = v && v >= 1 ? Math.min(Math.round(v), 10) : undefined; }
      else ex[k] = el.value.trim() || undefined;
      save();
      break;
    }
    case 'exname': {
      const r = state.routines.find((x) => x.id === el.dataset.rid);
      const ex = r?.exercises.find((x) => x.id === el.dataset.id);
      if (ex) { ex.name = el.value; save(); }
      break;
    }
  }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  switch (el.dataset.field) {
    case 'trainDate': if (el.value) { pruneLogs(); ui.trainDate = el.value; ui.open.clear(); render(); } break;
    case 'nutDate': if (el.value) { ui.nutDate = el.value; render(); } break;
    case 'startDate': state.settings.startDate = el.value || null; save(); render(); break;
    case 'habit': {
      // Sin volver a dibujar la pantalla, para no borrar lo que se esté escribiendo en «Registrar».
      const box = el.closest('.habits'), d = el.dataset.date;
      setHabits(d, box.querySelector('[name=alcohol]').checked, box.querySelector('[name=nuts]').checked);
      save();
      $('#habit-status').innerHTML = habitStatus(d);
      $('[data-streak]').outerHTML = streakBadge(d);
      break;
    }
    case 'moment': {
      ui.moment = el.value;
      const hint = $('#moment-hint');
      if (hint) hint.textContent = ui.moment;
      break;
    }
    case 'rname': case 'exname': if (!el.value.trim()) { el.value = el.dataset.field === 'rname' ? 'Día sin nombre' : 'Ejercicio'; el.dispatchEvent(new Event('input', { bubbles: true })); } break;
  }
});

// Recuerda si el resumen de la sesión anterior está abierto (el evento toggle no burbujea).
document.addEventListener('toggle', (e) => { if (e.target.classList?.contains('prev-box')) ui.prevOpen = e.target.open; }, true);

/* ============================ Arranque ============================ */
timerPaint();
render();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        // Busca actualizaciones cada vez que la app vuelve a primer plano.
        document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
      })
      .catch(() => {});
  });
  // Cuando se instala una versión nueva, recarga una vez para mostrarla (los datos no se tocan).
  if (navigator.serviceWorker.controller) {
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded || document.querySelector('#modal')?.open) return;
      reloaded = true;
      location.reload();
    });
  }
}
// Pide almacenamiento persistente para que el navegador no borre los datos locales.
navigator.storage?.persist?.().catch(() => {});
