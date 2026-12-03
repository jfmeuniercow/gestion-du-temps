// Où vivent les données : un dossier choisi sur l'ordinateur (Chrome, Edge), et toujours une
// copie dans ce navigateur (IndexedDB) pour les retrouver au retour sur le même ordinateur.
// Rien n'est envoyé sur Internet.

const BASE = 'gestion-du-temps', FICHIER = 'gestion-du-temps.json', PIECES = 'Pièces justificatives';

export const dossierPossible = typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

function ouvrirBase() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('fichiers'); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}

async function idb(store, mode, action) {
  const db = await ouvrirBase();
  return new Promise((ok, ko) => {
    const tx = db.transaction(store, mode), s = tx.objectStore(store);
    const req = action(s);
    tx.oncomplete = () => ok(req?.result);
    tx.onerror = () => ko(tx.error);
  });
}

const lireKV = k => idb('kv', 'readonly', s => s.get(k));
const ecrireKV = (k, v) => idb('kv', 'readwrite', s => s.put(v, k));

let dossier = null;           // FileSystemDirectoryHandle connecté (permission accordée)

export const nomDossier = () => dossier?.name || null;

/** Les données gardées dans ce navigateur, et le dossier connu (à reconnecter d'un clic). */
export async function demarrer() {
  const donnees = await lireKV('donnees').catch(() => null);
  const connu = await lireKV('dossier').catch(() => null);
  let permission = null;
  if (connu?.queryPermission) {
    permission = await connu.queryPermission({ mode: 'readwrite' }).catch(() => 'prompt');
    if (permission === 'granted') dossier = connu;
  }
  return { donnees, dossierConnu: connu?.name || null, connecte: !!dossier };
}

async function lireFichierJSON(d) {
  try {
    const f = await (await d.getFileHandle(FICHIER)).getFile();
    return JSON.parse(await f.text());
  } catch { return null; }
}

/** Reconnecte le dossier déjà choisi (un clic : le navigateur redemande l'accès). */
export async function reconnecter() {
  const connu = await lireKV('dossier');
  if (!connu) return null;
  const p = await connu.requestPermission({ mode: 'readwrite' });
  if (p !== 'granted') throw new Error('Accès au dossier refusé.');
  dossier = connu;
  return lireFichierJSON(dossier);
}

/** Choisit un dossier sur l'ordinateur. Retourne ses données s'il en contient déjà. */
export async function choisirDossier() {
  const d = await window.showDirectoryPicker({ id: 'gestion-du-temps', mode: 'readwrite' });
  dossier = d;
  await ecrireKV('dossier', d);
  return lireFichierJSON(d);
}

export async function oublierDossier() { dossier = null; await ecrireKV('dossier', null); }

/** Enregistre partout : dans ce navigateur et, s'il est connecté, dans le dossier. */
export async function enregistrer(donnees) {
  await ecrireKV('donnees', donnees);
  if (!dossier) return false;
  const h = await dossier.getFileHandle(FICHIER, { create: true });
  const w = await h.createWritable();
  await w.write(JSON.stringify(donnees, null, 1));
  await w.close();
  return true;
}

// ———————————————————————————————— Fichiers (logo, signature, pièces justificatives)

async function sousDossier(nom, creer) {
  return nom ? dossier.getDirectoryHandle(PIECES, { create: creer }) : dossier;
}

/** Écrit un fichier (piece: dans « Pièces justificatives »). */
export async function ecrireFichier(nom, blob, piece = false) {
  await idb('fichiers', 'readwrite', s => s.put(blob, (piece ? 'p/' : '') + nom));
  if (!dossier) return;
  const d = await sousDossier(piece, true);
  const w = await (await d.getFileHandle(nom, { create: true })).createWritable();
  await w.write(blob); await w.close();
}

export async function lireFichier(nom, piece = false) {
  if (dossier) {
    try { const d = await sousDossier(piece, false); return await (await d.getFileHandle(nom)).getFile(); } catch { /* copie locale */ }
  }
  return (await idb('fichiers', 'readonly', s => s.get((piece ? 'p/' : '') + nom)).catch(() => null)) || null;
}

export async function effacerFichier(nom, piece = false) {
  await idb('fichiers', 'readwrite', s => s.delete((piece ? 'p/' : '') + nom));
  if (!dossier) return;
  try { const d = await sousDossier(piece, false); await d.removeEntry(nom); } catch { /* absent */ }
}

/** Les pièces gardées dans ce navigateur, pour une sauvegarde complète en un fichier. */
export async function toutesLesPieces(noms) {
  const out = {};
  for (const n of noms) {
    const b = await lireFichier(n, true);
    if (b) out[n] = await enBase64(b);
  }
  return out;
}

export function enBase64(blob) {
  return new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(blob); });
}

export function deBase64(b64, type = 'application/octet-stream') {
  const bin = atob(b64), a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type });
}

export function telecharger(blob, nom) {
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = nom; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
}
