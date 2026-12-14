# How the extension selects the window

**Measurement.** If the provider reported token usage for the previous response, the extension uses that usage.
Otherwise, it estimates the request.
The system prompt and tool definitions count once.

**Validation.** Before any cut, the extension validates the request.
It does not send aborted or errored assistant exchanges to the model.
Those exchanges and their actual results stay in the stored history and the recovery tools.

When a session loads or changes branches, paging also treats saved tool calls with missing results as interrupted.
It excludes those incomplete exchanges from model requests but keeps their recorded messages and actual results available through recovery tools.
It does not change session files or add missing results.
New tool calls in a live session still require results.

A compaction can run while a tool call is still running, for example when an extension tool compacts the session.
Pi then summarizes the call but keeps its result, so the result has no call before it.
Paging leaves such results out of model requests when they directly follow a compaction or branch summary.
The recovery tools still return them with their calls.

Another extension's `context` handler can rewrite a saved assistant message before paging sees it.
For example, pi-tool-display saves a label in thinking text and removes it before each model call.
Paging still treats such a message as saved, and keeps it with its tool results, when its timestamp and complete list of tool-call IDs match exactly one saved assistant message.
No other message sent to the model may have the same timestamp and tool-call IDs.
The message must also keep its saved order relative to the messages that paging matches exactly.
A rewrite that changes the timestamp or the tool-call IDs, or moves the message out of that order, is not recognized.
Paging estimates the token cost of a rewritten message locally instead of using its measured cost.

Duplicate, mismatched, and other orphan results still raise errors.

Pi sets the reply limit from the token usage saved on one assistant message in the request, plus estimates of the messages after it.
That usage was measured on the request that produced the reply.
When paging or an earlier extension's `context` handler later removes or shortens messages before that reply, the usage still counts them, and Pi would leave too little room for the reply.
So paging records the size of each request sent, in a small `context-paging-request-size` entry in the session, so the record survives a restart.
It records sizes even while paging is off, so a later trim can still correct replies made in the meantime.
In the next request, it lowers the usage of each kept reply by how much the messages before that reply have shrunk.
Paging does this in a `context_with_system` handler, after all `context` handlers have run, so it sees the whole request, system messages included, and leaves them where they are.
Extensions can still change which reply Pi reads, so each reply gets its own value.
System messages count once, merged the way Pi sends them to most providers, so a changed system message does not look like removed history.
Messages added after a reply change nothing. Content a provider may leave out counts for nothing: messages Pi does not send, such as `!!` shell output; error and aborted replies, which Pi drops before sending; images, which Pi may replace with a placeholder; and thinking, which many providers leave out of earlier turns.
A reply that shares its timestamp with another reply keeps its measured usage.
A reply with no record, for example from a session saved by an older version, keeps its measured usage. The reply limit can then stay too small, but never too large. A session that already stalled before this fix stays stalled, because Pi drops the cut-short replies that would get records. Start a new session in that case.
Paging never raises the usage, so Pi's estimate can only fall. Only the request changes. The session keeps the measured usage.

**The cut point.** A request within the budget needs no cut and no notice.
When a request exceeds the budget, the extension removes the oldest history until the request is at or below the target.
The size of the paging notice counts as part of the request.
The extension then remembers the cut point (the architecture document calls it the frontier).

The extension reuses the same cut point and the same notice until the request exceeds the budget again.
A request that is equal to the budget, or between the target and the budget, does not move the cut point.
A lower estimate never brings removed history back.

**The paging notice.** The notice says that this is context paging, not compaction, and that nothing was summarized.
It tells the model to continue the current task.
It gives the most recent removed history ID and a handle for the last removed tool output.

The notice also copies the removed conversation from the stored session.
It shows each removed user message and the final reply of the 3 newest removed turns.
The final reply is the last assistant message in the turn with public text. Thinking and tool calls stay out.
Turns that are only partly removed add nothing, because their request stays in the window.
Each entry shows its history ID.
An entry longer than 6,000 characters (UTF-16 code units) is clipped. The clipped entry names the `read_context_output` part with the full text.

The copied conversation is at most 32,000 characters, or 10% of the budget at 4 characters per token if that is smaller.
It also fits in the room that is left when every removable turn is gone.
A request that fits with the plain notice therefore never fails because of the copied conversation.
When user messages do not fit, the notice counts them and says how to find them.
If the stored history cannot be read, the notice has no copied conversation.

One case changes the notice without a new cut.
If a later request exceeds the budget and no removable history is left, the extension shrinks the copied conversation before it reports an error.
It keeps the smaller notice until the next cut.

**Why the cut point is stable.** The same cut point means that each request starts with the same messages as the last one.
This keeps the provider prompt cache useful between cuts.
The guarantee holds for ordinary append-only history with stable resident input.

Two special cases exist for very large tool results.
When the newest tool result is too large for the budget, the extension keeps it in full for one call. It also changes the notice.
When it is too large for the model window, the extension replaces it with a recovery reference.
These two cases, resets, and message edits by other extensions can change the start of the request.

**Protected content.** The extension never removes the active request or the newest unread tool results.
Protected content can keep the request above the target.
That is not an error while the request is within the budget.
If the protected content alone is above the target, one cut removes every completed turn.

**Whole units.** The extension removes whole completed turns, oldest first.
Inside the active turn, it can remove older model exchanges, but never the current request or the unread tool results.
A partly cut turn keeps its request and the exchanges that survived the cut.
A later cut removes that completed remainder as one unit.

**Stable keys.** Each cut point uses stable history IDs, not positions in a list.
A few history items have no stable key.
If a cut ends at such an item, the cut point moves back to the last removed item that has a key.
The items after that point stay in the request.
If the request and the notice together fit the budget, this moved-back cut stays stable.

Two cases have no stable cut point.
The first case is a missing or ambiguous history key.
The second case is a moved-back cut that does not fit the budget.
In these cases, the extension selects history for that one request only, toward the budget.
It does not remember that selection.
It never removes extra history only to find a key.

**Resets.** These events reset the cut point: a session change, branch navigation, a fork, compaction, a context edit, or a model switch.
The exception is the edit Pi saves before it retries a failed request, which only removes the failed response.
A Pi restart also loses the cut point, because the cut point lives only in memory.
Canceled operations do not reset it.
A fallback in token accounting does not reset it either.

**Error wording.** After a legal cut, `RESIDENT_INPUT_TOO_LARGE` can report `Resident and retained request estimate`.
That wording means the retained request and the paging notice, not only resident input.
The resident-only precheck still reports `Resident input estimate`.
The wording does not change the accounting or the recovery policy.

**Compaction.** The extension cancels automatic compaction while it is enabled.
Manual compaction remains available.
A successful manual compaction resets the cut point.

Read [the architecture document](architecture.md) for module and lifecycle details.
