# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0] - 2026-01-01

### Added

- **Share Secret** Raycast command to create one-time PsstLink URLs from the launcher (macOS and Windows).
- Client-side encryption (AES-256-GCM with PBKDF2 key derivation) before upload; link decryption key kept in the URL fragment.
- Form fields for secret text, optional passphrase, and **Expire After** (30 minutes through 7 days).
- Random password generation when the secret field is left empty.
- Automatic copy of the full share URL (including `#` fragment) to the clipboard on success.
- **Open PsstLink in Browser** action from the command.
- **PsstLink Base URL** extension preference (default `https://psstlink.com`) for production or local development hosts.
- API client with retry handling for transient HTTP errors (429, 502, 503, 504).
- Jest unit tests for share URL construction.

### Fixed

- TypeScript build compatibility for Web Crypto `BufferSource` types and exclusion of test files from the Raycast `tsc` check.