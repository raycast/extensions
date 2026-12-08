# Teleport extension for Raycast

Interact with [Teleport](https://goteleport.com/) from Raycast.
Open a database connection directly in TablePlus or DBeaver, or start the Teleport proxy in your terminal for any other client (choose with the **Database Client** preference, TablePlus by default, or press `⌘⇧O` in List Databases), or connect to a server via SSH in your preferred terminal.
In **Terminal (proxy only)** mode, the proxy runs in your terminal: stop it there with `Ctrl+C`.
List your Kubernetes clusters and pods and open your applications in the browser.

## Requirements

You need to have the `tsh` Teleport CLI installed and configured. See [here](https://goteleport.com/docs/installation/) for instructions.
To interact with Kubernetes clusters, you need to have the `kubectl` Kubernetes CLI installed and configured. See [here](https://kubernetes.io/docs/tasks/tools/) for instructions.
