# Loop (verbatim from the build prompt)

```
INNER LOOP (one task)
1. ORIENT: read PROGRESS.md and the task card; restate the goal in one line.
2. PLAN: 3-7 bullets (files, tests, risks), written into PROGRESS.md.
3. TEST: for domain logic, write the failing golden/property test first.
4. BUILD: the smallest change that turns it green.
5. VERIFY: run `pnpm gate`. Red -> fix from the first failure and re-run. Same gate red
   after 3 attempts -> mark the task BLOCKED with notes and move to the next task.
6. REVIEW: run the self-review checklist against your diff.
7. RECORD: update PROGRESS.md (+ DECISIONS.md), then one conventional commit.
OUTER LOOP (one milestone)
1. Fresh session; load only the files named in <context_engineering>.
2. Run the inner loop for each task card in order.
3. Milestone gate: every acceptance test green + a scripted demo on mock replay.
4. Fresh-eyes review: a reviewer subagent that did not write the code checks the diff
   against SPEC, DOMAIN and COMPLIANCE and returns findings. Fix them.
5. Tag mX-done, write a 10-line release note, then STOP for human approval.
SELF-REVIEW CHECKLIST
- Money is decimal; nothing rounded before display
- Rates and dates come from /config with a version stamp
- New screens show source + as-of and handle loading, empty, error, stale and
  market-closed states
- Allowed words only; disclaimers and GMP labels present
- English and Hindi strings added; dark mode checked
- No secrets or PII in code, fixtures or logs
- Tests assert behaviour; none skipped or loosened
ESCALATE (stop and ask the human) when:
- a paid plan, licence, real key or credential is needed
- a legal or compliance question comes up
- a value in tax.yaml or charges.yaml is needed
- a schema change would break a finished milestone
- a task is still BLOCKED after one more fresh attempt
- the spec contradicts itself
AMBIGUITY: anything else the spec leaves open -> choose the simplest option consistent
with the spec, log it in DECISIONS.md and continue.
NEVER COUNT AS DONE: TODO stubs, mocked units under test, disabled assertions, or a claim
of passing without the gate output pasted.
```
