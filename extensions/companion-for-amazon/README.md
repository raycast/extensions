# Companion for Amazon

Search products, track orders, download PDF invoices, and manage your cart and wishlists in 23 Amazon stores.

This is an unofficial extension. It is not affiliated with, endorsed by, or sponsored by Amazon.

## Setup

The extension uses your existing Amazon login in Safari. It never asks for your password.

1. In Safari, open Settings → Advanced and turn on **Show features for web developers**.
2. In Safari, open Settings → Developer and turn on **Allow JavaScript from Apple Events**. Any app that you allow to
   control Safari can then run scripts in open web pages, so only grant that permission to apps you trust.
3. Sign in to your Amazon store in Safari.
4. Run **Check Connection** in Raycast and allow Raycast to control Safari when macOS asks.

## How It Works

Amazon has no public API for customer accounts. The extension loads Amazon pages in a Safari tab, in your own session,
and reads the results. If Amazon changes a page, parts of the extension may stop working until it is updated. If Amazon
shows a security check, you complete it yourself in Safari.

The extension never places an order. Checkout always happens in Safari.

## Privacy

- Passwords and cookies are never read.
- The clipboard is only read when you run an action that says so.
- Short search terms are sent to Amazon for suggestions while you type. Long text, links, email addresses, and long
  numbers are not.
- The address of the front Safari tab is checked locally to detect an open Amazon product. Anything else is discarded.
- Recently loaded lists are cached locally so that they appear instantly.
- Product images are loaded from Amazon's image servers. Result cards are stored locally and removed after a few days.
- The report in **Check Connection** contains counts and technical page details, but no order data.

## Good to Know

- Not every store or seller offers PDF invoices. In that case, you can open the printable order summary.
- With several Safari profiles, the extension uses the profile in which an Amazon tab is open.
