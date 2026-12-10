# Open Camera Menu Bar

Click the menu bar icon to check your camera view.

## Grid lines

Open the extension preferences and turn on **Vertical Grid Lines**, **Horizontal Grid Lines**, or both. Each option draws two lines that split the picture into thirds, so you can center yourself and level the shot before a call.

With a grid option on, the icon opens the camera in its own floating window. With both off, it opens Raycast's Camera command, as before.

In the camera window:

| Key | Action |
| --- | --- |
| `V` | Show or hide vertical lines |
| `H` | Show or hide horizontal lines |
| `M` | Mirror the video |
| `Esc` or `⌘W` | Close the window |

Right-click the video for the same options and to pick another camera. Changes you make in the window last until you close it. The preferences set what you see when it opens.

## Development

The camera window is a small Swift program in `swift/camera-helper`. `npm run dev` and `npm run build` compile it into `assets/OpenCameraHelper`, which needs the Xcode command line tools.
