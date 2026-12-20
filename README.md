# pi-context-paging

`pi-context-paging` gives Pi a rolling context window with a fixed token budget.
When the window is full, the oldest history leaves the window.
The stored session history does not change.
The model gets tools to find that older history and load its public content again as exact text.
Private assistant blocks remain in stored history, but recovery tools do not return them.
The extension never summarizes history.

## The problem with compaction and handoff

Every model has a context window with a fixed size.
A long session fills this window.
Then Pi must make room before it sends the next request.

Pi usually makes room with compaction.
Compaction keeps a small recent part of the history as it is. By default, this part is 20,000 tokens.
In a busy session, that part covers only the last few steps.
The model writes a summary of everything before that part. The summary replaces those messages.

A handoff is similar.
You ask the model for a summary note, then you start a new session from that note.

Both methods lose detail.
A summary keeps the main points. It drops exact file paths, error text, tool output, and the state of unfinished work.
The lost detail is often the detail that the model needs most.
The work from the last hour has the files the model read, the errors it saw, and the decisions it made.

Most of that work is older than the small recent part, so the summary replaces it.
After compaction, the model continues from the summary and not from the real history.
The model cannot get the lost detail back.

Compaction also happens at a bad time.
When the window is almost full, Pi starts compaction. This is often in the middle of a task.

A full window also makes the model worse.
When the context is long, many models give worse answers. This happens well before the window is full.
People call this part of the window the dumb zone.
Pi waits for an almost full window before it starts compaction.
As a result, the model works in the dumb zone for a long time before each compaction.

## The idea: a rolling window, not a summary

The session history is like a long document.
The model reads this document through a window.
The window shows only the most recent part.
When the document grows, the window moves forward.
Nothing is cut from the document.

The extension works like this:

- Pi stores the full session history on disk. The extension never changes this history.
- The extension sends the model only the most recent history that fits in the token budget. This part is the rolling window.
- When a request is larger than the budget, the extension removes the oldest history from the window. That history stays in the stored session.
- The model gets a paging notice at the start of the window. The notice says that older context left the window, and how to get it back. It also copies the removed user messages and the newest removed replies.
- The model has four recovery tools. They search, browse, and load the older history as exact text.

This is better than compaction or handoff for these reasons:

- **The model stays out of the dumb zone.** The extension keeps requests at or below the token budget. If you set the budget below the point where the model gets worse, the model always works with a short context.
- **The recent context stays exact.** The newest messages and tool results stay in the window as stored.
- **The oldest history leaves first.** The extension removes whole turns from the start of the history. It does not choose by content.
- **Nothing is lost from storage.** The complete session stays stored. The model can recover public content from older items as exact text.
- **Old detail returns on request.** A summary must guess in advance which details matter. A recovery tool returns the exact public content that the model asks for.
- **There is no surprise compaction.** The extension cancels automatic compaction while it is enabled. You can still compact by hand.

One behavior is different from compaction.
The model does not see most older history until it asks for it.
The paging notice copies the removed user messages and the newest removed replies. It does not summarize them.
The notice also tells the model how to load the rest.
The model decides when to search.

## Install

From npm:

```sh
pi install npm:@rochecompaan/pi-context-paging@0.4.0
```

From the GitHub release tag:

```sh
pi install git:github.com/rochecompaan/pi-context-paging@v0.4.0
```

After installation, restart Pi.

## Settings

The extension is enabled by default.
The default token budget is 200,000 tokens.
The default trim target is 140,000 tokens.
To change these values, add this object to `~/.pi/agent/settings.json` or to a trusted project `.pi/settings.json`:

```json
{
  "contextPaging": {
    "enabled": true,
    "tokenBudget": 200000,
    "trimToTokens": 140000
  }
}
```

| Setting | Meaning | Default |
| --- | --- | --- |
| `enabled` | Set this to `false` to stop paging and the recovery tools. | `true` |
| `tokenBudget` | The largest request size, in estimated tokens. A larger request causes a cut. Use `"auto"` or `"auto:<ratio>"` to size it from the model's context window. | `200000` |
| `trimToTokens` | The request size that a cut trims to. | 7/10 of the budget |
| `modelOverrides` | Per-model `enabled`, `tokenBudget`, and `trimToTokens` values, keyed by exact `provider/modelId`. | None |

