# Evaluation Pass Rate

Check whether missing results could change a release decision. **Check Evaluation Pass Rate** takes four numbers from a pass/fail evaluation and shows the coverage, possible pass-rate range, and whether the target is met, missed, or unresolved.

Open the command and enter **100** planned cases, **80** scored cases, **72** passing cases, and a pass target of **85%**. The target is **unresolved**. Coverage is **80%**, there are **20** unscored cases, and the full pass rate could range from **72% to 92%**. At least **13** of the unscored cases must pass to meet the target.

Use whole counts for equally weighted pass/fail cases. Count a case as scored when its result is known. With the same counts, a **72%** target is met and a **93%** target is missed. The decision uses whole counts. Percentages may be rounded for display.

The calculation runs locally from the numbers you enter. It requires no model, service account, or API key.

Based on the MIT-licensed [Evidence Review pass-target calculation](https://github.com/hermes-labs-ai/.github/blob/d5e59ca6a5f6f40ea9854c7049ded1baac78fdbc/examples/evidence-review-windmill/check-pass-target.ts) by Hermes Labs. See [LICENSE](LICENSE).

[See the example result in Raycast](media/review-result.jpg).
