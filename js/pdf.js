// Les formulaires standardisés (dépenses, absences, temps compensatoire) en PDF, lettre paysage,
// même présentation que l'app Mac. Utilise pdf-lib (licence MIT, vendor/).
/* global PDFLib */
import { argent, argentS, duree, heure, jourDe, nombre } from './outils.js?v=20261203152326';
import { calculerTemps, joursAbsence, joursTexte, libelleAbsence, lignesFrais, totauxFrais, kmCents, repasLigne, totalLigne,
  trajetTexte, periodeTexte, heuresDec } from './calculs.js?v=20261203152326';
import { joursOuvrables } from './outils.js?v=20261203152326';

const L = 792, H = 612, M = 32;
const ACCENT = [0.122, 0.373, 0.545], ENCRE = [0.114, 0.153, 0.2], GRIS = [0.36, 0.42, 0.48];
const TRAIT = [0.835, 0.871, 0.902], ZEBRE = [0.961, 0.973, 0.98];

// Les polices de base du PDF ne connaissent pas certains signes : remplacés.
const propre = s => String(s ?? '').replace(/→/g, '–').replace(/−/g, '-').replace(/[⇄]/g, '–').replace(/[^\x00-\xFF’‘“”–—…•€‹›]/g, '');

// ———————————————————————————————— Modèles

function employe(r, corps) {
  const e = [['Employé', r.nom], ['Matricule', r.matricule]];
  if (corps) e.push(['Corps d’emploi', r.corps]);
  e.push(['Fonction', r.fonction], ['Lieu de travail', r.lieu], ['Service', r.service]);
  return e;
}

const piecesTexte = n => n > 0 ? ` ${n} pièce${n > 1 ? 's' : ''} jointe${n > 1 ? 's' : ''} à la suite.` : '';

export function modeleFrais(form, frais, r, pieces, lignesSaisies = null) {
  // Les lignes telles que saisies (même incomplètes) pour l'aperçu, sinon celles du registre.
  const lignes = lignesSaisies || lignesFrais(frais), t = totauxFrais(lignes, r);
  const d = s => s ? s + ' $' : '';
  const code = c => c || '—';
  return {
    titre: 'Feuille de dépenses', periode: periodeTexte(lignes.map(l => l.date).filter(Boolean), false), employe: employe(r, false),
    colonnes: [['Date', 62], ['Activité', 172], ['Déplacement', 150], ['Km', 44, 1], ['Kilométrage', 64, 1], ['Repas', 56, 1], ['Nuitée', 58, 1], ['Autres', 56, 1], ['Total', 66, 1]],
    lignes: lignes.map(l => [l.date, l.nature, trajetTexte(l), l.km ? nombre(l.km, 1) : '', d(argent(kmCents(l, r) || null)),
      d(argent(repasLigne(l, r) || null)), d(argent(l.nuitee || null)), d(argent(l.autre || null)), d(argent(totalLigne(l, r) || null))]),
    totaux: ['Totaux', '', '', nombre(t.km, 1), argentS(t.cout), argentS(t.repas), argentS(t.nuitee), argentS(t.autres)],
    grandTotal: argentS(t.total),
    encadres: [
      { titre: 'Barème appliqué', poids: 1.27, paires: [['Repas (max.)', `${argent(r.maxDejeuner)} $ · ${argent(r.maxDiner)} $ · ${argent(r.maxSouper)} $`],
        ['Kilométrage', nombre(r.tauxKm) + ' $/km'], ['Nuitée', `Sur facture · ${argent(r.nuiteeProches)} $ chez des proches`]],
        note: 'Un repas au-delà du maximum est remboursé au maximum.' + piecesTexte(pieces) },
      { titre: 'Codes budgétaires', paires: [['Kilométrage', code(r.codeKilometrage)], ['Déplacement', code(r.codeDeplacement)], ['Nuitée', code(r.codeNuitee)], ['Autres', code(r.codeAutres)]] },
      { titre: 'Notes', poids: 1.3, texte: form.notes || '' }],
    interne: ['Reçu le', 'Vérifié par', 'Payé le · n° de lot'],
  };
}

