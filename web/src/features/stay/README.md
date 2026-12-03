# stay: where we stay

Owns `stay/options` and `stay/hearts`. Draws the Stay module (screen 20/4, its cards as Airbnb cards, design exception 10) and the Add a place sheet (20/5).

- `lib/`: the pure rules. `stay.ts` reads a pasted link (`listingLink`, `isAirbnb`), makes a stay's id from its address (`stayId`), reads the nights and guests an Airbnb link carries (`datesAndGuests`), and says what a card shows: its pictures (`stayPhotos`), its nights (`stayWhen`), its price, as parts for the card and the stay sheet (`priceParts`) and as one line for the map's stay card (`priceLine`), and the typed price it reads (`readPrice`), its room line (`roomLine`), its rating (`ratingParts` for the stay sheet, whose number of reviews is a link; `ratingLine` for the card, the map's stay card and the Add a place sheet), where that link goes (`reviewsPage`), and the words of the Feed's line when a stay is added (`stayLineText`) (design exception 62).
- `api/`: the reads and writes, all through `lib/db.ts`.
- `components/`: the module, a stay's card, the stay sheet that a card, a Feed line or the map's stay card opens (`StaySheet.tsx`), the photo strip both draw (`PhotoStrip.tsx`), the area scenery a card falls back on, and the Add a place sheet. The sheet asks the link reader through `lib/reader.ts`.

May import `components/`, `lib/` and `types/`. Only `app/` imports it.
