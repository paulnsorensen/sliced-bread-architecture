# Crumb: an executable sketch of a code change

Open [index.html](./index.html) in a browser. On GitHub, use **Download raw file** and open the saved HTML. It works offline, with both examples built in. Only the optional source links need a network connection.

## Try the change

In [Checkout](./checkout.crumb), a card decline triggers a release. The patch moves payment before the reservation. Payment fails, so the reservation never runs. What can the release call use?

```text
case decline "Card declined"
  given Orders.Order
  fail pay -> undo
  before hold pay
  after pay hold
```

![Checkout shows a failed charge, the skipped reservation, and a release missing its Hold, alongside the Crumb source.](./checkout.png)

1. Select **Reserve first**. The release now gets its `Stock.Hold` from `hold`. Choose **Charge first** to break it again.
2. Compare **Before** and **After** in **Crusts**. The public operations stay the same. `Stock.inspect` is available but has no declared caller.
3. Find `Stock.Hold` in **Domain terms**. Select it to see what produces it and what accepts it. Return to **Steel thread** to follow the calls in order.

In [Retry](./retry.crumb), choose **Retry succeeds**. Both `open` and `again` call `Graph.start`. The final step uses the attempt from `again`. Compare **Start unconfirmed**: the result is `unknown_start`, but neither the attempt nor the task changes.

## Write a model

Choose **Edit model** to see the full source. Paste either example or edit it, then choose **Draw model**. Invalid input leaves the previous drawing in place. Edits stay in memory until you reset, switch models or reload. Copy the source to keep it.

- Start with `model Name base head`. Declare owners with `slice`, `app`, `entry` or `adapter`, a name and a quoted purpose.
- A `term` belongs to one owner. An `offer` describes a public operation, with at most one input and one output. Use qualified names: `offer Stock.reserve(Orders.Order) -> Stock.Hold`.
- A `call` names a crossing: `call hold Orders -> Stock.reserve`. Give repeated calls distinct IDs. Each `case` orders up to eight IDs per path. `given` supplies initial terms. `before ?` means the earlier path is unknown.
- `fail pay -> undo` stops the path at `pay` without producing its output, then tries `undo`. A missing input also stops a path.
- Under a path, attach `why`, `reply`, `set` or `keep` to a call ID. A reply is not a write. `keep` explicitly records no write. An omitted effect is unknown.

Use one declaration per line. Declare names before use. The checker tracks the latest supplier of each qualified term, not object identity or concurrent execution. The two revisions share one set of public operations.

Checkout is fictional. Retry summarizes [Milknado change 532](https://github.com/paulnsorensen/milknado/pull/532). Its operation names are shorthand. The links identify source and tests, not a recorded run. Editing the model detaches the links.

Run `node --test tests/crumb.test.mjs` from the repository root to check the examples against the embedded parser and detect drift between the files and the offline copy.
