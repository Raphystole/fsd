# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.



docker compose -f compose.dev.yaml up --build
docker compose -f compose.dev.yaml down -v

## Stocks d’huiles

La rubrique **Stocks** regroupe le magasin maintenance, le KARDEX, les huiles/graisses
et les matières premières stockées dehors. Le suivi des huiles est disponible ;
les autres emplacements et les graisses sont prévus pour une prochaine étape.

- Ajouter une huile avec sa référence, sa viscosité, son emplacement, son stock initial
  et son seuil minimum (quantités en litres, précision de 0,001 L).
- Enregistrer une entrée ou une sortie avec son motif. Une sortie supérieure au stock est refusée.
- Utiliser **Inventaire** pour remplacer la quantité par un comptage réel, y compris zéro.
- Consulter les alertes (stock inférieur ou égal au minimum) et le journal des mouvements.
- Renseigner la capacité du contenant (100 à 1 000 L) pour afficher un fût ou une cuve
  avec son niveau de remplissage et son seuil minimum. Les stocks existants conservent
  leurs quantités ; leur capacité reste à renseigner dans **Modifier**. Les entrées,
  inventaires et changements de capacité ne peuvent pas placer le stock au-dessus
  de la capacité définie.

Les données sont conservées dans PostgreSQL, dans le volume Docker `data`.
L’ordre visuel des bidons est enregistré dans `stock_oils.display_order` et partagé
entre les utilisateurs. Pendant le glisser-déposer, les autres bidons se décalent
avec une courte animation pour prévisualiser l’emplacement. L’ordre est enregistré
au lâcher ; un déplacement annulé rétablit la disposition initiale.
Au clavier, Alt + flèche gauche ou droite déplace un bidon d’une place.
Cette action nécessite le droit d’édition des huiles. Les nouveaux
bidons sont ajoutés à la fin.
**Supprimer le bidon**, dans sa fiche, demande une confirmation et le retire du
stock actif. Sa date de suppression est enregistrée dans `stock_oils.deleted_at` ;
ses mouvements restent consultables avec le nom de l’huile dans l’historique.
`docker compose -f compose.dev.yaml down` conserve ce volume ; l’option `-v` le supprime.

Développement : `docker compose -f compose.dev.yaml up -d --build` puis ouvrir
http://localhost:5173. Vite transmet `/api` au service `api` ; hors Docker,
la cible par défaut est `http://127.0.0.1:8000` (variable `API_PROXY_TARGET`).
Redémarrer Vite après une modification de sa configuration.

Version compilée : `docker compose up -d --build`, accessible sur http://localhost:9191.
Les deux configurations utilisent le même volume de données ; ne pas les lancer
simultanément pour gérer les mêmes services `api` et `db`.

Tests serveur : installer `backend/requirements-dev.txt`, puis exécuter
`python -m pytest backend/tests --import-mode=prepend` depuis un environnement
où `backend` est dans `PYTHONPATH`, ou `python -m pytest tests` depuis `backend`.
Les tests utilisent une base SQLite temporaire distincte du stock réel.

## Parc équipements

La rubrique **Équipements** s’ouvre sur une grille pleine largeur de cinq tuiles
par ligne sur grand écran et propose aussi une vue de l’usine en plan.
Chaque tuile reprend la géométrie du dessin de sa fiche et ouvre celle-ci directement.
Le catalogue initial comprend DISA, la décocheuse Kuttner, la grenailleuse, SK60,
les fours de fusion, le four de maintien, le malaxeur et le tapis 1SB105 existant.
Le SK60 est implanté à droite de la sablerie. Le plan est schématique ; les actions
**Modifier l’équipement** et **Déplacer sur le plan**, dans les fiches, ouvrent
respectivement le formulaire et le plan de placement.

**Ajouter un équipement** crée une nouvelle fiche. Le dessin des fours de fusion
regroupe deux fours à induction cylindriques en vue isométrique, leurs couvercles
d’aspiration et les vérins de basculement fixés aux fours. Le VIP et
le transformateur 20 kV sont représentés à leur droite, avec leur propre fiche.
Dix pancartes ouvrent
les fiches de maintenance correspondantes ; le four 1 est à droite et le four 2
à gauche. Chaque châssis (socle, colonnes et axes) possède sa fiche, distincte de
la bobine. Ces pancartes partagent leur présentation avec le tapis, qui conserve ses fiches
et son dessin existants. Les autres dessins servent de premiers repères du parc.

Les types, zones et positions sont conservés dans PostgreSQL dans la table
`maintenance_equipment_layouts`, liée à `maintenance_equipments`. L’ouverture du
catalogue appelle `POST /api/equipments/catalog/initialize` : cette initialisation
ajoute les installations manquantes et conserve les fiches et positions existantes.
La nouvelle table est créée au démarrage de l’API par le mécanisme actuel du projet.

Tests du catalogue, depuis `backend` : `python -m pytest tests/test_equipment.py -q`.

## Arborescence et interventions

La vue **Arborescence** des équipements permet d’ajouter des composants, les
renommer et choisir leur parent. Elle utilise les identifiants existants dans
`maintenance_equipment_components` : les fiches de maintenance et les dessins
restent liés aux mêmes éléments. Les composants connus du tapis et des fours
sont ajoutés lorsqu’ils manquent, sans remplacer les observations ni les niveaux
de vie enregistrés. Les deux fours de fusion regroupent leurs composants sous
**Four 1** et **Four 2**. Les composants non représentés sur le dessin restent
accessibles dans l’arborescence et dans les ordres de travail.

