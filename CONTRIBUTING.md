# Contributing

Issues and pull requests are welcome. For a verdict you think is wrong, include the row as printed, the settings, and, if you can, a small dataset that produces the numbers.

1. `npm ci`
2. Make the change, with a test that fails without it.
3. `npm run check` and `npm run test:e2e` must pass.

Ground rules:

- A false flag is the worst possible bug. In doubt, the code must not flag.
- No floating point in decisions about means, SDs or percentages.
- New rules need a source or a proof in `docs/methods.md`, and a comparison with brute force where that is possible.
- Do not add runtime dependencies.
- Wording stays neutral. Do not name real papers or people as examples of errors in issues, tests or documentation; use synthetic numbers or the examples of the methods papers.
