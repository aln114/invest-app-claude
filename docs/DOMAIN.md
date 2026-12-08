# Domain truth

Ground truth: code must reproduce every number to the paisa. Golden tests live next to the code they check (packages/*/test/*.golden.test.ts).

```
These numbers are ground truth. Your code must reproduce them to the paisa.
FIFO: Buy A 10 @ 1,500.00 on 2025-01-10, charges 15.30. Buy B 5 @ 1,600.00 on
2025-06-02, charges 8.20. Sell 12 @ 1,750.00 on 2026-03-15, sell charges 25.00.
Buy charges stay with their lot; sell charges are split pro rata by quantity.
  10 from A: cost 15,015.30, net proceeds 17,479.1667, realised 2,463.87, LTCG (14 months)
  2 from B:  cost 3,203.28,  net proceeds 3,495.8333,  realised 292.55,   STCG (9 months)
  Total realised 2,756.42
Open: 3 of B, cost 4,804.92. LTP 1,720, prev close 1,700 -> value 5,160.00,
unrealised 355.08 (7.39%), day P&L 60.00. A lot bought today (4 @ 1,710) -> day P&L
4 x (1,720 - 1,710) = 40.00.
Tax view: charges deductible per config/tax.yaml (STT not deductible by default).
Label it "Estimate, verify with your CA".
Split 1:5 -> qty x5, price /5, same date, same total cost. Bonus 1:1 -> new lot at
cost 0, dated per config. Invariant: value and P&L unchanged at the same market price.
XIRR: -10,000 on 2025-01-01, +11,000 on 2026-01-01 -> 10.00%. Newton-Raphson with a
bisection fallback, tol 1e-7, Actual/365. All flows the same sign -> "n/a"; < 30 days ->
show absolute return.
IPO: issue 100, lot 150, 1 lot allotted. Listing open 128 -> listing gain 4,200
(28.00%). LTP 121 -> live P&L 3,150 (21.00%). After listing it becomes a normal lot.
Score: each metric -> sector percentile (at least 8 peers, else whole market); invert
lower-is-better metrics (P/E, P/B, D/E, beta, volatility, pledge, drawdown).
Sub-score = mean of its available metrics (needs 60% of them). Total = weighted mean of
the sub-scores present; needs Quality + Risk + 3 of 4, else "Not enough data".
  Quality 80, Valuation 40, Momentum 70, Risk 60, weights 30/25/25/20 -> 63.5 -> 64
  Valuation missing -> 53.5 / 0.75 = 71.3 -> 71, "based on 3 of 4 sub-scores"
Labels: 75+ Top-scored; 60-74 Strong on <best sub-score>; 40-59 Watch; <40 Low score.
IPO Score: QIB-weighted subscription, GMP %, valuation vs listed peers, growth,
post-issue promoter holding, issue size, anchor quality; GMP weight capped at 15%; no
score before one full day of subscription data. Every score stores its weights hash and
input snapshot in score_runs so it can be reproduced.
```
