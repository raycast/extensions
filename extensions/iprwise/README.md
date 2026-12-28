# IPRwise

For trademark and patent attorneys, paralegals and developers of IP tools. Get the last day of a period, an official fee, a country's IP rules or a local attorney without leaving Raycast, each with a link to the official source.

## Commands

| Command                  | What you get                                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Calculate IP Deadline    | The last day at 12 offices (USPTO, EPO, EUIPO, WIPO, UKIPO, DPMA, TÜRKPATENT, JPO, CNIPA, KIPO, CIPO, IP Australia), moved past closure days, with the rule applied |
| Answer Madrid Refusal    | From a registration number, or an office and a date: the last day to respond, the refused terms, local agent and power of attorney rules, local attorneys           |
| Find Madrid Registration | Holder, representative, designated offices, refusals and their reply dates                                                                                          |
| Compare Trademark Fees   | Filing fees at 13 offices, next to the cost of one WIPO Madrid application                                                                                          |
| Country IP Rules         | Protection terms, opposition and non-use periods, local agent and power of attorney rules for 191 jurisdictions                                                     |
| Check Nice 2027 Terms    | Terms deleted or reworded in NCL (13-2027), in force from 1 January 2027. Separate the terms with semicolons or new lines; a comma stays inside a term              |
| Find IP Attorneys        | Attorneys and firms in a country, verified IPRwise members first                                                                                                    |
| Search IP Tools          | All 36 read-only tools of [IPRwise](https://www.iprwise.com/ai), each with a form for its fields                                                                    |

## API Key

The first seven commands need no account. In **Search IP Tools**, 28 tools need a free API key. They cover EPO and USPTO patent records, US trademark status, Madrid refusals and renewals, WIPO goods and services wording, IP office news and more.

1. Create a key with a free account at [iprwise.com/ai](https://www.iprwise.com/ai).
2. Open the preferences of this extension in Raycast and paste the key into **API Key**.

## Raycast AI

Type `@iprwise` and ask. The assistant reaches the same 36 tools.

- "When is the reply due for a USPTO provisional refusal that WIPO notified on 1 December 2026?"
- "Do I need a local agent to file a trademark in Japan?"
- "Compare the official fees for one class in the US, the EU and Türkiye."

## When a Period Is Not Certain

The last day for a Madrid refusal depends on the date you have (WIPO's notification or the office's letter), on the basis (examination or opposition) and at some offices on where the holder lives. If you do not know, leave **I am not sure**. The earliest possible day always comes first, marked "CHECK FIRST", and an estimate is called an estimate. Confirm the day on the refusal notice.

## What Leaves Your Computer

- What you type in a command, and what Raycast AI asks a tool, goes to `www.iprwise.com` to be answered. Do not send unpublished inventions or confidential client data.
- If you use Raycast AI, the AI model you chose there reads your question and the answers of the tools. See [Raycast AI Privacy & Security](https://manual.raycast.com/ai/raycast-ai-privacy-security).
- An API key is optional. Raycast keeps it in its encrypted database on your computer. The extension sends it only to `www.iprwise.com`, and only for the tools that need it.
- The extension collects no usage data.

The attorney directory combines official registers with IPRwise members. Only profiles marked as verified have passed identity checks.

[Privacy](https://www.iprwise.com/privacy) · [Terms](https://www.iprwise.com/terms) · Help: info@iprwise.com

_Reference information from official sources, not legal advice. Confirm a date or a fee with the office or a local attorney before you act on it._
