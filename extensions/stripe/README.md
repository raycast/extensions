# Stripe Extension for Raycast

Manage multiple Stripe accounts, in Test and Live, from Raycast.

## ✨ Features

- 🔄 **Multiple Accounts** - Add as many Stripe accounts as you need and switch between them
- 🌍 **Test & Live Environments** - Each account keeps its own Test and Live keys
- 🔎 **Search Stripe** - Look up any object by ID or Dashboard URL, or customers by email or name
- 📊 **Widgets** - Volume, balance, volume trend, recent payments, subscriptions and an all-accounts overview
- 💳 **Create Resources** - Payment links, coupons, and refunds or cancellations with confirmation

## 🚀 Quick Start

### Step 1: Get Your API Keys

1. Go to your [Stripe Dashboard](https://dashboard.stripe.com/)
2. Navigate to **Developers → API Keys**
3. Copy your **Secret key** (starts with `sk_test_...` or `sk_live_...`), or a restricted key (`rk_...`)
   - ⚠️ Use a Secret or restricted key, not the Publishable key

### Step 2: Configure Your Account

**Option A: Extension Preferences (Single Account)**

1. Open the Raycast Settings
2. Go to **Extensions → Stripe**
3. Enter your API keys:
   - **Default Profile - Test API Key**: `sk_test_...`
   - **Default Profile - Live API Key**: `sk_live_...`

**Option B: Manage Stripe Accounts (Multiple Accounts)**

1. Search **"Manage Stripe Accounts"** in Raycast
2. Add a new account
3. Fill in the name and API keys, then save

### Step 3: Start Using

1. Search for any Stripe command (e.g., "View Charges")
2. Use the dropdown in the search bar to pick the account and Test or Live
3. Or press `⌘⇧P` (`Ctrl+Shift+P` on Windows) to switch account and `⌘⇧M` (`Ctrl+Shift+M`) to switch environment

## 📖 Commands

- **Manage Stripe Accounts** - Add, edit, and switch between accounts
- **Switch Stripe Account** - Change the active account and environment for all commands
- **Search Stripe** - Find any object by ID or Dashboard URL, or customers by email or name
- **View Charges** - See recent charges, with refunds
- **View Balance** - Check available and pending balances
- **View Balance Transactions** - Review balance transactions
- **View Payment Intents** - Monitor payment intents
- **View Connected Accounts** - See connected accounts
- **View Events** - See webhook events and API activity
- **Manage Customers & Subscriptions** - Search customers, see their payments and manage subscriptions
- **Create Coupon** / **Create Coupon (Quick)** - Create discount coupons
- **Create Payment Link** - Create shareable payment links
- **Fill Checkout** - Types a Stripe test card into the focused checkout form on macOS; elsewhere it copies the card number
- **Create New Invoice / Payment / Product / Subscription** - Open the matching page in the Stripe Dashboard

## 📊 Widgets

Each widget has its own settings for which account and environment to show. Leave the account empty to follow the active account.

- **Volume** - Successful, failed and refunded payments for today, this week or this month
- **Balance** - Available and pending balance, and the next payout Stripe has scheduled
- **Volume Trend** - Daily volume chart over 7, 14 or 30 days
- **Recent Payments** - The last three payments
- **Subscriptions** - New, canceled and canceling subscriptions, and the net change
- **All Accounts** - Volume and available balance across every account you've added

## 🔄 Managing Multiple Accounts

### Adding Accounts

1. Open **"Manage Stripe Accounts"**
2. Add a new account
3. Configure:
   - Name (e.g., "Main Business", "Client A")
   - Test & Live API Keys
   - Optional: Account ID for Dashboard links
   - Color for visual identification

### Switching Accounts and Environments

- **Dropdown**: Use the dropdown in any command's search bar
- **Keyboard**: `⌘⇧P` to switch account, `⌘⇧M` to switch between Test and Live (`Ctrl+Shift+P` and `Ctrl+Shift+M` on Windows)
- **Command**: Run **"Switch Stripe Account"**

## 🐛 Troubleshooting

### Nothing is Loading?

1. ✅ Check your account has API keys configured
   - Open "Manage Stripe Accounts"
   - The active account should show "Test" and/or "Live" tags

2. ✅ Verify you're in the correct environment
   - If you only have Test keys, switch to Test (`⌘⇧M`)
   - If you only have Live keys, switch to Live

3. ✅ Confirm the API key format
   - Keys should start with `sk_test_`, `sk_live_`, `rk_test_` or `rk_live_`
   - NOT Publishable keys (those start with `pk_`)

### Can't Switch Accounts?

Make sure you have more than one account in **"Manage Stripe Accounts"**

### API Errors?

- Verify keys are copied correctly without extra spaces
- Check keys haven't been revoked in the Stripe Dashboard
- Restricted keys need read access to the resources a command shows; commands that change data need write access
