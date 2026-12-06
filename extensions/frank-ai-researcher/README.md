# Frank AI Researcher

Frank AI Researcher (Frank for short) runs AI-moderated voice interviews with your customers. This extension lets you draft a new customer study and open your recent studies without leaving Raycast.

## Commands

- **Start Customer Study**: enter a study name, your goal, the audience, your questions, the interview language and the interview length. Frank saves it as a draft. Nobody can take it and no credits are spent until you publish it in Frank.
- **Open Recent Studies**: see your studies, newest first. Open or copy the interview link of a published study, or view a study's details.

The extension never publishes a study. You review and publish it in Frank, which gives you the interview link to share with participants.

## Setup

1. Run either command.
2. Raycast asks you to connect Frank. Your browser opens Frank's sign-in and consent page.
3. Sign in, approve access, and you are sent back to Raycast.

No API key is needed. To disconnect, open Raycast Settings, Extensions, Frank AI Researcher, and log out.

## Requirements

A Frank account. The Free plan includes 225 signup credits plus 60 voice minutes a month, no card required. See [hifrank.ai/pricing](https://hifrank.ai/pricing).

## Permissions

The extension asks Frank for `research:read` and `research:write`: read your studies and create draft studies. It does not ask to publish studies.

## Notes

- Interviews created here are voice interviews. Video and WhatsApp interviews are coming soon.
- The extension talks to Frank's MCP server at `https://api.hifrank.ai/mcp`.
