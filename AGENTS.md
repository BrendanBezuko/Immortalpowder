# Agent instructions

## Shipping (standing authorization from the owner)
- Keep updating the game and **push to `origin/main` after each working change**, without asking first. The owner only cares that CI/CD (tests, build, GitHub Pages deploy) stays green.
- Before each push: `npm test` and `npm run build` must pass.
- After each push: run `gh run watch` and fix any failing run.
- This authorization covers pushes to this repo's `main` only. Still ask before: force-pushing, deleting branches or data, changing repo settings or secrets, downloading files or assets, or installing software.

## Project conventions
- Vanilla JS + Three.js + Vite. Pure logic (terrain, snow, features, physics, scoring) has no three.js imports so it is unit-tested in `tests/game.test.js`.
- All art is original or CC0/permissive; note sources in `docs/references.md`. Never copy other games' art, text or characters.
- Record user stories in `stories.md`.
- Never read `.env` files or secrets. Dev server stays on localhost only.
