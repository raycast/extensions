# Domain Name Finder

See whether a domain name is still free, without leaving Raycast. No account and no key.

## Commands

- **Check Domain Name**: type a name and see the endings it is still free in, with what each one costs the first year and after that. Type a full domain (`acme.com`) to see that one first. Choose _50 Endings_ beside the search bar to look further than the popular ones.
- **Check Selected Names**: select a list of names in any app (an answer from ChatGPT or Claude, a note, a spreadsheet) and run the command. It checks up to 50 at once. Names without an ending are checked with the one you choose. With nothing selected it reads what you last copied.
- **Find Available Names**: describe a business, an app or a project in a sentence and get names whose domain nobody has registered. The first ones take a few seconds, more follow in under a minute.

On a free name, Enter opens its page on [Findadomain.name](https://findadomain.name/?utm_source=raycast), which checks it once more and shows the price at each registrar. You can also go straight to one registrar from the action panel, or copy every free domain of a list at once.

## What is sent

The name, list or description you check goes to `https://findadomain.name/api/mcp`, which asks the domain registries at that moment. Nothing else is sent. **Check Selected Names** reads your selection, or the clipboard when nothing is selected, only when you run it.

Some registrar links on Findadomain.name are partner links: it may earn a commission when you register a name there. The price for you stays the same.