export function modeleAbsences(form, absences, r, pieces, soldes = null) {
  const tri = [...absences].sort((a, b) => a.debut.localeCompare(b.debut) || (a.heureDebut ?? 0) - (b.heureDebut ?? 0));
  let total = 0;
  const lignes = tri.map(a => {
    const j = joursAbsence(a, r.journeeMinutes); total += j;
    const h = a.heureDebut != null && a.heureFin != null ? `de ${heure(a.heureDebut)} à ${heure(a.heureFin)} (${duree(a.heureFin - a.heureDebut)})` : '';
    return [libelleAbsence(a), a.debut, a.fin, h, String(joursOuvrables(a.debut, a.fin)), joursTexte(j)];
  });
  return {
    titre: 'Déclaration d’absence', periode: periodeTexte(absences.flatMap(a => [a.debut, a.fin]), false), employe: employe(r, true),
    colonnes: [['Type d’absence', 200], ['Date de début', 80], ['Date de fin', 80], ['Heures (partie de journée)', 170], ['Jours ouvrables', 80, 1], ['Total (en jours)', 118, 1]],
    lignes, totaux: ['Total déclaré'], grandTotal: joursTexte(total),
    encadres: [
      { titre: 'Calcul', paires: [['Journée normale', duree(r.journeeMinutes)], ['Partie de journée', 'heures ÷ journée normale'], ['Précision', '6 décimales']], note: piecesTexte(pieces).trim() },
      ...(soldes ? [{ titre: 'Soldes de l’année scolaire', paires: [
        ...soldes.jours.filter(b => b.droit != null).slice(0, 3).map(b => [b.nom, nombre(b.reste, 2) + ' j restants']),
        ['Banque d’heures', duree(Math.round(soldes.heures.solde))]] }] : []),
      { titre: 'Notes', poids: soldes ? 1.3 : 2.2, texte: form.notes || '' }],
    interne: ['Reçu le', 'Saisi au système le', 'Par'],
  };
}

export function modeleTemps(form, travail, r) {
  const c = calculerTemps(travail);
  return {
    titre: 'Temps compensatoire', periode: periodeTexte(travail.map(t => t.jour), true), employe: employe(r, true),
    colonnes: [['Date', 70], ['Début', 52], ['Fin', 52], ['Pause', 50], ['Heures réelles', 70, 1], ['Taux simple', 62, 1], ['Excédent (taux et demi)', 104, 1], ['Description du travail effectué', 268]],
    lignes: c.lignes.map(x => [x.t.jour, x.t.debut != null ? heure(x.t.debut) : '', x.t.fin != null ? heure(x.t.fin) : '', x.t.pause ? duree(x.t.pause) : '',
      x.minutes ? duree(x.minutes) : '', x.simple ? heuresDec(x.simple) : '', x.excedent ? heuresDec(x.excedent) : '', (x.t.reprise ? 'Reprise : ' : '') + x.t.detail]),
    totaux: ['Totaux', '', '', '', c.reel ? duree(c.reel) : '', nombre(c.simple / 60) || '0', nombre(c.excedent / 60) || '0'],
    grandTotal: nombre(c.banque / 60) + ' h à la banque',
    encadres: [
      { titre: 'Règle appliquée', paires: [['Semaine', 'dimanche au samedi'], ['5 premières heures', 'taux simple'], ['Heures suivantes', 'taux et demi']],
        note: `Banque : ${nombre(c.simple / 60)} h + ${nombre(c.excedent / 60)} h × 1,5 = ${nombre(c.banque / 60)} h.` },
      { titre: 'Notes', poids: 2.2, texte: form.notes || '' }],
    interne: ['Reçu le', 'Saisi au système le', 'Par'],
  };
}

// ———————————————————————————————— Dessin

