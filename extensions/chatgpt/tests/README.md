# ChatGPT extension checks

Run `npm test` from `extensions/chatgpt`.

The catalog tests cover saved model and command migration, inheritance, storage failures, and concurrent edits. The model picker tests ensure that every discovered model is offered without inventing entries. The Raycast runtime tests cover saved model persistence, account model discovery, Ask through the Responses API, and an AI command using selected text. The reasoning effort tests cover parsing all supported efforts (`none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`), a model override taking precedence over the global preference, the global preference applying when a model has no override, `none` omitting the effort on API-key requests, and the model form showing the global fallback and every effort option. ChatGPT sign-in forwards the same resolved effort to the Codex app server.

Run `npm run lint` and `npm run build` before publishing. On first ChatGPT sign-in, the extension downloads and verifies a pinned Codex app-server archive for the current platform. The JavaScript runtime harness does not complete a real ChatGPT browser sign-in or inspect native Raycast window rendering; test those in Raycast with `npm run dev`.
