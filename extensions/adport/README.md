# Adport

Run **Check Ad Spend** to see today's ad spend and return on ad spend for the accounts connected to your [Adport](https://adport.dev) project. Totals are grouped by currency.

> **Account and pricing** — An Adport account is required. The Free plan covers up to 2 active ad accounts, with no credit card required. Paid plans support more accounts. [Compare Adport plans and pricing](https://www.adport.dev/pricing).

## Setup

1. Connect an advertising account in Adport.
2. Open [Developer settings](https://app.adport.dev/dashboard/developer) and create a project key with read access only. Leave write access off.
3. Paste the key into the extension's password preference.

The command sends the key to app.adport.dev to request the report. It displays N/A when a metric is unavailable and flags partial reports. The **Review Changes** action opens the Adport dashboard, where you can inspect pending changes before deciding whether to apply them.

See [privacy](https://adport.dev/privacy) and [support](https://adport.dev/support).
