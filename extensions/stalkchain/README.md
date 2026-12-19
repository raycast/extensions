# StalkChain

Read-only crypto research from [StalkChain](https://stalkchain.com) in Raycast. The extension never trades and never asks for a wallet or private key.

## Setup

1. Sign in at [data.stalkchain.com/dashboard](https://data.stalkchain.com/dashboard) and create an API key (it starts with `sc_`).
2. Open any StalkChain command in Raycast and paste the key into the **API Key** preference.

## Commands

| Command | What it shows | Credits per run |
| --- | --- | --- |
| Check Token | Holders, top-10 concentration, LP burn, mint and freeze authority, deployer, snipers and risk flags for a Solana mint | 250 |
| Wallet Portfolio | Every token an EVM (`0x…`) or Solana wallet holds, with its value in dollars, across all supported chains | 500 |
| Trader Leaderboard | Top tracked traders by PnL for 24 hours, 7 days, 30 days or all time | 250 per window |
| Show Trader Report (from the leaderboard) | A trader's PnL windows, win rate on closed positions, best and worst trades and top holdings | 1,000 |
| Smart Money Entries | Tokens that two or more tracked traders bought in the last hour | 125 |
| Account Balance | Your credits, calls left and usage by tool | Free |

Every data lookup spends credits from your StalkChain plan, so the extension only calls the API when you open a command, pick a leaderboard window, open a report or press **Refresh** (`⌘R` on macOS, `Ctrl+R` on Windows). Typing in the search bar only filters results already loaded.

If your key is invalid, or your balance is too low for a call, the extension shows a message with a link to your dashboard. See plans at [stalkchain.com/pricing](https://stalkchain.com/pricing).

StalkChain data is for research only and is not financial advice.
