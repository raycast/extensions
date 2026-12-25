# Stripe

Work with one or more Stripe accounts, in Test and Live, from Raycast.

## Setup

1. In the [Stripe Dashboard](https://dashboard.stripe.com/apikeys), copy a **Secret key** or a **restricted key**. Don't use the Publishable key.
2. Add the key in one of two ways:
   - **One account:** open the extension's preferences and fill in the Test and Live API keys.
   - **Several accounts:** run **Manage Stripe Accounts** and add each account with its keys.

Keys are checked when you save them.

## Switching account and environment

Most lists have an account and environment dropdown in the search bar. In View Charges, View Payment Intents and View Events that dropdown filters by status or category instead, so use these shortcuts there. They work in the other lists too:

| Action             | macOS | Windows        |
| ------------------ | ----- | -------------- |
| Switch account     | `⌘⇧P` | `Ctrl+Shift+P` |
| Switch Test / Live | `⌘⇧M` | `Ctrl+Shift+M` |

Or run **Switch Stripe Account**. Switching account keeps the current environment.

## Commands

| Command                                               | What it does                                                                |
| ----------------------------------------------------- | --------------------------------------------------------------------------- |
| Search Stripe                                         | Find any object by ID or Dashboard link, or customers by email or name      |
| View Charges                                          | Recent charges, filtered by status or searched                              |
| View Payment Intents                                  | Recent payment intents                                                      |
| View Balance                                          | Available and incoming balance                                              |
| View Balance Transactions                             | Recent balance transactions                                                 |
| View Events                                           | Recent events, grouped by category                                          |
| View Connected Accounts                               | Connected accounts                                                          |
| Manage Customers & Subscriptions                      | Customers, their payments (with full and partial refunds) and subscriptions |
| Create Coupon / Create Coupon (Quick)                 | Create a discount coupon                                                    |
| Create Payment Link                                   | Create a payment link for a product                                         |
| Fill Checkout                                         | Types a test card into a checkout form on macOS; copies it elsewhere        |
| Create New Invoice / Payment / Product / Subscription | Open that page in the Stripe Dashboard                                      |
| Manage Stripe Accounts                                | Add, edit and remove accounts                                               |
| Switch Stripe Account                                 | Change the active account and environment                                   |

Every action that changes data asks for confirmation and names the account and environment it acts on.

## Widgets

Each widget's settings choose the account and environment. Leave the account empty to follow the active one.

| Widget          | Shows                                                                       |
| --------------- | --------------------------------------------------------------------------- |
| Volume          | Successful, failed and refunded payments for today, this week or this month |
| Balance         | Available and incoming balance, and the next scheduled payout               |
| Volume Trend    | Daily volume over 7, 14 or 30 days                                          |
| Recent Payments | The last three payments                                                     |
| Subscriptions   | New, canceled and canceling subscriptions                                   |
| All Accounts    | Volume and available balance for every account                              |

## Troubleshooting

- **Nothing loads:** check that the account has a key for the current environment. Manage Stripe Accounts shows Test and Live tags for the keys it has.
- **"No Access" or permission errors:** a restricted key needs read access to what a command shows, and write access for actions that change data.
- **Key rejected:** check it was copied without spaces and hasn't been revoked in the Dashboard.
