# Smarfle

Look up customers, upcoming jobs and unpaid invoices in [Smarfle](https://www.smarfle.com), the field service software for home service businesses such as pest control, cleaning, lawn care, HVAC and plumbing, and add customers or job requests without leaving Raycast.

## Commands

- **Search Customers**: find a customer by name, phone or email, then call, email, copy their details, open them in Smarfle, or see their jobs and invoices.
- **Upcoming Jobs**: jobs scheduled for today and the next 14 days, grouped by day, in your business's time zone.
- **Unpaid Invoices**: overdue and sent invoices with totals.
- **Request a Job**: add a job request for a customer. It comes in like an online booking: your team gets a notification and confirms a time. Nothing is sent to the customer.
- **Add Customer**: add a new customer.

## Setup

1. In Smarfle, open **Company Settings**, then **Integrations**, then **API keys**, and create a key. **Read only** is enough for the three lookup commands; **Read and write** is needed to add customers or job requests.
2. Paste the key (it starts with `smk_`) when Raycast asks for it on first use.

To turn the connection off, press **Revoke** next to the key in Smarfle.

## Cost

Lookups are free. Each customer or job request you add costs $0.003 from your Smarfle usage balance. See the [Smarfle API docs](https://www.smarfle.com/docs/api).