A trusted project setting takes precedence over the global setting.
The extension ignores project settings in untrusted projects.

### Per-model overrides

Paging helps only a model that calls the recovery tools.
A model that ignores them loses the paged-out history and reads the same files again.
Use `modelOverrides` to turn paging off for that model only.
Models also get worse at different context sizes, so an override can set its own budget too:

```json
{
  "contextPaging": {
    "modelOverrides": {
      "openrouter/deepseek/deepseek-v4.1-flash": { "enabled": false },
      "xai/grok-4.7": { "tokenBudget": 200000 }
    }
  }
}
```

The key is the exact `provider/modelId` of the model, as `/model` shows it.
An override can set `enabled`, `tokenBudget`, and `trimToTokens`. A field that the override omits uses the top-level setting.
If an override sets `tokenBudget` (a number or `"auto"`) but not `trimToTokens`, the target is 7/10 of that model budget, not the top-level `trimToTokens`.
A trusted project override replaces the global override field by field for the same model. Other global overrides still apply.
A field with an invalid value does not apply.
At session start, the extension shows one warning that lists override values that do not apply, unknown override fields such as `enable`, and keys that match no model Pi knows.
A provider that an extension registers after session start can cause a key warning for its models. The override still applies once that model is active.

The extension checks the active model at session start and after every model change.
For `enabled`, the order is the session command, then the override for the active model, then `enabled`, then the default.
A model change also resets cut state, so the new budget applies from the next request.
With paging off for a model, Pi uses its normal automatic compaction for that model.

### Automatic budget

This fork adds `"auto"` budgets. Upstream 0.4.0 ignores them.
Set `tokenBudget` to `"auto"` to make the budget half of the model's context window.
Use `"auto:<ratio>"` for another fraction, above 0 and at most 1. For example, `"auto:0.4"` with a 1,000,000-token window gives a 400,000-token budget.
The extension reads the window at each request, so the budget follows every model change. A virtual model uses the window of the routed model that the router reports.
If the window is unknown, the budget is 200,000.
Without `trimToTokens`, the target is 7/10 of the computed budget.

```json
{
  "contextPaging": {
    "tokenBudget": "auto",
    "modelOverrides": {
      "xai/grok-4.7": { "tokenBudget": "auto:0.25" }
    }
  }
}
```

#### Small windows

Paging never removes the system prompt or tool definitions. On a small window, a fraction of the window can be less than they need.
When an auto budget leaves less than an eighth of the window above that resident input, the extension raises it to seven eighths of the window and warns once.
Without `trimToTokens`, the target then leaves 7/10 of the room above the resident input.
For example, with a 49,152-token window and 34,000 resident tokens, `"auto:0.5"` rises from 24,576 to 43,008.
Little room remains in that case, so cuts are frequent and keep little history.
If the resident input does not fit in seven eighths of the window, the extension still aborts the request.
A numeric budget is never raised.

### Choosing a budget

To keep the model out of the dumb zone, set `tokenBudget` below the context size where the model gets worse.
If your model gets worse before 200,000 tokens, lower the budget.

If you omit `trimToTokens`, the default is `max(1, floor(tokenBudget * 5 / 8))`.
A 64,000-token budget therefore has a 40,000-token default target.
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

### Virtual models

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

## Session command

Use `/context-paging` to change paging for the current session only:

| Command | Effect |
| --- | --- |
| `/context-paging on` | Enable paging and recovery tools. |
| `/context-paging off` | Disable paging and recovery tools. Pi uses its normal context and automatic compaction behavior. |
| `/context-paging rotate [tokens]` | On the next request, trim to `trimToTokens` (or `tokens`) even if the context is within budget. |
| `/context-paging` or `/context-paging status` | Show whether paging is enabled or disabled. |
| `/context-paging stats` | Show saved history size, latest request input, and whole-session cache totals. |

The command does not change saved settings or stored session history.
A state change clears the remembered cut point and token accounting.
Repeating `on` or `off` does not clear this state.

