# Changelog

## 0.4.0

- The default `tokenBudget` is now 200,000 tokens, up from 128,000. Without an explicit `trimToTokens`, a cut now trims to 7/10 of the budget instead of 5/8, so the default target is 140,000 tokens. Set both values to keep the old behavior.
- The paging notice now says that paging is routine and does not mean the session is running out of context. It tells the model that earlier turns stay searchable, and not to stop, wrap up, or suggest a fresh session because of the notice.
- The README is shorter. The changelog is now in `CHANGELOG.md`, and the detailed rules are in `docs/settings.md`, `docs/recovery-tools.md`, and `docs/how-paging-works.md`.

## 0.3.12

- `modelOverrides` sets `enabled`, `tokenBudget`, and `trimToTokens` per model, keyed by exact `provider/modelId`. Use it to turn paging off for a model that does not call the recovery tools.
- Virtual models: a router can report the routed physical model from `route()` with the `context-paging:route` event. Paging then uses that model's context window for the request.
- `/context-paging rotate [tokens]` trims to `trimToTokens`, or to `tokens`, on the next request, even when the context is within budget. Use it after a prompt cache goes cold. A rotation that removes nothing now says whether the context is already below the target or nothing older can be removed.
- Paging no longer aborts when another extension's `context` handler rewrites a saved assistant message, for example by removing thinking text. The timestamp and tool-call IDs must stay the same.
- Paging no longer aborts when a compaction runs during a tool call and leaves a result without its call. It leaves that result out of model requests. The recovery tools still return it.
- The session projection and message token costs are cached across requests, so each request does less work in long sessions.

## 0.3.11

- `load_history`, and `search_history` with `load: true`, return items whole, smallest first, while they fit the 16 KiB reply. Before, every item over 4 KiB came back as parts.
- `read_context_output` text mode returns a JSON header block, then the page as a second block. Strings and text blocks with only `type` and `text` read as plain text without JSON escaping. Other parts read as exact JSON.
- Pages fill the 16 KiB reply instead of stopping at 2,000 characters. While text remains, the header has `next`, the exact arguments for the next read. `limit` is optional, up to 16,384.
- Without `contentIndex` or `toolCallId`, the `source` selectors read the only matching public block or tool result. Ambiguous selectors and unknown parts give errors that list the public choices.
- `historyId` can have at most 128 characters and `part` at most 512, because every page header repeats them.
- Recovery replies leave `details` empty. Everything is in `content`.
- Recovery handles in the paging notice no longer set `offset` and `limit`.

## 0.3.10

- The paging notice copies the removed conversation from the stored session: each removed user message and the final reply of the 3 newest removed turns. This is copied text, not a summary. A clipped entry names the part that holds the full text.
- The notice says that paging is not compaction, and tells the model to continue the current task.
- The copied conversation uses only the room left when every removable turn is gone, so it never makes a request fail that fits with the plain notice. A remembered notice shrinks when a later request leaves no history to remove.
- Every recovery reply has a 16 KiB limit. Large items return part handles that `read_context_output` reads exactly. Images return metadata and at most one native attachment per request, not base64 text.
- The four recovery tools exclude their own calls and results from search, browse, load, output pages, and notices. This includes wrappers such as `codemode` that called only paging tools.
- The `search_history` `tools` filter matches any listed tool.
- Text-query search previews show an excerpt around the first matching term.

## 0.3.9

- Session loads and branch changes recover saved tool exchanges with missing results after a crash, even when the assistant still reports `toolUse`.
- Paging excludes those incomplete exchanges from model requests but keeps their original messages and actual results available through recovery tools.
- Live-session calls still require results. Duplicate, mismatched, and orphan results still raise errors.
- Recovery does not change session files or add missing results.

## 0.3.8

- When a provider request fails, Pi retries it and saves an edit that removes the failed response. Paging now keeps its cut point after that edit, because the failed response was never sent.
- After that edit, paging ignores Pi's usage status until the next successful response, because Pi then estimates the whole session instead of reporting provider usage.
- Every other context edit and every compaction still resets the cut point.

## 0.3.7

