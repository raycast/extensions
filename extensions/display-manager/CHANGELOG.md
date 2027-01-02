# Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Move, swap and gather groups of eligible windows across connected displays with six commands.
- Preserve maximization and independent horizontal/vertical centering; reduce ordinary window sizes to fit the destination work area.
- Separate size and position writes until visible geometry settles, preventing asynchronous resize cancellation.
- Resolve exposed overlapping windows through public Accessibility hit testing and bounded rediscovery of the original transfer scope.
- Verify destination and geometry using operation-local WindowServer identities; report moved, failed, skipped and constrained results separately.
- Use public macOS APIs through Raycast's official Swift bridge, with no external service or Pro-only Window Management API.
- Refresh display information and retry failed loads without reopening the command.
