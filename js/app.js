// Gestion du temps (web) : temps compensatoire, absences et réclamations, en formulaires.
// Les données restent sur l'ordinateur : un dossier choisi (Chrome, Edge) et une copie dans ce navigateur.
import * as S from './stockage.js?v=20261203154537';
import * as C from './calculs.js?v=20261203154537';
import * as P from './pdf.js?v=20261203154537';
import * as Carte from './carte.js?v=20261203154537';
import { uuid, aujourdhui, jourLong, heure, minutesDe, champHeure, duree, nombre, lireNombre, argent, centsDe, echapper as e,
  joursOuvrables } from './outils.js?v=20261203154537';

const $ = s => document.querySelector(s);
const etat = {
  donnees: null,            // { format, version, registre, reglages, brouillons, modifie }
  volet: 'frais', form: {}, annee: {}, page: 'formulaires',
  signer: false, dateSignature: aujourdhui(), apercuURL: null, enCalcul: null,
};
const R = () => etat.donnees.registre, G = () => ({ ...C.REGLAGES_DEFAUT, ...etat.donnees.reglages });

// ———————————————————————————————— Démarrage, enregistrement

function donneesVides() {
  return { format: 'GestionDuTemps', version: 1, registre: C.registreVide(), reglages: {}, brouillons: {}, modifie: new Date().toISOString() };
}

/** Données lues (de ce navigateur, d'un dossier ou d'une sauvegarde de l'app Mac) remises en forme. */
function normaliser(d) {
  const x = d && d.registre ? d : donneesVides();
  x.format = 'GestionDuTemps'; x.version = 1;
  x.reglages ??= {}; x.brouillons ??= {};
  x.registre = C.ranger({ ...C.registreVide(), ...x.registre });
  return x;
}

let minuterie = null;
function modifier() {
  etat.donnees.modifie = new Date().toISOString();
  clearTimeout(minuterie);
  minuterie = setTimeout(sauver, 500);
  planifierApercu();
}

