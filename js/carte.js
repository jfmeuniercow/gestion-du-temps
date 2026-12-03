// Trajet en voiture entre deux adresses et carte du chemin, comme preuve du kilométrage.
// Services ouverts et gratuits d'OpenStreetMap : Nominatim (adresses), OSRM (trajet), tuiles OSM (carte).
// Seules les deux adresses du trajet sont envoyées, au moment où l'on clique « Calculer ».
import { nombre, aujourdhui } from './outils.js?v=20261203152326';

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

/** Le trajet en voiture par tous les points (départ, arrêts, arrivée), ses kilomètres et sa carte. */
export async function calculer(points, allerRetour = false) {
  const pts = points.map(p => (p || '').trim()).filter(Boolean);
  if (pts.length < 2) throw new Error('Inscris le départ et l’arrivée.');
  const coords = [];
  for (let i = 0; i < pts.length; i++) {
    if (i) await new Promise(ok => setTimeout(ok, 1100)); // une recherche par seconde (règle de Nominatim)
    coords.push(await lieu(pts[i]));
  }
  let r;
  try { r = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords.map(c => c.lon + ',' + c.lat).join(';')}?overview=full&geometries=geojson${pts.length === 2 ? '&alternatives=true' : ''}`); }
  catch { throw new Error('Calcul du trajet indisponible (pas de connexion Internet ?).'); }
  if (!r.ok) throw new Error('Calcul du trajet indisponible pour le moment. Réessayez dans un instant.');
  const j = await r.json();
  if (!j.routes?.length) throw new Error('Aucun trajet en voiture trouvé entre ces adresses.');
  const route = j.routes.reduce((x, y) => y.distance < x.distance ? y : x);
  const km = Math.round(route.distance / 100) / 10;
  const marques = coords.map(c => [c.lon, c.lat]);
  const carte = await image(route.geometry.coordinates, pts, km, allerRetour, marques);
  return { km: allerRetour ? Math.round(km * 20) / 10 : km, carte };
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

async function image(coords, pts, km, allerRetour, marques) {
  const depart = pts[0], arrivee = pts[pts.length - 1];
  const W = 1200, Hc = 800, bande = 74;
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
  for (const [w, coul] of [[9, 'rgba(255,255,255,0.9)'], [5.5, '#006bf2']]) {
    g.lineWidth = w; g.strokeStyle = coul; g.beginPath();
    coords.forEach((c, i) => { const [x, y] = pt(c); i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke();
  }
  const etiquettes = marques.map((c, i) => [c, i === 0 ? 'A' : i === marques.length - 1 ? 'B' : String(i), i === 0 ? '#219a4d' : i === marques.length - 1 ? '#d93333' : '#e08a1e']);
  for (const [c, lettre, coul] of etiquettes) {
    const [x, y] = pt(c);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill();
    g.fillStyle = coul; g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 16px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(lettre, x, y + 1);
  }
  g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.font = '11px Helvetica, Arial, sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(W - 210, Hc - 18, 210, 18);
  g.fillStyle = '#333'; g.fillText('© contributeurs d’OpenStreetMap', W - 6, Hc - 5);
  g.fillStyle = '#fff'; g.fillRect(0, Hc, W, bande);
  g.textAlign = 'left'; g.fillStyle = '#1c2633';
  g.font = 'bold 22px Helvetica, Arial, sans-serif';
  g.fillText(allerRetour ? `Aller-retour en voiture : 2 × ${nombre(km, 1)} km = ${nombre(km * 2, 1)} km` : `Itinéraire en voiture : ${nombre(km, 1)} km`, 24, Hc + 32);
  g.font = '15px Helvetica, Arial, sans-serif';
  const parcours = pts.map((p, i) => `${i === 0 ? 'A' : i === pts.length - 1 ? 'B' : i}  ${p}`).join('   →   ');
  g.fillText(`${parcours}   ·   OpenStreetMap / OSRM, ${aujourdhui()}`, 24, Hc + 58, W - 48);
  return new Promise(ok => cv.toBlob(ok, 'image/png'));
}
