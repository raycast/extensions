# Last Look

Select a poster, PDF or carousel in Finder, run **Check Selected Files**, and see what's wrong before it gets printed or posted.

## What it checks

| Check | Result |
| :-- | :-- |
| Dummy text, such as 12345 67890, lorem ipsum or TBD | Stop |
| A QR code that doesn't scan, or whose page doesn't open | Stop |
| A web address in the text that doesn't open | Stop |
| "slash" or "dot com" written as words | Look |
| Text or a QR code within 10 mm of the edge (Print) | Look |
| Under 200 dpi at print size (Print) | Look |
| Carousel pages of different sizes | Look |

It also lists every phone number, date, name, email and link in large text, for you to tick off. A computer can spot a number that looks fake, but not a real-looking one that belongs to someone else.

Choose **Print** or **Screen** at the top right. Screen skips margins and dpi. To check a carousel saved as separate images, select them all.

## Good to know

- The first check after installing or updating can take about a minute while macOS prepares its text reader. After that, a poster takes about a second.
- Your files are never changed, and nothing it reads is saved.
- Reading happens on your Mac with Apple's Vision. No AI service is used.
- To test a link, Last Look opens it once, so that website sees a visit from your Mac.
- An image with no print size saved in it is measured as if printed on A4.
- Raycast needs permission to read your Finder selection. macOS asks the first time.
