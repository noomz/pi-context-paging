# Recovery tools

The [README](../README.md#recovery-tools) lists the four tools.
This page describes search and loading, reply limits, images, and private assistant content.

## Search, filters, and loading

Search indexes actual public text, including words after newlines.
It ignores punctuation around identifiers but preserves separators inside identifiers and paths.
A text query returns a short excerpt around the first matching term in the public search text.
This can show matching tool output instead of the start of the assistant response.
An ellipsis (`…`) marks a clipped end.
Browse previews and empty-query search previews still start at the beginning.

The `tools` filter matches any listed tool name.
For example, `tools: ["bash", "codemode"]` matches a turn that used either tool, or both.
An omitted or empty list adds no tool restriction.
The text query and other filters still apply.
The `files` filter requires every listed file.

With `load: true`, `search_history` returns all requested `references` and loads at most three `items`.
The `unloadedHistoryIds` array lists the other matches in search order.
Use `load_history` to load those IDs, at most three per call.

## Reply limits and large items

Every text reply has a 16 KiB limit, measured as serialized UTF-8 bytes.
The limit covers the complete tool result, including metadata and JSON escaping.
Replies put everything in `content` and leave `details` empty, so no copy uses up the limit.
Requested items load whole, smallest first, while they fit the shared reply budget. The reply keeps the requested order.
A large item does not prevent a smaller item from loading. Items with images stay deferred.

A deferred item contains `id`, `kind`, `deferred: true`, and part descriptions with read handles.
It also contains `totalParts`, `nextPartOffset`, and a `readParts` handle.
If `nextPartOffset` is not `null`, pass `readParts` to `read_context_output` to get the next descriptions.
Repeat with the returned `nextOffset` until it is `null`.
To list every part from the start, use `mode: "parts"` with `offset: 0`.
Oversized reference metadata becomes `{ historyId, detailsDeferred: true }`. The ID remains loadable.

Each part handle contains a `historyId` and a `part` path into the public item.
For example, this call reads a stored user string:

```json
{"historyId":"abc123","part":"/userMessage/content"}
```

Default text mode returns two text blocks.
The first block is a JSON header. For a 40,000-character user message, the first header is:

```json
{"historyId":"abc123","part":"/userMessage/content","format":"text","offset":0,"nextOffset":16092,"totalCharacters":40000,"next":{"historyId":"abc123","part":"/userMessage/content","offset":16092}}
```

The second block is the page itself, without JSON escaping. An empty page has no second block.
The format is `text` for strings and for text blocks that have only `type` and `text`. Their pages contain the plain text.
Other parts have the format `json`. Their pages contain exact JSON.
Offsets count UTF-16 code units, as JavaScript string offsets do.
A page fills the byte limit unless `limit` is smaller. The largest `limit` is 16,384 code units.
Pages never split a Unicode surrogate pair. If the next character needs two code units and `limit` is one, increase `limit`.
Each header repeats `historyId` and `part`, so `historyId` can have at most 128 characters and `part` at most 512. Handles from the extension are much shorter.
While text remains, the header has `next`, the exact arguments for the next read. Pass it unchanged to recover the full value without gaps.

The older `source: "assistant"` and `source: "toolResult"` selectors still work.
Without `contentIndex`, `source: "assistant"` reads the turn's only public text block. A turn without text blocks and with only one public block reads that block.
Without `toolCallId`, `source: "toolResult"` reads the turn's only public tool result.
In other cases, the error lists the public choices. An unknown part gives an error that lists the item's public parts.
These lists shorten long values and omit choices past a size limit. Use `mode: "parts"` for the complete list.
Do not combine these selectors with a `part` handle.

## Images

Image parts contain metadata and a read handle with `mode: "image"`.
Pass that handle to `read_context_output` to receive one native Pi image attachment.
The image bytes do not enter text replies or search previews.
Text reads of image-containing values return image metadata with attachment handles instead of base64.

The 16 KiB limit applies to the image response's text and metadata, not its native attachment.
Each request returns at most one image. Normal provider image limits still apply.
Image mode does not accept text-page offsets or limits.
This feature does not export original files, resize images, or crop them.

## Private assistant content

Recovery tools exclude assistant thinking blocks, redacted thinking payloads, and provider signatures.
Search does not index these values, and previews do not show them.
Only public assistant text and ordinary tool-call blocks enter the recovery view.
Unknown assistant block types also stay out of this view.

All four recovery tools exclude their own calls and results from search, browse, load, and output pages.
Turns with only paging activity do not appear in recovery.
Mixed turns retain their public assistant text and ordinary work.
Their tool, file, and failure filters describe only the retained work, including any interrupted response.

Wrappers such as `codemode` also stay out of recovery when Pi records a complete, nonempty list of exclusively paging-tool calls.
This uses the host's `nestedCalls` record, not script text or tool-owned previews.
Mixed wrappers and wrappers with missing, incomplete, empty, or malformed required records stay readable.
Pi records nested tool metadata, not separate child outputs. Paging output inside mixed wrappers therefore remains readable.
The record does not describe arbitrary script computation or non-tool model work.

Loaded assistant content uses `null` for each omitted block.
These slots preserve the original array indices.
The page reader uses those original `contentIndex` values and rejects reads of omitted blocks.
It also rejects calls and results from the four recovery tools. Older saved replies can contain private assistant data.
The original history item remains the source for public output.

This filter does not change stored history or the normal provider-message format.
It does not remove matching words or fields from user text, tool arguments, or ordinary tool results.
The filter reduces accidental internal-reasoning extraction, but provider safeguards can still reject a request.
Previously returned private content can remain in an existing session.
A new session avoids replay of those older tool replies.
