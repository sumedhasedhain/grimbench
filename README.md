# grimbench

Checks whether the means, SDs, percentages and p-values in a paper are arithmetically possible, a whole table at a time, and shows why a value is not.

If 28 people answer on a whole-number scale, their mean can be 5.18 or 5.21, but never 5.19. Checks like this need nothing but the published numbers. grimbench is for peer reviewers, meta-analysts, students, and authors who want to find a slip before their reviewers do.

![The table with five inconsistent rows, the explanation of the first and the GRIM map](docs/screenshots/main.png)

**An inconsistency is a reason to ask, not evidence of misconduct.** Missing answers, typing errors and rounding are common causes, and grimbench lists them next to every flag.

## Quick start

You need [Node.js](https://nodejs.org/) 22.18 or later.

```sh
git clone https://github.com/sumedhasedhain/grimbench.git
cd grimbench
npm ci
npm run build
npm run preview
```

Open <http://localhost:4103> and choose **Load the example**. The table never leaves your browser.

On the command line:

```sh
node dist-cli/cli.js examples/synthetic-study.csv
node dist-cli/cli.js my-table.csv --format md > note.md
node dist-cli/cli.js my-table.csv --rounding half-even --format csv > checked.csv
```

The exit status is 0 without inconsistencies (rows marked "Depends" do not count), 1 with at least one, and 2 if something could not be read. [Real output for the example](docs/evidence/cli-output.txt).

## The table

Fill in what the paper gives; each row runs every check it has the numbers for. Paste cells into the grid, paste a whole table with **Paste or import a table**, or open a CSV or TSV file. Columns can be in any order, and common names such as `M`, `Std. Dev.` or `p-value` are recognised.

| Column                            | Meaning                                                                                                                                                    |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `label`                           | Your name for the row                                                                                                                                      |
| `n`                               | Number of people behind the value                                                                                                                          |
| `items`                           | Items averaged per person, for scales. Empty means 1                                                                                                       |
| `data`                            | `integer`, `binary` for 0/1 or yes/no, or `continuous`, which turns the checks of means off. Needed before a mean or percentage can be called inconsistent |
| `mean`, `sd`                      | Exactly as printed. 5.20 says more than 5.2                                                                                                                |
| `percent`                         | A share of n                                                                                                                                               |
| `test`, `df1`, `df2`, `statistic` | t, F, chi2, z or r. For r, `df1` is the number of pairs minus 2                                                                                            |
| `tails`                           | `two` or `one`, if the paper says                                                                                                                          |
| `p`                               | `.032`, `< .001` or `> .05`                                                                                                                                |

| Check      | Needs                    | Question                                                              |
| ---------- | ------------------------ | --------------------------------------------------------------------- |
| GRIM       | n, mean                  | Can n whole numbers have this mean?                                   |
| GRIMMER    | n, mean, sd              | Can they have this mean and this SD together?                         |
| DEBIT      | n, mean, sd, binary data | Does the SD follow from the share of ones?                            |
| Percentage | n, percent, binary data  | Is this a whole number out of n?                                      |
| p-value    | test, df, statistic, p   | Does p follow from the statistic, given that all of them are rounded? |

**Depends** means that the numbers would be inconsistent only under an assumption that your row does not state: that the data are whole numbers, that a percentage counts people, that a test is two-tailed, that the SD divides by n - 1, or that whole-number degrees of freedom of a t or F test are exact. The explanation names the assumption. Such rows are not counted as inconsistent, do not change the exit status and do not appear as findings in the note for the authors.

![A row without a data type: inconsistent only if these are whole-number data](docs/screenshots/depends.png)

A flagged mean or percentage comes with the nearest possible values as fractions, a flagged SD with the nearest possible SDs:

![A flagged SD: for each possible total, the sum of squares would have the wrong parity](docs/screenshots/grimmer-explained.png)

**Rounding** is your choice: up or down at 5 (the permissive default), half up, half to even, or truncated. If a value fails only because of a strict choice, the explanation says so. If the paper states whether SDs divide by n - 1 or n, choose that too.

**No power** means that every value would pass, so passing says nothing. With two decimals this is the case for means from 100 values on. The map shows it for all smaller sizes:

![Map of possible and impossible endings for 1 to 100 values](docs/screenshots/grim-map.png)

**Exports:** the table with a verdict, the nearest possible values and an explanation per row (CSV), and a neutral note with questions for the authors (Markdown, [example](docs/evidence/reviewer-note.md)).

It also works on a phone: [screenshot](docs/screenshots/mobile.png).

## How it works

A printed number is kept as an integer plus its number of decimals, and turned into the interval of values it can stand for. The checks of means, SDs and percentages use exact integer arithmetic. The GRIMMER check tries every total that fits the mean and uses an exact criterion for which sums of squares n whole numbers can have. The tests compare it with a complete enumeration of small datasets, in both directions.

[Methods, proofs and sources](docs/methods.md) · [Architecture](docs/architecture.md) · [Production readiness](docs/production-readiness.md)

## Limits

- An empty `items` means 1. For the average of several items, fill it in, or a correct mean can be flagged.
- Digits are taken as rounded, as in the published tests. If they were cut off, a correct value can be flagged; the explanation says when cutting off would fit.
- Means and SDs can be checked only for whole-number data, or averages of whole-number items. You have to say which rows are.
- n must be the number of answers behind that very value. Missing answers are the most common reason for a false alarm.
- Spreadsheets change zeros. A dropped zero (5.20 shown as 5.2) makes a check weaker, never stricter; shortened degrees of freedom lead to "Depends". An added zero (5.2 shown as 5.20) makes it stricter and can cause a false flag. Format cells as text and compare them with the paper.
- Commas inside numbers are refused, because 1,028 could also be two cells. A comma-separated table needs a header row.
- The minimum and maximum of a scale are not used, so a mean of 9.00 on a 1 to 7 scale passes.
- Weighted, adjusted or model-based means cannot be checked this way.
- Numbers must be typed or pasted; nothing is read from a PDF.
- At most 1,000 rows and 1 MB at a time, n up to 10,000,000, decimal points only.

## Alternatives

- The [Error detection](https://errors.shinyapps.io/scrutiny) web app ([source](https://github.com/lhdjung/shiny_scrutiny)) is the closest equivalent. It runs GRIM, GRIMMER or DEBIT on an uploaded CSV, with rounding options, plots and downloads, and adds duplicate detection and tests of neighbouring values, which grimbench does not have. It is built on [scrutiny](https://cran.r-project.org/package=scrutiny), an R package that is the better choice for work in R.
- [statcheck](https://cran.r-project.org/package=statcheck) finds test results written in APA style in a text and recomputes their p-values. It saves you the typing; grimbench takes numbers from any table or style, but you have to enter them.
- [MetricGate's GRIM calculator](https://metricgate.com/docs/cage-ratio-grim-test/) checks tables of means and shows the nearest achievable mean.

What grimbench adds: means, SDs, percentages and p-values are checked together in one editable table; it runs on your own machine without R; there is a command line; and it writes a neutral note for the authors.

## Development

```sh
npm run dev            # http://localhost:4103
npm run check          # format, lint, types, unit tests, build
npm run test:e2e       # Playwright with installed Chrome, port 4203
npm run screenshots
```

[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md) · [MIT licence](LICENSE)
