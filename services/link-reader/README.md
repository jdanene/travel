# Link reader

A small AWS Lambda that reads a pasted link for the trip app (plan D8), and checks the clubs' own sites for events. A browser cannot read another site's page, so the app asks this function instead. It holds no secret, stores nothing and never retries; the app retries a read (plan 5.4).

## The call

`GET <function URL>?url=<address>` always answers status 200 with JSON when the read ran:

| Link | Answer |
|---|---|
| Airbnb or Booking.com listing | `{ ok: true, name, photoUrl?, area?, sleeps? }` |
| Instagram or TikTok post | `{ ok: true, title, photoUrl? }` |
| Anything it cannot read | `{ ok: false, reason }` |

`reason` is one of:

- `not_allowed`: the address is not `https`, its host is not an allowed site, a redirect leaves the site or goes past three, or the call comes from another site. Nothing is fetched for the first and the last.
- `unreadable`: the page has no title, is a challenge page or a login wall, answers with an error status, or the connection breaks.
- `timeout`: no answer within 6 seconds.
- `too_large`: the first 512 KB holds nothing to show. The reader never reads past 512 KB.

`photoUrl` is always an absolute `https` address. The caller needs nothing else.

## Where a short link points

`GET <function URL>?resolve=<address>` answers `{ ok: true, url }` for an Instagram or TikTok short or share link (`vm.tiktok.com/…`, `vt.tiktok.com/…`, `tiktok.com/t/…`, `instagram.com/share/…`): `url` is where the link sends a phone's browser, on the same site. The Feed's video players need the post's id, which a short link does not hold. It makes one request as an iPhone's Safari (Instagram sends a desktop browser an error page instead of the redirect), reads no page, and waits 6 seconds at most. Otherwise `{ ok: false, reason }`: `not_allowed` (not an Instagram or TikTok address, or a target on another site), `unreadable` (no redirect: a removed post or an error page) or `timeout`. A dead TikTok short link redirects to TikTok's home page; the app then finds no video in `url` and draws a plain link.

