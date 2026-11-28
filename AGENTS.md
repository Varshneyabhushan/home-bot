# home-bot

Read README.md for behaviour and docs/DECISIONS.md for why. Layout and layer rules follow
use-case architecture; `tests/architecture.test.ts` enforces them.

- Whether a message runs is decided only in `src/entities/command/decide.ts`.
- What a device can do is built only in `src/entities/command/catalog.ts`.
- `npm test` and `npm run typecheck` must pass. Changes to Jev's questions need a dry run
  (`dist/preview.js`) as well: tests fake the model.
- Never print or copy the secret files.
