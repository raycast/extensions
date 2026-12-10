# Contributing to Workstream for Raycast

The extension runs the local `workstream` CLI for every Git and lease operation, and uses the same config and workstreams as the terminal. Install the [CLI](https://github.com/astrojose/workstream#install-options) first.

## Set up

Use Node 22.22.2 or later.

```sh
npm ci
npm run dev
```

## Verify

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

The tests drive the installed Workstream CLI against temporary repos. Set `WORKSTREAM_TEST_BINARY` to test another build.

For a desktop check, create a disposable workstream with two repos in **New Workstream**, or add both with **Add Repository**. In **List Workstreams**, open it in VS Code and Zed and confirm both repos appear. Open one repo from **Browse Repositories** in Vim and in an installed JetBrains IDE. Turn on **Agents and Owners**, then claim and release the workstream. Remove it at the end. A dirty checkout should be kept, and the CLI should report it.
