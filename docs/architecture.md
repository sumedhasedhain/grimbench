# Architecture

One core, two front ends, no runtime dependencies and no server.

```
index.html + src/web/   browser interface     \
                                               > src/core/ (pure functions, no I/O)
src/cli.ts              command line (Node)   /
```

| File                       | Responsibility                                                              |
| -------------------------- | --------------------------------------------------------------------------- |
| `src/core/decimal.ts`      | Parses reported numbers; rounding intervals; exact integer helpers          |
| `src/core/descriptives.ts` | GRIM, GRIMMER, DEBIT, percentages, in `BigInt`                              |
| `src/core/dist.ts`         | Upper tails of t, F, chi-square, z and r                                    |
| `src/core/pvalue.ts`       | Range of p for a rounded statistic; reading reported p-values               |
| `src/core/check.ts`        | `checkRow`: validates a row, runs what applies, words the result and causes |
| `src/core/table.ts`        | Reads pasted or CSV tables, with limits                                     |
| `src/core/report.ts`       | Annotated CSV and Markdown note                                             |
| `src/web/main.ts`          | Grid, import, settings, downloads                                           |
| `src/web/detail.ts`        | Explanation of the selected row, with the ruler                             |
| `src/web/map.ts`           | GRIM map                                                                    |

## Decisions

- **Text in, integers inside.** Cells stay text until `parseReported` turns them into an integer and a number of decimals. This keeps 5.20 apart from 5.2.
- **Five verdicts.** "Consistent", "Inconsistent", "Depends", "No power" and "Not checked" are separate, so that silence is never read as approval. Unreadable cells are errors, not inconsistencies.
- **Doubt never flags.** Search limits, tolerances and unknown directions resolve towards not flagging. What a row leaves unstated (data type, number of tails, SD formula, whether whole df are exact) leads to "Depends" (`unlessUnstated` in `check.ts`), which is not counted, exported or signalled as a finding. The one convention that is taken for granted is that printed digits were rounded, not cut off, because the published tests are defined that way; the explanation says when cutting off would fit.
- **A paste never reinterprets a number.** Cells pasted into the grid are split at tabs only and change only their own columns. An imported comma-separated table is refused unless every row is as wide as the header; neighbouring cells that could still be one number are named in a note.
- **One `checkRow` for both front ends**, so the page and the command line cannot disagree.
- **No framework.** The page is a table, a panel and a canvas. Text reaches the page only as text nodes, and the built page has a content security policy that forbids network connections.
- **Nothing is stored.** Manuscripts under review are confidential, so the page keeps no local copy. The browser asks before a filled table is closed.
