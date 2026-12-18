# Third-Party Notices and Attribution

## 1. Architecture & License Overview

`CompliAhead` (formerly `Nomos-42`, `nomos-core`) is primarily licensed under the **Apache License, Version 2.0**. The Python governance micro-kernel relies exclusively on the Python 3 standard library. Separate platform shells, companions, and extensions include ecosystem dependencies documented below.

---

## 2. LF AI & Data Foundation Projects (Schema Alignment)

`CompliAhead` provides schema compatibility, metrics definitions, and governance interfaces aligned with the following 11 LF AI & Data Foundation projects (no copyleft code is vendored into Python core):

| Project | Upstream Repository | License | Governance Surface |
| :--- | :--- | :--- | :--- |
| **AIF360** (AI Fairness 360) | `Trusted-AI/AIF360` | Apache-2.0 | Fairness metric schemas (`ISO/IEC 42001 A.8.5`, `prEN 18286 Cl. 6`). |
| **ART** (Adversarial Robustness Toolbox) | `Trusted-AI/adversarial-robustness-toolbox` | MIT | Evasion and data-poisoning classifications (`ISO/IEC 42001 A.6.2.8`, `OWASP LLM04`). |
| **AIX360** (AI Explainability 360) | `Trusted-AI/AIX360` | Apache-2.0 | Counterfactual explanation delta structures (`EU AI Act Art. 86`, `NIST MAP 1.5`). |
| **UQ360** (Uncertainty Quantification 360) | `Trusted-AI/UQ360` | Apache-2.0 | Conformal prediction and calibration metrics (`NIST MEASURE 2.6`, `ISO A.8.5`). |
| **OpenLineage** (with Marquez) | `OpenLineage/OpenLineage` | Apache-2.0 | Data pipeline event specifications (`ISO/IEC 42001 A.7.4`, `EU AI Act Art. 10`). |
| **Docling** | `DS4SD/docling` | MIT | Layout-aware document extraction schemas (`ISO/IEC 42001 Clause 7.5`). |
| **Feast** | `feast-dev/feast` | Apache-2.0 | Feature store metadata and skew tracking schemas (`ISO/IEC 42001 A.7.5`). |
| **Milvus** | `milvus-io/milvus` | Apache-2.0 | Vector partition and erasure receipt schemas (`GDPR Art. 17`). |
| **Flyte** | `flyteorg/flyte` | Apache-2.0 | Workflow DAG and typed execution lineage (`prEN 18286 Cl. 8`). |
| **ONNX Runtime** | `onnx/onnx` / `microsoft/onnxruntime` | Apache-2.0 / MIT | Model graph interchange specifications (`prEN 18286 Cl. 7`). |
| **Compliance-Trestle** | `oscal-compass/compliance-trestle` | Apache-2.0 | NIST OSCAL formatting and assessment schemas. |

---

## 3. Desktop Shell Rust / Cargo Dependencies (`apps/desktop_shell/src-tauri/Cargo.lock`)

`apps/desktop_shell/src-tauri/Cargo.toml` declares `5` direct dependencies resolving across `397` locked external crates in `Cargo.lock`:

- **Direct dependencies (`Cargo.toml`):** `tauri 2.13.1` (`Apache-2.0 OR MIT`), `tauri-build 2.8.1` (`Apache-2.0 OR MIT`), `tauri-plugin-deep-link 2.6.3` (`Apache-2.0 OR MIT`), `serde 1.0.230` (`MIT OR Apache-2.0`), `serde_json 1.0.157` (`MIT OR Apache-2.0`).
- **Transitive `MPL-2.0` crates (Weak File-Level Copyleft):** The Tauri / WebKit / Servo dependency graph resolves `cssparser 0.38.0`, `cssparser-macros 0.7.1`, `dtoa-short 0.3.5`, `option-ext 0.2.0`, and `selectors 0.41.0` under the **Mozilla Public License 2.0 (`MPL-2.0`)**. Source code and modifications for any `MPL-2.0`-covered files remain available under `MPL-2.0` section 3.2 alongside their upstream crate distributions on crates.io.
- **Tri-licensed `r-efi` crate (`r-efi 7.2.0` / `5.3.0`):** Licensed under `MIT OR Apache-2.0 OR LGPL-2.1-or-later`. CompliAhead expressly elects the **Apache-2.0 / MIT** license terms for `r-efi`.
- Full transitive crate versions and checksums are pinned in `apps/desktop_shell/src-tauri/Cargo.lock`.

---

## 4. Extension, Companion & Adapter Notices

- **Raycast Store Extension (`platforms/raycast_extension/`):** `package.json` declares **`MIT`** (required by Raycast Store submission policy) and depends on `@raycast/api` (`1.80.0`, MIT) with devDependencies (`@raycast/eslint-config`, `@types/node`, `@types/react`, `eslint`, `prettier`, `typescript`).
- **Wear OS Companion (`apps/verification/wearos/build.gradle.kts`):** Uses Android Gradle Plugin `8.5.2`, Kotlin Android `1.9.24`, `androidx.core:core-ktx:1.13.1`, `androidx.fragment:fragment-ktx:1.8.2`, and `androidx.biometric:biometric:1.1.0` (`Apache-2.0`).
- **Meta PromptGuard-2 Reference (`standards/open_source_arena_catalog.json` `WC-08`):** The `CompliAhead` local adapter/interface specification is `Apache-2.0`; upstream Meta Llama `PromptGuard-2` model weights/runtime are subject to the **Meta Llama Community License** and are not bundled in this repository.

---

## 5. Regulatory Standards & Data Specifications

- **NIST OSCAL v1.1.2** & **NIST AI RMF 1.0 / AI 600-1** — U.S. Government Works (Public Domain, 17 U.S.C. section 105).
- **SPDX v3.0.1** — Linux Foundation / Community Specification License (`CC-BY-3.0` docs).
- **C2PA v2.1** — Coalition for Content Provenance and Authenticity specification interfaces.
- **ISCC (ISO 24138)** — International Standard Content Code interface concepts (internal `S9` fallback uses domain-prefixed SHA-256 digests when optional binary libraries are absent, distinct from canonical ISCC generation).

---

## 6. Trademarks & Independence Disclaimer

1. **No Endorsement or Legal Conformity Warranty:** `CompliAhead` (`Conformity: NOT CLAIMED`) is an independent software engineering project. Nothing in this repository constitutes legal advice, certification, or compliance attestation under ISO/IEC 42001, EU AI Act, GDPR, NIST AI RMF, or any other law or standard.
2. **Third-Party Marks:** Product names, platform names, standards bodies, and vendor identifiers referenced for interoperability or configuration scanning (including Apple, Google, Android, Microsoft, OpenAI, Anthropic, xAI/Grok, Cursor, Windsurf, Raycast, VS Code, Chrome, Firefox, Supabase, Vercel, GitHub, Cloudflare, Slack, Telegram, Hugging Face, Notion, Linear, Zapier, Make, n8n, ElevenLabs, HeyGen, and Meta/Llama) are trademarks or registered trademarks of their respective owners and are used solely for identification. No affiliation, sponsorship, or endorsement is implied.
