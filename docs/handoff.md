# Handoff: Recpy to Pantri

**Status of the shape.** The shape below is defined here; there is no shared event document for the apps yet. The three deep-link payloads of the earlier web version of Pantri (`recpy.add_to_pantri`, `pantri.add_items`, `nibbl.restock_pantri`) are still accepted and mapped onto the same internal event.

## Event: `recpy.shopping_list` (v1 envelope)

```jsonc
{
  "v": 1,
  "id": "evt-…",                  // idempotency key, <= 100 chars, required
  "type": "recpy.shopping_list",
  "source": "recpy",              // recpy | goosie | nibbl, anything else becomes "unknown"
  "issuedAt": 1730000000000,      // epoch ms, required
  "listId": null,                 // target Pantri list id, or null = receiver picks
  "recipe": {                     // optional
    "id": "r1", "title": "Carbonara", "url": "https://…",   // url kept only if http(s)
    "servings": 4, "originalServings": 2
  },
  "subtractStock": true,          // default true
  "items": [                      // 1..200
    { "name": "spaghetti", "qty": 400, "unit": "g" },
    { "name": "eggs", "qty": 4 },
    { "name": "black pepper" },   // qty optional
    { "name": "parsley", "qty": 1, "unit": "bunch", "optional": true, "note": "flat leaf" }
  ]
}
```

Amounts are for `recipe.servings` (the sender has already scaled them); `originalServings` is informational. Units are mapped through `parseUnit` (`Litres` -> `l`); an unknown unit such as `pinch` is kept as text in the note rather than dropped. Quantities must be finite and > 0 or the event is rejected.

## Receiver behaviour (`receiveHandoff`)
1. `parseHandoff` validates and never throws; a bad event returns `{ ok: false, error }` and changes nothing (also no log row).
2. Idempotent: the event id is stored in `handoff_log`; a repeat returns the first result with `duplicate: true`. A new id for the same recipe is a new delivery and adds amounts.
3. Target list: `listId` if it exists, else `defaultListId` from the caller, else a new list named after the recipe.
4. With `subtractStock` (the default for Recpy), ingredients already in the pantry are left off or reduced (rules in `data-model.md`). The result tells the UI what to show: `added`, `covered` ("you already have"), `uncertain` ("check stock"), `usesSoon`.
5. Added items carry `source_app` (`recpy`), `source_ref` (recipe id) and `source_title`, so the list can say "for Carbonara". Same-name lines merge into one with summed amounts.
6. One transaction: nothing is half applied.

## Deep links
`encodeHandoffFragment(event)` / `decodeHandoffFragment("#p=…")`: base64url of UTF-8 JSON, 20,000 characters max. The sender and receiver use the same functions.

## Not built yet
- The reverse event ("you used these up" after cooking, to decrement stock) is not built.
- Restock suggestions from Nibbl are mapped to a plain add (no stock subtraction).
