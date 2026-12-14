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
| 200 `{ ok: true, results: [{ memberId, status, reason? }], textsToday }` | It sent. `status` is `sent`, `refused` (AWS said no, nothing spent; `reason` is AWS's code) or `unconfirmed` (no usable answer: it may have gone). |
| 400 `bad_request`, `no_recipients`, `too_many` | The body is wrong, nobody in the group has a number, or more than 30 would get it. |
| 401 `bad_token` | No token, or not a current token for `travel-ca8f9`. |
| 403 `not_member`, `not_allowed` | The caller is neither a member nor an organizer of the trip, or the call comes from another site. |
| 429 `daily_cap` | The trip has sent 5 texts today (UTC). |
| 502 `db_failed` | The database could not be read or the count could not be written. |

Every answer before the first text carries `sent: false`: nothing went out.

## What it promises

- **The caller is a member.** It verifies the RS256 signature, issuer, audience and expiry, then reads `/trips/{tripId}/crew/devices/{uid}` (and `/organizers/{uid}`) with the token: a device record or an organizer mark lets it send. 
- **Caps, held in the database.** At most 30 people per text. At most 5 texts per trip per UTC day: before sending, it adds one to `tripSecrets/{tripId}/textLog/{yyyy-mm-dd}` with a compare-and-set (ETag); the rules let the count only go up by one, stop at 5, and never be removed. A send counts even if every text is refused.
- **Paid, so no retries.** One attempt per text (`maxAttempts: 1`, 2 s to connect, 6 s to answer), `MessageType: TRANSACTIONAL`, `MaxPrice: 0.15`. It starts no new text after 90 s; the rest come back refused as `TIME_UP`. The caller re-sends by hand.
- **Test mode.** With `TEXTS_ONLY_TO` set (comma-separated E.164; `deploy.sh` reads it from the git-ignored `local/texts.env`), only those numbers get a text; everyone else comes back refused `TEST_ONLY`, nothing sent, and the send still counts against the cap.
- **Logs no message, number, name or trip id.** Only counts and reason codes.
- **CORS** for `https://travel-ca8f9.web.app` and `http://localhost` only.

## The text

A text reads as a person would write it (owner, 14 Dec 2026: "if its the first text we should have a header otherwise no", "it should try to look natural"): `Dom: Flights are booked!`. The first text a number ever gets from a trip starts with one intro line: `Bali · Koh Phangan trip group text. Reply here to message everyone. travel-ca8f9.web.app/trip/<id> Reply STOP to opt out.`, then a new line and the message. After a text to a member is sent, the sender keeps `tripSecrets/{trip}/introduced/{member}: true` with the service account (`FIREBASE_SA_JSON`); no rule lets a page write it. Without the service account, or when that write fails, the number gets the intro again next time.

## Texts off and on

A reply of STOP (or UNSUBSCRIBE and the like) puts the number on the number's AWS opt-out list, and AWS sends it nothing more; replies.mjs ignores those words. To turn texts back on from the app (owner, 14 Dec 2026: "we can do the normal thing like reply STOP to opt out. (but if someone wants opt back in do something in app)"), the same URL takes `{ tripId, action: "optStatus" }` → `{ ok, optedOut }` and `{ tripId, action: "optIn" }`, which takes the number off the list. Both act on the caller's own saved number only, read with their own token, and need a member's device record (`not_member` otherwise). The list's ARN comes from env `SMS_OPT_OUT_LIST`, which `deploy.sh` reads from the number, read-only; the role may `DescribeOptedOutNumbers` and `DeleteOptedOutNumber` on that list and nothing else.

## Replies

A friend may answer a trip text from their phone. The reply lands in the trip's Feed as their own post, and goes by text to everyone else on the trip with a number, never back to them. The echo follows the same text rule as any send (see "The text").

- **How it arrives.** The number's two-way SMS sends each incoming text to an SNS topic, and the topic calls this same Lambda. `handler.mjs` sees an SNS event and hands it to `replies.mjs`.
- **Who sent it.** The sender looks the number up in every trip's `tripSecrets/*/phones` and posts in each trip where it belongs. It ignores an unknown number, and a keyword AWS handles itself (STOP, HELP, START and the like). It logs counts and reason codes only.
- **Limits.** Replies have no daily cap. The one guard is against loops: it drops a reply the same as that phone's last, or one within 1 s of it (`tripSecrets/{trip}/replyGuard/{member}`). One attempt per text, `TRANSACTIONAL`, `MaxPrice` 0.15, as for any send. `TEXTS_ONLY_TO` limits the echo too.
- **Database access.** An incoming text carries no user token, so this path writes with a Firebase service account, as an admin: env `FIREBASE_SA_JSON`, which `deploy.sh` takes from the git-ignored `local/firebase-sa.json`. Without it, replies are logged as `no_credential` and nothing else happens.

## Permissions

The role `travel-texts` has one inline policy, `logs-and-one-number`: write its own log group, and `sms-voice:SendTextMessage` on the one shared number's ARN. Nothing else. `deploy.sh` finds that ARN read-only (`describe-phone-numbers --owner SHARED`, the one active toll-free number) or takes `TEXTS_ORIGINATION_ARN`. It never creates, changes or releases a number or registration, and touches nothing of MapPack's.

## Before texts reach friends

The MapPack account's SMS is in the AWS **sandbox** with a **$1 monthly spend limit**. In the sandbox AWS refuses every number that is not a verified destination (`DESTINATION_PHONE_NUMBER_NOT_VERIFIED`), and the sheet shows that per person. A toll-free number also texts only US and Canadian numbers. The number's registration belongs to the account that owns it; whether its use case covers trip texts is for the owner to confirm there.

## Deploy and test

- Deploy: `sh services/travel-texts/deploy.sh`, or `sh scripts/ship.sh --with-texts`. Put the printed URL in `web/.env.production` as `VITE_TEXTS_URL`.
- Tests: `node --test services/travel-texts/*.test.mjs` (the token check with a key made in the test, the cap check, and a whole send against a fake database and SMS client).
