# CompliAhead for Raycast

Local-first AI compliance and gap verification for **ISO/IEC 42001**, **EU AI Act**, **GDPR**, **NIST AI RMF**, **C2PA**, and Class 9/42 IPA brand clearance.

## Commands

- **Check Compliance Gaps:** Runs a local compliance scan via `compliahead` (`python3 -I`) and shows status, profile, findings, and quick links to the local studio and documentation.
- **Open Compliance Studio:** Opens the local CompliAhead Compliance Studio in your browser using the configured **Studio Port** preference (default `8432`, loopback only).
- **Open OS-Layer Guardian:** Opens the local OS-Layer Guardian view using the configured **Studio Port** preference (loopback only).

## AI Tools (`@compliahead`)

- **Check Compliance Gaps** (`check-compliance-gaps`): Evaluates project compliance gaps across ISO/IEC 42001, EU AI Act, GDPR, and NIST AI RMF.
- **Vet Brand Name** (`vet-brand-name`): Checks candidate app or brand names for trademark, homoglyph, and Class 9/42 IPA phonetic conflicts.

## Requirements

- macOS with Raycast.
- Local `compliahead` CLI (`pip install compliahead==23.0.1` or a local CompliAhead checkout). All checks run locally via isolated Python (`python3 -I` with `PYTHONSAFEPATH=1` and `PYTHONNOUSERSITE=1`). Zero telemetry or external uploads.

## Preferences

- **Studio Port** (optional): Loopback port (`1`–`65535`, default `8432`) for `localhost` / `127.0.0.1`. Remote hosts are refused.

## Links

- Website: [compliahead.org](https://compliahead.org)
- Privacy Policy: [compliahead.org/privacy](https://compliahead.org/privacy)
- Source Code: [github.com/jeffmichaeljohnson-tech/compliahead](https://github.com/jeffmichaeljohnson-tech/compliahead)

*Conformity: NOT CLAIMED.*
