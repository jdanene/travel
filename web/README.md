# web: the trip app

A Vite, React and TypeScript single page. It builds into `public/app/`, and Firebase Hosting serves it at `/trip/<tripId>` through a rewrite in `firebase.json`.

- `npm run dev`: run the app on your machine.
- `npm run build`: build into `../public/app` (that folder only; the hype pages are untouched). Three entries: the app; `src/prewarm.ts`, which the splash runs to read the trip ahead of the tap; and `src/app/prewarmEmoji.ts`, which the splash runs to ready the Feed's emoji panel (its pictures, 7TV's emotes, its search index). The build also writes `/app/preload.json`, the list of every script, stylesheet and font the splash loads while it plays, with both splash entries, and puts `src/app/firstPaint.ts` into `index.html` as one inline script, so the tap on the splash shows the trip's top before the app's code runs (design exception 63).
- `npm test`: run the header examples with Vitest.

Read `docs/trip-app/plan.md`, section 3, before adding a file. `src/README.md` files say what belongs where.

Settings, read at build time from `.env.production.local` (git-ignored; never commit it):

- `VITE_KLIPY_KEY`: the KLIPY key for the Feed's GIFs and stickers (partner.klipy.com, API Keys). Without it the emoji panel shows only Emoji.
- `VITE_EMULATOR_DB_PORT`, `VITE_EMULATOR_AUTH_PORT`: only for a second local run while another checkout's emulators hold 9000 and 9099. `RULES_DB_PORT` does the same for the rules tests.
