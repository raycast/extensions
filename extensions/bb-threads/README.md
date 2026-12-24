# bb Threads for Raycast

See and search your [bb](https://getbb.app) threads from Raycast. This is an
unofficial extension: it is not made by or affiliated with the bb team.

Needs the bb desktop app installed and running on this Mac.

## Search bb Threads (command)
Type "bb" in Raycast. It lists every top-level bb thread, searchable by title
or project, in three groups: **Needs you**, **Running**, **Everything else**
(newest first). Enter opens the thread in bb; Cmd+R refreshes.

## bb Threads (widget)
Widgets can't be searched and aren't on by default: add it from
Raycast → Manage Widgets → bb Threads. It lists the bb threads that need you:

1. Stopped with an error (red)
2. Waiting on you for an answer (orange)
3. A reply you haven't read (blue)
4. Still running (yellow; you can turn this off in the widget's settings)

Newest come first within each group, up to Raycast's limit of 12 rows. Child
threads are left off, because their parent thread reports them. Click a row to
open that thread in bb. Clicking the card itself opens bb.

While the card is on screen it refreshes every 20 seconds. With Raycast closed
it refreshes every 5 minutes.

## How it reads bb
It runs the bb CLI that ships inside `/Applications/bb.app`
(`bb thread list`, `bb project list`, `bb thread open`) with Raycast's own Node,
so it needs nothing else installed. If bb moves, set **bb CLI path** in the
widget's settings.

## Develop
```bash
npm install
npm run dev        # loads it into Raycast; then Manage Widgets → bb Threads
npm test           # ordering and filtering rules
npm run typecheck
```

## Credits
The extension icon is bb's app icon, from
[get-bb/bb](https://github.com/get-bb/bb) (`apps/desktop/assets/icon.png`),
used under its MIT license:

> MIT License
>
> Copyright (c) 2026 Michael Yong
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.
