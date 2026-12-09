# Taskade

Search the open tasks of your [Taskade](https://www.taskade.com) projects, complete them, create tasks with a note, and open or copy links to your projects.

Taskade is an AI-native workspace where Taskade Genesis turns one prompt into a live, hosted app with AI agents and automations.

## Setup

You need a Taskade account.

1. Sign in to Taskade and open **[Settings > API](https://www.taskade.com/settings/api)**.
2. Create a personal access token. It starts with `tskdp_`.
3. Paste the token into the **Personal Access Token** field in the extension preferences.

## Commands

- **Search Tasks**: pick a project in the dropdown to list its open tasks. Open a task in Taskade, complete it, or copy its link.
- **Create Task**: add a task to the end of a project, with an optional note on one line.
- **Search Projects**: find a project, then open it in Taskade or copy its link.

The project lists show up to 1,000 projects that you opened in Taskade, the most recent first. Search Tasks reads the first 10,000 tasks of a project, completed tasks included.

## Privacy

Raycast stores the token as a password preference. The extension sends it only to the Taskade API at `www.taskade.com`.
