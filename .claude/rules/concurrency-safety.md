# Concurrency & Idempotency Safety

**Binds when** the change touches a trigger/consumer/queue handler, a bounded-concurrency fan-out,
a record another service also writes, or any create-if-absent / claim / counter / "latest X" aggregate.

- **C1** No unguarded read-then-write on a shared record — use a transaction, compare-and-set, or a single-owner claim.
- **C2** Dedup on the contended resource, not on the entity that triggered the work.
- **C3** Never write a failure outcome blindly: re-read; if a concurrent winner recorded success, keep it.
- **C4** Ambiguity fails non-destructively: unknown → update (not create), keep (not delete), hold (not demote).
- **C5** Distinguish a falsy read from a failed read; branch and log them separately.
- **C6** An outcome flag ("last attempt succeeded") is not a state flag ("has ever synced").
- **C7** Delivery is at-least-once: side effects need a deterministic idempotency key.
- **C8** Write triggers also fire on delete — guard the "after" value before dereferencing.
- **C9** Await every write; no floating promises.
- **C10** A swallowed write failure needs a queryable divergence marker, not just a log line.
- **C11** Never mutate a shared client's routing/config for the duration of an awaited call.
- **P1** Multiply each added per-event I/O by the concurrency setting.

## Five questions before done
1. Who else runs this code at the same time? 2. What is the contended resource, and is the guard keyed on it?
3. What if this read is stale, falsy, or throws? 4. Who else writes these fields? 5. What happens on re-delivery?
