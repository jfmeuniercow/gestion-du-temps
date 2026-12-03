# Gestion du temps (web)

Temps compensatoire, absences et réclamations de frais : on inscrit ses lignes, l’application calcule et produit le formulaire PDF à signer et à envoyer.

**Ouvrir l’application :** https://jfmeuniercow.github.io/gestion-du-temps/

**App Mac** (macOS 14+, signée et notarisée) : [télécharger](https://github.com/jfmeuniercow/gestion-du-temps/releases/latest/download/Gestion-du-temps-Mac.zip) — décompressez, glissez dans Applications.

## Vos données restent sur votre ordinateur

- Dans **Chrome** ou **Edge** : choisissez un dossier de votre ordinateur. L’application y enregistre automatiquement `gestion-du-temps.json` et le dossier `Pièces justificatives`. Au retour, elle rouvre ce dossier d’un clic.
- Dans tous les navigateurs, une copie est aussi gardée dans le navigateur de cet ordinateur.
- Dans **Safari** ou **Firefox** (pas d’accès aux dossiers) : utilisez **Données et sauvegarde › Exporter une sauvegarde** régulièrement.
- Rien n’est envoyé sur Internet, sauf les deux adresses d’un trajet quand vous demandez de calculer le kilométrage (services ouverts d’OpenStreetMap : Nominatim et OSRM).

## Fonctions

- Formulaires libres : « Nouveau temps compensatoire », « Nouvelle absence », « Nouvelle réclamation », lignes ajoutées une à une, historique par année scolaire.
- Temps compensatoire : 5 premières heures par semaine (dimanche–samedi) à taux simple, excédent à taux et demi, reprises de temps.
- Absences : journées complètes (jours ouvrables) ou parties de journée (plusieurs plages d’heures possibles), total en jours à 6 décimales.
- Réclamations : kilométrage (calcul du trajet et carte jointe en preuve, aller-retour), repas plafonnés au barème, nuitée, autres frais, factures jointes.
- PDF standardisé au logo de l’organisme, avec codes budgétaires, notes, signature et case « Pour usage interne ».
- Sauvegarde compatible avec l’app Mac « Gestion du temps ».

## Réglages

Chaque personne inscrit ses informations dans **Réglages** : nom, matricule, fonction, adresses, organisme et logo, supérieur, barème des frais, codes budgétaires, signature.

## Technique

Site statique (HTML, CSS, JavaScript), sans serveur. PDF produits avec [pdf-lib](https://github.com/Hopding/pdf-lib) (licence MIT) et affichés avec [PDF.js](https://github.com/mozilla/pdf.js) (licence Apache 2.0), dans `vendor/`. Cartes © contributeurs d’OpenStreetMap.
