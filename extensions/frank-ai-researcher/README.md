# Frank AI Researcher

Frank AI Researcher (Frank for short) runs voice interviews with your customers, with optional participant video, in 50+ interview languages. This extension lets you draft a new customer study and open your recent studies without leaving Raycast.

**A Frank AI Researcher account is required to use this extension.** Free plan available.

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

A Frank AI Researcher account is required. Free plan available. See [hifrank.ai/pricing](https://hifrank.ai/pricing).

Frank AI Researcher is SOC 2 Type II and GDPR compliant.

## Permissions

The extension asks Frank for `research:read` and `research:write`: read your studies and create draft studies. It does not ask to publish studies.

## Notes

- Studies created here use voice interviews.
- The extension talks to Frank's MCP server at `https://api.hifrank.ai/mcp`.
