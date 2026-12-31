# Tempo Changelog

## [Support Required Account] - {PR_MERGE_DATE}

- Add an Account dropdown to the Add Worklog form when the Tempo workspace requires an account

## [Prefill Remaining Estimate] - 2026-08-05

- Prefill the editable remaining estimate from the selected Jira issue

## [Add Remaining Estimate Validation] - 2026-06-22

- Add validation for remaining estimate field based on global configuration

## [Add Autofocus to Worklog Duration] - 2026-06-05

- Autofocus the Time Spent field when opening the Add Worklog form

## [Worklog Time Range Improvements] - 2026-06-03

- Add optional start and end time entry when logging work and derive the duration automatically
- Support `8:00`, `08:00`, `8h`, and `8h30` time formats in time-range mode
- Remember the preferred time-range input mode between worklogs

## [Initial Version] - 2025-11-04

- Add Worklog command with issue selection
- List Worklogs command with pagination
- Support for favorites and recent activity
- Edit and delete worklog functionality
- Flexible duration parsing (1h, 1h30m, 45m, etc.)
- Issue type icons display
- Account ID caching for better performance
- Search functionality across issues
