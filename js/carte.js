// Trajet en voiture entre deux adresses et carte du chemin, comme preuve du kilométrage.
// Services ouverts et gratuits d'OpenStreetMap : Nominatim (adresses), OSRM (trajet), tuiles OSM (carte).
// Seules les deux adresses du trajet sont envoyées, au moment où l'on clique « Calculer ».
import { nombre, aujourdhui } from './outils.js?v=20261203154537';

/** Une adresse → coordonnées : Nominatim d'abord, Photon (autre service OSM) en secours. */
async function lieu(adresse) {
  try {
    const u = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ca&accept-language=fr&q=' + encodeURIComponent(adresse);
    const r = await fetch(u);
    if (r.ok) { const j = await r.json(); if (j.length) return { lat: +j[0].lat, lon: +j[0].lon }; }
  } catch { /* secours ci-dessous */ }
  try {
    const r = await fetch('https://photon.komoot.io/api/?limit=1&lang=fr&lat=46.8&lon=-71.5&q=' + encodeURIComponent(adresse));
    if (r.ok) { const j = await r.json(); const c = j.features?.[0]?.geometry?.coordinates; if (c) return { lat: c[1], lon: c[0] }; }
  } catch { /* introuvable */ }
  throw new Error(`Adresse introuvable : « ${adresse} ». Vérifiez l’orthographe ou ajoutez la ville.`);
}

