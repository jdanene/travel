# web: the trip app

A Vite, React and TypeScript single page. It builds into `public/app/`, and Firebase Hosting serves it at `/trip/<tripId>` through a rewrite in `firebase.json`.

- `npm run dev`: run the app on your machine.
- `npm run build`: build into `../public/app` (that folder only; the hype pages are untouched). Three entries: the app; `src/prewarm.ts`, the old splash's read of the trip, which nothing runs now; and `src/app/prewarmEmoji.ts`, which a splash on its own (`/hype/1/?t=<id>`) runs to ready the Feed's emoji panel (its pictures, 7TV's emotes, its search index). The build also writes `/app/preload.json`, the list of every script, stylesheet and font such a splash loads while it plays, and puts `src/app/splashScreen.ts` and `src/app/firstPaint.ts` into `index.html` as one inline script: the splash plays over the trip page while the app draws it underneath, and the trip's top is drawn from the copy the device kept before the app's code runs (design exceptions 63 and 64).
- `npm test`: run the header examples with Vitest.

Read `docs/trip-app/plan.md`, section 3, before adding a file. `src/README.md` files say what belongs where.

Settings, read at build time from `.env.production.local` (git-ignored; never commit it):

- `VITE_KLIPY_KEY`: the KLIPY key for the Feed's GIFs and stickers (partner.klipy.com, API Keys). Without it the emoji panel shows only Emoji.
- `VITE_EMULATOR_DB_PORT`, `VITE_EMULATOR_AUTH_PORT`: only for a second local run while another checkout's emulators hold 9000 and 9099. `RULES_DB_PORT` does the same for the rules tests.
