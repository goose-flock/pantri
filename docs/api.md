# HTTP contract

The network calls Pantri makes, derived from the code in `src/share/`. Pantri is local-first: everything except these
calls works offline, and none is needed to write a list, walk a shop or keep stores and staples. The server is a
separate project; this file describes only what the app sends and expects.

| Service | Base URL | Used for | Code |
|---|---|---|---|
| pantri-api | `https://pantri-api.gooseapps.eu` | shared lists: create, join, sync, new code, leave | `src/share/` |

Pantri calls no other service: no sign-in, analytics, crash reporting or advertising. Nothing is sent until you share
a list. The base URL can be overridden with `expo.extra.pantriApi` in `app.json`, for tests against a local server.

## Conventions

- Every call is `POST` with a JSON body (`Content-Type: application/json`).
- Calls on an existing share send `Authorization: Bearer <share token>`. The token is returned when a phone creates or
  joins a share and is kept on that phone only. There are no accounts.
- Errors are `{ "error": { "code": string, "message"?: string } }`. The app reads the HTTP status and `error.code`, and
  `Retry-After` on 429.
- `deviceId` is a random id the phone makes for itself the first time it shares or joins. It is not derived from the
  phone or a person.
- Rows are the `list` row and the `item` rows of one list, as the local database stores them (`docs/data-model.md`).
  Before sending, the phone clears the fields that belong to this phone only: the store it shops at, its own share id and
  the position of the list among its lists.

## Routes

| Method and path | Auth | Request | Response |
|---|---|---|---|
| `POST /v2/share` | none | `{ deviceId, rows: { list, item } }` | `{ shareId, code, token, rev }`. `code` is six characters. |
| `POST /v2/share/join` | none | `{ code, deviceId }` | `{ shareId, listId, token, rev, rows, devices }` |
| `POST /v2/share/{shareId}/sync` | bearer | `{ since, rows }`: the rows that changed on this phone since the last exchange, and the revision it last saw | `{ rev, rows, devices }`: the rows other phones changed, the new revision, how many phones are in |
| `POST /v2/share/{shareId}/code` | bearer | `{}` | `{ code }`: a new join code; the old one stops working |
| `POST /v2/share/{shareId}/leave` | bearer | `{}` | any 2xx. Best effort; the phone drops its link either way. |

The server keeps the last version of each row and does not merge. The phone merges what it receives with its own copy
(`docs/merge-semantics.md`) and sends the result back, in at most three rounds per sync.

## When it syncs

For a list that is shared on this phone and open: about 1.5 seconds after a local change, then about every 15 seconds
while the app is in front, with backoff up to a minute after failures. A background app does not sync.

## Limits and errors

| Condition | App behaviour |
|---|---|
| more than 300 live items on a shared list (client check, or 413 from the server) | stops syncing and says so; remove items to continue |
| 409 | "This list is shared with 10 phones already." |
| 429 | share: "You can share 5 lists a day."; otherwise "Too many tries." |
| 401 | this phone was away too long and was dropped; ask for the code again. The list stays as a local list |
| 404 on join | "No list with that code." |
| 404 or 410 on sync | sharing stopped; the list stays as a local list |
| no connection | status `OFFLINE`; syncs again when the connection is back |
| other errors | shown as a generic message; retried later |