async function sauver() {
  clearTimeout(minuterie); minuterie = null;
  try { const dossier = await S.enregistrer(etat.donnees); afficherEtatDossier(dossier ? 'Enregistré à ' + new Date().toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' }) : undefined); }
  catch (err) { avis('Enregistrement impossible : ' + err.message); }
}

window.addEventListener('beforeunload', ev => { if (minuterie) { sauver(); ev.preventDefault(); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && minuterie) sauver(); });

async function demarrer() {
  const d = await S.demarrer();
  etat.donnees = normaliser(d.donnees);
  etat.dossierConnu = d.dossierConnu;
  if (d.connecte) {
    // Le dossier a déjà l'accès : ses données font foi si elles sont plus récentes.
    const fichier = await S.reconnecter().catch(() => null);
    if (fichier && (!d.donnees || (fichier.modifie || '') >= (d.donnees.modifie || ''))) etat.donnees = normaliser(fichier);
  }
  etat.premiere = !d.donnees && !d.dossierConnu;
  rendre();
}

// ———————————————————————————————— Barre latérale

const VOLETS = [
  ['temps', 'Temps compensatoire', '#3478f6', '⏱'],
  ['absences', 'Absences', '#9b59d0', '📅'],
  ['frais', 'Réclamations', '#2e9d5b', '🧾'],
];
const OUTILS = [['compteurs', 'Compteurs', '#d9468c', '◔'], ['reglages', 'Réglages', '#7a8794', '⚙'], ['donnees', 'Données et sauvegarde', '#e08a1e', '💾']];

function rendreBarre() {
  const bouton = ([id, nom, coul, sym], actif) =>
    `<button data-aller="${id}" ${actif ? 'aria-current="page"' : ''}><span class="pastille" style="background:${coul}">${sym}</span>${nom}</button>`;
  $('#volets').innerHTML = VOLETS.map(v => bouton(v, etat.page === 'formulaires' && etat.volet === v[0])).join('');
  $('#outils').innerHTML = OUTILS.map(v => bouton(v, etat.page === v[0])).join('');
  afficherEtatDossier();
  rendreTheme();
}

/** Le navigateur utilisé, deviné d'après son identité, et ce qu'il permet. */
function navigateur() {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let nom = 'ce navigateur';
  if (ios) nom = /CriOS/.test(ua) ? 'Chrome (iPhone/iPad)' : /EdgiOS/.test(ua) ? 'Edge (iPhone/iPad)' : /FxiOS/.test(ua) ? 'Firefox (iPhone/iPad)' : 'Safari (iPhone/iPad)';
  else if (/Edg\//.test(ua)) nom = 'Edge';
  else if (/OPR\//.test(ua)) nom = 'Opera';
  else if (/Firefox\//.test(ua)) nom = 'Firefox';
  else if (navigator.brave) nom = 'Brave';
  else if (/Chrome\//.test(ua)) nom = 'Chrome';
  else if (/Safari\//.test(ua)) nom = 'Safari';
  return { nom, dossier: S.dossierPossible };
}

// ———— Apparence : automatique (comme le système), claire ou sombre; gardée dans ce navigateur.
function themeActuel() { try { return localStorage.getItem('theme') || 'auto'; } catch { return 'auto'; } }
function appliquerTheme(t) {
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  try { localStorage.setItem('theme', t); } catch { /* sans mémoire */ }
}
function rendreTheme() {
  const t = themeActuel();
  $('#theme').innerHTML = [['auto', '◐', 'Automatique (comme le système)'], ['light', '☀', 'Mode clair'], ['dark', '☾', 'Mode sombre']]
    .map(([v, s, n]) => `<button role="radio" aria-checked="${t === v}" data-theme-choix="${v}" title="${n}" aria-label="${n}">${s}</button>`).join('');
}
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-theme-choix]');
  if (b) { appliquerTheme(b.dataset.themeChoix); rendreTheme(); }
});

function lireExportation() { try { return localStorage.getItem('derniereExportation'); } catch { return null; } }

function afficherEtatDossier(msg) {
  const n = S.nomDossier(), nav = navigateur(), exp = lireExportation();
  const nonExporte = !exp || (etat.donnees?.modifie || '') > exp;
  const quand = exp ? new Date(exp).toLocaleString('fr-CA', { dateStyle: 'medium', timeStyle: 'short' }) : 'jamais';
  let html = `<div class="nav-nom">Navigateur : <strong>${e(nav.nom)}</strong></div>`;
  if (nav.dossier) {
    if (n) html += `<p>Vos données s’enregistrent <strong>automatiquement</strong> dans le dossier <strong>${e(n)}</strong> de votre ordinateur.</p><p class="etat-ok">✓ ${e(msg || 'À jour')}</p>
      <button class="btn large" data-action="enregistrer-maintenant">Enregistrer maintenant</button>`;
    else html += `<p>${e(nav.nom)} peut enregistrer vos données dans un dossier de votre ordinateur. Pour l’instant, elles ne sont que dans ce navigateur.</p>
      <button class="btn principal large" data-action="choisir-dossier">Choisir un dossier…</button>
      ${etat.dossierConnu ? `<button class="btn large" data-action="reconnecter">Rouvrir « ${e(etat.dossierConnu)} »</button>` : ''}`;
  } else {
    html += `<p>${e(nav.nom)} ne permet pas d’enregistrer dans un dossier : vos données restent dans ce navigateur. <strong>Exportez-les</strong> régulièrement pour les garder en lieu sûr (et les retrouver ailleurs).</p>
      <p class="${nonExporte ? 'etat-alerte' : 'etat-ok'}">${nonExporte ? '⚠ Modifications non exportées' : '✓ Sauvegarde à jour'} · dernière : ${e(quand)}</p>
      <button class="btn ${nonExporte ? 'principal' : ''} large" data-action="exporter">Exporter mes données…</button>
      <p class="note">Pour l’enregistrement automatique dans un dossier, utilisez Chrome ou Edge sur un ordinateur.</p>`;
  }
  $('#etat-dossier').innerHTML = html;
}

document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-aller]');
  if (b) {
    const id = b.dataset.aller;
    if (['temps', 'absences', 'frais'].includes(id)) { etat.page = 'formulaires'; etat.volet = id; } else etat.page = id;
    rendre(); return;
  }
  const a = ev.target.closest('[data-action]');
  if (a) actions[a.dataset.action]?.(a, ev);
});

// ———————————————————————————————— Rendu principal

function rendre() {
  rendreBarre();
  const p = $('#principal');
  if (etat.premiere) return rendreAccueil(p);
  if (etat.page === 'reglages') return rendreReglages(p);
  if (etat.page === 'compteurs') return rendreCompteurs(p);
  if (etat.page === 'donnees') return rendreDonnees(p);
  rendreFormulaires(p);
}

function rendreAccueil(p) {
  p.innerHTML = `<div class="accueil">
    <img src="icone.svg" width="72" height="72" alt="">
    <h1>Gestion du temps</h1>
    <p>Temps compensatoire, absences et réclamations de frais : vous inscrivez vos lignes, l’application calcule et produit le formulaire PDF à signer et envoyer.</p>
    <div class="actions">
      ${S.dossierPossible ? '<button class="btn principal" data-action="choisir-dossier">Choisir un dossier pour mes données…</button>' : ''}
      <button class="btn" data-action="commencer">Commencer dans ce navigateur</button>
      <button class="btn" data-action="importer">Importer une sauvegarde…</button>
    </div>
    <p><a class="btn" href="https://github.com/jfmeuniercow/gestion-du-temps/releases/latest/download/Gestion-du-temps-Mac.zip">  Télécharger l’app Mac</a> <span class="note">macOS 14 ou plus récent · signée et vérifiée par Apple · mêmes sauvegardes que la web app</span></p>
    <p class="note">Vos données restent sur votre ordinateur : dans le dossier que vous choisissez${S.dossierPossible ? '' : ' (non offert par ce navigateur; utilisez Chrome ou Edge pour cela)'} et dans ce navigateur. Rien n’est envoyé sur Internet, sauf les deux adresses d’un trajet quand vous demandez de calculer le kilométrage.</p>
  </div>`;
}

// ———————————————————————————————— Formulaires

function formsDuVolet() { return C.formulairesDe(R(), etat.volet); }
function formCourant() {
  const liste = formsDuVolet();
  let id = etat.form[etat.volet];
  if (!liste.some(f => f.id === id)) {
    const a = etat.annee[etat.volet];
    id = (a == null ? liste[0] : liste.find(f => C.anneeScolaire(f.date, G().debutAnnee) === a))?.id;
    etat.form[etat.volet] = id;
  }
  return R().formulaires.find(f => f.id === id) || null;
}

function anneeCourante() {
  const a = etat.annee[etat.volet];
  if (a != null) return a;
  const f = formCourant(), j = f ? (formsDuVolet().find(x => x.id === f.id)?.date || f.cree) : aujourdhui();
  return C.anneeScolaire(j, G().debutAnnee);
}

function rendreFormulaires(p) {
  const g = C.GENRES[etat.volet], f = formCourant(), liste = formsDuVolet();
  const k = f ? liste.findIndex(x => x.id === f.id) : -1;
  p.innerHTML = `
    <div class="entete">
      <button class="btn" data-action="precedent" ${k < 0 || k >= liste.length - 1 ? 'disabled' : ''} aria-label="Formulaire précédent">‹</button>
      ${f ? `<input class="titre-form" id="titre-form" value="${e(f.titre)}" aria-label="Titre du formulaire">` : `<h1>${g.nom}</h1>`}
      <button class="btn" data-action="suivant" ${k <= 0 ? 'disabled' : ''} aria-label="Formulaire suivant">›</button>
      <button class="btn principal" data-action="nouveau">＋ ${g.nouveau}</button>
      ${f ? '<button class="btn danger" data-action="supprimer-form" aria-label="Supprimer ce formulaire">🗑</button>' : ''}
      <span class="espace"></span>
    </div>
    <div class="corps">
      <div class="saisie" id="saisie">${rendreHistorique(f)}${f ? rendreLignes(f) + rendreNotes(f) : `<div class="carte"><p>Aucun formulaire dans cette année scolaire.</p><button class="btn principal" data-action="nouveau">＋ ${g.nouveau}</button></div>`}</div>
      <div class="apercu" id="apercu">${f ? '' : '<div class="vide">Le formulaire s’affichera ici.</div>'}</div>
    </div>
    ${f ? `<div class="pied">
      <label><input type="checkbox" id="signer" ${etat.signer ? 'checked' : ''} ${etat.donnees.reglages.aSignature ? '' : 'disabled'}> Signer</label>
      <label>le <input type="date" id="date-signature" value="${etat.dateSignature}"></label>
      ${etat.donnees.reglages.aSignature ? '' : '<span class="note">Ajoutez votre signature dans Réglages pour signer.</span>'}
      <span class="espace"></span><span class="note" id="total-pied"></span>
      <button class="btn" data-action="courriel">Courriel…</button>
      <button class="btn principal" data-action="telecharger">Télécharger le PDF</button>
    </div>` : ''}`;
  lierSaisie();
  if (f) { majCalculs(); planifierApercu(0); }
}

function rendreHistorique(f) {
  const a = anneeCourante(), g = G();
  const liste = formsDuVolet().filter(x => C.anneeScolaire(x.date, g.debutAnnee) === a);
  const resume = x => {
    const l = C.lignesDe(R(), etat.volet, x.id);
    if (etat.volet === 'temps') return duree(C.calculerTemps(l).simple + C.calculerTemps(l).excedent);
    if (etat.volet === 'absences') return nombre(l.reduce((s, y) => s + C.joursAbsence(y, g.journeeMinutes), 0)) + ' j';
    return argent(l.reduce((s, y) => s + y.cents, 0)) + ' $';
  };
  return `${resumeCompteurs(a)}<div class="carte histo"><h2>Historique</h2>
    <div class="annee"><button class="btn" data-action="annee" data-n="-1" aria-label="Année précédente">‹</button><span>Année scolaire ${a}-${a + 1}</span><button class="btn" data-action="annee" data-n="1" aria-label="Année suivante">›</button></div>
    ${liste.length ? liste.map(x => `<button data-action="ouvrir-form" data-id="${x.id}" class="${f && x.id === f.id ? 'actif' : ''}"><span>${e(x.titre)}</span><span class="res">${resume(x)}${x.produit ? ' · PDF le ' + x.produit : ''}</span></button>`).join('') : '<p class="note">Aucun formulaire cette année.</p>'}
  </div>`;
}

function rendreNotes(f) {
  return `<div class="carte"><h2>Notes</h2><textarea id="notes" placeholder="Précisions pour la personne qui approuve (facultatif)">${e(f.notes || '')}</textarea></div>`;
}

// ———— Lignes

function rendreLignes(f) {
  if (etat.volet === 'temps') return rendreTemps(f);
  if (etat.volet === 'absences') return rendreAbsences(f);
  return rendreFrais(f);
}

const ajouter = t => `<button class="btn" data-action="ajouter-ligne">＋ ${t}</button>`;
const tete = (titre, id) => `<div class="tete">${titre}<span class="espace"></span><button class="lien" data-action="supprimer-ligne" data-id="${id}" aria-label="Retirer ${titre}">Retirer</button></div>`;
const champ = (lab, html) => `<div class="ligne"><label>${lab}</label><div class="droite">${html}</div></div>`;

function rendreTemps(f) {
  const rows = C.lignesDe(R(), 'temps', f.id).sort((a, b) => a.jour.localeCompare(b.jour) || (a.debut ?? 0) - (b.debut ?? 0));
  const sans = rows.some(t => t.sansExcedent);
  const repas = (id, cle, v) => `<select data-id="${id}" data-champ="${cle}">${[0, 30, 45, 60, 90].map(m => `<option value="${m}" ${(v || 0) === m ? 'selected' : ''}>${m ? duree(m) : 'Aucun'}</option>`).join('')}</select>`;
  return `<div class="carte"><h2>Heures</h2>
    <label class="ligne"><span>Heures supplémentaires (au-delà de 5 h par semaine : taux et demi)</span><input type="checkbox" data-action="sans-excedent" ${sans ? '' : 'checked'}></label>
    ${rows.map((t, i) => `<div class="rangee" data-rangee="${t.id}">${tete('Ligne ' + (i + 1), t.id)}
      ${champ('Date', `<input type="date" data-id="${t.id}" data-champ="jour" value="${t.jour}">`)}
      ${champ('Début', `<input type="time" data-id="${t.id}" data-champ="debut" value="${champHeure(t.debut)}">`)}
      ${champ('Fin', `<input type="time" data-id="${t.id}" data-champ="fin" value="${champHeure(t.fin)}">`)}
      ${champ('Dîner', repas(t.id, 'diner', t.diner))}
      ${champ('Souper', repas(t.id, 'souper', t.souper))}
      ${champ('Reprise de temps (heures prises)', `<input type="checkbox" data-id="${t.id}" data-champ="reprise" ${t.reprise ? 'checked' : ''}>`)}
      ${champ('Travail effectué', `<input class="large" data-id="${t.id}" data-champ="detail" value="${e(t.detail)}" placeholder="ex. soirée d’information">`)}
      <div class="note" data-calc="temps-${t.id}"></div>
    </div>`).join('')}
    ${ajouter('Ajouter des heures')}</div>`;
}

function rendreAbsences(f) {
  const rows = C.lignesDe(R(), 'absences', f.id).sort((a, b) => a.debut.localeCompare(b.debut) || (a.heureDebut ?? 0) - (b.heureDebut ?? 0));
  return `<div class="carte"><h2>Absences</h2>
    <datalist id="types-absence">${C.TYPES_ABSENCE.map(t => `<option value="${e(t)}">`).join('')}</datalist>
    ${rows.map((a, i) => {
      const partie = a.heureDebut != null;
      return `<div class="rangee" data-rangee="${a.id}">${tete('Absence ' + (i + 1), a.id)}
      ${champ('Type d’absence', `<input list="types-absence" data-id="${a.id}" data-champ="type" value="${e(C.libelleAbsence(a))}" placeholder="Choisir ou écrire"><select data-type-pour="${a.id}" aria-label="Choisir le type d’absence" class="choix-liste"><option value="">☰</option>${C.TYPES_ABSENCE.map(t => `<option>${e(t)}</option>`).join('')}</select>`)}
      ${champ('Date de début', `<input type="date" data-id="${a.id}" data-champ="debut" value="${a.debut}">`)}
      ${partie ? '' : champ('Date de fin', `<input type="date" data-id="${a.id}" data-champ="fin" value="${a.fin}">`)}
      ${champ('Partie de journée', `<input type="checkbox" data-id="${a.id}" data-champ="partie" ${partie ? 'checked' : ''}>`)}
      ${partie ? champ('Heures', `de <input type="time" data-id="${a.id}" data-champ="heureDebut" value="${champHeure(a.heureDebut)}"> à <input type="time" data-id="${a.id}" data-champ="heureFin" value="${champHeure(a.heureFin)}">`)
        + `<button class="lien" data-action="autres-heures" data-id="${a.id}">＋ Ajouter d’autres heures ce jour-là</button>` : ''}
      ${champ('Total (en jours)', `<input class="montant" data-id="${a.id}" data-champ="joursDeclares" value="${a.joursDeclares != null ? nombre(a.joursDeclares, 6) : ''}" placeholder="calculé">`)}
      <div class="note" data-calc="abs-${a.id}"></div>
      ${rendrePieces(a.pieces, a.id, 'Pièces justificatives (billet médical…)')}
    </div>`;
    }).join('')}
    ${ajouter('Ajouter une absence')}</div>`;
}

function brouillonFrais(f) {
  const b = etat.donnees.brouillons[f.id];
  if (b) return b;
  const l = C.lignesFrais(C.lignesDe(R(), 'frais', f.id));
  etat.donnees.brouillons[f.id] = l;
  return l;
}

function rendreFrais(f) {
  const rows = brouillonFrais(f), g = G();
  const mont = (l, cle, unite, note = '') => `${note ? `<span class="note">${note}</span>` : ''}<input class="montant" data-ligne="${l.ligne}" data-champ="${cle}" value="${l[cle] == null ? '' : (cle === 'km' ? nombre(l[cle], 1) : argent(l[cle]))}" placeholder="0" inputmode="decimal"><span class="unite">${unite}</span>`;
  const lieux = (l, bout) => `<select data-ligne="${l.ligne}" data-lieu="${bout}" aria-label="Lieux connus"><option value="">⌂</option><option>Domicile</option><option>Lieu de travail</option></select>`;
  return `<div class="carte"><h2>Dépenses</h2>
    ${rows.map((l, i) => `<div class="rangee" data-rangee="${l.ligne}">${tete('Dépense ' + (i + 1), l.ligne)}
      ${champ('Date', `<input type="date" data-ligne="${l.ligne}" data-champ="date" value="${l.date}">`)}
      ${champ('Nature de l’activité', `<input class="large" data-ligne="${l.ligne}" data-champ="nature" value="${e(l.nature)}" placeholder="ex. JPNFP, formation, rencontre…">`)}
      ${champ('Départ', `<input data-ligne="${l.ligne}" data-champ="depart" value="${e(l.depart)}" placeholder="Domicile, lieu de travail ou adresse">${lieux(l, 'depart')}`)}
      ${(l.arrets || []).map((x, k) => champ(`Arrêt ${k + 1}`, `<input data-ligne="${l.ligne}" data-champ="arret" data-index="${k}" value="${e(C.nomArret(x))}" placeholder="Adresse de l’arrêt">${lieux(l, 'arret:' + k)}${l.allerRetour ? `<select data-ligne="${l.ligne}" data-sens="${k}" aria-label="Arrêt ${k + 1} : à l’aller, au retour ou aux deux">${[['aller', 'À l’aller'], ['retour', 'Au retour'], ['deux', 'Aller et retour']].map(([v, t]) => `<option value="${v}" ${C.sensArret(x) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>` : ''}<button class="lien" data-action="retirer-arret" data-ligne="${l.ligne}" data-index="${k}" aria-label="Retirer l’arrêt ${k + 1}">✕</button>`)).join('')}
      <div class="ligne"><button class="lien" data-action="ajouter-arret" data-ligne="${l.ligne}">＋ Ajouter un arrêt intermédiaire</button><span></span></div>
      ${champ('Arrivée', `<input data-ligne="${l.ligne}" data-champ="arrivee" value="${e(l.arrivee)}" placeholder="Adresse ou nom du lieu">${lieux(l, 'arrivee')}`)}
      <div class="ligne"><button class="lien" data-action="calculer-trajet" data-ligne="${l.ligne}" ${etat.enCalcul ? 'disabled' : ''}>🗺 ${etat.enCalcul === l.ligne ? 'Calcul en cours…' : 'Calculer le kilométrage et la carte'}</button>
        <label class="droite"><input type="checkbox" data-ligne="${l.ligne}" data-champ="allerRetour" ${l.allerRetour ? 'checked' : ''}> Aller-retour</label></div>
      ${etat.erreurTrajet?.[l.ligne] ? `<div class="avert" role="alert">${e(etat.erreurTrajet[l.ligne])}</div>` : ''}
      ${champ('Kilomètres', mont(l, 'km', 'km'))}
      ${champ('Coût du kilométrage', `<span data-calc="cout-${l.ligne}"></span>`)}
      ${champ('Nuitée', mont(l, 'nuitee', '$'))}
      ${champ('Déjeuner', mont(l, 'dej', '$', 'max. ' + argent(g.maxDejeuner) + ' $'))}
      ${champ('Dîner', mont(l, 'din', '$', 'max. ' + argent(g.maxDiner) + ' $'))}
      ${champ('Souper', mont(l, 'sou', '$', 'max. ' + argent(g.maxSouper) + ' $'))}
      ${champ('Repas remboursés', `<span data-calc="repas-${l.ligne}"></span>`)}
      ${champ('Autres frais', `<input data-ligne="${l.ligne}" data-champ="autreDetail" value="${e(l.autreDetail)}" placeholder="Détail, ex. stationnement">${mont(l, 'autre', '$')}`)}
      ${rendrePieces(l.pieces, l.ligne, 'Factures (repas, hôtel…)', true)}
    </div>`).join('')}
    <div class="avert" id="erreurs-frais"></div>
    ${ajouter('Ajouter une dépense')}</div>`;
}

function rendrePieces(pieces, id, titre, frais = false) {
  const p = pieces || [];
  return `<div class="pieces"><span class="note">${p.length ? 'Pièces jointes' : titre}</span>
    ${p.map(n => `<div class="piece">📎 <span>${e(n.replace(/^[0-9A-F]{8} - /, ''))}</span><button class="lien" data-action="retirer-piece" data-id="${id}" data-nom="${e(n)}" ${frais ? 'data-frais="1"' : ''}>Retirer</button></div>`).join('')}
    <label class="lien" style="cursor:pointer">📎 Joindre un fichier (PDF ou image)…<input type="file" accept="application/pdf,image/*" multiple hidden data-joindre="${id}" ${frais ? 'data-frais="1"' : ''}></label>
  </div>`;
}

// ———— Calculs affichés (sans tout redessiner pendant la saisie)

function majCalculs() {
  const f = formCourant(); if (!f) return;
  const g = G(), pied = $('#total-pied');
  if (etat.volet === 'temps') {
    const c = C.calculerTemps(C.lignesDe(R(), 'temps', f.id));
    for (const x of c.lignes) {
      const el = document.querySelector(`[data-calc="temps-${x.t.id}"]`);
      if (el) el.textContent = x.minutes ? `${duree(x.minutes)} réelles · ${x.t.reprise ? 'reprise : ' + nombre(x.simple / 60) + ' h' : `${nombre(x.simple / 60)} h à taux simple, ${nombre(x.excedent / 60)} h d’excédent`}` : 'Indique le début et la fin.';
    }
    if (pied) pied.textContent = `${nombre(c.simple / 60)} h à taux simple, ${nombre(c.excedent / 60)} h d’excédent · ${nombre(c.banque / 60)} h à la banque`;
  } else if (etat.volet === 'absences') {
    let total = 0;
    for (const a of C.lignesDe(R(), 'absences', f.id)) {
      const j = C.joursAbsence(a, g.journeeMinutes); total += j;
      const el = document.querySelector(`[data-calc="abs-${a.id}"]`);
      if (el) el.textContent = (a.minutes != null ? `${duree(a.minutes)} d’absence = ` : `${joursOuvrables(a.debut, a.fin)} jour(s) ouvrable(s) · total `) + C.joursTexte(j);
    }
    if (pied) pied.textContent = 'Total : ' + C.joursTexte(total);
  } else {
    const rows = brouillonFrais(f);
    for (const l of rows) {
      const c1 = document.querySelector(`[data-calc="cout-${l.ligne}"]`), c2 = document.querySelector(`[data-calc="repas-${l.ligne}"]`);
      if (c1) c1.textContent = l.km ? argent(C.kmCents(l, g)) + ' $' : '—';
      if (c2) c2.textContent = C.repasLigne(l, g) ? argent(C.repasLigne(l, g)) + ' $' : '—';
    }
    if (pied) pied.textContent = 'Total soumis : ' + argent(C.totauxFrais(rows, g).total) + ' $';
  }
}

/** Les lignes de la réclamation écrites au registre (si elles sont complètes). */
function validerFrais(f) {
  const rows = brouillonFrais(f), err = $('#erreurs-frais');
  try {
    const nouv = C.fraisDeLignes(rows, f.id, G());
    R().frais = R().frais.filter(x => x.formulaire !== f.id).concat(nouv);
    if (err) err.textContent = '';
  } catch (x) { if (err) err.textContent = x.message + ' (le reste est gardé)'; }
}

// ———— Saisie

function trouver(id) {
  return R().travail.find(t => t.id === id) || R().absences.find(a => a.id === id);
}

function majTravail(t) {
  t.pause = (t.diner || 0) + (t.souper || 0);
  if (t.debut != null && t.fin != null) t.minutes = Math.max(1, t.fin - t.debut - t.pause);
  for (const k of ['diner', 'souper']) if (!t[k]) delete t[k];
}

function majAbsence(a) {
  if (a.heureDebut != null && a.heureFin != null) { a.fin = a.debut; a.minutes = Math.max(0, a.heureFin - a.heureDebut); }
}

function lierSaisie() {
  const s = $('#saisie'); if (!s) return;
  $('#titre-form')?.addEventListener('input', ev => { const f = formCourant(); f.titre = ev.target.value; modifier(); });
  $('#notes')?.addEventListener('input', ev => { formCourant().notes = ev.target.value || undefined; modifier(); });
  $('#signer')?.addEventListener('change', ev => { etat.signer = ev.target.checked; planifierApercu(0); });
  $('#date-signature')?.addEventListener('change', ev => { etat.dateSignature = ev.target.value || aujourdhui(); planifierApercu(0); });

  s.addEventListener('input', ev => saisir(ev.target, false));
  s.addEventListener('change', ev => saisir(ev.target, true));
}

function saisir(el, fin) {
  const f = formCourant(); if (!f) return;
  if (el.dataset.joindre && fin) return joindre(el);
  if (el.dataset.typePour && fin) {
    const x = trouver(el.dataset.typePour);
    if (el.value) { const [m, d] = C.motifDe(el.value); x.motif = m; x.detail = d; modifier(); rendre(); }
    return;
  }
  if (el.dataset.sens != null && fin) {
    const l = brouillonFrais(f).find(x => x.ligne === el.dataset.ligne), k = +el.dataset.sens;
    l.arrets[k] = C.avecSens(C.nomArret(l.arrets[k]), el.value);
    etat.erreurTrajet ??= {}; etat.erreurTrajet[l.ligne] = 'Recalculez le kilométrage : le trajet a changé.';
    validerFrais(f); modifier(); return rendre();
  }
  if (el.dataset.lieu && fin) {
    const l = brouillonFrais(f).find(x => x.ligne === el.dataset.ligne);
    if (el.value) {
      if (el.dataset.lieu.startsWith('arret:')) { const k = +el.dataset.lieu.slice(6); l.arrets[k] = C.avecSens(el.value, C.sensArret(l.arrets[k])); } else l[el.dataset.lieu] = el.value;
      validerFrais(f); modifier(); rendre();
    }
    return;
  }
  const champ = el.dataset.champ; if (!champ) return;
  const v = el.type === 'checkbox' ? el.checked : el.value;
  if (el.dataset.ligne) {             // réclamation
    const l = brouillonFrais(f).find(x => x.ligne === el.dataset.ligne); if (!l) return;
    if (champ === 'arret') { const k = +el.dataset.index; l.arrets[k] = C.avecSens(v, C.sensArret(l.arrets[k])); }
    else if (['km'].includes(champ)) l.km = lireNombre(v);
    else if (['nuitee', 'dej', 'din', 'sou', 'autre'].includes(champ)) { l[champ] = centsDe(v); if (['dej', 'din', 'sou'].includes(champ)) delete l.repas; }
    else if (champ === 'allerRetour') {
      l.allerRetour = v;
      // Sans arrêt propre au retour, le retour vaut l'aller; sinon, il faut recalculer.
      const propres = (l.arrets || []).some(x => C.sensArret(x) !== 'aller' && C.nomArret(x).trim());
      if (l.km > 0 && !propres) l.km = Math.round((v ? l.km * 2 : l.km / 2) * 10) / 10;
      else if (propres) { etat.erreurTrajet ??= {}; etat.erreurTrajet[l.ligne] = 'Recalculez le kilométrage : le trajet a changé.'; }
      if (fin) { validerFrais(f); modifier(); return rendre(); }
    }
    else l[champ] = v;
    validerFrais(f); majCalculs(); modifier(); return;
  }
  const x = trouver(el.dataset.id); if (!x) return;
  if (etat.volet === 'temps') {
    if (champ === 'debut' || champ === 'fin') x[champ] = minutesDe(v);
    else if (champ === 'diner' || champ === 'souper') x[champ] = +v;
    else if (champ === 'reprise') x.reprise = v || undefined;
    else x[champ] = v;
    majTravail(x);
  } else {
    if (champ === 'type') { const [m, d] = C.motifDe(v); x.motif = m; x.detail = d; }
    else if (champ === 'partie') {
      if (v) { x.heureDebut = 480; x.heureFin = 720; } else { delete x.heureDebut; delete x.heureFin; delete x.minutes; }
      majAbsence(x); modifier(); return rendre();
    }
    else if (champ === 'heureDebut' || champ === 'heureFin') x[champ] = minutesDe(v);
    else if (champ === 'joursDeclares') { const n = lireNombre(v); if (n == null) delete x.joursDeclares; else x.joursDeclares = n; }
    else { x[champ] = v; if (champ === 'debut' && (x.fin < v || x.heureDebut != null)) x.fin = v; }
    majAbsence(x);
  }
  majCalculs(); modifier();
  if (fin && (champ === 'jour' || champ === 'debut')) rendre();
}

// ———————————————————————————————— Actions

const actions = {
  'choisir-dossier': async () => {
    try {
      const lu = await S.choisirDossier();
      if (lu?.registre) { etat.donnees = normaliser(lu); avis('Données du dossier ouvertes.'); }
      else { await sauver(); avis('Dossier choisi : vos données y sont maintenant enregistrées.'); }
      etat.premiere = false; rendre();
    } catch (x) { if (x.name !== 'AbortError') avis(x.message); }
  },
  reconnecter: async () => {
    try {
      const lu = await S.reconnecter();
      if (lu?.registre && (lu.modifie || '') >= (etat.donnees.modifie || '')) etat.donnees = normaliser(lu); else await sauver();
      etat.premiere = false; rendre(); avis('Dossier rouvert.');
    } catch (x) { avis(x.message); }
  },
  commencer: () => { etat.premiere = false; etat.page = 'reglages'; sauver(); rendre(); },
  nouveau: () => {
    const f = C.nouveauFormulaire(etat.volet);
    R().formulaires.push(f);
    etat.form[etat.volet] = f.id; etat.annee[etat.volet] = C.anneeScolaire(f.cree, G().debutAnnee);
    ajouterLigne(f);
    modifier(); rendre();
  },
  'ajouter-ligne': () => { ajouterLigne(formCourant()); modifier(); rendre(); },
  'supprimer-ligne': a => {
    const f = formCourant(), id = a.dataset.id;
    if (etat.volet === 'frais') {
      etat.donnees.brouillons[f.id] = brouillonFrais(f).filter(l => l.ligne !== id); validerFrais(f);
    } else if (etat.volet === 'temps') R().travail = R().travail.filter(t => t.id !== id);
    else R().absences = R().absences.filter(x => x.id !== id);
    modifier(); rendre();
  },
  'supprimer-form': () => {
    const f = formCourant();
    if (!confirm(`Supprimer « ${f.titre} » et ses lignes ?`)) return;
    R().formulaires = R().formulaires.filter(x => x.id !== f.id);
    R().travail = R().travail.filter(x => x.formulaire !== f.id);
    R().absences = R().absences.filter(x => x.formulaire !== f.id);
    R().frais = R().frais.filter(x => x.formulaire !== f.id);
    delete etat.donnees.brouillons[f.id]; etat.form[etat.volet] = null;
    modifier(); rendre();
  },
  precedent: () => naviguer(1), suivant: () => naviguer(-1),
  'ouvrir-form': a => { etat.form[etat.volet] = a.dataset.id; rendre(); },
  annee: a => {
    const n = anneeCourante() + +a.dataset.n;
    etat.annee[etat.volet] = n;
    const premier = formsDuVolet().find(f => C.anneeScolaire(f.date, G().debutAnnee) === n);
    etat.form[etat.volet] = premier?.id || null;
    rendre();
  },
  'sans-excedent': a => {
    const f = formCourant();
    for (const t of C.lignesDe(R(), 'temps', f.id)) { if (a.checked) delete t.sansExcedent; else t.sansExcedent = true; }
    majCalculs(); modifier();
  },
  'autres-heures': a => {
    const x = trouver(a.dataset.id);
    R().absences.push({ id: uuid(), debut: x.debut, fin: x.debut, motif: x.motif, detail: x.detail, heureDebut: 780, heureFin: 840, minutes: 60, formulaire: x.formulaire });
    modifier(); rendre();
  },
  'retirer-piece': a => {
    const f = formCourant(), nom = a.dataset.nom;
    if (a.dataset.frais) { const l = brouillonFrais(f).find(x => x.ligne === a.dataset.id); l.pieces = l.pieces.filter(p => p !== nom); validerFrais(f); }
    else { const x = trouver(a.dataset.id); x.pieces = (x.pieces || []).filter(p => p !== nom); if (!x.pieces.length) delete x.pieces; }
    modifier(); rendre();
  },
  'calculer-trajet': async a => {
    const f = formCourant(), l = brouillonFrais(f).find(x => x.ligne === a.dataset.ligne);
    etat.erreurTrajet ??= {}; delete etat.erreurTrajet[l.ligne];
    const { aller, retour } = C.arretsAllerRetour(l);
    const points = [l.depart, ...aller, ...retour, l.arrivee].map(x => (x || '').trim()).filter(Boolean);
    if (points.length < 2 || !l.depart.trim() || !l.arrivee.trim()) { etat.erreurTrajet[l.ligne] = 'Inscrivez le départ et l’arrivée.'; return rendre(); }
    // « Domicile » et « Lieu de travail » : leur adresse (demandée une fois si elle manque, puis gardée dans les Réglages).
    for (const [mot, cle, nom] of [['domicile', 'adresseDomicile', 'de votre domicile'], ['lieu de travail', 'adresseTravail', 'de votre lieu de travail']]) {
      if (points.some(p => p.toLowerCase() === mot) && !G()[cle]) {
        const x = prompt(`Adresse ${nom} (no, rue, ville) ?\nElle sera gardée dans Réglages › Adresses.`);
        if (!x || !x.trim()) { etat.erreurTrajet[l.ligne] = `Inscrivez l’adresse ${nom} dans Réglages › Adresses pour calculer ce trajet.`; return rendre(); }
        etat.donnees.reglages[cle] = x.trim(); modifier();
      }
    }
    const g = G();
    const adresse = s => s.toLowerCase() === 'domicile' ? g.adresseDomicile : (s.toLowerCase() === 'lieu de travail' ? g.adresseTravail : s);
    etat.enCalcul = l.ligne; rendre();
    try {
      const r = await Carte.calculer({ depart: adresse(l.depart.trim()), arrivee: adresse(l.arrivee.trim()),
        aller: aller.map(x => adresse(x.trim())), retour: retour.map(x => adresse(x.trim())), allerRetour: l.allerRetour });
      l.km = r.km;
      const nom = uuid().slice(0, 8) + ' - Itinéraire.png';
      await S.ecrireFichier(nom, r.carte, true);
      l.pieces = [...(l.pieces || []), nom];
      validerFrais(f); modifier(); avis(l.allerRetour ? `Aller ${nombre(r.kmAller, 1)} km + retour ${nombre(r.kmRetour, 1)} km = ${nombre(r.km, 1)} km, carte jointe.` : `Trajet : ${nombre(r.km, 1)} km, carte jointe.`);
    } catch (x) { etat.erreurTrajet[l.ligne] = x.message; }
    etat.enCalcul = null; rendre();
  },
  telecharger: async () => {
    const r = await produire(); if (!r) return;
    S.telecharger(new Blob([r.octets], { type: 'application/pdf' }), r.nom);
    formCourant().produit = aujourdhui(); modifier();
  },
  courriel: async () => {
    const r = await produire(); if (!r) return;
    const g = G(), f = formCourant();
    const sujet = C.GENRES[etat.volet].nom + ' - ' + f.titre;
    const corps = `Bonjour,\n\nVous trouverez ci-joint : ${r.nom}.\n\nMerci,\n${g.nom}`;
    formCourant().produit = aujourdhui(); modifier();
    // Le partage du système joint le PDF (Mail, Outlook…) : Safari, Edge et Chrome le permettent sur la plupart des ordinateurs.
    const fichier = new File([r.octets], r.nom, { type: 'application/pdf' });
    if (navigator.canShare?.({ files: [fichier] })) {
      try { await navigator.share({ files: [fichier], title: sujet, text: corps }); avis('Choisissez Mail ou Outlook : le PDF est joint.'); return; }
      catch (x) { if (x.name === 'AbortError') return; }
    }
    // Sinon : un lien de courriel ne peut pas joindre de fichier. Le PDF est téléchargé; on le joint soi-même.
    S.telecharger(new Blob([r.octets], { type: 'application/pdf' }), r.nom);
    location.href = `mailto:${encodeURIComponent(g.courrielA)}?${g.courrielCc ? 'cc=' + encodeURIComponent(g.courrielCc) + '&' : ''}${g.courrielCci ? 'bcc=' + encodeURIComponent(g.courrielCci) + '&' : ''}subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`;
    alert(`Ce navigateur ne peut pas joindre le fichier lui-même.\n\nLe PDF « ${r.nom} » vient d’être enregistré dans vos Téléchargements : glissez-le dans le courriel qui s’ouvre (ou utilisez le trombone pour le joindre).`);
  },
  exporter: async () => {
    await sauver();
    const noms = new Set();
    for (const a of R().absences) for (const p of a.pieces || []) noms.add(p);
    for (const f of R().frais) for (const p of f.pieces || []) noms.add(p);
    const copie = structuredClone(etat.donnees);
    copie.pieces = await S.toutesLesPieces([...noms]);
    for (const n of ['logo.png', 'signature.png']) { const b = await S.lireFichier(n); if (b) copie.pieces['@' + n] = await S.enBase64(b); }
    S.telecharger(new Blob([JSON.stringify(copie)], { type: 'application/json' }), `Gestion-du-temps-sauvegarde-${aujourdhui()}.json`);
    try { localStorage.setItem('derniereExportation', new Date().toISOString()); } catch { /* sans mémoire */ }
    afficherEtatDossier(); avis('Sauvegarde exportée dans vos Téléchargements.');
  },
  'enregistrer-maintenant': async () => { await sauver(); avis('Enregistré.'); },
  'retrouver-pieces': () => retrouverPieces(),
  'ajouter-arret': a => { const l = brouillonFrais(formCourant()).find(x => x.ligne === a.dataset.ligne); (l.arrets ??= []).push(''); modifier(); rendre(); },
  'retirer-arret': a => { const f = formCourant(), l = brouillonFrais(f).find(x => x.ligne === a.dataset.ligne); l.arrets.splice(+a.dataset.index, 1); validerFrais(f); modifier(); rendre(); },
  importer: () => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/json,.json';
    i.onchange = async () => {
      try {
        const d = JSON.parse(await i.files[0].text());
        if (d.format !== 'GestionDuTemps' || !d.registre) throw new Error('Ce fichier n’est pas une sauvegarde de Gestion du temps.');
        const n = fusionner(d);
        for (const [nom, b64] of Object.entries(d.pieces || {})) {
          if (nom.startsWith('@')) { await S.ecrireFichier(nom.slice(1), S.deBase64(b64, 'image/png')); etat.donnees.reglages['a' + (nom.includes('logo') ? 'Logo' : 'Signature')] = true; }
          else await S.ecrireFichier(nom, S.deBase64(b64, nom.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/' + (nom.split('.').pop() || 'png')), true);
        }
        etat.premiere = false; modifier(); rendre(); avis(`${n} entrée(s) importée(s).`);
      } catch (x) { avis(x.message); }
    };
    i.click();
  },
  'oublier-dossier': async () => { await S.oublierDossier(); etat.dossierConnu = null; rendre(); avis('Les données restent dans ce navigateur.'); },
  'importer-image': a => importerImage(a.dataset.quoi),
  'retirer-image': async a => { await S.effacerFichier(a.dataset.quoi + '.png'); etat.donnees.reglages[a.dataset.quoi === 'logo' ? 'aLogo' : 'aSignature'] = false; modifier(); rendre(); },
  'fond-blanc': async () => { await retirerFondBlanc(); },
  'annee-compteurs': a => { etat.anneeCompteurs = (etat.anneeCompteurs ?? C.anneeScolaire(aujourdhui(), G().debutAnnee)) + +a.dataset.n; rendre(); },
};

function naviguer(n) {
  const liste = formsDuVolet(), k = liste.findIndex(x => x.id === formCourant()?.id), j = k + n;
  if (j >= 0 && j < liste.length) { etat.form[etat.volet] = liste[j].id; etat.annee[etat.volet] = C.anneeScolaire(liste[j].date, G().debutAnnee); rendre(); }
}

function ajouterLigne(f) {
  const j = aujourdhui();
  if (etat.volet === 'temps') R().travail.push({ id: uuid(), jour: j, debut: 480, fin: 540, pause: 0, minutes: 60, detail: '', formulaire: f.id });
  else if (etat.volet === 'absences') R().absences.push({ id: uuid(), debut: j, fin: j, motif: 'Vacances', detail: '', formulaire: f.id });
  else brouillonFrais(f).push({ ligne: uuid(), date: j, nature: '', depart: '', arrets: [], arrivee: '', km: null, allerRetour: false, nuitee: null, dej: null, din: null, sou: null, repas: null, autreDetail: '', autre: null, pieces: [] });
}

/** Une sauvegarde (de l'app Mac ou de la web app) ajoutée : les entrées inconnues s'ajoutent, les connues restent. */
function fusionner(d) {
  const r = R(), x = { ...C.registreVide(), ...d.registre }; let n = 0;
  for (const k of ['travail', 'absences', 'frais', 'banque', 'formulaires']) {
    const ids = new Set(r[k].map(y => y.id));
    for (const y of x[k] || []) if (!ids.has(y.id)) { r[k].push(y); n++; }
  }
  // Les réglages de la sauvegarde (employé, adresses, organisme, barème, banques, codes, courriels…)
  // remplissent ceux qui manquent ici; ce qui est déjà inscrit reste.
  for (const [k, v] of Object.entries(d.reglages || {})) {
    const ici = etat.donnees.reglages[k];
    if (v != null && v !== '' && (ici == null || ici === '')) etat.donnees.reglages[k] = v;
  }
  etat.donnees.registre = C.ranger(r);
  return n;
}

async function joindre(input) {
  const f = formCourant();
  for (const fichier of input.files) {
    let blob = fichier, nom = fichier.name;
    if (!/^(application\/pdf|image\/(png|jpeg))$/.test(fichier.type)) {
      blob = await versJPEG(fichier); nom = nom.replace(/\.[^.]+$/, '') + '.jpg';
      if (!blob) { avis('Format non pris en charge : ' + fichier.name); continue; }
    }
    const garde = uuid().slice(0, 8) + ' - ' + nom.replace(/[|/\\]/g, '-');
    await S.ecrireFichier(garde, blob, true);
    if (input.dataset.frais) { const l = brouillonFrais(f).find(x => x.ligne === input.dataset.joindre); l.pieces = [...(l.pieces || []), garde]; validerFrais(f); }
    else { const a = trouver(input.dataset.joindre); a.pieces = [...(a.pieces || []), garde]; }
  }
  modifier(); rendre();
}

function versJPEG(fichier) {
  return new Promise(ok => {
    const im = new Image(), u = URL.createObjectURL(fichier);
    im.onload = () => { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); c.toBlob(b => { URL.revokeObjectURL(u); ok(b); }, 'image/jpeg', 0.9); };
    im.onerror = () => ok(null); im.src = u;
  });
}

/** Les pièces nommées au registre mais absentes de ce navigateur ou du dossier. */
async function piecesManquantes() {
  const noms = new Set();
  for (const a of R().absences) for (const p of a.pieces || []) noms.add(p);
  for (const f of R().frais) for (const p of f.pieces || []) noms.add(p);
  for (const l of Object.values(etat.donnees.brouillons)) for (const x of l) for (const p of x.pieces || []) noms.add(p);
  const manque = [];
  for (const n of noms) if (!(await S.lireFichier(n, true))) manque.push(n);
  return manque;
}

/** Des fichiers choisis remis à leur place, d'après leur nom (« 0E457B40 - IMG_5422.jpg » ou « IMG_5422.jpg »). */
function retrouverPieces() {
  const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = 'application/pdf,image/*';
  i.onchange = async () => {
    const manque = await piecesManquantes();
    const sansPrefixe = n => n.replace(/^[0-9A-F]{8} - /i, '');
    let n = 0;
    for (const f of i.files) {
      const cible = manque.find(m => m === f.name) || manque.find(m => sansPrefixe(m) === f.name);
      if (cible) { await S.ecrireFichier(cible, f, true); n++; }
    }
    avis(n ? `${n} pièce(s) retrouvée(s).` : 'Aucun de ces fichiers ne correspond à une pièce manquante.');
    planifierApercu(0);
  };
  i.click();
}

// ———————————————————————————————— Courriel prêt à envoyer (.eml)

function b64(octets) {
  let bin = ''; const t = 0x8000;
  for (let i = 0; i < octets.length; i += t) bin += String.fromCharCode.apply(null, octets.subarray(i, i + t));
  return btoa(bin).replace(/.{76}/g, '$&\r\n');
}
const motUTF8 = s => /^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + btoa(unescape(encodeURIComponent(s))) + '?=';

function courrielEML({ a, cc, sujet, corps, fichiers }) {
  const frontiere = 'gdt-' + uuid();
  const liste = s => (s || '').split(/[;,]/).map(x => x.trim()).filter(Boolean).join(', ');
  const entetes = [
    'MIME-Version: 1.0', 'X-Unsent: 1', `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `To: ${liste(a)}`, ...(liste(cc) ? [`Cc: ${liste(cc)}`] : []),
    `Subject: ${motUTF8(sujet)}`, `Content-Type: multipart/mixed; boundary="${frontiere}"`,
  ];
  const parties = [
    `--${frontiere}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(new TextEncoder().encode(corps))}`,
    ...fichiers.map(f => `--${frontiere}\r\nContent-Type: ${f.type}; name="${motUTF8(f.nom)}"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename*=UTF-8''${encodeURIComponent(f.nom)}\r\n\r\n${b64(f.octets)}`),
  ];
  return entetes.join('\r\n') + '\r\n\r\n' + parties.join('\r\n') + `\r\n--${frontiere}--\r\n`;
}

// ———————————————————————————————— PDF et aperçu

async function octets(blob) { return blob ? new Uint8Array(await blob.arrayBuffer()) : null; }

async function produire(silence = false) {
  const f = formCourant(), g = G(); if (!f) return null;
  if (etat.volet === 'frais') validerFrais(f);
  const lignes = etat.volet === 'frais' ? brouillonFrais(f) : C.lignesDe(R(), etat.volet, f.id);
  if (!lignes.length) { if (!silence) avis('Le formulaire est vide. Complétez au moins une ligne.'); return null; }
  const noms = [];
  if (etat.volet === 'absences') for (const a of lignes) for (const p of a.pieces || []) if (!noms.includes(p)) noms.push(p);
  if (etat.volet === 'frais') for (const l of brouillonFrais(f)) for (const p of l.pieces || []) if (!noms.includes(p)) noms.push(p);
  const soldes = etat.volet === 'absences' ? C.compteurs(R(), g, anneeCourante()) : null;
  const m = etat.volet === 'temps' ? P.modeleTemps(f, lignes, g) : etat.volet === 'absences' ? P.modeleAbsences(f, lignes, g, noms.length, soldes) : P.modeleFrais(f, null, g, noms.length, lignes);
  const annexes = [];
  const etatPieces = [];
  for (const n of noms) {
    const b = await S.lireFichier(n, true);
    const ext = n.toLowerCase().split('.').pop();
    const type = ext === 'pdf' ? 'application/pdf' : ext === 'png' ? 'image/png' : (b?.type?.startsWith('image/') ? b.type : 'image/jpeg');
    const x = { nom: n, trouve: !!b, type, blob: b };
    etatPieces.push(x);
    if (b) { const a = { type, octets: await octets(b) }; x.annexe = a; annexes.push(a); }
  }
  const logo = g.aLogo ? await S.lireFichier('logo.png') : null;
  const sig = etat.signer && g.aSignature ? await S.lireFichier('signature.png') : null;
  const res = await P.pdf(m, g, { logo: logo && { png: true, octets: await octets(logo) }, signature: sig && { png: true, octets: await octets(sig) }, date: new Date(etat.dateSignature + 'T12:00'), annexes });
  const titre = { temps: 'Fiche de temps compensatoire', absences: 'Déclaration d’absence', frais: 'Feuille de dépenses' }[etat.volet];
  return { octets: res, pieces: etatPieces, nom: `${titre} - ${g.nom || 'employé'} - ${f.titre}.pdf`.replace(/[/\\:]/g, '-') };
}

let apercuMinuterie = null, apercuJeton = 0, pdfjs = null;

/** Toutes les pages du PDF (formulaire, puis pièces jointes) dessinées l'une sous l'autre (PDF.js). */
async function dessinerPages(octetsPDF, jeton) {
  if (!pdfjs) {
    pdfjs = await import('../vendor/pdf.min.mjs?v=20261203154537');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs?v=20261203154537', import.meta.url).href;
  }
  const zone = $('#pages'); if (!zone) return;
  const doc = await pdfjs.getDocument({ data: octetsPDF.slice(0) }).promise;
  if (jeton !== apercuJeton) return;
  const largeur = Math.max(320, zone.clientWidth - 52), dpr = Math.min(window.devicePixelRatio || 1, 2);
  const nb = $('#nb-pages'); if (nb) nb.textContent = doc.numPages > 1 ? `${doc.numPages} pages : le formulaire, puis les pièces jointes` : '1 page';
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    if (jeton !== apercuJeton) return;
    const v0 = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: largeur / v0.width * dpr });
    const c = document.createElement('canvas'); c.width = v.width; c.height = v.height;
    c.style.width = (v.width / dpr) + 'px'; c.style.height = (v.height / dpr) + 'px';
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Page ${n} sur ${doc.numPages}`);
    const bloc = document.createElement('figure'); bloc.className = 'page-apercu';
    bloc.innerHTML = `<figcaption>Page ${n}${n === 1 ? ' · formulaire' : ' · pièce jointe'}</figcaption>`;
    bloc.prepend(c); zone.append(bloc);
    await page.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
  }
}
function planifierApercu(delai = 500) {
  if (etat.page !== 'formulaires') return;
  clearTimeout(apercuMinuterie);
  apercuMinuterie = setTimeout(async () => {
    const jeton = ++apercuJeton, zone = $('#apercu'); if (!zone || !formCourant()) return;
    try {
      const r = await produire(true);
      if (jeton !== apercuJeton || !r) { if (!r && zone) zone.innerHTML = '<div class="vide">Ajoutez une ligne : le formulaire s’affichera ici.</div>'; return; }
      if (etat.apercuURL) URL.revokeObjectURL(etat.apercuURL);
      etat.apercuURL = URL.createObjectURL(new Blob([r.octets], { type: 'application/pdf' }));
      for (const u of etat.urlsPieces || []) URL.revokeObjectURL(u);
      etat.urlsPieces = [];
      const vignettes = r.pieces.map(p => {
        const nom = e(p.nom.replace(/^[0-9A-F]{8} - /, ''));
        if (!p.trouve) return `<div class="vignette manquante" title="${nom}">⚠<span>${nom}</span><small>Fichier introuvable : joignez-le de nouveau</small></div>`;
        if (p.annexe && p.annexe.ok === false) return `<div class="vignette manquante" title="${nom}">⚠<span>${nom}</span><small>Format illisible : non inclus</small></div>`;
        const u = URL.createObjectURL(p.blob); etat.urlsPieces.push(u);
        return p.type.startsWith('image/')
          ? `<div class="vignette" title="${nom}"><img src="${u}" alt=""><span>${nom}</span></div>`
          : `<div class="vignette" title="${nom}"><b>PDF</b><span>${nom}</span></div>`;
      }).join('');
      zone.innerHTML = `<div class="pages" id="pages" aria-label="Aperçu du formulaire et de ses pièces jointes"></div>`
        + `<div class="barre-apercu"><span class="note" id="nb-pages"></span><a class="btn" href="${etat.apercuURL}" target="_blank" rel="noopener">Ouvrir le PDF</a></div>`
        + (r.pieces.length ? `<div class="pieces-apercu"><span class="note">Pièces jointes à la suite du formulaire (${r.pieces.filter(p => p.trouve).length}/${r.pieces.length})</span>
            ${r.pieces.some(p => !p.trouve) ? '<button class="btn" data-action="retrouver-pieces">Retrouver les pièces manquantes…</button> <span class="note">(fichiers venus de l’app Mac : dossier « Pièces justificatives », ou exportez une nouvelle sauvegarde de l’app Mac)</span>' : ''}
            <div class="rang">${vignettes}</div></div>` : '');
      await dessinerPages(r.octets, jeton);
    } catch (x) { zone.innerHTML = `<div class="vide">Aperçu impossible : ${e(x.message)}</div>`; }
  }, delai);
}

// ———————————————————————————————— Compteurs

const jx = n => nombre(n, 2) + ' j';

/** Les compteurs utiles au formulaire affiché, en une ligne au-dessus de l'historique. */
function resumeCompteurs(a) {
  const c = C.compteurs(R(), G(), a);
  let items = [];
  if (etat.volet === 'temps') items = [['Banque d’heures', duree(Math.round(c.heures.solde))]];
  else if (etat.volet === 'absences') items = c.jours.filter(b => b.droit != null).map(b => [b.nom + ' (reste)', jx(b.reste)]);
  else return '';
  if (!items.length) return `<div class="carte compteurs-ligne"><span class="note">Inscrivez vos droits annuels dans Réglages › Banques annuelles pour voir vos soldes ici.</span></div>`;
  return `<div class="carte compteurs-ligne">${items.map(([n, v]) => `<span><span class="note">${e(n)}</span><strong>${v}</strong></span>`).join('')}<button class="lien" data-aller="compteurs">Détails</button></div>`;
}

function rendreCompteurs(p) {
  const g = G(), a = etat.anneeCompteurs ?? C.anneeScolaire(aujourdhui(), g.debutAnnee), c = C.compteurs(R(), g, a);
  const barre = (pris, prevus, droit) => {
    if (droit == null || droit <= 0) return '';
    const p1 = Math.min(100, pris / droit * 100), p2 = Math.min(100 - p1, Math.max(0, (prevus - pris) / droit * 100));
    return `<div class="jauge" role="img" aria-label="${nombre(pris)} jours pris et ${nombre(prevus - pris)} prévus sur ${nombre(droit)}"><span style="width:${p1}%"></span><span class="prevu" style="width:${p2}%"></span></div>`;
  };
  const h = c.heures;
  p.innerHTML = `<div class="entete"><button class="btn" data-action="annee-compteurs" data-n="-1" aria-label="Année précédente">‹</button>
      <h1>Compteurs · année scolaire ${a}-${a + 1}</h1><button class="btn" data-action="annee-compteurs" data-n="1" aria-label="Année suivante">›</button>
      <span class="note">du ${jourLong(c.bornes[0])} au ${jourLong(c.bornes[1])}</span></div>
    <div class="reglages">
      <div class="carte"><h2>Banque d’heures (temps compensatoire)</h2>
        <div class="gros">${duree(Math.round(h.solde))}</div>
        ${champ('Reporté des années précédentes', duree(Math.round(h.report)))}
        ${champ('Gagné cette année (excédent × 1,5)', duree(Math.round(h.gagne)))}
        ${champ('Repris cette année', duree(Math.round(h.repris)))}
        ${h.ajustement ? champ('Ajustements', duree(Math.round(h.ajustement))) : ''}
        <p class="note">Les 5 premières heures de chaque semaine comptent à taux simple, les suivantes à taux et demi. Les reprises de temps sont retirées.</p></div>
      ${c.jours.map(b => `<div class="carte"><h2>${e(b.nom)}</h2>
        ${b.droit == null ? `<p class="note">Banque non suivie. ${b.prevus ? `Inscrit cette année : ${jx(b.prevus)}.` : ''} Inscrivez le droit annuel dans Réglages › Banques annuelles.</p>` : `
        <div class="gros">${jx(b.reste)} <span class="note">restants</span></div>
        ${barre(b.pris, b.prevus, b.droit)}
        ${champ('Droit annuel', jx(b.droit))}
        ${champ('Pris', jx(b.pris))}
        ${champ('Prévus (à venir)', jx(b.prevus - b.pris))}
        ${champ('Reste à planifier', jx(b.aPlanifier))}`}
      </div>`).join('')}
    </div>`;
}

// ———————————————————————————————— Réglages

function rendreReglages(p) {
  const g = G();
  const t = (cle, lab, ph = '') => champ(lab, `<input data-reglage="${cle}" value="${e(g[cle] ?? '')}" placeholder="${e(ph)}">`);
  const j = (cle, lab) => champ(lab, `<input class="montant" data-reglage="${cle}" data-type="jours" value="${g[cle] != null ? nombre(g[cle], 6) : ''}" placeholder="non suivie"><span class="unite">j</span>`);
  const m = (cle, lab, unite, km = false) => champ(lab, `<input class="montant" data-reglage="${cle}" data-type="${km ? 'nombre' : 'cents'}" value="${km ? nombre(g[cle]) : argent(g[cle])}"><span class="unite">${unite}</span>`);
  p.innerHTML = `<div class="entete"><h1>Réglages</h1></div><div class="reglages">
    <div class="carte"><h2>Employé</h2>${t('nom', 'Nom complet')}${t('matricule', 'Matricule')}${t('corps', 'Corps d’emploi')}${t('fonction', 'Fonction')}${t('lieu', 'Lieu de travail')}${t('service', 'Service')}</div>
    <div class="carte"><h2>Adresses (calcul des trajets)</h2>${t('adresseDomicile', 'Adresse du domicile', 'No, rue, ville')}${t('adresseTravail', 'Adresse du lieu de travail', 'No, rue, ville')}
      <p class="note">Dans une dépense, choisissez « Domicile » ou « Lieu de travail » : le formulaire écrit ce mot, l’adresse sert au calcul et paraît sur la carte jointe.</p></div>
    <div class="carte"><h2>Organisme</h2>${t('organisme', 'Nom', 'Centre de services scolaire…')}${t('adresseOrganisme', 'Adresse')}${t('superieur', 'Supérieur immédiat', 'Nom de la personne qui approuve')}
      <div class="ligne"><span>Logo</span><div class="droite">${g.aLogo ? '<span class="logo-apercu" id="logo-apercu"></span><button class="lien" data-action="retirer-image" data-quoi="logo">Retirer</button>' : ''}<button class="btn" data-action="importer-image" data-quoi="logo">${g.aLogo ? 'Remplacer' : 'Importer'}…</button></div></div></div>
    <div class="carte"><h2>Barème des frais</h2>${m('maxDejeuner', 'Déjeuner (maximum)', '$')}${m('maxDiner', 'Dîner (maximum)', '$')}${m('maxSouper', 'Souper (maximum)', '$')}${m('tauxKm', 'Kilométrage', '$/km', true)}${m('nuiteeProches', 'Nuitée chez des proches', '$')}
      <p class="note">Un repas plus cher est remboursé au maximum. Vérifiez ces montants avec votre employeur : ce sont des exemples.</p></div>
    <div class="carte"><h2>Banques annuelles (compteurs)</h2>
      ${j('droitVacances', 'Vacances')}${j('droitSansSolde', 'Vacances sans solde')}${j('droitMaladie', 'Maladie')}${j('droitForceMajeure', 'Force majeure')}${j('droitParentale', 'Responsabilité parentale')}${j('droitMobile', 'Congés mobiles')}
      ${champ('Force majeure prise dans la banque de maladie', `<input type="checkbox" data-reglage="forceMajeureDansMaladie" data-type="booleen" ${g.forceMajeureDansMaladie ? 'checked' : ''}>`)}
      ${champ('Banque d’heures : solde de départ', `<input class="montant" data-reglage="soldeDepartHeures" data-type="heures" value="${g.soldeDepartHeures ? nombre(g.soldeDepartHeures / 60) : ''}" placeholder="0"><span class="unite">h</span>`)}
      <p class="note">Droit annuel en jours, par année scolaire. Laissez vide une banque que vous ne suivez pas. Le solde de départ est celui de la banque d’heures avant vos premières entrées.</p></div>
    <div class="carte"><h2>Codes budgétaires</h2>${t('codeKilometrage', 'Kilométrage')}${t('codeDeplacement', 'Déplacement')}${t('codeNuitee', 'Nuitée')}${t('codeAutres', 'Autres')}</div>
    <div class="carte"><h2>Formulaires</h2>
      ${champ('Journée normale', `<input class="montant" data-reglage="journeeMinutes" data-type="duree" value="${champHeure(g.journeeMinutes)}" type="time">`)}
      ${champ('Début de l’année scolaire', `<select data-reglage="debutAnnee" data-type="entier">${['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'].map((n, i) => `<option value="${i + 1}" ${g.debutAnnee === i + 1 ? 'selected' : ''}>${n}</option>`).join('')}</select>`)}
      <p class="note">La journée normale convertit en jours une absence d’une partie de journée (6 décimales).</p></div>
    <div class="carte"><h2>Signature</h2>
      <div class="ligne"><span>Image de signature</span><div class="droite">${g.aSignature ? '<span class="signature-apercu" id="sig-apercu"></span>' : ''}<button class="btn" data-action="importer-image" data-quoi="signature">${g.aSignature ? 'Remplacer' : 'Importer'}…</button></div></div>
      ${g.aSignature ? '<div class="ligne"><button class="lien" data-action="fond-blanc">Enlever le fond blanc</button><button class="lien" data-action="retirer-image" data-quoi="signature">Retirer la signature</button></div>' : ''}
      <p class="note">Apposée seulement quand vous cochez « Signer ».</p></div>
    <div class="carte"><h2>Courriel</h2>${t('courrielA', 'À', 'adresse@exemple.ca')}${t('courrielCc', 'Cc')}${t('courrielCci', 'Cci')}<p class="note">Séparez les adresses par des virgules.</p></div>
  </div>`;
  p.querySelectorAll('[data-reglage]').forEach(el => el.addEventListener('change', () => {
    const k = el.dataset.reglage, ty = el.dataset.type;
    let v = el.value;
    if (ty === 'cents') v = centsDe(v) ?? C.REGLAGES_DEFAUT[k];
    else if (ty === 'nombre') v = lireNombre(v) ?? C.REGLAGES_DEFAUT[k];
    else if (ty === 'duree') v = minutesDe(v) || C.REGLAGES_DEFAUT[k];
    else if (ty === 'entier') v = +v;
    else if (ty === 'jours') v = lireNombre(v);
    else if (ty === 'booleen') v = el.checked;
    else if (ty === 'heures') v = Math.round((lireNombre(v) || 0) * 60);
    else v = v.trim();
    etat.donnees.reglages[k] = v; modifier(); avis('Réglage enregistré.');
  }));
  montrerImage('logo.png', '#logo-apercu'); montrerImage('signature.png', '#sig-apercu');
}

async function montrerImage(nom, sel) {
  const el = $(sel); if (!el) return;
  const b = await S.lireFichier(nom); if (!b) return;
  el.innerHTML = `<img alt="" src="${URL.createObjectURL(b)}">`;
}

function importerImage(quoi) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
  i.onchange = async () => {
    const png = await versPNG(i.files[0], quoi === 'logo' ? 900 : 1200); if (!png) return avis('Image illisible.');
    await S.ecrireFichier(quoi + '.png', png);
    etat.donnees.reglages[quoi === 'logo' ? 'aLogo' : 'aSignature'] = true; modifier(); rendre();
    if (quoi === 'signature' && confirm('Enlever le fond blanc de la signature ? Seule l’encre paraîtra sur les formulaires.')) await retirerFondBlanc();
  };
  i.click();
}

function versPNG(fichier, max) {
  return new Promise(ok => {
    const im = new Image(), u = URL.createObjectURL(fichier);
    im.onload = () => {
      const s = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); c.toBlob(b => { URL.revokeObjectURL(u); ok(b); }, 'image/png');
    };
    im.onerror = () => ok(null); im.src = u;
  });
}

/** Le blanc du papier rendu transparent : l'encre reste, avec un bord adouci. */
async function retirerFondBlanc() {
  const b = await S.lireFichier('signature.png'); if (!b) return;
  const im = await createImageBitmap(b);
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data, haut = 235, bas = 165;
  for (let i = 0; i < p.length; i += 4) {
    const clair = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
    const garde = clair >= haut ? 0 : clair <= bas ? 1 : (haut - clair) / (haut - bas);
    p[i + 3] = Math.round(p[i + 3] * garde);
    p[i] *= 0.85; p[i + 1] *= 0.85; p[i + 2] *= 0.85;
  }
  g.putImageData(d, 0, 0);
  const png = await new Promise(ok => c.toBlob(ok, 'image/png'));
  await S.ecrireFichier('signature.png', png); modifier(); rendre(); avis('Fond blanc enlevé.');
}

// ———————————————————————————————— Données et sauvegarde

function rendreDonnees(p) {
  const n = S.nomDossier(), r = R();
  p.innerHTML = `<div class="entete"><h1>Données et sauvegarde</h1></div><div class="reglages">
    <div class="carte"><h2>Où sont vos données</h2>
      <p>${n ? `Dans le dossier <strong>${e(n)}</strong> de votre ordinateur (fichier « gestion-du-temps.json » et dossier « Pièces justificatives »), et une copie dans ce navigateur.` : 'Dans ce navigateur seulement, sur cet ordinateur.'}</p>
      ${S.dossierPossible ? `<p><button class="btn principal" data-action="choisir-dossier">${n ? 'Choisir un autre dossier…' : 'Choisir un dossier sur l’ordinateur…'}</button> ${n ? '<button class="btn" data-action="oublier-dossier">Ne plus utiliser ce dossier</button>' : ''}</p>`
        : '<p class="note">Ce navigateur ne permet pas d’enregistrer dans un dossier. Utilisez Chrome ou Edge, ou exportez régulièrement une sauvegarde.</p>'}
      <p class="note">Rien n’est envoyé sur Internet. Les données sont enregistrées automatiquement à chaque modification.</p></div>
    <div class="carte"><h2>Sauvegarde</h2>
      <p><button class="btn" data-action="exporter">Exporter une sauvegarde complète…</button> <button class="btn" data-action="importer">Importer une sauvegarde…</button></p>
      <p class="note">La sauvegarde (un fichier .json, pièces jointes comprises) s’ouvre aussi avec l’app Mac « Gestion du temps » (Importer une sauvegarde), et inversement.</p>
      <p><button class="btn" data-action="retrouver-pieces">Retrouver des pièces jointes manquantes…</button></p>
      <p class="note">Pour des pièces venues d’une ancienne sauvegarde de l’app Mac : choisissez-les dans son dossier « Pièces justificatives ». L’app Mac (version 0.13.4 et suivantes) les met maintenant dans la sauvegarde.</p></div>
    <div class="carte"><h2>App Mac</h2>
      <p>La même application, installée sur votre Mac (macOS 14 ou plus récent). Elle peut aussi remplir les formulaires PDF fournis par l’employeur.</p>
      <p><a class="btn principal" href="https://github.com/jfmeuniercow/gestion-du-temps/releases/latest/download/Gestion-du-temps-Mac.zip">  Télécharger l’app Mac</a></p>
      <p class="note">Décompressez le fichier, glissez « Gestion du temps » dans Applications et ouvrez-la. Pour y transférer vos données : Exporter une sauvegarde ici, puis Sauvegardes › Importer dans l’app Mac.</p></div>
    <div class="carte"><h2>Contenu</h2>
      ${champ('Formulaires', r.formulaires.length)}${champ('Heures de temps compensatoire', r.travail.length)}${champ('Absences', r.absences.length)}${champ('Dépenses', r.frais.length)}</div>
  </div>`;
}

// ———————————————————————————————— Avis

let avisMinuterie = null;
function avis(t) {
  const a = $('#avis'); a.textContent = t; a.classList.add('visible');
  clearTimeout(avisMinuterie); avisMinuterie = setTimeout(() => a.classList.remove('visible'), 3800);
}

demarrer().catch(x => { document.body.insertAdjacentHTML('beforeend', `<p style="padding:20px">Démarrage impossible : ${e(x.message)}</p>`); });
