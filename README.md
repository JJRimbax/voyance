# Voyance — Le laboratoire Karté

Un jeu de prédiction de formes qui confronte l’intuition à un modèle de hasard.

## Jouer

Ouvrir **`index.html`** dans un navigateur moderne. Ce fichier autonome contient le site complet et fonctionne sans installation ni serveur. Le code est entièrement exécuté dans le navigateur.

Pour le développement avec les fichiers séparés, utiliser Node.js 20 ou plus récent et Python 3 :

```sh
npm run dev
```

Puis ouvrir `http://127.0.0.1:4173`.

## Fonctionnement

- Choisir de **3 à 10 formes** et de **1 à 10 000 essais**, avec des préréglages à 25, 50, 100 et 250 essais.
- Sélectionner une forme, puis confirmer sa prédiction. Le tirage n’est effectué qu’après cette confirmation.
- Les tirages sont indépendants et équiprobables ; une forme peut sortir plusieurs fois de suite.
- Les paramètres restent fixes jusqu’à la fin de la série. Une série arrêtée reste consultable mais n’a pas de conclusion statistique.
- Le bilan présente le taux de réussite, la référence du hasard, un test binomial exact unilatéral, un intervalle de Wilson à 95 % et la courbe de réussite cumulée.
- Les 20 dernières expériences sont conservées dans le navigateur ; tous les essais peuvent être exportés en CSV. Aucun compte, serveur de données ou suivi publicitaire.
- Navigation au clavier, adaptation au mobile et respect de la réduction des animations.

## Interpréter le résultat

Avec `m` formes, la probabilité d’une bonne réponse est `1/m`. Pour `n` essais indépendants, sous l’hypothèse du hasard, le nombre de bonnes réponses suit une loi binomiale `B(n, 1/m)`.

La valeur p est `P(X ≥ score observé)`. Le seuil de 5 % est fixé à l’avance et interprété uniquement une fois les essais annoncés terminés. La valeur p n’est pas la probabilité de posséder un don ni la probabilité que l’hypothèse du hasard soit fausse. Une réussite inhabituelle appelle une réplication indépendante sous contrôle ; elle ne démontre pas la voyance.

Recommencer jusqu’à obtenir un bon score ou choisir de s’arrêter à un moment favorable invalide cette lecture simple du seuil. La courbe est descriptive, sans tests successifs. Le générateur utilise `crypto.getRandomValues` avec échantillonnage par rejet pour éviter le biais de modulo. Les calculs de queue binomiale sont accumulés en espace logarithmique pour les grandes séries.

Cette application locale n’est pas un protocole expérimental contrôlé : un utilisateur peut modifier son code ou ses données. Les scores ne sont pas certifiés.

## Vérification

```sh
npm test
npm run check
npm run build
```

Le projet n’a aucune dépendance npm. Les tests couvrent les configurations, le moment du tirage, les séries interrompues, l’absence de biais de modulo, les valeurs binomiales exactes et les grandes séries, les intervalles et les exports.

## Structure

```text
index.html                  Version autonome générée, à ouvrir directement
dist/index.html             Interface pour l’hébergement statique
dist/style.css              Identité visuelle et adaptation mobile
dist/app.js                 Interface, séries, historique et exports
dist/experiment.js          Moteur de jeu, tirage et statistiques
scripts/build-standalone.mjs Génération du fichier autonome
tests/experiment.test.mjs   Tests du moteur et des statistiques
```

Après une modification dans `dist/`, exécuter `npm run build` pour mettre à jour le fichier autonome.

## Hébergement

Le site est purement statique. Servir le répertoire `dist/` sur un hébergeur statique, ou le fichier `index.html` autonome à la racine.

### Vercel

Importer le dépôt `JJRimbax/voyance` dans Vercel. Le fichier `vercel.json` fixe le framework à **Other**, la commande de construction à `npm run build` et le dossier publié à **dist**. Aucun secret ni variable d’environnement n’est nécessaire. Une fois le dépôt relié, les changements de `main` pourront être déployés automatiquement.

Avec Vercel CLI et un compte déjà connecté :

```sh
vercel --prod --yes
```

### GitHub Pages

Pour GitHub Pages : dans les paramètres du dépôt, ouvrir **Pages**, sélectionner **Deploy from a branch**, puis la branche **main** et le dossier **/ (root)**. L’adresse prévue est `https://jjrimbax.github.io/voyance/`. Cette adresse ne fonctionne qu’une fois GitHub Pages activé et le déploiement terminé.

Le dossier `.openai/` contient la configuration d’une publication Sites privée préparée séparément ; l’existence de ce fichier ne signifie pas que le site est en ligne.
