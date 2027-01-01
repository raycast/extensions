# ikas

Search the orders and products of your [ikas](https://ikas.com) store and see today's sales in the menu bar, without opening the admin.

> This is not an official extension. It is not made, endorsed or supported by ikas.

## Commands

- **Search Orders**: find an order by number, customer name or email. Filter by status, payment, date, tag and sales channel. Copy the tracking number, shipping address, phone or email, and open the carrier's tracking page. Mark the order as ready for shipment or shipped, enter a tracking number, mark it as delivered and add a note to its timeline. Copy the listed orders with their addresses and items in one go. Choose which fields the side panel shows in the extension's preferences.
- **Search Products**: search by name, SKU or barcode; see each variant's price and its stock at each stock location, and open the product page. List products that are low on stock or out of stock, and update a variant's stock and price.
- **Search Customers**: find a customer by name, email or phone; see their order count, total spent, average order and all their orders.
- **Sales Report**: revenue, order count and average order for today, this week and this month, with the change against the same stretch of the period before. This month's top selling products.
- **Today's Sales**: today's order count in the menu bar, with revenue, the latest orders, orders waiting for shipment and cancellation and return requests waiting for an answer. Refreshes every 10 minutes and shows a macOS notification when a new order or request comes in.

## Setup

The extension connects to your store through a private app you create in your own ikas admin. The permissions you give that app decide what the extension can do, and every action that changes something in your store goes through a form or a confirmation first. The first time you open a command, a short form walks you through it:

1. Enter your store name (the part before `.myikas.com`) and press `⌘O`. This opens **Apps > My Apps > Private Apps** (**Uygulamalar > Uygulamalarım > Özel Uygulamalar**) in ikas.
2. Create a new private app. Under **Access Permissions** (**Erişim İzinleri**), tick:

   | Section | View | Edit |
   |---|---|---|
   | Products (Ürünler) | Required | To update stock and prices |
   | Orders (Siparişler) | Required | To ship orders, change their status and add notes |
   | Customers (Müşteriler) | For Search Customers | Not needed |

   Campaigns, Inventory and Online Store permissions are not needed. If you change the permissions later, you do not need to reconnect the extension.
3. Paste the **Client ID** and **Client Secret** into the form and press **Connect**. ikas shows the secret only once.

Before saving anything, the extension tests the connection and the permissions, and tells you what is missing if something is.

The credentials and the access token are kept in Raycast's encrypted local storage and are only sent to `api.myikas.com`. To remove them, use **Disconnect Store** from the action panel.
