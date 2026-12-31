# Ask
> [!WARNING]
> Before using any command in Raycast, open **Ask → Settings → Developer** and enable **Ask CLI**.
>
> If Raycast shows the setup screen, press `Return` after enabling it to retry the check.

- **Search All** finds open tabs across all spaces and browsing history in the current profile.
- **Search Tabs** lets you find and focus a tab in the current space by title, URL, or group name.
- **Search Chats** finds Ask AI conversations in the current space.
- **Search History** searches the current profile’s browsing history and can include open tabs.
- **Switch Space** lets you find a space and switch to it using Ask’s shortcuts for spaces 1–9.
- **Collapse Sidebar** sends ⌘S in Ask if its saved window state shows the sidebar is visible.
- **New Incognito Window** opens a private window in Ask.
- **Raycast AI** uses the Ask CLI to delegate browser tasks, check their progress, and control tabs.

>[!NOTE]
> Ask is currently available by invitation only, and you need an email address to request access.

## Local development

1. Install Ask and Raycast on macOS. Verify that `~/.local/bin/ask spaces` lists your spaces.
2. Run `npm ci` and `npm run dev` in this directory.
3. Allow Raycast to use Accessibility and automate System Events when prompted.

Run `npm run typecheck` for TypeScript checks and `npm run build` for a local Raycast build.
