# Trip texts sender

A small AWS Lambda that sends "Text the crew" (an organizer's sheet, or any member's "Feed + text" in the Feed) from the registered toll-free number MapPack already uses, through AWS End User Messaging SMS. It lives in the MapPack AWS account (profile `mappack`, `us-west-2`) as `travel-texts`, behind a public function URL. It holds no Firebase key: it checks the caller's Firebase ID token with Google's public keys, then reads the database with that same token, so the database rules decide what it may read and write.

## The call

`POST <function URL>` with `Authorization: Bearer <Firebase ID token>` and a JSON body:

```json
{ "tripId": "…", "message": "Flights are booked!", "audience": "all", "memberIds": ["…"] }
```

`audience` is `all` (everyone with a number), `in` or `maybe`. `memberIds` is optional; "Send again to failed" sends the refused ones. The request never carries a phone number: the sender reads them from `tripSecrets/{tripId}/phones`.

| Answer | When |
|---|---|
| 200 `{ ok: true, results: [{ memberId, status, reason? }]}` | It sent. `status` is `sent`, `refused` (AWS said no, nothing spent; `reason` is AWS's code) or `unconfirmed` (no usable answer: it may have gone). |
| 400 `bad_request`, `no_recipients` | The body is wrong, or nobody in the group has a number. |
| 401 `bad_token` | No token, or not a current token for `travel-ca8f9`. |
| 403 `not_member`, `not_allowed` | The caller is neither a member nor an organizer of the trip, or the call comes from another site. |
| 502 `db_failed` | The database could not be read or the count could not be written. |

Every answer before the first text carries `sent: false`: nothing went out.

## What it promises

- **The caller is a member.** It verifies the RS256 signature, issuer, audience and expiry, then reads `/trips/{tripId}/crew/devices/{uid}` (and `/organizers/{uid}`) with the token: a device record or an organizer mark lets it send. 
- **No caps** (owner, 14 Dec 2026: "why is there a limit on number of text 3 of 5 text today?"): no daily limit and no limit on people; a send goes to everyone with a number. Old `textLog` counts stay in the database, unused. The 90-second send budget below still ends a very large send with `TIME_UP` for the rest.
- **Paid, so no retries.** One attempt per text (`maxAttempts: 1`, 2 s to connect, 6 s to answer), `MessageType: TRANSACTIONAL`, `MaxPrice: 0.15`. It starts no new text after 90 s; the rest come back refused as `TIME_UP`. The caller re-sends by hand.
- **Test mode.** With `TEXTS_ONLY_TO` set (comma-separated E.164; `deploy.sh` reads it from the git-ignored `local/texts.env`), only those numbers get a text; everyone else comes back refused `TEST_ONLY`, nothing sent, and the send still counts against the cap.
- **Logs no message, number, name or trip id.** Only counts and reason codes.
- **CORS** for `https://travel-ca8f9.web.app` and `http://localhost` only.

## The text

A text reads as a person would write it (owner, 14 Dec 2026: "if its the first text we should have a header otherwise no", "it should try to look natural"): `Dom: Flights are booked!`. Before the first message a number ever gets from a trip, it gets a header as a text of its own (owner: "should be two texts basically the header then the actual", "Use the app to message everyone, not reply here, with a huge link"): `Bali & Koh Phangan trip: texts from your crew come from this number. Open the trip to message everyone: travel-ca8f9.web.app/t/<code> Reply STOP to opt out.` It says first whose it is, as it comes from a number the phone may flag; the trip name is cut to GSM-7 ("·" becomes "&") and to one 160-character part; the member's words are never changed. `<code>` is the trip's short link (`links.mjs`): made once by the service account, kept at `tripSecrets/{trip}/shortCode`, with `links/<code>: <trip id>` for the app's `/t/<code>` to open (anyone may read one code; only the service account writes). Without the service account the header carries the long `/trip/<id>` link. A text that comes in is not posted or passed on (owner: "use the app to message everyone, not reply here"); the handler logs a count only, for an SNS topic still subscribed. The message goes only after the header was sent; a header that is refused or not confirmed is that person's result, and they get no message this time. Once the header is sent, the sender keeps `tripSecrets/{trip}/introduced/{member}: true` with the service account (`FIREBASE_SA_JSON`); no rule lets a page write it. Without the service account, or when that write fails, the number gets the header again next time.

## Texts off and on

A reply of STOP (or UNSUBSCRIBE and the like) puts the number on the number's AWS opt-out list, and AWS sends it nothing more; nothing that comes in is posted. To turn texts back on from the app (owner, 14 Dec 2026: "we can do the normal thing like reply STOP to opt out. (but if someone wants opt back in do something in app)"), the same URL takes `{ tripId, action: "optStatus" }` → `{ ok, optedOut }` and `{ tripId, action: "optIn" }`, which takes the number off the list. Both act on the caller's own saved number only, read with their own token, and need a member's device record (`not_member` otherwise). The list's ARN comes from env `SMS_OPT_OUT_LIST`, which `deploy.sh` reads from the number, read-only; the role may `DescribeOptedOutNumbers` and `DeleteOptedOutNumber` on that list and nothing else.

## Permissions

The role `travel-texts` has one inline policy, `logs-and-one-number`: write its own log group, and `sms-voice:SendTextMessage` on the one shared number's ARN. Nothing else. `deploy.sh` finds that ARN read-only (`describe-phone-numbers --owner SHARED`, the one active toll-free number) or takes `TEXTS_ORIGINATION_ARN`. It never creates, changes or releases a number or registration, and touches nothing of MapPack's.

## Before texts reach friends

The MapPack account's SMS is in the AWS **sandbox** with a **$1 monthly spend limit**. In the sandbox AWS refuses every number that is not a verified destination (`DESTINATION_PHONE_NUMBER_NOT_VERIFIED`), and the sheet shows that per person. A toll-free number also texts only US and Canadian numbers. The number's registration belongs to the account that owns it; whether its use case covers trip texts is for the owner to confirm there.

## Deploy and test

- Deploy: `sh services/travel-texts/deploy.sh`, or `sh scripts/ship.sh --with-texts`. Put the printed URL in `web/.env.production` as `VITE_TEXTS_URL`.
- Tests: `node --test services/travel-texts/*.test.mjs` (the token check with a key made in the test, the header and short link, and a whole send against a fake database and SMS client).
