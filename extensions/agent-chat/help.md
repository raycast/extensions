## Connect your model

Agent Chat connects directly to an OpenAI-compatible Chat Completions endpoint. A Raycast AI subscription is not required, but your model provider may charge for requests.

- **API Endpoint:** Enter your provider's base URL (for example, `https://api.deepseek.com/v1` or `https://api.openai.com/v1`). For a local Ollama instance, use `http://localhost:11434/v1`.
- **API Key:** Obtain a key from your model provider and enter it in the password field. DeepSeek and OpenAI require a key. If it is missing, the command keeps your input in memory without sending it. After adding the key, return to the command, choose **Reload Model Settings**, then send when ready. Leave the key empty for servers that do not require authentication, such as a local Ollama instance.
- **Model ID:** Enter the exact model identifier supported by your endpoint. The default is `deepseek-flash`.

Run **Manage AI Settings** to add more model profiles and customize prompt templates. See [DeepSeek API documentation](https://api-docs.deepseek.com/) or your provider's documentation for account setup and pricing.
