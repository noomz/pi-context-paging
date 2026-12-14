# Contributing

## Development

Requirements:

- Node.js 22.19.0 or newer
- npm

Run all checks:

```sh
npm ci
npm run typecheck
npm test
npm run check:package
```

Run the performance benchmark:

```sh
npm run bench
```

## Recall evaluation

The development-only [recall harness](docs/evals/full-budget-recall.md) compares baseline Pi with paging.
Stages A and B use separate source conversations.
Each question runs in its own restored conversation, so that sibling probes cannot share answers or recovery results.
The harness records token use, cache use, catalog cost estimates, response time, and total task time.
Catalog estimates are not billed costs.

From a source checkout, run the offline preview after `npm ci`:

```sh
npm run eval:recall -- --dry-run
```

The preview sends no provider requests.
Live pilots and batches each require separate user approval.
Read the evaluation guide for preparation, limits, and result interpretation.

The isolated-probe pilot on October 7, 2026 used `openai-codex/gpt-6-luna` with `xhigh` reasoning.
Its native context window was 272,000 tokens. Paging used a 128,000-token budget and an 80,000-token trim target.
The harness source tree is included in [`f10f216`](https://github.com/rochecompaan/pi-context-paging/commit/f10f2161a8e9c868fd8dc9474b0acab288293bb4).

| Stage | Baseline known facts | Paging known facts |
| --- | --- | --- |
| A: before baseline compaction | 5/5 | 5/5 |
| B: after baseline compaction | 0/5 | 5/5 |

All 24 probe forks finished, both stage gates passed, and all four unknown controls passed.
Each correct paging answer had matching recovery-tool evidence, including both revised decisions.

These results are preliminary. One matched pair per stage does not establish general recall, speed, or cost advantages.
Sibling probes share source preparation and are not independent session samples.
The harness does not inspect opaque model reasoning.
Earlier shared-probe scores are not directly comparable with this isolated-probe pilot.
