# Connect ToneClone

A ToneClone account is required. Free plans available. Leave **API Key (Optional)** blank, open **Write with ToneClone**, and choose **Sign in with ToneClone**. Sign in or create an account in your browser, approve **ToneClone for Raycast**, and return to Raycast. Your account’s plan and usage limits apply.

If you prefer an API key and your account has API access, create one at [API Keys](https://app.toneclone.ai/api-keys), then paste it into **API Key (Optional)**. An entered key takes precedence over browser sign-in. Clear it to return to browser sign-in. Custom API URLs require an API key.

Optional settings:

- **Default Persona**: the persona name that **Rewrite Selection in My Voice** and `@toneclone` in Raycast AI use when you don't pick one. Leave it empty to use the persona you used last. If set, **Humanize Selection** also applies that persona's StyleGuard words; otherwise it uses your global StyleGuard list.
- **After Rewriting a Selection**: paste the result over your selection (default), copy it, or choose **Preview first** to review and edit the result. Keep **ToneClone Selection Actions** enabled to open previews.
- **API URL**: leave as is unless ToneClone support asks you to change it.

Assign a hotkey to **ToneClone Selection Actions** to reply, rewrite, humanize, or train using highlighted text. **Train from Selection** lets you review a writing sample before uploading it to the persona created when you signed up.

## Raycast AI and MCP

Mention **ToneClone** or the **Write in My Voice** skill in Raycast AI. The four extension tools use your direct browser sign-in, or the optional API key when set.

The bundled ToneClone MCP server has a separate browser connection. Sign into ToneClone, approve **Raycast MCP Client**, and return to Raycast. Use the same account for both connections to access the same personas. If MCP loses its connection, reconnect it in Raycast. Never paste passwords or OAuth tokens into this form or chat. Raycast AI access is a separate Raycast requirement.
