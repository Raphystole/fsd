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
