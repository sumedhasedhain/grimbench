# Methods and sources

Every verdict on a mean, SD or percentage is decided with integers of unlimited size (`BigInt`). Floating point appears only in p-values and in the printed illustrations.

## What a printed number stands for

`5.19` is stored as 519 hundredths. The unrounded value it came from lies in an interval that depends on the rounding convention:

| Setting            | 5.19 stands for                              |
| ------------------ | -------------------------------------------- |
| `either` (default) | 5.185 to 5.195, both ends included           |
| `half-up`          | 5.185 included, 5.195 excluded               |
| `half-even`        | ends included only if the last digit is even |
| `truncate`         | 5.19 included, 5.20 excluded                 |

The default is the choice Brown and Heathers made in their own survey: they "conservatively allowed numbers ending in exactly 5 at the third decimal place to be rounded either up or down". It also covers software that stores a tie slightly too low. Conventions treat negative numbers as mirror images of positive ones.

## GRIM

Source: Brown, N. J. L., & Heathers, J. A. J. (2017). The GRIM test. _Social Psychological and Personality Science_, 8(4), 363-369. [doi:10.1177/1948550616673876](https://doi.org/10.1177/1948550616673876). Read in the preprint version, [doi:10.7287/peerj.preprints.2064v1](https://doi.org/10.7287/peerj.preprints.2064v1).

The mean of n whole numbers is T / n for a whole number T. For a score that averages L items it is T / (nL). The value is consistent if some whole T lies in the interval multiplied by nL.

Power: with D decimals, every ending can occur once nL is at least 10^D (preprint, p. 8). The app then says "No power" and does not call the value consistent. For a percentage the limit is 10^(D+2), because a percentage is a proportion with two more decimals (preprint, footnote 4).

Known answers in `test/known-answers.test.ts`: 5.19 with n = 28; 3.87 with n = 27; 6.28 with n = 52; 3.77 with n = 21 and three items; 29.1% of 847; the tie 3.125 with n = 88; truncation of 135/37; five items with 25 people. The preprint says a total of 297 gives 3.125 with n = 88. That total is 275 (297/88 is 3.375); the tests use 275.

## GRIMMER

Sources: Anaya, J. (2016). The GRIMMER test. [doi:10.7287/peerj.preprints.2400v1](https://doi.org/10.7287/peerj.preprints.2400v1). Allard, A. (2018). [Analytic-GRIMMER](https://aurelienallard.netlify.app/post/anaytic-grimmer-possibility-standard-deviations/).

Let y be the whole-number total of each person over L items, T the sum of all y and Q the sum of all y². Then

    variance = (nQ - T²) / (n (n - 1) L²)      sample SD
    variance = (nQ - T²) / (n² L²)             population SD

The reported pair is consistent if, for some T that fits the mean, there is a whole Q that fits the SD and that n whole numbers can really produce. **Every** T that fits the mean is tried. Using only the rounded product of mean and n gives false flags, as documented in [scrutiny issue 80](https://github.com/lhdjung/scrutiny/issues/80); its example is a regression test here.

### Which pairs (T, Q) can n whole numbers produce?

Two conditions are always necessary: Q and T are both odd or both even (Allard), and Q is at least its minimum, reached when the numbers are as equal as possible.

- **n = 5: these two are sufficient.** Adding a constant to all numbers keeps both conditions, so take T from 0 to 4. Set one number aside: x = 1, 0, 1, 0, 1 for T = 0, 1, 2, 3, 4. The other four must have the odd total T - x, and by the next case they can reach every Q of the right parity from ((T - x)² + 3) / 4 upwards. That starts at the minimum for T = 1 to 4, and at Q = 2 for T = 0, where Q = 0 is five zeros.
- **n > 5: sufficient, by induction.** Set aside one number equal to T / n rounded down. The minimum for the rest is exactly the old minimum minus that square, and parity carries over.
- **n = 4, T odd: sufficient.** 4Q - T² leaves remainder 3 when divided by 8, so it is a sum of three odd squares u² + v² + w² (Legendre's three-square theorem). The numbers (T ± u ± v ± w) / 4 with an even number of minus signs have total T and sum of squares Q; choosing the sign of u makes them whole.
- **n = 4, T even:** the same construction works exactly when Q - (T/2)² is a sum of three squares, that is, not of the form 4^a (8b + 7).
- **n = 3:** one number is tried after another; the other two must satisfy the next case.
- **n = 2:** 2Q - T² must be a perfect square.

Anaya notes that n = 2, 3 and 4 have no simple pattern; the cases above settle them.

If the searches for one row pass 50,000 steps, or those for a whole table 1,000,000, the result is "Not checked", never a flag. "No power" is shown when the SD interval always spans at least two consecutive whole Q.

Known answers: Anaya's list of possible variances for N = 5 and Table 1 (population variances); the examples in the vignette of the R package [scrutiny](https://cran.r-project.org/web/packages/scrutiny/vignettes/grimmer.html), with one and three items.

### Brute-force validation

`test/bruteforce.test.ts` compares the results with real datasets. The oracle in `test/oracle.ts` shares no code with the app: it lists all sums and sums of squares of n whole numbers, computes the statistics and prints them under each rounding rule.

- GRIM: every mean from 0 to 1.5 with 0 to 2 decimals, n x items from 1 to 130, four conventions. Both directions.
- Sums of squares: every (T, Q) for n from 1 to 10, with Q up to 150 (n up to 4) or 70.
- GRIMMER: every mean from 0 to 1 and SD up to 1.6 for n from 2 to 9 with one or two items (also n = 4 and 5 with three items, n = 12 and 16 with one), both SD formulas, four conventions. Both directions; each "possible" must name a dataset that exists.
- DEBIT: every mean and SD with two decimals for n from 2 to 40.
- 20,000 random samples with n up to 141 and 6,000 random test results, printed correctly, must never be flagged. Neither must 2,000 random Welch-type results with df rounded or cut off to whole numbers.

## DEBIT

Source: Heathers, J. A. J., & Brown, N. J. L. (2019). DEBIT: A simple consistency test for binary data. [osf.io/5vb3u](https://osf.io/5vb3u/).

For 0/1 data with k ones, the sample SD is sqrt(k (n - k) / (n (n - 1))). The pair is consistent if one and the same k fits both the mean and the SD.

Known answers: Table 1 (N = 163), 127 of 280, Figure 1 (15 of 100), and the range 396 to 422 for an SD of 0.37 with N = 2,500. Two remarks in the manuscript could not be reproduced and are not used. For a mean of 0.19 and an SD of 0.35 it mentions a solution at N = 15, but a mean printed as 0.19 implies an SD of at least 0.388 at any N. It also says the mean should be about 0.38 or the SD about 0.14; the formula gives a mean of about 0.14 or an SD of about 0.39.

## p-values

The printed statistic stands for an interval, so it gives a range of p-values. A result is flagged only if that range and the interval of the reported p do not touch. Degrees of freedom printed with decimals are treated as rounded too and sampled at five points. A tolerance of 1e-8 (relative) can only prevent flags. Degrees of freedom of t and F can be fractions (Welch, Greenhouse-Geisser) that were shortened for printing. If a result does not fit the printed df but fits somewhere in the interval that covers rounding and cutting off (3.5 to 5 for a printed 4), the verdict is "Depends". For r and chi-square, whole df are exact. If the number of tails is not stated, a result that fits only a one-tailed test is "Depends" too. `p < .000` is read as .000. For one-tailed t, z and r, either tail is accepted, because the predicted direction is unknown. F and chi-square always use the upper tail. For r, df1 is the number of pairs minus 2.

Formulas, from the [NIST Digital Library of Mathematical Functions](https://dlmf.nist.gov/):

- log-gamma: Stirling series, 5.11.1, after shifting the argument above 15;
- incomplete beta (t, F, r): continued fraction 8.17.22, with the symmetry 8.17.4;
- incomplete gamma (chi-square, normal): series 8.7.1 and continued fraction 8.9.2.

Validation in `test/dist.test.ts`:

| Reference                                                                                                                                                                                                                                                                                         | Distributions                                         | Agreement                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------- |
| Abramowitz & Stegun (1964), p. 954, printed to 15 or more decimals                                                                                                                                                                                                                                | normal                                                | 5e-14                       |
| NIST/SEMATECH e-Handbook, critical values printed to 3 decimals ([t](https://www.itl.nist.gov/div898/handbook/eda/section3/eda3672.htm), [F](https://www.itl.nist.gov/div898/handbook/eda/section3/eda3673.htm), [chi-square](https://www.itl.nist.gov/div898/handbook/eda/section3/eda3674.htm)) | t, F, chi-square                                      | within the printed rounding |
| Closed forms                                                                                                                                                                                                                                                                                      | t (1 and 2 df), chi-square (2 df), F (2 numerator df) | 1e-10 relative              |
| 168 values computed with mpmath at 50 digits (`scripts/reference.py`)                                                                                                                                                                                                                             | all five                                              | 1e-10 relative              |

Published tables for t, F and chi-square do not have enough digits to show 1e-8; that accuracy rests on the closed forms and mpmath. With a million degrees of freedom the test requires 1e-8.
