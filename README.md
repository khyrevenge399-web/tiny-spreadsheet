# tiny-spreadsheet

[![make.fun · tiny-spreadsheet-01-run-20261201](https://make.fun/badge/tiny-spreadsheet-01-run-20261201.svg)](https://make.fun/bounty/tiny-spreadsheet-01-run-20261201?utm_source=github&utm_medium=readme&utm_campaign=tiny-spreadsheet-01-run-20261201)
[![rank](https://make.fun/badge/tiny-spreadsheet-01-run-20261201/khyrevenge399-web/tiny-spreadsheet/rank.svg)](https://make.fun/bounty/tiny-spreadsheet-01-run-20261201/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=tiny-spreadsheet-01-run-20261201)
[![reward](https://make.fun/badge/tiny-spreadsheet-01-run-20261201/khyrevenge399-web/tiny-spreadsheet/reward.svg)](https://make.fun/bounty/tiny-spreadsheet-01-run-20261201?utm_source=github&utm_medium=readme&utm_campaign=tiny-spreadsheet-01-run-20261201)

A from-scratch evaluator for make.fun's tiny spreadsheet formula subset (SPEC.md v1),
written for the "Build a tiny spreadsheet" bounty ($150, `tiny-spreadsheet-01-run-20261201`).

## What it does

`main.ts` (Node 22, no dependencies, no network) answers a whole set of 10 workbooks
in one run. Each instance is `$MAKEFUN_INPUT_DIR/<id>/workbook.txt` (50–200 cells, one
cell per line: reference, tab, typed content; a formula starts with `=`). It writes
`$MAKEFUN_OUTPUT_DIR/<id>/values.txt` (UTF-8): one line per formula cell — reference,
tab, value — creating the output directory itself.

## Approach

The program is a small, single-file spreadsheet engine written from the SPEC, in three
stages:

1. **Parse.** A hand-written scanner turns each formula into tokens (numbers, strings
   with `""` as one quote, cell references and ranges with optional `$`, words, operators),
   then a recursive-descent parser builds a tree. Precedence, loosest first: comparison,
   concatenation (`&`), additive, multiplicative, power (`^`, left to right), postfix
   percent, prefix sign (tighter than `^`, so `-2^2` is 4), primary.
2. **Cycles.** The static reference graph (an edge from each formula cell to every
   formula cell its formula names, through any reference or range, in any argument) is
   searched with Tarjan's strongly connected components. Every cell on a cycle —
   a pair, a self-reference, a longer cycle, or a range that holds its own cell — is
   `#CIRC!`, and reading one spreads like any error (except where an error would not
   spread: an `IF` branch not taken, or `COUNT`).
3. **Evaluate.** Cells are evaluated lazily with memoization, so each formula cell is
   computed once and shared by every cell that reads it. Evaluation follows the SPEC's
   "first error met" rule: an operator returns its left operand's error before looking
   at its right; a function returns the first error among the arguments it evaluates.

## Formula subset covered

- References and ranges (relative and absolute `$`, either corner order, row-major).
- Arithmetic `+ - * / ^ %`, prefix sign, comparison `= <> < > <= >=`, concatenation `&`.
- `IF` (lazy branches), `SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `VLOOKUP`, `INDEX`,
  `MATCH`, `CONCAT`, `LEFT`, `RIGHT`, `LEN`, `DATE`, `YEAR`, `MONTH`, `DAY`.
- Coercions exactly as the SPEC states: text to number (optional sign, fraction,
  exponent, trailing `%`), booleans (TRUE is 1, FALSE is 0), blanks (0 in arithmetic,
  empty text in text, FALSE in `IF`), numbers as fifteen-digit text
  (`String(Number(x.toPrecision(15)))`), case-folded text comparison, and the
  comparison order number < text < boolean.
- Errors `#DIV/0!` `#VALUE!` `#REF!` `#NAME?` `#N/A` `#NUM!` (first one met spreading)
  and `#CIRC!` for cycles. A formula whose value is blank (a reference to a blank cell)
  answers `0`.
- Dates over Excel serials (serial 61 is 1 March 1900, proleptic Gregorian; serials
  below 61 or above 2958465 are `#NUM!`), with month/day overflow in `DATE`.

## How to run it

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` is plain JavaScript in a `.ts` file (like the kit's starter), so it runs
under Node's TypeScript support with no build step and no dependencies.

## Score

Practice set (`grade-local --driver process` on the kit):

| entry | practice score |
|---|---|
| this entry | **10000 / 10000** (10/10 instances, all 801 formula cells exact) |
| house baseline (plain-eval 1.0.0) | 3000 / 10000 (only the 3 plain instances) |

The entry is strictly above the house baseline, as a reward requires. The whole
10-instance practice set runs in about 0.2 s, far inside the 60 s wall budget
(1 CPU, 512 MB, no network).

Beyond the practice set, the entry was checked against the kit's own generator and
evaluator on freshly drawn workbooks (fuzz): **230 instances / 15,692 formula cells,
every one exact**, plus **28/28** hand-built edge cases (self/pair/three-cell cycles,
range-held cycles, lazy `IF` over a circular cell, `COUNT` over an error, `VLOOKUP` /
`INDEX` / `MATCH` misses and bounds, `DATE` overflow and serial 60/61, `0^0`,
`(-2)^0.5`, text-to-number coercion, cross-type and case-folded comparison, 15-digit
number-to-text, unknown functions and bare words, absolute references, reversed ranges).

## Files

- `main.ts` — the whole evaluator.
- `LICENSE` — MIT.
- `README.md` — this file.

## Known limits

None observed on the practice set, the 28 edge cases, or 230 freshly drawn
workbooks. The implementation follows the SPEC (and the kit's `sheet.mjs`, the
reference evaluator) exactly; where the SPEC text and that file could disagree, the
file governs, and this program mirrors the file's behavior, including its
`#NAME?` for unknown functions (arguments never evaluated) and its lookup rules for
unsorted data (type 1 stops at the first value above the lookup value; type -1 at
the first below).
