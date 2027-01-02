import { Icon } from "@raycast/api";

export interface Area {
  title: string;
  path: string;
  icon: Icon;
  keywords?: string[];
}

export const SECTIONS: { title: string; pages: Area[] }[] = [
  {
    title: "Shopping",
    pages: [
      { title: "Home", path: "/", icon: Icon.House },
      { title: "Cart and Checkout", path: "/gp/cart/view.html", icon: Icon.Cart },
      { title: "Buy Again", path: "/gp/buyagain", icon: Icon.Repeat },
      { title: "Current Offers", path: "/gp/goldbox", icon: Icon.Tag, keywords: ["discount", "sale"] },
      { title: "Coupons", path: "/coupons", icon: Icon.Ticket },
      { title: "Browsing History", path: "/gp/history", icon: Icon.Clock },
    ],
  },
  {
    title: "Orders",
    pages: [
      { title: "Your Orders", path: "/your-orders/orders", icon: Icon.Box },
      { title: "Returns", path: "/gp/orc/returns/homepage.html", icon: Icon.Undo, keywords: ["refund"] },
      { title: "Subscribe & Save", path: "/auto-deliveries", icon: Icon.Calendar, keywords: ["subscription"] },
      { title: "Review Purchases", path: "/review/review-your-purchases/listing", icon: Icon.Star },
    ],
  },
  {
    title: "Account",
    pages: [
      { title: "Your Account", path: "/gp/css/homepage.html", icon: Icon.Person },
      {
        title: "Language and Currency",
        path: "/customer-preferences/edit",
        icon: Icon.Globe,
        keywords: ["dollar", "usd", "euro", "language", "currency"],
      },
      { title: "Addresses", path: "/a/addresses", icon: Icon.Pin },
      { title: "Payment Methods", path: "/cpe/yourpayments/wallet", icon: Icon.CreditCard },
      { title: "Transactions", path: "/cpe/yourpayments/transactions", icon: Icon.BankNote },
      { title: "Gift Card Balance", path: "/gc/balance", icon: Icon.Gift },
      { title: "Redeem Gift Card", path: "/gc/redeem", icon: Icon.Gift },
      { title: "Prime", path: "/gp/primecentral", icon: Icon.Crown },
      { title: "Memberships and Subscriptions", path: "/yourmembershipsandsubscriptions", icon: Icon.Repeat },
      { title: "Content and Devices", path: "/hz/mycd/myx", icon: Icon.Mobile, keywords: ["kindle", "alexa"] },
      { title: "Messages", path: "/gp/message", icon: Icon.Envelope },
      { title: "Help and Customer Service", path: "/gp/help/customer/display.html", icon: Icon.QuestionMark },
    ],
  },
];
