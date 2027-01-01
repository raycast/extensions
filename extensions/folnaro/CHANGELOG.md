# Folnaro Changelog

## [Clearer Errors and Shortcuts] - {PR_MERGE_DATE}

- When Folnaro can't be reached or a permission is off, search, timer, invoice and receipt views now say so, with the next step, Try Again and Copy Error Details, instead of an empty list or form
- The menu bar timer names the cause too, like a permission that is off
- Copy Amount has its own shortcut (⌘⇧A), so ⌘⇧C always copies the number
- Stop Timer in the menu bar is now ⌘⇧T, and problems there show up as a short message on screen
- If a receipt can't be added completely, Capture Receipt says why and that an entry may be left in the receipt inbox
- Opening or previewing a PDF removes the earlier ones from the extension's folder once they are older than a minute
- A copy of Folnaro found through Spotlight is only used if it carries Folnaro's signature
- If Raycast doesn't find Folnaro by itself, choose Folnaro.app in the extension settings; you no longer type a path

## [Initial Version] - 2026-11-27

- Search invoices, quotes, customers, expenses and projects with status, amount, due date and details
- Open records in Folnaro, copy numbers, amounts and links, preview invoice PDFs in Quick Look
- Start and stop the timer, with recent projects first
- Show the running timer in the menu bar
- Create invoice drafts with line items
- Capture the receipt selected in Finder into the receipt inbox
- Jump to any section of Folnaro, in the sidebar's order and groups, through its `folnaro://section/` link (no Accessibility access needed)
- Amounts and dates follow your Mac's regional format
- Clear notes when a permission is off in Folnaro or Folnaro is in read-only mode
