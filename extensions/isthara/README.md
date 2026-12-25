# Isthara

Order from [Isthara](https://isthara.com) food courts without opening the app. Search dishes across the food courts you use, keep a cart, pay with points or finish checkout on isthara.com, and see in the menu bar when your order is ready.

This is an unofficial extension, not made or endorsed by Isthara. It uses the same API as isthara.com, so a change on Isthara's side can break it until it's updated.

## Setup

You need an Isthara account, the one you use in the Isthara app or on isthara.com.

1. Enter the 10-digit mobile number you use with Isthara when Raycast asks for it.
2. Isthara texts you a one-time code. Type it in, and you stay logged in until the login expires.
3. In **Order Food**, press `↵` (or **Choose Food Courts**, `⌘E` or `Ctrl+E` on Windows, later) and pick the food courts you order from. Raycast remembers them, and the search bar dropdown narrows the list to one of them. Order Food remembers that filter when you reopen it.

## Commands

| Command | What it does |
| --- | --- |
| Order Food | Restaurants of your food courts, the ones you open most first, with closed counters marked and last. Type to search dishes and restaurants together ("pizza" also finds restaurants that serve it). `↵` adds a dish to the cart, `⌘B` opens the cart, `⌘D` shows details (`Ctrl+B` and `Ctrl+D` on Windows). |
| View Cart | Your cart by restaurant with the bill and your points. `⌘E` (`Ctrl+E` on Windows) adds a cooking instruction to a dish. For delivery, `↵` opens [Isthara’s cart](https://isthara.com/mbd/cart) to choose an address and complete checkout, even when points cover the total. For dine-in or pickup, `↵` lets you confirm payment with points or pay the remaining balance on isthara.com by UPI or card. |
| My Orders | Your orders with items, status and order number; older ones load as you scroll. **Order Again** puts a past order back in the cart. |
| Order Status | A menu bar item that appears only while an order is being prepared or is ready to collect. Off by default: turn it on in the extension's settings. macOS only, because Raycast for Windows has no menu bar commands. |

Placing an order with points always shows the items and total first. The order isn't placed if the cart changed in the meantime or a restaurant in it has stopped taking orders.

## Ask AI

Mention `@isthara` in Raycast AI, for example `@isthara what's good for breakfast?` or `@isthara order my usual coffee`.

- Add `@location` to the prompt and dishes from your nearest food court come first.
- Type `@` and choose **Food Courts** or **Dishes** under Isthara to put a food court or dish straight into the message.
- Tell it what you like ("remember I only get pancakes from Uncle Peter's") and it keeps that in the extension until you ask it to forget. It reads your preferences only when you ask for food.
- It asks before placing an order. The exception is a dish you explicitly told it to order without asking, and then only when you pay with points, up to 2 of that dish and ₹400 in all.

## Preferences

- **Mobile Number**: the number your Isthara account uses. Changing it logs you out.
- **Show item photos**: shows dish photos in the detail pane. They load from Isthara's image servers (`livecdn.isthara.com` and its storage); turn it off to contact only Isthara's API.

## Privacy

Your login token is kept in Raycast's encrypted local storage and sent only to `api.isthara.com`. **Log out** in any action panel removes it. The extension has no analytics and talks to no other service.

## Limitations

- Delivery orders are placed only after you finish checkout on Isthara’s website. In **View Cart**, choose **Complete Delivery on Isthara** to open it.
- Order again skips dishes with options (sizes, add-ons), because past orders don't record which ones you picked.
- Cancelling and rating orders aren't supported.
