// Les règles des trois formulaires, comme dans l'app Mac.
import { uuid, aujourdhui, dimanche, joursOuvrables, nombre, centsKm, deMois, jourLong } from './outils.js?v=20261203154537';

export const HEURES_SIMPLES = 5 * 60;

// ———————————————————————————————— Réglages par défaut (rien de personnel)

export const REGLAGES_DEFAUT = {
  nom: '', matricule: '', corps: '', fonction: '', lieu: '', service: '',
  adresseDomicile: '', adresseTravail: '',
  organisme: '', adresseOrganisme: '', superieur: '',
  courrielA: '', courrielCc: '', courrielCci: '',
  journeeMinutes: 420, debutAnnee: 7,
  maxDejeuner: 2500, maxDiner: 3500, maxSouper: 5500, tauxKm: 0.64, nuiteeProches: 4000,
  codeKilometrage: '', codeDeplacement: '', codeNuitee: '', codeAutres: '',
  // Banques annuelles (jours; vide = non suivie) et banque d'heures.
  droitVacances: 20, droitSansSolde: null, droitMaladie: null, droitForceMajeure: null, droitParentale: null, droitMobile: null,
  forceMajeureDansMaladie: false, soldeDepartHeures: 0,
};

export function plafond(cents, repas, r) {
  return Math.min(cents, [r.maxDejeuner, r.maxDiner, r.maxSouper][repas]);
}

// ———————————————————————————————— Formulaires

export const GENRES = {
  temps: { nom: 'Temps compensatoire', nouveau: 'Nouveau temps compensatoire', titre: 'Temps compensatoire du ' },
  absences: { nom: 'Absences', nouveau: 'Nouvelle absence', titre: 'Absence du ' },
  frais: { nom: 'Réclamations', nouveau: 'Nouvelle réclamation', titre: 'Réclamation du ' },
};

export function registreVide() {
  return { travail: [], absences: [], frais: [], banque: [], formulaires: [] };
}

export function nouveauFormulaire(genre) {
  return { id: uuid(), genre, titre: GENRES[genre].titre + jourLong(aujourdhui()), cree: aujourdhui() };
}

/** Les lignes d'un formulaire. */
export function lignesDe(r, genre, id) {
  if (genre === 'temps') return r.travail.filter(t => t.formulaire === id);
  if (genre === 'absences') return r.absences.filter(a => a.formulaire === id);
  return r.frais.filter(f => f.formulaire === id);
}

export function datesDe(r, genre, id) {
  const l = lignesDe(r, genre, id);
  if (genre === 'temps') return l.map(t => t.jour);
  if (genre === 'absences') return l.flatMap(a => [a.debut, a.fin]);
  return l.map(f => f.jour);
}

/** Les formulaires d'un genre, le plus récent d'abord (dernière date de ses lignes, sinon sa création). */
export function formulairesDe(r, genre) {
  const dates = {};
  for (const f of r.formulaires) if (f.genre === genre) {
    const d = datesDe(r, genre, f.id);
    dates[f.id] = d.length ? d.reduce((a, b) => a > b ? a : b) : f.cree;
  }
  return r.formulaires.filter(f => f.genre === genre)
    .sort((a, b) => (dates[b.id] + b.cree).localeCompare(dates[a.id] + a.cree))
    .map(f => ({ ...f, date: dates[f.id] }));
}

/** Les lignes sans formulaire sont rangées : une semaine (temps), un mois (absences, frais). */
export function ranger(r0) {
  const r = structuredClone(r0);
  r.formulaires ??= []; r.banque ??= [];
  const ids = new Set(r.formulaires.map(f => f.id));
  const parCle = cle => r.formulaires.find(f => f.cle === cle);
  function formulaire(genre, periode) {
    const cle = genre + ':' + periode;
    let f = parCle(cle);
    if (!f) {
      const titre = genre === 'temps' ? 'Semaine du ' + jourLong(periode)
        : (genre === 'absences' ? 'Absences ' : 'Réclamation ') + deMois(periode);
      f = { id: uuid(), genre, titre, cree: aujourdhui(), cle };
      r.formulaires.push(f); ids.add(f.id);
    }
    return f.id;
  }
  const orphelin = x => !x.formulaire || !ids.has(x.formulaire);
  for (const t of r.travail) if (orphelin(t)) t.formulaire = formulaire('temps', dimanche(t.jour) || t.jour);
  for (const a of r.absences) if (orphelin(a)) a.formulaire = formulaire('absences', a.debut.slice(0, 7));
  for (const f of r.frais) if (orphelin(f)) f.formulaire = formulaire('frais', f.jour.slice(0, 7));
  return r;
}

