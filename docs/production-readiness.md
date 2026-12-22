# Production readiness

Status: version 0.1, usable for real reviews by one person at a time. An honest account of what was and was not checked:

| Area                                             | State                                                                                                                                                                                   |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Correctness of GRIM, GRIMMER, DEBIT, percentages | Compared with full enumeration for small n in both directions, and with the worked examples of the original papers. See [methods.md](methods.md).                                       |
| p-values                                         | Compared with closed forms and 50-digit references. Not compared with statcheck output.                                                                                                 |
| Browsers                                         | Automated tests run in Chrome (locally). The CI workflow (Chromium on Linux) is configured but has not run yet. Firefox and Safari were not tested. Node was tested in version 24 only. |
| Accessibility                                    | axe finds no violations at 1280 and 390 px. Not tested with a screen reader or by disabled users.                                                                                       |
| Size                                             | At most 1,000 rows and 1 MB. No performance measurement was made on slow devices.                                                                                                       |
| Security                                         | No server, no network requests, no storage. Content security policy in the built page. Exports neutralise spreadsheet formulas and Markdown. See [SECURITY.md](../SECURITY.md).         |
| Expert review                                    | No statistician or methodologist outside the project has reviewed it yet.                                                                                                               |
| Distribution                                     | Not published on npm; no hosted copy. Run it from a clone.                                                                                                                              |

Before relying on a flag, check the assumption behind it: the values are whole numbers (or averages of whole-number items), and n is the number of answers behind that very value.
