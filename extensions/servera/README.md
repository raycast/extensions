# Servera

Your own [Servera](https://github.com/servera-build/servera) in Raycast: find a service, see how it is, read its logs,
and deploy, redeploy or restart it.

This is a community extension, not an official one.

## Commands

- **Search Services**: every service of every project, by its name, project, environment or address.
- **Recent Deployments**: the latest deployments of every service, with what is on its way and what failed.
- **Menu Bar Status** (macOS only): what is down and what is deploying, checked every five minutes.

## Setup

1. In Servera, open **Settings → You → Agents and Tokens** and choose **Create Token**.
2. Pick its access. **Read only** is enough to look around and read logs. **Deploy** can also deploy, restart and cancel.
3. In Raycast, enter the address of your dashboard and the token.

A token can be limited to some projects: the extension then shows only those. It keeps nothing but the names, states and
latest deployments of your services in Raycast's cache; log lines are never kept.

Deploying, redeploying, restarting and canceling ask first. The extension cannot delete anything, and it never reads
variables. Environments of pull requests are not listed.
