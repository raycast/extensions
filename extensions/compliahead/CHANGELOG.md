# CompliAhead Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Add **Check Compliance Gaps** command with overview and direct links to local Compliance Studio, OS-Layer Guardian, and documentation (`Conformity: NOT CLAIMED.`).
- Add **Open Compliance Studio** and **Open OS-Layer Guardian** commands supporting the configurable loopback `studioPort` preference.
- Add Raycast AI tools `check-compliance-gaps` and `vet-brand-name` running the installed `compliahead` CLI with a sanitized environment (`PYTHONSAFEPATH=1`, `PYTHONNOUSERSITE=1`) or bundled scripts via `python3 -I`, with zero external telemetry.
