# Development

## Build from source

On a Mac, install Node.js 22.22.2 or later and Xcode or the Xcode Command Line Tools with Swift 6. Run:

```sh
npm ci
npm run build
```

The install step compiles and ad-hoc signs the Apple silicon helper from the Swift sources in `native/`. The Raycast build includes the generated helper in its assets. No precompiled helper is checked into the source.

For local use, select this folder with Raycast’s **Import Extension** command, then run `npm run build:local`. For development with automatic rebuilds, use `npm run dev`.
