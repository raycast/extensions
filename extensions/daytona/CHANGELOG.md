# Daytona Changelog

## [Move to Daytona v2] - {PR_MERGE_DATE}

- All commands now use Daytona v2. Your API key keeps working
- Sandboxes from Daytona v0 are no longer listed. Find them in the [Daytona v0 dashboard](https://app.daytona.io/dashboard)
- Snapshots from Daytona v0 cannot be started on v2 yet. Make a new image with Create Image and use that
- Self-hosted Daytona is no longer supported. If the API URL preference holds the URL of a self-hosted Daytona, commands stop without sending your API key
- The Default Target preference is now called Default Region, and keeps the value you chose
- Create Sandbox: choose an image instead of a snapshot, a lifetime, and the CPU, memory and disk. The language and public preview options are gone, because v2 sets the language per run and the preview access per port
- Sandboxes without a chosen image start with the default image of v2: Debian with Python, Git and curl, but no Node.js
- Create Snapshot is now called Create Image. Your hotkeys and aliases for it keep working
- Manage Sandboxes: see and cancel sandboxes that wait for free capacity, and resume paused ones. Archive is gone, because v2 has no archive
- Run Code: TypeScript and JavaScript run on Deno, so use `import` instead of `require()`
- Web Terminal: opens in the Daytona dashboard instead of a signed URL

## [Initial Version] - 2026-06-08

- Create a new Daytona sandbox
- Run code in a Daytona sandbox
- Create a Daytona snapshot from a base image
- Create a default Daytona sandbox instantly
- Manage Daytona sandboxes with lifecycle actions
- Open Daytona web terminal from Raycast using signed preview URL on port 22222
- Open Daytona documentation
- Open Daytona dashboard
