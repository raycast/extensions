# Ansible Playbooks

Search, dry-run and run the playbooks of your own Ansible repository.

## Requirements

- `ansible-playbook` installed locally, for example with `brew install ansible`
- A folder with your playbooks and an inventory

## Setup

Select your Ansible project as **Ansible Repository**. The other preferences are optional:

| Preference | Purpose |
|---|---|
| Playbook Folder | Where the playbooks are, relative to the repository (default `playbooks`, `.` for the root) |
| Inventory | Passed with `-i`. If empty, `hosts` is used when present, otherwise `ansible.cfg` decides |
| Terminal | Terminal or iTerm, for runs that need input |
| Editor | App that opens playbooks and logs |
| Environment Variables | Extra variables for runs started in Raycast, such as `KEY=value; OTHER=value` |

Hosts and groups are offered as targets if the inventory is a single INI file.

## Descriptions, Tags and Shortcuts from Your README

All of this is optional and read from the `README.md` in your repository.

A table row describes a playbook:

    | `site.yml` | Base configuration for all servers |

Without one, the first comment in the playbook or the name of its first play is used.

A section named after a playbook can list tags in a table whose first column is `Tag`. Tags written as `tags: [a, b]`
in the playbook are found automatically.

    ### site.yml

    | Tag | Purpose |
    |---|---|
    | `packages` | Install packages |

Commands in a `bash` block under `## Shortcuts` become list items if they call `ansible`, `ansible-playbook`,
`ansible-inventory`, `ansible-galaxy` or `ansible-lint`. The comment above a command is
its title. They run without a shell, so lines with pipes, redirects or variables are left out.

    ## Shortcuts

    ```bash
    # Is every host reachable?
    ansible -i hosts all -m ping
    ```

## Running

Everything except dry runs (`--check`) and `ansible … -m ping` asks for confirmation.

Runs started in Raycast continue when you close the window, and a notification reports the result. They cannot ask for
input such as passwords or SSH passphrases. Use an SSH agent, or run those in your terminal. macOS asks once for
permission to control the terminal.

The logs of the last 30 runs are stored in the extension's support folder, readable only by your user, because `--diff`
output can contain secrets.
