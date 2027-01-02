# Smart QR

Scan QR codes on macOS with Raycast. Smart QR copies the decoded text without opening links. If a scan finds multiple results, choose one to copy.

| Command | Action |
| --- | --- |
| Smart Scan QR | Scan near the pointer first, then search the rest of that display. |
| Scan QR in Selection | Drag around a code. Press Esc to cancel. |
| Scan QR from Clipboard | Replace a copied image with the decoded text. |

## Permissions

For screen scans, allow Raycast under **System Settings → Privacy & Security → Screen & System Audio Recording**. Clipboard scans work without this permission. All images are processed locally.

## Examples

Both codes decode to `Smart QR OK`.

![Inverted QR code](media/inverted.png) ![Tilted QR code](media/try.png)

![Raycast confirmation after scanning either example](media/result.png)
