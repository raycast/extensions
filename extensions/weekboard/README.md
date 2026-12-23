# Weekboard

See, plan and finish the tasks of your [Weekboard](https://github.com/ObstinateM/Weekboard), a self-hosted weekly planner, without leaving Raycast.

## Setup

You need a running Weekboard, version 2.1 or later. The [project's README](https://github.com/ObstinateM/Weekboard#self-hosting) explains how to host one with Docker.

1. In Weekboard, open the account menu, choose **API tokens** and create one. The token, `wbt_...`, is shown once.
2. Run any command of this extension. Raycast asks for the URL of your Weekboard, like `https://weekboard.example.com`, and the token.

The token acts as you. Revoke it from the same menu at any time. It is sent with every request, so use an `https://` URL unless the server is on your own machine or a network you trust: over `http://` the token travels in plain text.

## Commands

- **Tasks**: today, the inbox and what is coming up. Press return to finish a task. The action panel sets a status, plans a day, moves a task between work and personal, or archives it, and the toast undoes it (a task moved off a past day keeps its carried-over count). Filter with words, `#tag`, `@person` or `!status`, or type a new task and press Command N.
- **Add Task**: one line, like `Release notes #launch @sam ^fri`.
- **Note Retro Point**: a private point for your next retro.

In a new task, `#tag` and `@person` label it, `^today`, `^fri`, `^+3` or `^30/09` plan it, `!doing` sets its status, and `~work` or `~personal` its area.