// ———————————————————————————————— Temps compensatoire

export function minutesTravail(t) {
  if (t.debut != null && t.fin != null) return Math.max(0, t.fin - t.debut - (t.pause || 0));
  return t.minutes || 0;
}

/** Heures à taux simple et excédent : les 5 premières heures de chaque semaine (dimanche–samedi). */
export function calculerTemps(rows) {
  const tri = [...rows].sort((a, b) => (a.jour + String(a.debut ?? 0).padStart(4, '0')).localeCompare(b.jour + String(b.debut ?? 0).padStart(4, '0')));
  const sans = tri.some(t => t.sansExcedent);
  const cumuls = {}; let simple = 0, excedent = 0, reel = 0;
  const lignes = tri.map(t => {
    const m = minutesTravail(t);
    if (t.reprise) { simple -= m; reel += m; return { t, minutes: m, simple: -m, excedent: 0 }; }
    const s0 = dimanche(t.jour) || '', c = cumuls[s0] || 0;
    const s = sans ? m : Math.min(m, Math.max(0, HEURES_SIMPLES - c));
    cumuls[s0] = c + m; simple += s; excedent += m - s; reel += m;
    return { t, minutes: m, simple: s, excedent: m - s };
  });
  return { lignes, simple, excedent, reel, banque: simple + excedent * 1.5 };
}

export const heuresDec = m => m === 0 ? '' : nombre(m / 60);

// ———————————————————————————————— Absences

export const TYPES_ABSENCE = ['Vacances', 'Vacances sans solde', 'Maladie', 'Force majeure', 'Responsabilité parentale', 'Congé mobile',
  'Congé de maternité', 'Congé parental', 'Invalidité de courte durée', 'Invalidité de longue durée'];