Branch navigation, model changes, and manual compaction keep the session choice.
The session choice also takes precedence over a model override.
A new session, a resume, a fork, or an extension reload restores the saved settings.

### Session stats

The `stats` action is available from version 0.3.2.

Run `/context-paging stats` to show a read-only report.
These example values are illustrative:

```text
Context paging: on

SESSION — complete saved history
  Stored size          8.42 MiB
  History tokens       ~684,230

CONTEXT — latest model request
  Input tokens         128,812
  Paging budget        200,000   (64.4% used)
  Model window         272,000

CACHE — whole-session totals
  Tokens read          6,421,880
  Tokens written       384,000
```

- Stored size is the actual session-file size, including metadata. In-memory sessions have no stored-file measurement.
- History tokens use Pi's estimates for all saved messages, summaries, and edit replacements. This includes inactive branches and paged-out history.
- Input tokens describe the latest conversation request, not the next request after its response. The provider count includes cached input and excludes output.
- Without complete provider usage, the latest outgoing paging selection supplies an estimate. This estimate includes the system prompt, tool definitions, and paging notice.
- `~` marks estimates. Missing or invalid measurements show `unavailable`, not zero.
- Cache totals include saved usage from all branches, tool results, warming calls, compaction, and branch summaries. Each saved usage record contributes once.
- One missing cache component makes its whole-session total unavailable. An all-zero usage record is not a measurement.

The effective budget never exceeds the model window. With paging off, the budget shows `inactive`.
Cache traffic can exceed stored history because requests reuse the same input.
These totals describe Pi's saved usage, not a provider invoice or usage that other extensions do not save.
The stats action does not change paging state, write session entries, or call a provider.

### Footer status

In UI sessions, the extension publishes its effective state under the `context-paging` status key.
The text is exactly `paging on` or `paging off`, without ANSI styling.
Custom footers can read this value from `footerData.getExtensionStatuses()`.

The status reflects saved settings at session start, the active model's override after every model change, and the current session choice after every `on` or `off` command.
Repeated choices also publish the status.
If settings fail to load, the status shows `paging off`.
Session shutdown removes the status key. Headless sessions do not call the status UI.

## Recovery tools

| Tool | Purpose |
| --- | --- |
| `search_history` | Find compact references to history by text, file, tool, or failure state. |
| `browse_history` | Move backward, forward, or around one history item. |
| `load_history` | Load public history items by stable ID. |
| `read_context_output` | Read public text parts, list more parts, or request one native image attachment. |

Search and browse return compact references to public content.
Load and read preserve exact public text, tool-call data, and ordinary tool results.
Images use metadata and explicit attachment requests instead of base64 text.
The tools never summarize.
When paging is disabled, the tools refuse to run.

Read [the recovery tools reference](docs/recovery-tools.md) for search filters, reply limits, images, and private assistant content.

## How paging selects the window

Before each request, the extension measures the request with the provider's reported usage, or estimates it.
A request within the budget needs no cut.
When a request exceeds the budget, the extension removes whole completed turns, oldest first, until the request is at or below the target.
It never removes the active request or the newest unread tool results.
It then keeps the same cut point and the same paging notice until the request exceeds the budget again, so the provider prompt cache stays useful between cuts.
A session change, branch navigation, a fork, compaction, a context edit, or a model switch resets the cut point.

Read [how the extension selects the window](docs/how-paging-works.md) for the full rules, and [the architecture document](docs/architecture.md) for module and lifecycle details.

## More documentation

- [Settings reference](docs/settings.md): override rules, budget scaling, validation, and virtual models.
- [Recovery tools](docs/recovery-tools.md): search, reply limits, images, and private content.
- [How the extension selects the window](docs/how-paging-works.md): cuts, the paging notice, and resets.
- [Architecture](docs/architecture.md): modules and lifecycle, for contributors.
- [Changelog](CHANGELOG.md): changes in each release.
- [Contributing](CONTRIBUTING.md): development checks and the recall evaluation.

## Upgrade and removal

Upgrade installed packages:

```sh
pi update --extensions
```

Remove the package:

```sh
pi remove npm:@rochecompaan/pi-context-paging@0.4.0
```

## License

MIT