La rubrique **Interventions** permet de créer et modifier manuellement des
ordres de travail, référencés `OT-000001`, avec :

- un titre et une description ;
- une machine entière, un composant de son arborescence, ou aucune cible pour
  une intervention générale ;
- une ou plusieurs personnes de l’équipe maintenance, ou aucune affectation ;
- une catégorie : correctif, préventif, amélioration, contrôle réglementaire ou autre ;
- une priorité entière saisie manuellement. Les anciens libellés sont affichés
  comme 1 (urgente), 2 (haute), 3 (normale) ou 4 (basse) ;
- un état : à faire, planifié, en cours, en attente, terminé ou annulé ;
- une date de création, initialisée au jour de création en France et modifiable.

L’horodatage d’enregistrement et celui de dernière modification sont conservés séparément.
Un OT peut être annulé plutôt que supprimé. Une modification concurrente est
signalée avant d’écraser le travail d’une autre personne. La liste propose une
recherche, des filtres et une pagination serveur par lots de 20 OT.

Dans **Planning équipes → Gérer les équipes**, les utilisateurs avec le droit
d’édition du planning peuvent ajouter, modifier ou désactiver des personnes.
Chaque fiche contient le poste, le nom d’équipe en texte libre, le rythme
(3 × 8 ou journée), ainsi que les jours de travail et leurs horaires habituels.
Un poste peut se terminer le lendemain. Le planning affiche une semaine type
d’après ces fiches.

Le répertoire est partagé avec les affectations des OT et distinct des comptes
de connexion. Une personne désactivée reste visible sur ses anciennes
affectations. Elle disparaît du planning et des choix pour les nouveaux OT.

Les données sont conservées dans PostgreSQL dans `work_orders`,
`maintenance_team_members`, `maintenance_team_member_profiles` et
`work_order_assignees`. Ces tables sont créées au démarrage de l’API.
Les routes `/api/work-orders` utilisent le droit **Interventions**,
et les routes `/api/planning/team` celui de **Planning équipes**.
Les accès en lecture ou édition sont configurables dans **Utilisateurs**.
La consultation des choix d’équipement depuis cette rubrique ne donne pas
accès aux autres fiches de maintenance. Les droits des comptes existants
restent inchangés.

Tests des ordres de travail : `python -m pytest tests/test_api.py tests/test_work_orders.py -q`
depuis `backend`, sur une base temporaire distincte des données réelles.

## Utilisateurs et droits d’accès

La page de connexion utilise l’adresse e-mail et un mot de passe. Les comptes,
les droits et les sessions sont conservés dans PostgreSQL, dans les tables
`users` et `user_sessions`, créées au démarrage de l’API.
Les mots de passe sont hachés avec scrypt ; le navigateur conserve uniquement
un cookie de session HttpOnly, valable 12 heures. Les modifications de données
nécessitent aussi un jeton CSRF.

Deux comptes sont créés au premier démarrage, sans écraser les comptes existants :

| Identifiant | Nom affiché | Fonction | Accès initial |
| --- | --- | --- | --- |
| f.tourtet@fsd-fonderies.fr | Flavien Tourtet | Responsable Maintenance | Administrateur, tous les droits |
| maintenance@fsd-fonderies.fr | Maintenance | Service Maintenance | Lecture et édition des quatre rubriques de stocks uniquement |

Les mots de passe temporaires sont générés dans le fichier privé
`backend/app/.local/initial-users.txt` avec la configuration de développement.
Ce dossier est exclu de Git et de l’image Docker. Dans un conteneur sans montage
du code source, le fichier se trouve dans `/app/app/.local/initial-users.txt` ;
le récupérer avant de recréer le conteneur. Le changement de mot de passe est
obligatoire à la première connexion. Les mots de passe initiaux ne sont jamais
réappliqués au redémarrage.

La rubrique **Utilisateurs**, réservée aux administrateurs, permet de créer ou
désactiver un compte, modifier son identité et attribuer un accès **Aucun**,
**Lecture** ou **Édition** à chaque rubrique. Les quatre zones de stocks disposent
de droits distincts. Les boutons des rubriques non autorisées restent visibles
avec un cadenas ; les mêmes restrictions sont vérifiées par l’API.

Un administrateur peut réinitialiser le mot de passe d’un autre compte : le
nouveau mot de passe provisoire est affiché une fois dans l’interface et doit
être changé à la prochaine connexion. Le mot de passe de son propre compte
se change depuis **Mon compte**, accessible en cliquant sur son nom en bas à
gauche. Les changements de droits, désactivations et réinitialisations révoquent
les sessions concernées. Le dernier administrateur actif reste protégé.

Configuration facultative de l’API : `AUTH_COOKIE_SECURE=true` pour imposer le
cookie HTTPS, `AUTH_ALLOWED_ORIGINS` pour ajouter des origines autorisées (séparées
par des virgules), et `AUTH_BOOTSTRAP_FILE` pour choisir le fichier privé des
identifiants initiaux. Le téléchargement du classeur de planning est proposé par
`GET /api/planning/workbook`, soumis au droit de lecture du planning ;
`PLANNING_WORKBOOK_URL` permet de configurer sa source. La page Planning affiche
les horaires habituels des personnes du répertoire de maintenance.

Tests des accès et des comptes : `python -m pytest tests/test_auth.py -q`
depuis `backend`. Ils utilisent une base temporaire et ne changent pas les
mots de passe des comptes réels.
