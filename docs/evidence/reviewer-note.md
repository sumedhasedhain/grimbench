# Note on the arithmetic of reported statistics

This note lists reported values that could not be reproduced from the other numbers given with them. It is a request for clarification. An inconsistency does not show misconduct or that a conclusion is wrong; typing errors, missing answers and rounding are common causes.

Checked: 12 rows, 5 inconsistent, 6 consistent, 1 without power. Settings: rounding: up or down at 5 (permissive); SD formula not stated.

## Row 1, Synthetic: condition A rating

Reported: n 28, data integer, mean 5.19, sd 1.34

- **GRIM.** No total of 28 whole-number values gives a mean printed as 5.19.
  - 5.19 x 28 = 145.32, but whole-number values must add up to a whole number.
  - Nearest possible: 5.18 (145/28 = 5.1786) or 5.21 (146/28 = 5.2143).
  - Common innocent causes: The variable was measured in fractions, such as weight or time. Some answers are missing, so this mean rests on a smaller n than the one given. The score averages several items, or allows halves or other fractions. The value was rounded twice, truncated, or mistyped, or a spreadsheet added a zero (5.2 became 5.20). The mean is weighted or adjusted (for example, a marginal mean from a model).

## Row 4, Synthetic: recall errors

Reported: n 25, data integer, mean 2.6, sd 2.05

- **GRIMMER.** No 25 whole-number responses give both a mean printed as 2.6 and an SD printed as 2.05.
  - The values are whole numbers, so their squares also add up to a whole number, and that sum is odd exactly when the total is odd.
  - Total 64: the squares would have to add up to between 264.21 and 265.19. That leaves only odd sums, but the total is even.
  - Total 65: the squares would have to add up to between 269.37 and 270.35. That leaves only even sums, but the total is odd.
  - Total 66: the squares would have to add up to between 274.61 and 275.59. That leaves only odd sums, but the total is even.
  - The value does fit if the digits were cut off instead of rounded.
  - Nearest possible: 2.04 (2.0429 before rounding) or 2.06 (2.0591 before rounding).
  - Common innocent causes: The variable was measured in fractions, such as weight or time. The SD divides by n instead of n - 1, or is really a standard error. Some answers are missing, so the values rest on a smaller n than the one given. The score averages several items, or allows halves or other fractions. The mean or the SD was rounded twice, truncated, or mistyped, or a spreadsheet added a zero.

## Row 5, Synthetic: owns a pet (0/1)

Reported: n 163, data binary, mean 0.19, sd 0.35

- **DEBIT.** For 0/1 data with a mean printed as 0.19 and n = 163, the SD cannot be printed as 0.35.
  - The mean allows 31 ones among 163.
  - The SD of 0/1 data is the square root of k(n - k) / (n(n - 1)), which gives 0.3937.
  - Nearest possible: 0.39 (0.3937 before rounding).
  - Common innocent causes: The variable is not coded 0 and 1, or is an average over groups. The SD is really a standard error, or belongs to another row. Some answers are missing, so the values rest on a smaller n than the one given. The mean or the SD was rounded twice, truncated, or mistyped, or a spreadsheet added a zero.

## Row 6, Synthetic: agreed to follow-up

Reported: n 847, data binary, percent 29.1%

- **Percentage.** No whole number out of 847 is 29.1%.
  - The value does fit if the digits were cut off instead of rounded.
  - Nearest possible: 29.0% (246/847 = 29.044%) or 29.2% (247/847 = 29.162%).
  - Common innocent causes: Some answers are missing, so the denominator is smaller than the n given. The percentage is weighted, or describes responses instead of people. It is a mean of individual percentages, or a proportion such as .29, and not a share of n. The value was adjusted so that a column adds up to 100, rounded twice, or mistyped, or a spreadsheet added a zero.

## Row 9, Synthetic: three-group comparison

Reported: test F, df1 2, df2 61, statistic 2.41, p .041

- **p-value.** p = .041 does not agree with F(2, 61) = 2.41, which gives a p of 0.09787 to 0.09878 once rounding is allowed for.
  - 2.41 stands for values from 2.405 to 2.415, and p = .041 for p-values from 0.0405 to 0.0415.
  - Common innocent causes: The p-value is one-tailed, or corrected for multiple comparisons. The degrees of freedom were corrected (Welch, Greenhouse-Geisser) but printed uncorrected or as whole numbers. The statistic, the degrees of freedom or p was rounded early, truncated, or mistyped. The p-value comes from another method, such as an exact or permutation test.

## Questions for the authors

1. How many observations does each value listed above rest on, after missing answers?
2. Are any of these variables averages of several items, or recorded in fractions?
3. Are the listed p-values one- or two-tailed, and were they or the degrees of freedom corrected?
4. Which test or method produced the listed p-values?
5. How were the values rounded, and could the listed ones be checked against the data?

For 1 further row no conclusion was possible, because the check has no power there, a detail is not stated, or a cell could not be read.

Methods: GRIM (Brown & Heathers, 2017), GRIMMER (Anaya, 2016; Allard, 2018), DEBIT (Heathers & Brown, 2019), and p-values recomputed from the test statistic. Prepared with grimbench.