`GET <function URL>?card=<address>` answers `{ ok: true, name, kind, verified?, also?, avatarUrl?, alsoAvatarUrl?, caption? }` for an Instagram post or reel: the account that posted, whether Instagram marks it verified, the first account it posted with and that account's picture, whether the post is a `video`, an `album` or an `image`, the account's picture and the caption's first 200 characters. The Feed draws them around the post, as Instagram's own chat does. It opens one page, the post's embed page (`/p/<code>/embed/captioned/`), which Instagram serves without a login; it asks as an iPhone's Safari, because a desktop browser gets a page with no account or caption in it. Otherwise `{ ok: false, reason }`: `not_allowed` (not a post's address; nothing is fetched), `unreadable` (a private or removed post), `timeout` or `too_large`. The app then shows the post without its account and caption.

Checked by hand on 25 Nov 2026: `vt.tiktok.com/ZS9bVfWa6`, `vm.tiktok.com/ZMkyTWLpV` and `tiktok.com/t/ZTktCHRDY` answered `tiktok.com/@/video/<id>?…` (the user name is empty); `instagram.com/share/reel/BBumGiQdP6` and `instagram.com/share/_jW_V1hwM` answered `instagram.com/reel/<code>/?igsh=…`.

## The events check

**What it is for.** It tells the group who is playing at the clubs the trip targets, as soon as it is announced, wherever it is announced, so nobody has to look. (Owner, 1 Dec 2026: "Don't add useless rules capture my intent of what the check is for"; before it, "our app hasnt found any more events" and "find who played in that city during this time last year to figure out the clubs we should target".)

- **Every target is covered.** A club's own site is only one place. When it lists no nights, read the page that does: its ticket seller, its promoter, the hotel or venue group that runs it, or a listings page for that club.
- **A missed show is worse than an extra one.** Do not leave a place out because of the style of its music, or because some of its nights may not fit. A friend can remove what does not fit.
- **It skips only what nobody would call a show at a club** (a market, a football game, a night with no act yet) **and what the trip already lists.**
- **A Big night is decided by who plays, never by the venue, the source or how many dates there are** (`design/app/README.md`, exception 54).
- **It adds no other rule.** Before adding a rule, say which of these lines it serves; if it serves none, leave it out.
- **A place stays uncovered only when every page that announces its nights is behind a login, a block or a robots.txt rule that covers the check.** The check never gets round those. Say in the table which pages were tried.

`GET <function URL>?check=events` answers `{ ok: true, checkedAt, events, failed }`:

- `events`: at most 100, by date, each `{ destination, venue, area, date, artist, link, image?, startTime?, endTime? }`, dated 25 Jan to 31 Mar 2027. `link` is the https page the event came from. `image`, when the club gives one, is the night's picture: an absolute https address of at most 500 characters, never fetched by the check. It comes from the Event data's `image` (an address, a list, or an ImageObject's `url`), else, on a one-night page the check already opens (Savaya), that page's `og:image`; from Potato Head's feed (`Image`, else `Thumbnail`); from CÉ LA VI's featured picture; from Café del Mar Bali's card picture (the `<img>` whose alt text is the event's name). Savaya, Illuzion Phuket, Zouk, Potato Head, CÉ LA VI, Café del Mar Bali and Superordinary give one; CLUB SEEN's Event data has no image; Café del Mar Phuket, Klymax, Desa Kitsuné, the Full Moon Party and Marquee (its feed is asked only for the title, date and link, and a picture would need a second request per night) give none. The app saves it as the show's `photoUrl`.
- `startTime` and `endTime`, when the club gives a real time: `"HH:MM"` on the 24-hour clock, read from the venue's own clock as the club wrote it and never converted (`"2027-02-07T22:00:00+07:00"` gives `"22:00"`; a time marked `Z` or `+00:00` gives none). An end on the next morning is normal (`"21:00"` to `"04:00"`); an end more than a day after the start (a festival) is dropped, and so is an end without a start. A club's placeholder gives no time: a start at exactly 00:00 with no end, 00:00 to 23:59 (CLUB SEEN's house nights), or an end equal to its start. They come from the Event data's `startDate` and `endDate` (Illuzion Phuket, CLUB SEEN's O BEACH IBIZA, and any club whose Event data carries a time), Potato Head's feed (`startTime`, `endTime`), Café del Mar Phuket's card (start only), Marquee's feed (`event_start_date`, start only), and Savaya's one-night page, whose Event data has the day alone but whose text says "Doors Open at" and the time (`readDoorsOpen`, start only; the footer's opening hours are the venue's and are never read). Zouk's Event data carries a date only, and Superordinary's says noon UTC for every night (the real time is only in the page's text); the other list readers give none. The app saves them on the show when they are `"HH:MM"` (`newShows` in `web/src/app/lib/eventCheck.ts`, through `showTimes` in `web/src/features/parties/lib/detail.ts`).
- `failed`: `[{ venue, reason }]`, one per club that failed, with the reasons above. The other clubs still run.

It reads a club's schema.org Event data (JSON-LD) where the club publishes it. Where a club lists its nights only as page text, or in a JSON feed its page loads, a reader for that one layout (`event-lists.mjs`) reads them; it breaks when the club redesigns, and the check then reports the club as `unreadable`. No AI model, no key, no browser. A night named "Special guest" or "TBA", a name the club gives three or more nights in the season (a house night, a sunset session), or a night named after the club alone or with a weekday ("Mustache Bangkok", "Zumana Monday"), is left out. A venue that also holds markets, sport or conferences is read only through its own label for music (`only`): on Superordinary, the items labelled "Live Music". The label keeps out what is not music; it does not choose a style of music. When no item has the label, the check adds nothing and reports the venue as `unreadable`. Acts keep the club's own spelling, capitals included. It opens only the clubs' own hosts (`event-sources.mjs`), six pages at a time, 6 seconds and 512 KB each, with the same redirect rule as a read; it opens no new page after 10 seconds. A second call within 10 minutes gets the first call's answer, so the public URL cannot make the function hammer a club.

### The clubs (each club's own site, fetched from a Mac on 23 Nov 2026: what the page held that day)

| Club | Source address | Events? |
|---|---|---|
| Savaya | https://www.savaya.com/event-calendar | Yes. The calendar has no event data, but it links to one page per night, and each night's page carries a schema.org Event (name and date). A page holds 100 nights, so the check also reads the calendar's next pages (`nextPage`): on 1 Dec 2026 the nights from 12 Mar, among them FISHER on 13 Mar, were on the second. All 66 nights of the season are read. |
| Atlas Beach Club | https://atlasbeachfest.com/event | No. The plain page holds no nights; in a browser it shows 4 (17 to 31 Dec 2026), which the page fetches with a Livewire POST that needs the page's session cookie and form token. There is no feed to GET. |
| Atlas Super Club | https://atlasbeachfest.com/super-club/event | No, as Atlas Beach Club (in a browser, 6 nights from 24 to 29 Nov 2026 on the same page). |
| Klymax | https://klymax.co/ | Yes, from its "What's On" cards, redesigned by 1 Dec 2026: 3 nights (4 to 13 Dec 2026), each with its start; its sound baths are left out. It shows about two weeks. |
| Potato Head | https://seminyak.potatohead.co/api/cached/experiences?type=Event&categories=music (the feed its "What's on" page loads) | Yes, from the feed: 2 music nights (11 and 31 Dec 2026). The feed covers today to six months ahead. Without `categories=music` it is 3.8 MB of dinners, past the 512 KB limit. |
| Desa Kitsuné | https://desakitsune.com/events | Yes, as text: 3 nights (26 Nov to 31 Dec 2026), written with no year; the year is the one in which the day falls on the given weekday. |
| Zumana Bali | https://zumanabali.com/api/events?year=2027&month=1&page=1&load=50, and months 2 and 3 (the feed behind its events page's month tabs) | Yes, from the feed, one answer a month (`also`): read 1 Dec 2026, its weekly nights in late January, HUGEL on 3 Feb, and nothing yet in March. The page itself holds only the next 20 nights. |
| Café del Mar Bali | https://www.cafedelmarbali.co.id/whats-on | Yes, as text: 1 coming night (31 Dec 2026) and 17 past ones back to 1 May 2023. |
| Single Fin | https://www.singlefinbali.com/event/ | No. The page is prose about the August 2024 surf contest; no list of nights. |
| Full Moon Party (Haad Rin Beach) | https://fullmoonparty-thailand.com/schedules/ | Yes, as text: a table of 16 rows (24 Nov 2026 to 31 Dec 2027), among them 22 Feb and 22 Mar 2027, already seeded. |
| Half Moon Festival | https://www.halfmoonfestival.com/ | No. No dates in the page text and no event data; tickets are sold on another site. |
| Jungle Experience | none found | No site of its own (jungleexperience.com did not answer). |
| Waterfall Party | none found | No site of its own (waterfallparty.com answers 404). |
| Hidden Paradise | none found | No site of its own. |
| Lost Jungle | none found | No site of its own. |
| Illuzion Phuket | https://www.illuzionphuket.com/events/list/ | Yes. The list of coming nights carries one schema.org Event per night (7 today, to 21 Dec 2026). |
| Café del Mar Phuket | https://phuket.cafedelmar.com/events | Yes, as text: 29 nights (25 Nov 2026 to 31 May 2027), each linked to its own page. None falls in February or March yet. |
| Maya Beach Club | none found | No site of its own: mayabeachclubphuket.com sends to Instagram, and mayaphuket.com is a hotel. |
| XANA Beach Club | none found | No site of its own: xanabeachclub.com sends to another business, which answers 521. |
| Yona Beach Club | https://www.yonabeach.com/ | No. It blocks the request (403). |
| Armania Phuket | none found | No site found. |
| Baba Beach Club | https://www.babanatai.com/ | No. It answers with a login page. |
| Marquee | https://taogroup.com/wp-json/wp/v2/events (the WordPress feed its events page loads, venue 824, from 1 Feb 2027) | Yes, from the feed: from today it holds 11 nights (27 Nov to 31 Dec 2026); from 1 Feb 2027, none yet. |
| Zouk | https://zoukgroup.com/singapore/events/ (zoukclub.com sends here) | Yes, but only the next ten or so nights (10 today, to 2 Dec 2026), so a February or March act appears about a week before it plays. |
| CÉ LA VI | https://sg.celavi.com/ | Yes, as text: the home page's highlights hold 6 events (25 Nov to 31 Dec 2026), 3 of them in the Club Lounge, which are the ones read; the rest are dinners and a bar takeover. |
| CLUB SEEN (Koh Samui) | https://www.seenbeachclubsamui.com/events/ (fetched 25 Nov 2026) | Yes. The list carries one schema.org Event per coming night: 30 today, 24 Nov 2026 to 14 Feb 2027. Names carry a subtitle after a bar ("MAHMUT ORHAN \| SEASON OPENING 2026"); the check keeps the act before it. In 25 Jan to 31 Mar 2027 it holds only O BEACH IBIZA, three Sundays (31 Jan, 7 and 14 Feb), a series, so the check finds nothing there yet. A request without a browser's user agent and `Accept` header is refused (403 or 405); the reader sends both. |
| AETHER (Bangkok) | https://www.aetherbkk.com/event (this and the Bangkok rows below: fetched 1 Dec 2026) | No. The page is 874 KB and its text list starts at 628 KB, past the reader's 512 KB. Its list of upcoming nights was empty too; the nights it names are past. robots.txt forbids the smaller `?format=json` copy. |
| Sphere Hall (Bangkok) | none found | No site of its own; the EmSphere mall's event page lists the mall's promotions, not the hall's shows. |
| Baccarat (Bangkok) | none found | No site of its own. |
| APT 101 (Bangkok) | https://apt101club.com/ | No. It breaks the connection. |
| Mustache Bangkok | https://mustachebangkok.com/tickets/ | Yes. One schema.org MusicEvent per night on sale, with its picture, start and end: 9 today, 4 Dec 2026 to 16 Jan 2027, all on the one page (no next page, month tab or "load more"). Names end with the date after a bar ("Rebeca Ark \| Saturday 5 December 2026"), which the check drops. A night with no act yet is named after the club ("Mustache Bangkok"), so the check leaves it out. Nothing yet in the season. |
| ONYX Bangkok | https://onyxbangkok.com/ | No. It is a parked domain. |
| LEVELS (Bangkok) | https://www.levelsclub.com/ | No. It has no events page; its home page shows the coming night as a flyer picture. |
| FVTURE (Bangkok) | https://fvture.co/ | No. A holding page: "Work in progress", "Coming soon". |
| Bar Temp. (Bangkok) | none found | No site of its own. |
| Ivy (Sydney) | https://merivale.com/venues/ivy/ (this and the Australian rows below: fetched 1 Dec 2026; "rechecked" rows were read again later that day) | No. Its bot protection answers with a challenge page, which the check does not work around. Its nights are on Moshtix, a ticket site. |
| Carriageworks (Sydney) | https://carriageworks.com.au/whats-on/ | No. The plain page holds no list of nights; its script fills it. robots.txt turns away named AI crawlers and limits AI use, so its feed was not looked for. |
| Greenwood Hotel (Sydney) | https://greenwoodhotel.com/music-events/ | No. The page names each night without a date; a night's own page gives one only sometimes, in its prose. No Event data. |
| Roundhouse (Sydney) | https://www.arc.unsw.edu.au/roundhouse/whats-on | No. It lists its nights as text ("JOSH BAKER \| 18+", "Fri 19 Feb"), and mixes dance with rock, country and a workshop, with no label for any of them. |
| Home The Venue (Sydney) | none found | No working site of its own. |
| The Timber Yard (Melbourne) | https://www.thetimberyard.com.au/events/upcoming-events | No (rechecked), though its page can be read: one schema.org Event per item, and its filter field labels music "Live Music". That label also covers rap, pop and rock, about a quarter of its 78 past items, and the page does not tell them apart. It is a Big venue, so each one would become a Big night for everyone. |
| Revolver Upstairs (Melbourne) | https://revolverupstairs.com.au/thisweek | No. The plain page holds an empty list. Its script fills it from a feed on another host, which was not opened: robots.txt turns away named AI crawlers. |
| PICA (Melbourne) | none found | No working site of its own (pica.org.au is an arts centre in Perth). |
| Riviera Beach Club (Melbourne) | https://rivierabeachclub.com.au/unforgettable-events/ | No. It lists its events as text ("JOSH BAKER", "February 14, 2027"), past ones too, and mixes dance with country and food, with no label for any of them. |
| Port Beach Brewery (Perth) | none found | No working site of its own. Its Linktree lists its nights, but that is not the club's own site. |
| Ice Cream Factory (Perth) | https://www.icfpresents.com.au/ | No. The home page is posters that link to a ticket site, with no names or dates as text. robots.txt turns away named AI crawlers. |
| The Court (Perth) | https://thecourt.com.au/whats-on/ | No. Posters only, with no dates as text. |
| Summa House (Brisbane) | https://www.summahouse.com.au/whats-on | No. Food specials and posters, with no dates. No Event data. |
| OASIS Brisbane | https://oasiscruising.com.au/events/ | No (rechecked). Each night's page has a schema.org Event with its start and end, but nothing on it tells a guest DJ from the boat's own cruises. "OASIS presents" names both, in titles and addresses: Nick Warren, and a piano singalong ("Clash of the Keys") and an Easter cruise. "(UK)" marks only two of the season's four guests. The site's public feed (`/wp-json/tribe/events/v1/`) has a "Live Music" category, but none of its 36 events from January to April 2027 has any category or tag. No paging. robots.txt bars only `/install/`, and its terms cover tickets and boarding. |
| Superordinary (Brisbane) | https://superordinary.com.au/events | Yes (rechecked). One card per event, and each card's page has one schema.org Event with a picture. All 7 coming events and the archive, 128 cards, are on this page (no next page, month tab or "load more"). The check opens every card labelled "Live Music", 15 today, and keeps those dated in the season, 2 today. An address may or may not end in the year (all 6 coming music nights end in theirs; none of the 9 past ones does), so the check does not go by it. The page is 431,607 bytes, but its cards end at 174 KB and the rest repeats them as script data, so the 512 KB limit cuts no card. robots.txt allows these pages, and no terms page was found. |

Yona refused the request, and APT 101 broke the connection. A club that starts to publish Event data joins by one entry in `event-sources.mjs` (with `actName` when its names add a subtitle after the act, and `only` when it also lists what is not music); a club with a new layout needs a reader in `event-lists.mjs`.

Three Australian targets could be read later, if their pages first say which items are music:

- **OASIS Brisbane:** it needs to use the categories its feed already has. A small reader of that feed would then keep one category, with an `actName` rule that drops "OASIS presents", a country such as "(UK)" and everything from the dash.
- **Roundhouse:** it needs a label for music, and a reader in `event-lists.mjs` that takes the year from the weekday, as Desa Kitsuné's does, and drops "| 18+".
- **Riviera Beach Club:** it needs a label for music, and a reader in `event-lists.mjs` that stops at "PAST EVENTS".

## What it allows

- Sites for a pasted link (`sites.mjs`, the only place that names them): `airbnb.com` with `www.`, `m.` and the country domains, `abnb.me`, `booking.com`, `instagram.com` and `tiktok.com` with `www.` and `m.`, and `vm.tiktok.com` and `vt.tiktok.com`.
- Sites for the events check (`event-sources.mjs`): each club's own host: `www.savaya.com`, `www.illuzionphuket.com`, `zoukgroup.com`, `phuket.cafedelmar.com`, `sg.celavi.com`, `klymax.co`, `www.cafedelmarbali.co.id`, `desakitsune.com`, `fullmoonparty-thailand.com`, `seminyak.potatohead.co`, `taogroup.com`, `www.seenbeachclubsamui.com`, `zumanabali.com`, `mustachebangkok.com` and `superordinary.com.au`.
- Callers: CORS allows `https://travel-ca8f9.web.app` and `http://localhost` on any port. A call with another `Origin` gets `not_allowed`. A call with no `Origin` (curl) is served.
- Cost: reserved concurrency of 2, and a 20-second timeout for the events check.

## What the sites answered (24 Nov 2026, from the deployed function)

| Site | Result |
|---|---|
| Airbnb | Three of three listings answered with name, area, sleeps and photo. |
| Booking.com | Three of three links got a challenge page: `unreadable`. The Stay sheet falls back to typed inputs (plan case 16). |
| TikTok | A video page answered with its caption and cover, read from the page's JSON. |
| Instagram | A profile page got the login wall: `too_large` (512 KB and no title). |

## Files

- `handler.mjs`: the Lambda: the origin check, the route (a read, a resolve, a post's card or the events check), and the answer.
- `fetch-page.mjs`: the one fetch, with its https, redirect, size and time limits, and `redirectOf`, the resolve's single request.
- `parse.mjs`: pure; reads the listing or the post from the page.
- `sites.mjs`: pure; the allowed sites for a pasted link.
- `events.mjs`: the events check, and `readEvents`, which is pure.
- `event-lists.mjs`: pure; one reader per club that lists its nights as text or in a feed.
- `event-sources.mjs`: pure; the clubs and their hosts.
- `parse.test.mjs`, `events.test.mjs`, `event-lists.test.mjs` and `fixtures/`: the header examples, against trimmed copies of saved pages, the redirect rule, the resolve, and the events check with fetch replaced. No network. Run `node --test services/link-reader/*.test.mjs`.

## Deploy

`sh scripts/ship.sh --with-reader` runs `sh services/link-reader/deploy.sh` after the site deploy, so the events check goes live only with `--with-reader`; the script also runs alone. It uses the AWS profile `zen` in `us-east-2`, creates or replaces the function `travel-link-reader`, its log-only role and its public function URL, and prints the URL. A second run is safe. When the AWS sign-in has expired it stops before any change and prints `aws sso login --profile zen --use-device-code`.
