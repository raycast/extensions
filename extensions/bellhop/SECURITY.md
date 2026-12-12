# Security and responsible disclosure

Report suspected security issues privately to [Raycast Security](mailto:security@raycast.com) with the subject `[Extension Security] Bellhop`, following the [Raycast Extensions security policy](https://github.com/raycast/extensions/blob/main/SECURITY.md). Keep sensitive details out of public issues and pull requests.

Include the Bellhop commit or release, macOS and Raycast versions, the command or widget involved, and minimal reproduction steps using invented app identifiers. Describe the impact and whether the issue affects listing, protection, clearing, storage or presentation.

Do not attach notification databases, delivery archives, application inventories, local storage, shell configuration, personal screenshots or unredacted logs. Use the synthetic fixtures in this project for examples. Continue to treat backup files as private even after the original notifications are gone.

## Trust boundaries

Raycast needs Full Disk Access to use the protected stores. Bellhop cannot grant that permission. Leave access disabled if the effect on the host application is unsuitable for your environment. The extension uses undocumented macOS storage layouts, and a successful local test does not guarantee compatibility after an OS update.

The read-only widget code and the Swift panel must remain independent of the write path. Do not add network transfers, content logging, downloaded executables or automatic clears. Changes to targeting, storage format, permissions or subprocesses require regression tests for refusal and partial-failure cases.
