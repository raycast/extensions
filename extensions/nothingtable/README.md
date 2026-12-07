# NothingTable for Raycast

Search your NothingTable database connections and open them from Raycast or the macOS menu bar.

## Setup

Install NothingTable from [nothingtable.com](https://nothingtable.com) (version 0.1.26 or later) and add a connection. The extension finds the app's connections on its own; if you keep them elsewhere, set **Connections File** in the extension's preferences.

## Commands

- **Search Connections**: every connection, grouped as in the app, with its engine mark on its color, address, database, environment (production is set apart), SSH and safe mode. Filter by engine. Return opens the connection; Command-Return opens it in a new window (swap them in the preferences). Copy the address or the name.
- **Connections in Menu Bar**: the same connections in the menu bar. Command-1 to Command-9 open the first nine; hold Option to open in the other kind of window.
- **AI tools**: `@nothingtable open the staging database` finds the connection and opens it. A production connection asks first.

## How it works

The extension reads `~/Library/Application Support/com.nothingtable.app/connections.json`, read-only. That file holds no passwords or keys: the app keeps those in the macOS keychain, and the extension never asks for keychain access.

It opens a connection with the app's link `nothingtable://connect?id=<connection id>`, adding `&window=new` for a new window. NothingTable 0.1.26 and later understand it. With an older app, the extension opens the app and says to update.

## Development

```sh
npm install
npm run dev        # ray develop: the extension appears in Raycast and reloads on save
npm run build      # ray build
npm run lint       # ray lint (ESLint, Prettier, package.json)
npm run typecheck
npm run publish    # ray publish: opens a pull request on raycast/extensions
```
