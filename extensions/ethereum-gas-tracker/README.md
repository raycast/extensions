# Ethereum Gas Tracker

The extension shows the current Ethereum gas price in the menu bar.

You will need an API Key:

1. `Sign up` for a **free** account at [Etherscan](https://etherscan.io/)
2. `Verify` your **email address**
3. `Navigate` to [API Keys](https://etherscan.io/myapikey)
4. `Click` "+ Add"
5. `Enter` an optional name and `Click` "Create New API Key"
6. `Copy` API Key
7. `Paste` in Preferences OR at prompt

## Widgets

**Gas Price** shows the current Ethereum gas price in Gwei: average, low and high, from the Etherscan gas oracle. It uses the same API key as the menu bar command and refreshes every 10 minutes while Raycast is hidden.

- **Open Etherscan Gas Tracker** (primary action, unless the API key is rejected) opens etherscan.io/gastracker in your browser.
- **Copy Average Gas Price** copies the average gas price in Gwei as a plain number.
- **Refresh** loads the gas price again.

When Etherscan rejects the API key, the card says so and offers **Open Extension Preferences**. When a refresh fails for another reason, the card keeps the last prices from the past hour, marked as out of date.
