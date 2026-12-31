# CompliAhead for Raycast

Local-first AI compliance and gap verification for **ISO/IEC 42001**, **EU AI Act**, **GDPR**, **NIST AI RMF**, **C2PA**, and Class 9/42 IPA brand clearance.

## Commands

- **Check Compliance Gaps:** Runs a local compliance scan via the installed `compliahead` CLI (or `python3 -I` for a bundled repo script) against the configured **Workspace Directory** and displays readiness status, score, blocking reasons, and quick links to the local Studio and documentation.
- **Open Compliance Studio:** Opens the local CompliAhead Compliance Studio in your browser (requires a running local CompliAhead Studio server on the configured **Studio Port**, default `8432`, loopback only).
- **Open OS-Layer Guardian:** Opens the local OS-Layer Guardian view (requires a running local CompliAhead Studio server on the configured **Studio Port**, loopback only).

## AI Tools (`@compliahead`)

- **Check Compliance Gaps** (`check-compliance-gaps`): Evaluates project compliance gaps across ISO/IEC 42001, EU AI Act, GDPR, and NIST AI RMF.
- **Vet Brand Name** (`vet-brand-name`): Checks candidate app or brand names for trademark, homoglyph, and Class 9/42 IPA phonetic conflicts.

## Requirements

- macOS with Raycast.
- Local `compliahead` CLI (`pip install compliahead==23.17.1` or a local CompliAhead checkout). An installed `compliahead` executable is invoked directly with a minimal sanitized environment (`PYTHONSAFEPATH=1`, `PYTHONNOUSERSITE=1`); bundled scripts run via isolated Python (`python3 -I`). Zero telemetry or external uploads.
- A running local CompliAhead Studio server (`localhost:<studioPort>`) for **Open Compliance Studio** and **Open OS-Layer Guardian**.

## Preferences

- **Workspace Directory** (optional): Local project directory scanned by **Check Compliance Gaps**.
- **Studio Port** (optional): Loopback port (`1`–`65535`, default `8432`) for `localhost` / `127.0.0.1`. Remote hosts are refused.

## Links

- Website: [compliahead.org](https://compliahead.org)
- Privacy Policy: [compliahead.org/privacy](https://compliahead.org/privacy)
- Source Code: [github.com/jeffmichaeljohnson-tech/compliahead](https://github.com/jeffmichaeljohnson-tech/compliahead)

_Conformity: NOT CLAIMED._
