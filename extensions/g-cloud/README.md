# Google Cloud Cli

A lightweight Raycast extension for managing Google Cloud resources efficiently. Access and control your GCP projects, services, IAM, storage, and more—all without leaving Raycast.

## Features

- **Project Management**: Quick access to all your Google Cloud projects with fast switching
- **Compute Engine**: Create and manage virtual machines and persistent disks
- **Cloud Storage**: Browse and manage buckets, objects, and lifecycle rules
- **Cloud Run**: View and manage Cloud Run services and revisions
- **Artifact Registry**: Browse container images, tags, and packages across repositories
- **Cloud Logging**: Search and filter logs across all your services
- **Secret Manager**: Securely manage secrets and their versions
- **IAM Management**: View and modify permissions for users, groups, and service accounts
- **Network Services**: Manage VPC networks, subnets, IP addresses, and firewall rules
- **Doctor View**: Diagnose and troubleshoot your gcloud setup
- **Cloud Composer (Airflow)**: Browse environments, DAGs, runs, task logs, failures, performance history, and dataset lineage (read-only)

## Prerequisites

- [Google Cloud SDK](https://cloud.google.com/sdk/docs/install) installed on your machine
- A Google Cloud account with at least one project

## Installation

1. Open Raycast
2. Search for "Google Cloud"
3. Click "Install" to add the extension

## Configuration

The extension auto-detects your gcloud CLI installation. No manual configuration required.

If you have a custom gcloud installation path, you can override it in preferences:

1. Open Raycast and search for "Google Cloud"
2. Open the action panel and click "Configure Extension"
3. Set your custom gcloud path (leave empty for auto-detection)

## Cloud Composer

Open **Cloud Composer** from the hub. Support is read-only: nothing is triggered, cleared, paused, or edited.

- Drill from an environment into DAGs, runs, task instances (mapped tasks are grouped), task logs, and XCom links.
- From an environment, open recent failures, import errors, performance (p50/p90 durations, slow-run flags, slowest tasks), and datasets with DAG-to-DAG lineage. **Discover Environments** scans the projects you can access.
- Filter lists with search-bar tokens such as `env:`, `dag:`, `task:`, `tag:`, `owner:`, and `is:failed`. Prefix a token with `-` to exclude matches.
- Save an environment, DAG, run, task log, or lineage graph with **Save as Quicklink**.

Good to know:

- **Project selection** is shared with the hub. Switch it from the environment list and the DAG, run, task, failure, import error, performance and dataset lists with the dropdown or **Switch Project…**.
- **Several projects:** pinned projects are browsed alongside the current one. Pin a project from the hub or from any Composer environment; each project adds one region scan.
- **Region scanning:** the Composer API has no location wildcard, so every region is checked. This takes a few seconds per project, and results are cached.
- **Permissions:** Airflow's REST API is called with your gcloud access token. Your account needs a role such as `roles/composer.user` on the environment.
- **Airflow versions:** Airflow 2.x (Composer 2 and 3) is supported. Airflow 3 environments are listed but can't be browsed yet.

## License

MIT
