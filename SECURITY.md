# Security

Please report a vulnerability privately through GitHub: open the **Security** tab of this repository and choose **Report a vulnerability**. Do not open a public issue for it. Only the latest version is supported.

## Design

- There is no server. The built page may not open network connections (content security policy), and it stores nothing.
- Tables are untrusted input. They are limited to 1 MB, 1,000 rows and 200 characters per cell, numbers to 12 digits before and 10 after the point, and searches to a fixed number of steps.
- Text from tables is shown as text, never as HTML. The Markdown note escapes it, the CSV export neutralises cells that a spreadsheet would run as formulas, and the command line removes terminal control characters.
- There are no runtime dependencies.

A wrong "Inconsistent" can harm a person's reputation. It is not a vulnerability, but please report it as a normal issue with the numbers; it has the highest priority.
