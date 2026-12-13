# Nepal Forex

Nepalese Rupee (NPR) exchange rates in Raycast, straight from **Nepal Rastra Bank**, **NMB Bank Limited** or **Laxmi Sunrise Bank**. Convert any amount, keep a rate in your menu bar, and add rate widgets to Raycast.

## Commands

### Convert Currency

Type an amount and see it in NPR and every currency your bank publishes.

- Amounts: `1600`, `1,250.50`, `2.5k`, `1l` (lakh), `1cr` (crore), `1m` (million)
- Pick the currency from the dropdown, or type it: `100 usd`, `5k jpy`, `50000 npr`
- Hover a currency name to see the bank's buying and selling rates

| Action                        | Shortcut |
| ----------------------------- | -------- |
| Copy to Clipboard             | `↵`      |
| Copy with Currency            | `⌘⇧C`    |
| Paste in Active App           | —        |
| Convert from this currency    | `⌘S`     |
| Add to / Remove from Menu Bar | `⌘⇧M`    |

### Exchange Rate in Menu Bar (macOS)

Shows your Primary Currency's rate in the menu bar, e.g. `Rs 190.51`. Open it for:

- Buying and selling rates for your Primary Currency — click one to copy it
- Up to 6 more currencies, USD, GBP and AUD to start — click to copy, hold `⌥` to convert. Change the list from **Convert Currency** with **Add to Menu Bar** / **Remove from Menu Bar** on any currency row. Your Primary Currency is never repeated in the list.
- Which bank and day the rates are from, plus Convert Currency and Refresh

Choose **Buying Rate** or **Selling Rate** for the menu bar in the command's settings. Rates refresh every hour.

## Widgets

### Exchange Rate Cards

Big rate cards — `Rs 190.51` over `GBP → NPR` — from your Rate Source bank. Enter up to 12 currency codes in the widget settings (default `USD, EUR, GBP, AUD`); your Primary Currency comes first. Hover a card for buying and selling rates and the day they're from.

### Foreign Exchange Rates

Nepal Rastra Bank's official rates, whatever your Rate Source. Each row shows `Rs buying / selling` (hover the flag for the day the rates are from), in the order you type the codes (default `USD, EUR, GBP, AUD, SGD, JPY`, up to 12).

## Settings

| Setting                                | What it does                                                                                                                                                                                                      |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Rate Source**                        | Nepal Rastra Bank (default), NMB Bank Limited or Laxmi Sunrise Bank. Only this bank is used: if it can't be reached you see its error, never another bank's numbers.                                              |
| **Primary Currency**                   | Shown first everywhere, and in the menu bar. Default USD.                                                                                                                                                         |
| **Buying (Notes of below Deno 50)**    | Off by default. When on, converting less than 50 of a currency (e.g. `20 usd`) uses the bank's lower below-50 buying rate. Honoured only for banks that publish it (NMB, Laxmi Sunrise), never Nepal Rastra Bank. |
| **Conversion Rate** (Convert Currency) | Buying Rate (default) or Selling Rate for every conversion. Cross-currency conversions go through NPR.                                                                                                            |

## How rates are picked

Banks don't publish every day: Saturdays and public holidays such as Dashain and Tihar are skipped. The extension shows the latest rates published on or before today (Nepal time), looking back up to 14 days, and always labels which day the rates are from.

Some currencies are quoted per 10 or 100 units (e.g. `10 JPY`, `100 KRW`); conversions account for this.

## Disclaimer

Rates are read from each bank's public website (Nepal Rastra Bank's public forex API, the data behind NMB's forex page, and Laxmi Sunrise's forex page) and are for information only. Confirm with the bank before making a transaction. This extension isn't affiliated with any of the banks.
