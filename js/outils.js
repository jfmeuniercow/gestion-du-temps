// Dates, nombres et montants — mêmes conventions que l'app Mac « Gestion du temps ».

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
  const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
})).toUpperCase();

/** Aujourd'hui, aaaa-mm-jj (heure locale). */
export function aujourdhui() { return jourDe(new Date()); }

export function jourDe(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dateDe(j) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(j || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}

export function decaler(j, n) {
  const d = dateDe(j); if (!d) return j;
  d.setDate(d.getDate() + n); return jourDe(d);
}

/** Le dimanche qui commence la semaine du jour. */
export function dimanche(j) {
  const d = dateDe(j); if (!d) return null;
  d.setDate(d.getDate() - d.getDay()); return jourDe(d);
}

/** Jours ouvrables (lundi au vendredi) de début à fin inclusivement. */
export function joursOuvrables(debut, fin) {
  let d = dateDe(debut); const f = dateDe(fin);
  if (!d || !f || d > f) return 0;
  let n = 0;
  while (d <= f) { const w = d.getDay(); if (w !== 0 && w !== 6) n++; d.setDate(d.getDate() + 1); }
  return n;
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

export function jourLong(j, avecJour = false) {
  const d = dateDe(j); if (!d) return j || '';
  return (avecJour ? JOURS[d.getDay()] + ' ' : '') + `${d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()}`;
}

export function moisLong(j) {
  const d = dateDe(j.length === 7 ? j + '-01' : j); if (!d) return j;
  return `${MOIS[d.getMonth()]} ${d.getFullYear()}`;
}

export const majuscule = s => s ? s[0].toUpperCase() + s.slice(1) : s;

/** « de novembre 2026 », « d’août 2026 ». */
export function deMois(j) {
  const n = moisLong(j);
  return ('aeiouyàâéèêîôû'.includes(n[0]) ? 'd’' : 'de ') + n;
}

/** Minutes après minuit → « 08h15 ». */
export function heure(m) {
  if (m == null || isNaN(m)) return '';
  return `${String(Math.floor(m / 60)).padStart(2, '0')}h${String(m % 60).padStart(2, '0')}`;
}

/** « 08:15 » (champ type=time) → minutes. */
export function minutesDe(t) {
  const m = /^(\d{1,2})[:h](\d{2})$/.exec((t || '').trim());
  return m ? +m[1] * 60 + +m[2] : null;
}

export function champHeure(m) {
  if (m == null) return '';
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Durée → « 3 h 45 ». */
export function duree(m) {
  const n = Math.abs(m);
  return (m < 0 ? '−' : '') + `${Math.floor(n / 60)} h ${String(n % 60).padStart(2, '0')}`;
}

/** Nombre à la française, décimales au plus (sans zéros inutiles). */
export function nombre(x, dec = 2) {
  if (x == null || isNaN(x)) return '';
  const f = Math.pow(10, dec);
  const r = Math.round((x + Number.EPSILON) * f) / f;
  return String(r).replace('.', ',');
}

/** Texte tapé avec virgule ou point → nombre (null si vide ou invalide). */
export function lireNombre(s) {
  if (s == null) return null;
  const t = String(s).replace(/\s|\$/g, '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return isFinite(n) ? n : null;
}

/** Cents → « 124,42 ». */
export function argent(c) {
  if (c == null) return '';
  const neg = c < 0, n = Math.abs(Math.round(c));
  return (neg ? '-' : '') + `${Math.floor(n / 100)},${String(n % 100).padStart(2, '0')}`;
}

export function argentS(c) { return argent(c || 0) + ' $'; }

export function centsDe(s) {
  const n = lireNombre(s);
  return n == null ? null : Math.round(n * 100);
}

/** Kilomètres × taux → cents (arrondi comme l'app Mac). */
export function centsKm(km, taux) {
  if (!(km > 0) || !(taux > 0)) return null;
  return Math.round(km * taux * 100 + 1e-9);
}

export function echapper(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