const sansAccent = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Le type tapé → motif enregistré et précision (comme l'app Mac). */
export function motifDe(type) {
  const t = sansAccent(type);
  if (t.includes('sans solde')) return ['Vacances sans solde', type === 'Vacances sans solde' ? '' : type];
  if (t.includes('vacance')) return ['Vacances', type === 'Vacances' ? '' : type];
  if (t.includes('force majeur')) return ['Force majeure', type === 'Force majeure' ? '' : type];
  if (t.includes('maladie') && !t.includes('invalid')) return ['Banque de maladie', ['Maladie', 'Banque de maladie'].includes(type) ? '' : type];
  if (t.includes('responsabilite')) return ['Responsabilité parentale', type === 'Responsabilité parentale' ? '' : type];
  return ['Autre absence', type];
}

export function libelleAbsence(a) {
  const base = { 'Vacances': 'Vacances', 'Vacances sans solde': 'Vacances sans solde', 'Banque de maladie': 'Maladie', 'Maladie': 'Maladie',
    'Force majeure': 'Force majeure', 'Responsabilité parentale': 'Responsabilité parentale', 'Responsabilité familiale': 'Responsabilité parentale',
    'Autre absence': 'Autre absence' }[a.motif] || a.motif;
  if (a.motif === 'Maladie' && sansAccent(a.detail || '').includes('force majeur')) return a.detail;
  return a.detail || base;
}

/** Total en jours : écrit, partie de journée (minutes ÷ journée normale), sinon jours ouvrables. */
export function joursAbsence(a, minutesJour) {
  if (a.joursDeclares != null) return a.joursDeclares;
  if (a.minutes != null) return a.minutes / Math.max(minutesJour, 1);
  return joursOuvrables(a.debut, a.fin);
}

export function joursTexte(j) {
  return nombre(j, 6) + (j >= 2 ? ' jours' : ' jour');
}

// ———————————————————————————————— Réclamations (frais)

/** Les dépenses d'un formulaire en lignes de la feuille : une ligne par « ligne » (trajet, repas, nuitée, autres). */
export function lignesFrais(frais) {
  const groupes = new Map();
  for (const f of [...frais].sort((a, b) => a.jour.localeCompare(b.jour))) {
    const cle = f.ligne || f.id;
    if (!groupes.has(cle)) groupes.set(cle, []);
    groupes.get(cle).push(f);
  }
  return [...groupes.entries()].map(([cle, g]) => {
    const l = { ligne: cle, date: g[0].jour, nature: g[0].detail || '', depart: '', arrets: [], arrivee: '', km: null, allerRetour: false,
      nuitee: null, dej: null, din: null, sou: null, repas: null, autreDetail: '', autre: null, pieces: [] };
    for (const f of g) {
      if (f.categorie === 'Kilométrage') {
        // Les arrêts intermédiaires sont gardés dans la destination : « Arrêt → Arrivée » (comme l'app Mac).
        const bouts = (f.destination || '').split(' → ').filter(Boolean);
        l.depart = f.origine || ''; l.arrivee = bouts.pop() || ''; l.arrets = bouts; l.km = f.km ?? null; l.allerRetour = !!f.allerRetour;
      } else if (f.categorie === 'Hébergement') l.nuitee = f.cents;
      else if (f.categorie === 'Repas') {
        l.repas = f.cents;
        if ((f.justificatif || '').startsWith('dej=')) {
          for (const p of f.justificatif.split(';')) {
            const [k, v] = p.split('=');
            if (v !== '' && v != null && ['dej', 'din', 'sou'].includes(k)) l[k] = +v;
          }
        }
      } else {
        l.autreDetail = f.categorie === 'Stationnement' ? 'Stationnement' : (f.justificatif || '');
        l.autre = f.cents;
      }
      for (const p of f.pieces || []) if (!l.pieces.includes(p)) l.pieces.push(p);
    }
    return l;
  });
}

/** Repas remboursés d'une ligne : chaque repas au plus son maximum. */
export function repasLigne(l, r) {
  if (l.dej == null && l.din == null && l.sou == null) return l.repas || 0;
  return [l.dej, l.din, l.sou].reduce((s, c, k) => s + (c ? plafond(c, k, r) : 0), 0);
}

export function kmCents(l, r) { return l.km > 0 ? (centsKm(l.km, r.tauxKm) || 0) : 0; }

export function totalLigne(l, r) { return kmCents(l, r) + (l.nuitee || 0) + repasLigne(l, r) + (l.autre || 0); }

export function totauxFrais(lignes, r) {
  const t = { km: 0, cout: 0, nuitee: 0, repas: 0, autres: 0, total: 0 };
  for (const l of lignes) {
    t.km += l.km || 0; t.cout += kmCents(l, r); t.nuitee += l.nuitee || 0; t.repas += repasLigne(l, r); t.autres += l.autre || 0;
  }
  t.total = t.cout + t.nuitee + t.repas + t.autres;
  return t;
}

// Un arrêt intermédiaire est à l'aller (par défaut), au retour ou aux deux : « Nom (retour) »,
// « Nom (aller et retour) » (même écriture que l'app Mac).
const SENS = [[' (aller et retour)', 'deux'], [' (retour)', 'retour']];
export function nomArret(s) { for (const [m] of SENS) if ((s || '').endsWith(m)) return s.slice(0, -m.length); return s || ''; }
export function sensArret(s) { for (const [m, v] of SENS) if ((s || '').endsWith(m)) return v; return 'aller'; }
export function avecSens(nom, sens) { return nom + (sens === 'retour' ? ' (retour)' : sens === 'deux' ? ' (aller et retour)' : ''); }

/** Les arrêts de l'aller et ceux du retour (sans aller-retour : tous sur le chemin). */
export function arretsAllerRetour(l) {
  const a = (l.arrets || []).filter(x => nomArret(x).trim());
  if (!l.allerRetour) return { aller: a.map(nomArret), retour: [] };
  return { aller: a.filter(x => sensArret(x) !== 'retour').map(nomArret), retour: a.filter(x => sensArret(x) !== 'aller').map(nomArret) };
}

/** Le trajet tel que le formulaire l'écrit : avec aller-retour, la boucle complète (départ → … → arrivée → … → départ). */
export const trajetTexte = l => {
  const { aller, retour } = arretsAllerRetour(l);
  if (!l.depart && !l.arrivee) return '';
  if (!l.allerRetour) return [l.depart, ...aller, l.arrivee].filter(Boolean).join(' → ');
  return [l.depart, ...aller, l.arrivee, ...retour, l.depart].filter(Boolean).join(' → ');
};

/** Les lignes de la feuille → les dépenses enregistrées (même format que l'app Mac). */
export function fraisDeLignes(lignes, formulaire, r) {
  const out = [];
  lignes.forEach((l, n) => {
    const base = { jour: l.date, detail: (l.nature || '').trim(), ligne: l.ligne, formulaire, pieces: l.pieces?.length ? l.pieces : undefined };
    if (!base.detail) throw new Error(`Ligne ${n + 1} : inscris la nature de l’activité.`);
    let une = false;
    if (l.km > 0) {
      if (!l.depart) throw new Error(`Ligne ${n + 1} : inscris le départ du déplacement.`);
      out.push({ ...base, id: uuid(), categorie: 'Kilométrage', cents: centsKm(l.km, r.tauxKm), km: l.km, taux: r.tauxKm,
        justificatif: '', origine: l.depart, destination: [...(l.arrets || []), l.arrivee].filter(Boolean).join(' → ') || undefined, allerRetour: l.allerRetour || undefined });
      une = true;
    }
    if (l.nuitee > 0) { out.push({ ...base, id: uuid(), categorie: 'Hébergement', cents: l.nuitee, justificatif: '' }); une = true; }
    const repas = repasLigne(l, r);
    if (repas > 0) {
      const just = (l.dej != null || l.din != null || l.sou != null) ? `dej=${l.dej ?? ''};din=${l.din ?? ''};sou=${l.sou ?? ''}` : '';
      out.push({ ...base, id: uuid(), categorie: 'Repas', cents: repas, justificatif: just }); une = true;
    }
    if (l.autre > 0) {
      const st = (l.autreDetail || '').trim().toLowerCase() === 'stationnement';
      out.push({ ...base, id: uuid(), categorie: st ? 'Stationnement' : 'Autres frais', cents: l.autre, justificatif: st ? '' : (l.autreDetail || '') });
      une = true;
    }
    if (!une) throw new Error(`Ligne ${n + 1} : inscris des kilomètres ou un montant.`);
  });
  for (const f of out) for (const k of Object.keys(f)) if (f[k] === undefined) delete f[k];
  return out;
}

/** La période d'un formulaire, pour son en-tête : un mois, une semaine ou « du … au … ». */
export function periodeTexte(dates, semaine) {
  if (!dates.length) return '';
  const d = dates.reduce((a, b) => a < b ? a : b), f = dates.reduce((a, b) => a > b ? a : b);
  if (semaine && dimanche(d) === dimanche(f)) { const s = dimanche(d); return `Semaine du ${s} au ${addJours(s, 6)}`; }
  if (!semaine && d.slice(0, 7) === f.slice(0, 7)) { const m = moisMaj(d); return m; }
  return d === f ? d : `Du ${d} au ${f}`;
}

function addJours(j, n) { const [y, m, dd] = j.split('-').map(Number); const x = new Date(y, m - 1, dd + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }
function moisMaj(j) { const M = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']; return `${M[+j.slice(5, 7) - 1]} ${j.slice(0, 4)}`; }

// ———————————————————————————————— Compteurs (banques)

export function bornesAnnee(a, debut) {
  const d = `${a}-${String(debut).padStart(2, '0')}-01`;
  const f = new Date(a + 1, debut - 1, 0);
  return [d, `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`];
}

/** Crédit d'une semaine à la banque d'heures : taux simple moins les reprises, plus l'excédent × 1,5. */
function semaines(r) {
  const parSemaine = {};
  for (const t of r.travail) (parSemaine[dimanche(t.jour) || t.jour] ??= []).push(t);
  return Object.entries(parSemaine).map(([dim, rows]) => {
    const c = calculerTemps(rows);
    return { dimanche: dim, credit: c.simple + c.excedent * 1.5, gagne: c.simple + c.excedent * 1.5 + rows.filter(t => t.reprise).reduce((s, t) => s + minutesTravail(t), 0), repris: rows.filter(t => t.reprise).reduce((s, t) => s + minutesTravail(t), 0) };
  });
}

/** Les compteurs d'une année scolaire : banque d'heures (minutes) et banques de jours. */
export function compteurs(r, g, annee) {
  const [d, f] = bornesAnnee(annee, g.debutAnnee), dans = j => d <= j && j <= f, avant = j => j < d;
  const sem = semaines(r);
  const mouv = (filtre) => (r.banque || []).filter(m => filtre(m.jour)).reduce((s, m) => s + (m.genre === 'ajout' ? m.minutes : -m.minutes), 0);
  const report = (g.soldeDepartHeures || 0) + sem.filter(s => avant(s.dimanche)).reduce((s, x) => s + x.credit, 0) + mouv(avant);
  const gagne = sem.filter(s => dans(s.dimanche)).reduce((s, x) => s + x.gagne, 0);
  const repris = sem.filter(s => dans(s.dimanche)).reduce((s, x) => s + x.repris, 0);
  const ajustement = mouv(dans);
  const heures = { report, gagne, repris, ajustement, solde: report + gagne - repris + ajustement };

  const aujourdhuiJ = aujourdhui();
  const prise = a => a.prise ?? (a.fin < aujourdhuiJ);
  const absAnnee = r.absences.filter(a => dans(a.debut));
  const type = a => {
    const l = libelleAbsence(a), m = a.motif;
    if (sansAccent(l).includes('conge mobile')) return 'mobile';
    if (m === 'Vacances sans solde') return 'sansSolde';
    if (m === 'Vacances') return 'vacances';
    if (m === 'Force majeure' || sansAccent(l).includes('force majeur')) return 'forceMajeure';
    if (m === 'Banque de maladie' || m === 'Maladie') return 'maladie';
    if (m === 'Responsabilité parentale' || m === 'Responsabilité familiale') return 'parentale';
    return 'autre';
  };
  const banque = (cle, droit, nom) => {
    const liste = absAnnee.filter(a => type(a) === cle || (cle === 'maladie' && g.forceMajeureDansMaladie && type(a) === 'forceMajeure'));
    const prevus = liste.reduce((s, a) => s + joursAbsence(a, g.journeeMinutes), 0);
    const pris = liste.filter(prise).reduce((s, a) => s + joursAbsence(a, g.journeeMinutes), 0);
    return { cle, nom, droit: droit ?? null, prevus, pris, reste: droit != null ? droit - pris : null, aPlanifier: droit != null ? droit - prevus : null };
  };
  const jours = [
    banque('vacances', g.droitVacances, 'Vacances'),
    banque('sansSolde', g.droitSansSolde, 'Vacances sans solde'),
    banque('maladie', g.droitMaladie, g.forceMajeureDansMaladie ? 'Maladie (et force majeure)' : 'Maladie'),
    ...(g.forceMajeureDansMaladie ? [] : [banque('forceMajeure', g.droitForceMajeure, 'Force majeure')]),
    banque('parentale', g.droitParentale, 'Responsabilité parentale'),
    banque('mobile', g.droitMobile, 'Congés mobiles'),
  ];
  return { bornes: [d, f], heures, jours };
}

/** L'année scolaire d'un jour (sa première année civile). */
export function anneeScolaire(j, debut) {
  const a = +j.slice(0, 4), m = +j.slice(5, 7);
  return m >= debut ? a : a - 1;
}
