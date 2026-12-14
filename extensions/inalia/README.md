# Inalia for Raycast

Control [Inalia](https://inalia.app) from your Mac while presenting in Slidev, Keynote, a browser or an editor. Find a talk, share a QR code, take audience questions and review feedback without switching to the web dashboard.

## Get started

You'll need [Raycast](https://www.raycast.com/) on macOS and a verified [Inalia account](https://inalia.app) with access to talks. No API key is required.

1. Run **Search Talks** in Raycast. Complete browser sign-in and return to Raycast. Allow write access if you want to change talks or post questions.
2. If you have no talks yet, run **Create Talk** and enter a title and date. Return to **Search Talks** and select a talk. Press **Return** to open its dashboard or **⌘ K** for all actions, including opening the deck or editing the talk.
3. Set a Raycast alias such as `in` for Search Talks, and global hotkeys for **Show QR Code** and **Audience Questions**. Enable **Talk Status** in Raycast settings for the menu bar.

The menu bar prioritizes today's talks, even if older talks are still running. It prefers a single running talk today, then a single unstarted talk today. If neither exists, it falls back to a single running talk on another date. Other commands use the only running talk, then the only unstarted talk scheduled today. If there's no clear match, choose a talk. Search, Start Talk and Feedback Inbox intentionally open a picker. Before a real presentation, check that **demo mode is off**: demo submissions are not saved and highlighting is unavailable.

## Commands

| Command | What it does |
| --- | --- |
| Search Talks | Search by title, event, location or number across live, upcoming and previous talks. |
| Current Talk | Check talk state and control feedback, audience questions and live reactions. |
| Talk Status | Show question, feedback message and feedback reaction counts. Refreshes about once a minute; optional new-question HUD in preferences. |
| Open Dashboard | Open the private presenter dashboard. |
| Copy Audience Link / Copy Feedback Link | Copy the corresponding public short link. |
| Show QR Code | Switch between audience and feedback codes, copy the link or PNG, or save to Downloads. QR generation is local. |
| Start Talk / End Talk / Toggle Demo Mode | Confirm a change to the selected talk. Plan and account restrictions still apply. |
| Audience Questions | Sort by highlight and votes, enlarge questions, copy, highlight for everyone, or mark answered/hidden on this Mac. Refreshes every 15 seconds during a live talk. |
| Browse Questions | Share a poll QR code, copy a Slidev component, view results and text word frequencies, or open the full results page. |
| Create Quick Poll | Add a yes/no, single choice, multiple choice or open text question and show its QR code. Start the talk to accept responses. |
| Generate Poll from Selection | Use the draft action to send up to 5,000 selected characters to Raycast AI after confirmation. Review and edit before creating the question. |
| Feedback Inbox | Read messages, copy testimonials, inspect reaction totals, summarize or compare with up to two other finished talks. |
| Create Talk | Enter a title and date or use **Choose Calendar Event** to prefill from the next 30 days in Apple Calendar. Review the fields before confirming. |
| Sign out of Inalia | Remove the OAuth session from this Mac. Revoke the connection from your Inalia account to invalidate it on the server. |

### Raycast AI

After signing in, use the Inalia tools in Raycast AI to find talks, read feedback or audience questions, schedule talks and add questions. For example:

- “Compare feedback from my last two finished talks and suggest three improvements.”
- “Which questions from my live talk are still marked open on this Mac?”
- “Add a yes/no poll to my talk on Friday asking whether people use TypeScript.”

AI is optional. The tools request confirmation before sharing results or creating content. The Feedback Inbox summary action shares up to 20,000 characters of messages per talk, talk titles and reaction counts. Only use AI on content you have permission to share.

### Limits and privacy

- The extension uses Inalia's hosted MCP service over HTTPS, including for non-AI commands. Ordinary commands do not call an AI model. Browser OAuth uses PKCE with a temporary loopback callback. Raycast stores credentials in its OAuth token store. No API key or separate MCP configuration is required.
- The menu bar shows **feedback reactions**, not live emoji activity. Inalia's MCP tools do not expose unique attendance, elapsed presentation time, live reaction totals or star ratings. Counts are snapshots, not a live stream.
- Highlighting is shared. Answered and hidden flags only organize the local inbox. The extension stores these flags and last-seen counts in Raycast local storage. The most recently copied QR image is kept in extension support storage. Calendar access is requested only when importing an event.
- Polls are Inalia questions, not separate live sessions. There is no independent close-poll operation. Ending a talk ends participation for **all** its questions. Do not retry a timed-out creation until you check whether it succeeded.

## Development

To install from source, use Node.js 24 and npm:

```sh
git clone https://github.com/Inalia-App/raycast-inalia.git
cd raycast-inalia
npm ci
npm run dev
```

To validate the extension and build it for distribution:

```sh
npm test
npm run check
npm run lint
npx ray lint
npm run build
```

Tests exercise selection, payloads, result aggregation, short codes, mocked MCP pagination and OAuth with a real local callback and mocked provider. They use no Inalia account. Before a release, verify browser consent, refresh, calendar permission, AI confirmations, QR scanning and presentation changes in Raycast using a disposable talk.

[MIT](LICENSE)
