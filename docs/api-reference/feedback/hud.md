# HUD

When the user takes an action that has the side effect of closing Raycast (for example when copying something in the [Clipboard](../clipboard.md)), you can use a HUD to confirm that the action worked properly.

![](../../.gitbook/assets/hud.webp)

## API Reference

### showHUD

A HUD will automatically hide the main window and show a compact message at the bottom of the screen.

#### Signature

```typescript
async function showHUD(
  title: string,
  options?: {
    clearRootSearch?: boolean;
    popToRootType?: PopToRootType;
    primaryAction?: HUDAction;
    secondaryAction?: HUDAction;
  }
): Promise<void>;
```

#### Example

```typescript
import { showHUD } from "@raycast/api";

export default async function Command() {
  await showHUD("Hey there 👋");
}
```

`showHUD` closes the main window when called, so you can use the same options as `closeMainWindow`:

```typescript
import { PopToRootType, showHUD } from "@raycast/api";

export default async function Command() {
  await showHUD("Hey there 👋", { clearRootSearch: true, popToRootType: PopToRootType.Immediate });
}
```

A single action appears as a button. With two actions, the HUD shows a menu instead. Selecting an action dismisses the HUD. The promise returned by `showHUD` resolves when the HUD appears, without waiting for a selection.

Tools and no-view commands launched in the background can show a plain HUD, but passing an action rejects the promise because the worker exits when the entry point returns.

```typescript
import { Clipboard, showHUD } from "@raycast/api";

export default async function Command() {
  await showHUD("Link ready", {
    primaryAction: { title: "Copy Link", onAction: () => Clipboard.copy("https://raycast.com") },
    secondaryAction: { title: "Copy Title", onAction: () => Clipboard.copy("Raycast") },
  });
}
```

#### Parameters

<FunctionParametersTableFromJSDoc name="showHUD" />

#### Return

A Promise that resolves when the HUD is shown.

## Types

### HUDAction

An action the user can select on a [HUD](#showhud).

#### Properties

<InterfaceTableFromJSDoc name="HUDAction" />
