## Connect your model

Agent Chat connects directly to an OpenAI-compatible Chat Completions endpoint. A Raycast AI subscription is not required, but your model provider may charge for requests.

In **Raycast Settings → Extensions → Agent Chat**, choose **Provider**. DeepSeek, OpenAI, and local Ollama have preset endpoints and models. **Automatic** uses your existing endpoint and model, with DeepSeek as the initial default. Choose **Custom** to enter a compatible endpoint and its model ID.

Enter your provider’s **API Key** in the password field. DeepSeek and OpenAI require a key. Local Ollama usually works with the key empty. Set **Model ID** to use a different model available to your account or installed locally. If a key is missing when you launch a command, your input stays in memory. Add the key, choose **Reload Model Settings**, then send when ready.

To use a saved configuration across commands, open **Manage AI Settings → Default Provider** and select its model profile. Choose **Edit Model Options** from the actions for the Extension Preferences profile or from a saved profile’s editor to adjust sampling, usage, and prices. A model chosen for a particular command or prompt template takes precedence over the default provider.
