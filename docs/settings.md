# Settings reference

The [README](../README.md#settings) lists the settings and their defaults.
This page gives the full rules for per-model overrides, budget scaling, validation, and virtual models.

## Per-model overrides

Each override is keyed by the exact `provider/modelId`. The [README](../README.md#per-model-overrides) shows an example.

The key is the exact `provider/modelId` of the model, as `/model` shows it.
An override can set `enabled`, `tokenBudget`, and `trimToTokens`. A field that the override omits uses the top-level setting.
If an override sets `tokenBudget` but not `trimToTokens`, the target is 7/10 of that model budget, not the top-level `trimToTokens`.
A trusted project override replaces the global override field by field for the same model. Other global overrides still apply.
A field with an invalid value does not apply.
At session start, the extension shows one warning that lists override values that do not apply, unknown override fields such as `enable`, and keys that match no model Pi knows.
A provider that an extension registers after session start can cause a key warning for its models. The override still applies once that model is active.

The extension checks the active model at session start and after every model change.
For `enabled`, the order is the session command, then the override for the active model, then `enabled`, then the default.
A model change also resets cut state, so the new budget applies from the next request.
With paging off for a model, Pi uses its normal automatic compaction for that model.

To keep the model out of the dumb zone, set `tokenBudget` below the context size where the model gets worse.
If your model gets worse before 200,000 tokens, lower the budget.

If you omit `trimToTokens`, the default is `max(1, floor(tokenBudget * 7 / 10))`.
A 64,000-token budget therefore has a 44,800-token default target.
The effective budget never exceeds the context window of the active model.
If the model window is smaller than the budget, the extension scales the target by the same ratio.
The minimum target is one token.

Both token settings accept positive safe integers only.
The extension does not convert strings, fractions, or other invalid values.
An invalid project value does not apply. The extension then uses the global value, or the default.
If a project sets a lower budget, an explicit global target stays explicit.

If you set a target at or above the budget, there is no headroom between cuts.
The extension keeps stable cuts, but it trims to the effective budget instead.
It warns once for each budget and target pair in one Pi process.
A restart can repeat the warning.

## Virtual models

A [virtual model](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/virtual-models.md) routes each request to a physical model.
Pi does not tell extensions which physical model the current request uses.
A router can tell the extension from `route()`, which Pi calls before paging runs:

```ts
route(request, ctx) {
  const model = ctx.modelRegistry.find("anthropic", "claude-haiku-4-5")!;
  pi.events.emit("context-paging:route", { version: 1, provider: model.provider, id: model.id });
  return { model, thinkingLevel: "medium" };
}
```

The extension uses the reported model's context window for that one request.
Send the report from `route()` only. The extension ignores a report sent at any other time, and drops it if the request fails before paging runs.
A switch to another routed model resets the cut, as a model switch does.
If the reported model is not a physical model in the registry, or its window is invalid, the extension aborts the request.
The extension ignores payloads with another `version`.

Without a report, the extension uses the window that the virtual model declares.
If the virtual model declares no window, the window is unknown, and the effective budget is `tokenBudget`.
In both cases, set `tokenBudget` no higher than the smallest context window the router can choose.
The extension cancels Pi's automatic compaction, so nothing else stops a request that is too large for the routed model.
