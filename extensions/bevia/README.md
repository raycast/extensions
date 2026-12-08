# Bevia

Ask your own notes and chats from Raycast, and get answers that show where each piece came from.

[Bevia](https://bevia.co) is a free desktop app for Mac and Windows. It reads what you point it at (your notes,
documents, AI chats, meetings and repositories) and keeps what they mean, each piece with a link to its source and
its date. Everything stays on your computer. This extension brings that record into Raycast.

You need the free Bevia app from [bevia.co](https://bevia.co), open on the same computer.

## Commands

- **Ask Bevia**: type a question and read Bevia's answer, with the source and date of each piece it rests on.
- **Brief Me**: name what you are about to work on and see what your record already holds on it.
- **Check Selected Text**: select a sentence, a claim or a plan in any app and see what in your record is near it,
  and any disagreements your record already holds. Bevia shows you what it found and leaves the judging to you.
- **Keep in Bevia**: keep the selected text, or something you type, in your record. For selected text you say who
  wrote it first: you, you and an AI, or someone else.
  Text selected on a web page is kept with that page's link and title. This needs
  [Raycast's browser extension](https://www.raycast.com/browser-extension); without it the passage is still kept,
  with no link.
- **Show Bevia Status**: see whether Bevia is open, which World it has open, and how much is waiting to be read.

## Connect once

The first time you run a command, Raycast asks for a one-time code:

1. In the Bevia app, open **Settings → Share your World → Your AI apps**.
2. Under **Somewhere else**, open **Another app: pair it with a one-time code**, choose how long the key lasts, and
   press **Show a code**.
3. Type the code into Raycast and press **Connect**.

Raycast finds Bevia on your computer by itself, so there is no address or port to type. When the key reaches its
end date, Raycast asks for a new code. To turn the key off sooner, open **Settings → Share your World → Keys** in Bevia.
Each World has its own key, so a World you haven't used from Raycast before asks for a code once.

If a command says **Open Bevia, then try again**, the Bevia app isn't running. Open it and run the command again.

## Privacy

- The extension talks only to the Bevia app on this computer (`127.0.0.1`). It cannot be pointed at another address.
- It collects nothing and sends nothing anywhere else. There is no analytics.
- Its key is kept in Raycast's own encrypted storage for this extension.
- Before it sends that key, it asks your computer which program is listening on Bevia's port, and sends the key
  only when that program is Bevia. If another program has taken the port, nothing is sent.
- Ask Bevia has Bevia write the answer with the AI you chose in the Bevia app, under the limits you set there.
  Brief Me, Check Selected Text, Keep in Bevia and Show Bevia Status make no AI call for an answer.
