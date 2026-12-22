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
- **Four verdicts.** "Consistent", "Inconsistent", "No power" and "Not checked" are separate, so that silence is never read as approval. Unreadable cells are errors, not inconsistencies.
- **Doubt never flags.** Search limits, tolerances and unknown directions all resolve towards not flagging.
- **One `checkRow` for both front ends**, so the page and the command line cannot disagree.
- **No framework.** The page is a table, a panel and a canvas. Text reaches the page only as text nodes, and the built page has a content security policy that forbids network connections.
- **Nothing is stored.** Manuscripts under review are confidential, so the page keeps no local copy. The browser asks before a filled table is closed.