/** Le PDF d'un modèle; `annexes` : les pièces jointes ({ type, octets }) ajoutées à la suite. */
export async function pdf(m, r, { logo, signature, date = new Date(), annexes = [] } = {}) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const doc = await PDFDocument.create();
  doc.setTitle(m.titre); doc.setCreator('Gestion du temps (web)');
  const police = await doc.embedFont(StandardFonts.Helvetica), gras = await doc.embedFont(StandardFonts.HelveticaBold);
  const img = async b => { if (!b) return null; try { return b.type === 'image/png' || b.png ? await doc.embedPng(b.octets) : await doc.embedJpg(b.octets); } catch { try { return await doc.embedPng(b.octets); } catch { return null; } } };
  const logoImg = await img(logo), sigImg = await img(signature);
  const c = a => rgb(a[0], a[1], a[2]);

  const lignes = m.lignes.length ? m.lignes : [];
  const parPage = 22, surDerniere = 11, tranches = [];
  let reste = [...lignes];
  while (reste.length > surDerniere) { const n = Math.min(parPage, reste.length - 1); tranches.push(reste.slice(0, n)); reste = reste.slice(n); }
  tranches.push(reste);

  const somme = m.colonnes.reduce((s, x) => s + x[1], 0), largeur = L - 2 * M;
  const cols = m.colonnes.map(x => [x[0], x[1] * largeur / somme, !!x[2]]);

  for (let n = 0; n < tranches.length; n++) {
    const p = doc.addPage([L, H]);
    // Outils en coordonnées du haut (y vers le bas).
    const rect = (x, y, w, h, coul, rayon = 0, contour = null, pointille = false) => {
      if (rayon) {
        const path = `M ${x + rayon} ${y} H ${x + w - rayon} Q ${x + w} ${y} ${x + w} ${y + rayon} V ${y + h - rayon} Q ${x + w} ${y + h} ${x + w - rayon} ${y + h} H ${x + rayon} Q ${x} ${y + h} ${x} ${y + h - rayon} V ${y + rayon} Q ${x} ${y} ${x + rayon} ${y} Z`;
        p.drawSvgPath(path, { x: 0, y: H, color: coul ? c(coul) : undefined, borderColor: contour ? c(contour) : undefined, borderWidth: contour ? 0.8 : 0, borderDashArray: pointille ? [3, 2] : undefined });
      } else p.drawRectangle({ x, y: H - y - h, width: w, height: h, color: coul ? c(coul) : undefined, borderColor: contour ? c(contour) : undefined, borderWidth: contour ? 0.8 : 0 });
    };
    const texte = (s, x, y, w, t, { g = false, coul = ENCRE, droite = false, centre = false } = {}) => {
      s = propre(s); if (!s) return;
      const f = g ? gras : police; let taille = t;
      while (f.widthOfTextAtSize(s, taille) > w && taille > t * 0.75) taille -= 0.25;
      while (f.widthOfTextAtSize(s, taille) > w && s.length > 1) s = s.slice(0, -2) + '…';
      const lw = f.widthOfTextAtSize(s, taille);
      const xx = droite ? x + w - lw : (centre ? x + (w - lw) / 2 : x);
      p.drawText(s, { x: xx, y: H - y - taille * 0.82, size: taille, font: f, color: c(coul) });
    };
    const paragraphe = (s, x, y, w, h, t) => {
      const mots = propre(s).split(/(\s+)/); let ligne = '', yy = y;
      const vider = () => { if (yy + t <= y + h) texte(ligne.trim(), x, yy, w, t); yy += t * 1.25; ligne = ''; };
      for (const mot of mots) {
        if (mot.includes('\n')) { vider(); continue; }
        if (police.widthOfTextAtSize(ligne + mot, t) > w && ligne.trim()) vider();
        ligne += mot;
      }
      if (ligne.trim()) vider();
    };
    const dessinerImage = (im, x, y, w, h) => p.drawImage(im, { x, y: H - y - h, width: w, height: h });

    // En-tête
    let x0 = M;
    if (logoImg) { const h = 54, w = Math.min(170, h * logoImg.width / logoImg.height); dessinerImage(logoImg, M, M, w, h); x0 = M + w + 16; }
    texte(r.organisme || 'Organisme (Réglages › Organisme)', x0, M + 14, 380, 12, { g: true });
    if (r.adresseOrganisme) texte(r.adresseOrganisme, x0, M + 31, 380, 8.5, { coul: GRIS });
    const d = L - M - 300;
    texte(m.titre, d, M + 4, 300, 18, { g: true, coul: ACCENT, droite: true });
    texte(m.periode, d, M + 30, 300, 10, { droite: true });
    rect(M, M + 62, L - 2 * M, 2.5, ACCENT);
    let y = M + 72;

    // Employé
    rect(M, y, largeur, 36, null, 6, TRAIT);
    const poids = m.employe.map(([t, v]) => Math.max((v || '').length, t.length * 0.8, 6) + 8), sp = poids.reduce((a, b) => a + b, 0);
    let x = M;
    m.employe.forEach(([t, v], k) => {
      const w = largeur * poids[k] / sp;
      if (k) rect(x, y + 5, 0.7, 26, TRAIT);
      texte(t.toUpperCase(), x + 9, y + 6, w - 14, 6.3, { coul: GRIS });
      texte(v || '', x + 9, y + 17, w - 14, 9.5);
      x += w;
    });
    y += 46;

    // Tableau
    rect(M, y, largeur, 18, ACCENT, 4);
    x = M;
    for (const [t, w, dr] of cols) { texte(t, x + 5, y + 4.5, w - 10, 7.5, { g: true, coul: [1, 1, 1], droite: dr }); x += w; }
    y += 18;
    tranches[n].forEach((row, k) => {
      if ((n * parPage + k) % 2 === 1) rect(M, y, largeur, 18, ZEBRE);
      rect(M, y + 17.6, largeur, 0.5, TRAIT);
      x = M;
      cols.forEach(([, w, dr], i) => { texte(row[i] ?? '', x + 5, y + 4.5, w - 10, 8.5, { droite: dr }); x += w; });
      y += 18;
    });

    if (n === tranches.length - 1) {
      // Totaux
      rect(M, y, largeur, 1.6, ACCENT);
      x = M;
      cols.forEach(([, w, dr], i) => { if (i < m.totaux.length) texte(m.totaux[i], x + 5, y + 7, i === 0 ? 200 : w - 10, 8.5, { g: true, droite: dr && i > 0 }); x += w; });
      texte(m.grandTotal, L - M - 260, y + 4, 255, 12, { g: true, coul: ACCENT, droite: true });
      y += 34;
      // Encadrés
      const h = 78, g = 10, total = largeur - g * (m.encadres.length - 1), sp2 = m.encadres.reduce((s, e) => s + (e.poids || 1), 0);
      x = M;
      for (const e of m.encadres) {
        const w = total * (e.poids || 1) / sp2;
        rect(x, y, w, h, null, 6, TRAIT);
        texte(e.titre.toUpperCase(), x + 9, y + 7, w - 18, 6.8, { g: true, coul: ACCENT });
        (e.paires || []).forEach(([t, v], k) => {
          const yy = y + 20 + k * 12.5;
          texte(t, x + 9, yy, w * 0.4, 8); texte(v, x + w * 0.35, yy, w * 0.65 - 9, 8, { droite: true });
        });
        if (e.note) texte(e.note, x + 9, y + 62, w - 18, 6.8, { coul: GRIS });
        if (e.texte != null) paragraphe(e.texte, x + 9, y + 20, w - 18, h - 26, 8.3);
        x += w + g;
      }
      y += h + 9;
      // Signatures et usage interne
      const hs = 64, l = (largeur - 2 * g) * 0.36, l3 = largeur - 2 * l - 2 * g;
      const ligneSig = (xx, w, gauche, droite) => {
        rect(xx + 9, y + hs - 19, w - 18, 0.6, GRIS);
        texte(gauche, xx + 9, y + hs - 15, w * 0.7, 6.8, { coul: GRIS });
        texte(droite, xx + w - 120, y + hs - 15, 111, 6.8, { coul: GRIS, droite: true });
      };
      rect(M, y, l, hs, null, 6, TRAIT); texte('EMPLOYÉ', M + 9, y + 7, l - 18, 6.8, { g: true, coul: ACCENT });
      if (sigImg) { const h2 = 26, w2 = Math.min(l - 120, h2 * sigImg.width / sigImg.height); dessinerImage(sigImg, M + 10, y + 17, w2, h2); }
      ligneSig(M, l, 'Signature · ' + (r.nom || ''), jourDe(date));
      const x2 = M + l + g;
      rect(x2, y, l, hs, null, 6, TRAIT); texte('APPROBATION DU SUPÉRIEUR', x2 + 9, y + 7, l - 18, 6.8, { g: true, coul: ACCENT });
      if (r.superieur) texte(r.superieur, x2 + 10, y + 30, l - 20, 9);
      ligneSig(x2, l, 'Signature', 'Date');
      const x3 = M + 2 * l + 2 * g;
      rect(x3, y, l3, hs, ZEBRE, 6, TRAIT, true);
      texte('POUR USAGE INTERNE', x3 + 9, y + 7, l3 - 18, 6.8, { g: true, coul: ACCENT });
      m.interne.forEach((t, k) => { const yy = y + 20 + k * 14; texte(t, x3 + 9, yy + 1, l3 - 18, 7.5, { coul: GRIS }); rect(x3 + 9, yy + 12.5, l3 - 18, 0.6, TRAIT); });
    } else texte('Suite à la page suivante.', M, y + 4, largeur, 8, { coul: GRIS, centre: true });

    texte('Produit avec Gestion du temps · format standardisé', M, H - M + 8, 400, 6.5, { coul: GRIS });
    texte(`Page ${n + 1} de ${tranches.length}`, L - M - 200, H - M + 8, 200, 6.5, { coul: GRIS, droite: true });
  }

  // Pièces jointes : pages d'un PDF, ou une image sur sa page.
  for (const a of annexes) {
    try {
      if (a.type === 'application/pdf') {
        const src = await PDFDocument.load(a.octets, { ignoreEncryption: true });
        const pages = await doc.copyPages(src, src.getPageIndices());
        pages.forEach(pg => doc.addPage(pg));
        a.ok = true;
      } else {
        const im = a.type === 'image/png' ? await doc.embedPng(a.octets) : await doc.embedJpg(a.octets);
        // Une image en largeur (une carte) sur une page en largeur.
        const [pl, ph] = im.width > im.height ? [792, 612] : [612, 792];
        const pg = doc.addPage([pl, ph]), marge = 36, s = Math.min((pl - 2 * marge) / im.width, (ph - 2 * marge) / im.height, 1.5);
        pg.drawImage(im, { x: (pl - im.width * s) / 2, y: (ph - im.height * s) / 2, width: im.width * s, height: im.height * s });
        a.ok = true;
      }
    } catch { a.ok = false; /* pièce illisible : signalée dans l'aperçu */ }
  }
  return doc.save();
}