async function route(coords) {
  let r;
  try { r = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords.map(c => c.lon + ',' + c.lat).join(';')}?overview=full&geometries=geojson${coords.length === 2 ? '&alternatives=true' : ''}`); }
  catch { throw new Error('Calcul du trajet indisponible (pas de connexion Internet ?).'); }
  if (!r.ok) throw new Error('Calcul du trajet indisponible pour le moment. Réessayez dans un instant.');
  const j = await r.json();
  if (!j.routes?.length) throw new Error('Aucun trajet en voiture trouvé entre ces adresses.');
  return j.routes.reduce((x, y) => y.distance < x.distance ? y : x);
}

/** Le trajet en voiture : l'aller (départ → arrêts de l'aller → arrivée) et, s'il y a lieu, le retour
 *  (arrivée → arrêts du retour → départ), chacun calculé; les kilomètres s'additionnent. */
export async function calculer({ depart, arrivee, aller = [], retour = [], allerRetour = false }) {
  const d = (depart || '').trim(), a = (arrivee || '').trim();
  if (!d || !a) throw new Error('Inscris le départ et l’arrivée.');
  const tous = [...new Set([d, ...aller, a, ...(allerRetour ? retour : [])].map(x => x.trim()).filter(Boolean))];
  const coord = {};
  for (let i = 0; i < tous.length; i++) {
    if (i) await new Promise(ok => setTimeout(ok, 1100)); // une recherche par seconde (règle de Nominatim)
    coord[tous[i]] = await lieu(tous[i]);
  }
  const ptsAller = [d, ...aller, a], rAller = await route(ptsAller.map(p => coord[p]));
  const kmAller = Math.round(rAller.distance / 100) / 10;
  let ptsRetour = null, rRetour = null, kmRetour = 0;
  if (allerRetour) {
    ptsRetour = [a, ...retour, d];
    rRetour = await route(ptsRetour.map(p => coord[p]));
    kmRetour = Math.round(rRetour.distance / 100) / 10;
  }
  // Repères : A le départ, B l'arrivée, 1, 2… les arrêts (dans leur ordre).
  const arrets = [...new Set([...aller, ...(allerRetour ? retour : [])])];
  const marques = [[coord[d], 'A', '#219a4d'], [coord[a], 'B', '#d93333'], ...arrets.map((x, k) => [coord[x], String(k + 1), '#e08a1e'])];
  const lettre = p => p === d ? 'A' : p === a ? 'B' : String(arrets.indexOf(p) + 1);
  const chemin = pts => pts.map(lettre).join(' → ');
  const km = Math.round((kmAller + kmRetour) * 10) / 10;
  const lignes = allerRetour
    ? [`Aller-retour en voiture : ${nombre(km, 1)} km`, `Aller ${chemin(ptsAller)} : ${nombre(kmAller, 1)} km   ·   Retour ${chemin(ptsRetour)} : ${nombre(kmRetour, 1)} km`]
    : [`Itinéraire en voiture : ${nombre(kmAller, 1)} km`, chemin(ptsAller)];
  const legende = ['A ' + d, ...arrets.map((x, k) => `${k + 1} ${x}`), 'B ' + a].join('   ·   ');
  const traces = [{ coords: rAller.geometry.coordinates, couleur: '#006bf2' }];
  if (rRetour) traces.push({ coords: rRetour.geometry.coordinates, couleur: '#8e44ad', pointille: true });
  const carte = await image(traces, marques.map(([c, t, k]) => [[c.lon, c.lat], t, k]), lignes, legende);
  return { km, carte, kmAller, kmRetour };
}

// Web Mercator : longitude/latitude → pixels du monde au zoom z.
const px = (lon, lat, z) => {
  const n = 256 * 2 ** z, s = Math.sin(lat * Math.PI / 180);
  return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
};

function tuile(z, x, y) {
  return new Promise((ok) => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => ok(im); im.onerror = () => ok(null);
    im.src = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  });
}

async function image(traces, marques, lignes, legende) {
  const W = 1200, Hc = 800, bande = 100;
  const coords = traces.flatMap(t => t.coords);
  const lons = coords.map(c => c[0]), lats = coords.map(c => c[1]);
  const box = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  let z = 16;
  for (; z > 3; z--) {
    const [x1, y1] = px(box[0], box[3], z), [x2, y2] = px(box[2], box[1], z);
    if (x2 - x1 < W * 0.8 && y2 - y1 < Hc * 0.8) break;
  }
  const [x1, y1] = px(box[0], box[3], z), [x2, y2] = px(box[2], box[1], z);
  const ox = (x1 + x2) / 2 - W / 2, oy = (y1 + y2) / 2 - Hc / 2;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Hc + bande;
  const g = cv.getContext('2d');
  g.fillStyle = '#eef0f2'; g.fillRect(0, 0, W, Hc);
  const tx0 = Math.floor(ox / 256), ty0 = Math.floor(oy / 256), tx1 = Math.floor((ox + W) / 256), ty1 = Math.floor((oy + Hc) / 256);
  const attente = [];
  for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) {
    attente.push(tuile(z, tx, ty).then(im => { if (im) g.drawImage(im, tx * 256 - ox, ty * 256 - oy); }));
  }
  await Promise.all(attente);
  const pt = c => { const [x, y] = px(c[0], c[1], z); return [x - ox, y - oy]; };
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const t of traces) {
    for (const [w, coul] of [[9, 'rgba(255,255,255,0.9)'], [5.5, t.couleur]]) {
      g.lineWidth = w; g.strokeStyle = coul; g.setLineDash(t.pointille && w < 9 ? [12, 8] : []); g.beginPath();
      t.coords.forEach((c, i) => { const [x, y] = pt(c); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.stroke();
    }
  }
  g.setLineDash([]);
  for (const [c, lettre, coul] of marques) {
    const [x, y] = pt(c);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill();
    g.fillStyle = coul; g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 16px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(lettre, x, y + 1);
  }
  g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.font = '11px Helvetica, Arial, sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(W - 210, Hc - 18, 210, 18);
  g.fillStyle = '#333'; g.fillText('© contributeurs d’OpenStreetMap', W - 6, Hc - 5);
  if (traces.length > 1) {
    g.fillStyle = 'rgba(255,255,255,0.88)'; g.fillRect(10, 10, 230, 50);
    g.textAlign = 'left'; g.font = 'bold 14px Helvetica, Arial, sans-serif';
    g.fillStyle = traces[0].couleur; g.fillRect(20, 22, 30, 5); g.fillStyle = '#1c2633'; g.fillText('Aller', 58, 29);
    g.fillStyle = traces[1].couleur; g.fillRect(20, 42, 12, 5); g.fillRect(38, 42, 12, 5); g.fillStyle = '#1c2633'; g.fillText('Retour', 58, 49);
  }
  g.fillStyle = '#fff'; g.fillRect(0, Hc, W, bande);
  g.textAlign = 'left'; g.fillStyle = '#1c2633';
  g.font = 'bold 22px Helvetica, Arial, sans-serif'; g.fillText(lignes[0], 24, Hc + 30, W - 48);
  g.font = '15px Helvetica, Arial, sans-serif'; g.fillText(lignes[1], 24, Hc + 56, W - 48);
  g.font = '13px Helvetica, Arial, sans-serif'; g.fillStyle = '#4a5866';
  g.fillText(`${legende}   ·   OpenStreetMap / OSRM, ${aujourdhui()}`, 24, Hc + 82, W - 48);
  return new Promise(ok => cv.toBlob(ok, 'image/png'));
}