- Search matches public text after newlines and ignores punctuation around identifiers.
- Loaded searches retain unloaded matches in `references` and `unloadedHistoryIds`, with at most three loaded items per call.
- The recall harness restores each question into a separate conversation so that earlier answers cannot influence later probes.
- Reports separate token use, cache use, catalog cost estimates, response time, and total task time.
- Offline restoration tests and explicit approvals guard live pilots and batches.
- The README records the isolated-probe pilot results. Evaluation code and private artifacts stay outside the npm package.

## 0.3.6

- The repository adds a development-only recall harness with fresh baseline and paging conversations before and after native compaction.
- The README records the preliminary pilot results and links to the evaluation guide.
- Evaluation code and private run artifacts stay outside the npm package.
- Production paging code is unchanged from 0.3.5.

## 0.3.5

- Paging removes the calibrated token cost of consumed recovery results when it removes those results from a request.
- Positive provider undercount uses separate resident and measured-message estimates instead of one permanent offset.
- Restored history, transient instructions, and paging notices keep their local estimates.
- The token budget, resident checks, active request checks, and newest tool exchange protection stay unchanged.
- Stored session history stays unchanged.

## 0.3.3

- Recovery tools exclude assistant thinking, redacted thinking payloads, and provider signatures from search, previews, loads, and output pages.
- Loaded assistant content uses `null` slots for omitted blocks. Original `contentIndex` values remain unchanged.
- Output pages reject private assistant blocks and saved recovery-tool replies that can contain older private data.
- Public text, tool-call data, and ordinary tool results remain exact. Stored history and normal provider-message handling stay unchanged.
- If an existing session still triggers a provider safeguard after the upgrade, start a new session. Older tool replies remain stored.
- Provider safeguards can still reject requests. This release prevents structured private content from entering new recovery replies.

## 0.3.2

- `/context-paging stats` shows a read-only session report with paging on or off.
- Saved history includes the actual file size and estimated tokens across all branches, including paged-out content.
- Latest request input uses provider usage or a marked paging estimate. The report also shows the effective budget and model window.
- Whole-session cache totals include saved usage from responses, tools, warming calls, compaction, and branch summaries.
- Missing, invalid, unsafe, or default-zero measurements show `unavailable`. Measured zero cache counts remain zero.
- Stats do not reset cuts, change paging, write history, or call a provider. Recovery and footer status stay unchanged.

## 0.3.1

- The `context-paging` extension status reports the effective state as plain `paging on` or `paging off` text.
- Session start and every `on` or `off` command publish the status, including repeated choices.
- A new session restores the saved state in the status. A settings read error publishes `paging off`.
- Session shutdown removes the status. Headless sessions do not call the status UI.
- Paging, recovery, and compaction behavior stay unchanged.

## 0.3.0

- `/context-paging on` and `/context-paging off` change paging for the current session only.
- `/context-paging` and `/context-paging status` show the current state.
- The command leaves saved settings and stored history unchanged.
- A new session, a resume, a fork, or an extension reload restores saved settings. Branch navigation keeps the session choice.
- Actual state changes clear the remembered cut point and token accounting. Repeated choices and status queries keep both.

## 0.2.1

- The README now explains context paging in simple English. It describes why compaction and handoff lose recent detail, and how a bounded window keeps the model out of the dumb zone.
- The runtime source is unchanged from 0.2.0.

## 0.2.0

- The cut point and the paging notice stay the same between budget crossings. A lower estimate does not bring removed history back.
- `trimToTokens` defaults to 5/8 of the budget. Token settings accept positive safe integers and scale for smaller model windows.
- Custom-started turns and partly cut turns keep valid cut points after completion.
- A cut point without a stable key moves back only within the budget. Missing or ambiguous keys use stateless selection toward the budget.
- Successful lifecycle changes reset the cut point. Canceled navigation keeps it.
- Outgoing-only instructions no longer hide an earlier valid turn anchor.
- Error wording now separates resident input from the retained request and the paging notice.

### Earlier fixes in this release

- Provider-backed accounting handles restored raw history and outgoing-only instructions. It does not count resident input twice.
- Raw history keeps interrupted turns and their actual results. Provider requests omit those exchanges after the extension validates their results.
- Normal incomplete exchanges and malformed results keep strict validation.

This release does not change the accounting further.
The extension does not yet let the model choose which history to remove.
