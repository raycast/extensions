# Scope

## Principles

- Two backends, chosen with a preference and switchable at any time: Stirling Cloud
  (`https://api.stirling.com`) and a self-hosted server with its own URL.
- Each backend has its own API key, stored as a Raycast password preference and only
  sent to that backend. It is never stored in this repository. A self-hosted server
  with login disabled needs no key.
- Results are saved next to the source file and never overwrite it.
- Input comes from the Finder selection, with a file picker as fallback.

## Commands (v1)

All paths are relative to `/api/v1`.

| Command | Endpoints |
|---|---|
| Compress PDF | `misc/compress-pdf` |
| Merge PDFs | `general/merge-pdfs` |
| Split PDF | `general/split-pages`, `general/split-by-size-or-count` |
| OCR PDF | `misc/ocr-pdf` |
| Convert to PDF | `convert/file/pdf`, `convert/img/pdf`, `convert/url/pdf` |
| Convert from PDF | `convert/pdf/word`, `convert/pdf/text`, `convert/pdf/markdown`, `convert/pdf/img`, `convert/pdf/pdfa` |
| Organize Pages | `general/rotate-pdf`, `general/remove-pages`, `general/rearrange-pages` |
| Protect / Unlock PDF | `security/add-password`, `security/remove-password` |
| Redact PDF | `security/auto-redact` |
| Sanitize PDF | `security/sanitize-pdf` |

Added after v1: watermark, digital signature and Raycast AI tools (`src/tools`).
Later: pipelines.

## API notes

Read from the public spec (`https://api.stirling.com/v1/api-docs`, version 3.5.0) on
2026-12-01. No authenticated call has been made yet.

- Authentication: `X-API-KEY` header.
- Input: `multipart/form-data`, file in `fileInput` (array for merge and image to PDF).
- Documented errors: 400, 413, 422 and 500 with a JSON body.
- Output: several endpoints declare `*/*`, or PDF, ZIP or image depending on the
  result. Derive the file name and extension from the response headers.
- `GET /info/status` answers without a key; `GET /info/health` returns 401.
- `GET /config/endpoints-availability` answers without a key on the cloud. It reports
  `url-to-pdf` as disabled by configuration there (2026-12-01).
- Results keep the source name on several endpoints (for example compress), so the
  extension adds a suffix.
- `auto-redact` reports its match count in `X-Stirling-Redaction-Matches`
  (Stirling source, `main` branch).
- Asynchronous mode is documented (`?async=true`, then `general/job/{jobId}`). In the
  source, a clustered server answers 410 when a poll reaches another node.

## Decisions

- Requests stay synchronous, with a 20 minute limit (decided on 2026-12-01).
  Asynchronous jobs are not part of the base.
- Results go next to the source, or to a folder chosen in the preferences (decided on
  2026-12-03). Downloads is the fallback when they cannot be saved there or there is no
  source file.
- The Stirling desktop app is not a supported backend: no documented local API.
- Distribution: Raycast Store (decided on 2026-12-03).

## Open points

- Live test on both backends: no authenticated call has been made yet.
- Cloud pricing: the docs state one credit per processed file, more for very long or
  very large files. To be confirmed on the pricing page.
