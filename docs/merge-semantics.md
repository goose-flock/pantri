# Shared-list merge semantics

CRDT-free. Devices exchange rows (`collectChanges` / `applyChanges`); each row merges with a pure function that is commutative, associative and idempotent, so any order and any number of exchanges converge. `merge.test.ts` checks these laws on 500 random triples with deliberately few distinct timestamps (lots of ties).

## Rules for item rows (`mergeItemRow`)
1. **Content is last-write-wins per row, on its own clock.** Higher `content_updated_at` wins as a whole row (name, qty, unit, aisle, note, price, source, position, deleted). Edits, moves, reorders and deletes stamp it; ticks (`setChecked`, `setUnavailable`) do NOT, so a tick made on a stale copy cannot clobber an earlier edit made on another device (milk qty 3 at t=10, stale tick at t=20: the merge keeps qty 3 and the tick, in either order). Rows from older senders without the column fall back to `updated_at`. Exact tie: a tombstone beats a live row; then the larger canonical form of the content wins, so argument order never matters.
2. **Checked state has its own clock.** `checked`, `unavailable`, `checked_at`, `checked_by` come from the side with the later `checked_at` (never-touched = -1), decided independently of rule 1. A tick at the shelf is therefore not lost because someone renamed the item at home afterwards. Equal `checked_at`: checked beats not-here beats open (a bought item must not be bought twice), then `checked_by`. An un-tick is a write to `checked_at` like any other, so a later un-tick beats an earlier tick.
3. **Delete vs edit vs tick:** a tombstone is content (rule 1). The later of delete and edit wins; a tick does not touch the content clock, so it never brings a deleted item back and never beats an edit; only a later edit (content write) beats a delete. A tick still wins the checked state (rule 2) over any edit.
4. `created_at` keeps the earliest; `updated_at` and `content_updated_at` each keep the latest.

## Everything else (`mergeLww`)
Lists, stores, `store_aisle`, templates, stock, overrides, settings: plain last-write-wins on `updated_at`, same tie-breaks. Rows with deterministic ids (`store_aisle` = `store:aisle`, `category_override` = canonical name, `setting` = key) converge per key.

## After a merge
- **Concurrent adds of the same thing** (two people add "milk" while offline get different ids): `collapseDuplicates` folds live, unchecked, same-list rows with the same canonical name and combinable unit into the earliest one. Quantity rule: the larger of the two, not the sum (concurrent adds nearly always mean one need). If the keeper has no amount, it adopts the other row's amount together with that row's own unit, never converted into the keeper's unit (so `{null,'g'}` plus `{1,'kg'}` gives 1 kg, not 1000 kg). Rows whose name has no letters or digits (empty key) are never folded. Ticked or not-here rows are history and never folded. `applyChanges` runs it for lists touched by the batch and reports the removed ids.
- **Stock names are unique** among live rows. Two devices creating "rice" produce two ids; `applyChanges` keeps the smaller id with the fresher content and tombstones the other, stamped with the same time on both devices.

## Known limits (deliberate)
- Quantity edits are last-write-wins, not additive: A sets 12, B sets 10, the later one wins. `applyChanges` returns `overwrittenItems` so the UI can say "Sam changed eggs to 10".
- Position (manual order) is per-item LWW; two reorders can interleave. Display order is stable (position, created_at, id) so devices still agree.
- Clock skew decides ties between devices; timestamps are device-local epoch ms. A device with a clock far in the future wins every conflict. Mitigation (server-assigned revisions) belongs to the transport.
- Remote rows are untrusted: only known columns are written, values must be scalars, bad rows are counted in `rejected` and skipped.
- Sharing itself (invites, membership, who may write) is not modelled here: `list.share_id` marks a shared list and the transport decides who gets its rows.
