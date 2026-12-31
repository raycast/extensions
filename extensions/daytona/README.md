# Daytona Extension for Raycast

Create Daytona sandboxes and run code directly from Raycast.

## Features

- Create sandboxes
- Run code in sandboxes
- Create images from base images
- Manage sandboxes
- Open web terminal
- Go to dashboard
- Read documentation

## Quick Start

### 1. Get API key

1. Go to [Daytona Dashboard](https://app.daytona.com/)
2. Navigate to [API Keys](https://app.daytona.com/dashboard/keys)
3. Create a new API key that can write and delete sandboxes, and write images

### 2. Set API key

1. Open Raycast
2. Go to **Extensions** → **Daytona**
3. Enter your API key

### 3. Start using Daytona

1. Search for **Daytona** in the command palette
2. Select the command you want to use

## Commands

- **Create Sandbox**: Create a new sandbox
- **Run Code**: Run code in a temporary sandbox
- **Create Image**: Create an image from a base image in a container registry
- **Instant Sandbox**: Create a default Daytona sandbox instantly
- **Web Terminal**: Open the web terminal for a sandbox
- **Manage Sandboxes**: View sandboxes and run lifecycle actions
- **Read Documentation**: Read documentation
- **Open Dashboard**: Go to dashboard

## Good to Know

- **Lifetime:** A sandbox stops after 15 minutes without activity, and at the end of its lifetime even while you use it. The lifetime is 24 hours unless you choose a shorter one in **Create Sandbox**, and starts again on every start. A stopped sandbox keeps its disk. An ephemeral sandbox is deleted instead, and cannot be stopped.
- **Free capacity:** If there is none, a new or starting sandbox waits for up to 15 minutes. **Manage Sandboxes** shows it as **Waiting to Start**, and you can cancel it there. **Run Code** gives up after 2 minutes.
- **TypeScript and JavaScript:** **Run Code** runs them on Deno, so load modules with `import` instead of `require()`.
- **Web terminal:** It opens in the Daytona dashboard, so sign in to Daytona in your browser first.

## Daytona v0 and Self-Hosted Daytona

This extension works with Daytona v2, which runs on Daytona Cloud. Your Daytona v0 API key also works on v2.

- Sandboxes from Daytona v0 are not listed. Find them in the [Daytona v0 dashboard](https://app.daytona.io/dashboard).
- Snapshots from Daytona v0 cannot be started yet, even if the v2 dashboard lists them as images. Make a new image with **Create Image** and use that.
- Self-hosted Daytona is not supported. The last version that works with it is [in the source code](https://github.com/raycast/extensions/tree/995949f35830750647c18fd70448cdc4c0298f5a/extensions/daytona).
