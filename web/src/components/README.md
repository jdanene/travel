# components: shared pieces of the page

The pieces every feature draws with: the sheet, the avatar row, the notice, the flyer head (and its title alone, `FlyerTitle`, with the Trip dates stamp under it once the dates are confirmed: `TripDatesStamp`; their cover and words are `flyerWords.ts`, which the page's first paint shares), the mocks' icons (and the few the design exceptions add, drawn in their style) "Share" (`ShareButton`: the share sheet, or "Copied"), the Instagram and TikTok player (`VideoPlayer`, used by the Feed's messages and by a place on the map), the place search (PlaceSearch: find a place by name for the map, then a new venue), a row that folds open under itself (`CityFold`: an Events city, a Stay bucket), and the confetti (confetti.ts: `burst` from a point, for a saved "I'm in" and the Trip dates stamp). Each one draws; none reads or writes the database.

- Belongs here: a piece two or more features use.
- Does not belong here: a piece one feature uses. Keep it in that feature.
- May import: `lib/`, `types/`. May be imported by `features/` and `app/`.
