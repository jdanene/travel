# app: the shell

The routes (`lib/route.ts`), the page frame, the home page of design 12, the shared pages (events, one event, one poll) and their join bar (`SharedPage.tsx`, `JoinNudge.tsx`; exceptions 33 and 49), the way back to a poll after joining from it (`lib/afterJoin.ts`), the modules rule with its state lines and the "All set" line, `prewarmEmoji.ts`, the splash's entry that readies the Feed's emoji panel (the build's third entry; the warm-up itself is the activity feature's `lib/warm.ts`), `splashScreen.ts`, the splash that plays over the trip page while the app draws it underneath and lifts at "OPEN THE TRIP" (exception 64), and `firstPaint.ts`, the trip's top drawn from the copy this device kept before the app runs; the build puts both into index.html as one inline script (exceptions 63 and 64), and `GuideSheet.tsx`, the first-visit guide that names what a friend can do in each module, once per member (exception 74). These join several features, so they live here and nowhere else.

- Belongs here: anything that reads two or more features, and the design tokens (`tokens.css`).
- Does not belong here: a rule of one feature. Put it in that feature's `lib/`.
- May import: `features/`, `components/`, `lib/`, `types/`. Nothing imports `app/`.
