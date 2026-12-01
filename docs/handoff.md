# Handoff: other apps to Pantri

Other Flock apps put items on a Pantri list with one action, `pantri.add_items`. It travels as a `flock.action.apply` event over `@goose/flock-link` (Android, between apps on the same phone). The contract lives in the kit, `@goose/flock-events` (`ACTION_PANTRI_ADD_ITEMS`, `validatePantriAddItems`, `PANTRI_AISLES`, `PANTRI_MAX_ITEMS`); this page says what Pantri does with it. There are no deep links and no older event shapes: `recpy.shopping_list`, `recpy.add_to_pantri`, the old `pantri.add_items` payload and `nibbl.restock_pantri` are ignored.

## The event

```jsonc
{
  "v": 1,
  "id": "…",                    // idempotency key; the same content gives the same id
  "type": "flock.action.apply",
  "source": "recpy",
  "issuedAt": 1730000000000,
  "action": "pantri.add_items",
  "av": 1,                      // version of the input; Pantri refuses a higher one
  "askedBy": { "kind": "app", "app": "recpy" },
  "input": {
    "listId": null,             // a Pantri list id, or null = the list Pantri shows
    "title": "Week of 16 Nov",  // optional; shown on each line as "for …"
    "recipe": { "id": "r1", "title": "Carbonara" },   // optional
    "sourceRef": "recpy:plan:p1",                     // optional re-send key
    "subtractStock": false,
    "items": [                  // 1..200
      { "name": "spaghetti", "qty": 400, "unit": "g" },
      { "name": "eggs", "qty": 4, "unit": null },
      { "name": "parsley", "qty": 1, "unit": "bunch", "optional": true, "aisle": "produce" }
    ]
  }
}
```

The whole event is at most 64 KB (`MAX_EVENT_BYTES`).

## What Pantri does

1. **Who sent it.** flock-link tells Pantri the sender's package and signing certificate. A package Pantri does not accept from is refused. A build that is not from the Play Store (every build today) is held, and the person is asked once: "Accept lists from this Recpy?" Accept remembers the package and certificate; "Not now" drops the held events.
2. **Check.** `validateActionApply(event, 'pantri.add_items')`. An invalid event, another event type, or a higher `av` is final: it is ignored, acked, and noted in `handoff_log` under `ignored:<id>` with the reason.
3. **Apply** (`applyAddItems`, one transaction):
   - Idempotent: the event `id` is kept in `handoff_log`. A repeat changes nothing.
   - Target list: `input.listId` when that list exists, else the list Pantri shows now.
   - `subtractStock`: ingredients already in the pantry are left off or reduced (rules in `data-model.md`). Recpy sends `false` because it subtracts its own pantry.
   - Units go through `parseUnit`. An unknown unit is kept as text in the note and the amount is dropped, so it never sums with a plain count.
   - Each line carries `source_app` (the sender), `source_ref` (`sourceRef`, else `recipe.id`) and `source_title` (`title`, else `recipe.title`).
   - The aisle is the one given, else Pantri's categoriser. The list shows lines in the store's aisle order.
4. **Re-send with `sourceRef`.** Lines fold only into open lines with the same `source_ref`, and keep the larger amount. Nothing is added twice. A line the person typed, or one from another source, is never touched; the new line is added beside it. Two items with the same name inside one event also keep the larger amount, so the sender should total them first.
5. **After it.** The list shows "6 added from Recpy" (with "· 2 in stock" when stock covered some) and reloads if it is open. There is no Undo in this version; lines can be swiped away.

## Draining

`src/features/flock/FlockInbox.tsx` is mounted once in the root layout. It drains the flock-link queue on start, on `onFlockEvent` and when the app comes to the front: peek, handle, commit, ack, one entry at a time. An entry is acked only after its effect is committed. A database error leaves the entry for the next drain.

## Not built yet

- The reverse event ("you used these up" after cooking) is not built.
- Undo of an apply arrives with the action journal later.
