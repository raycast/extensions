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

| Name | Description | Type |
| :--- | :--- | :--- |
| title<mark style="color:red;">*</mark> | The title that will be displayed in the HUD. | <code>string</code> |
| options | The actions to show and how to close the main window. | <code>Object</code> |
| options.clearRootSearch | Clears the text in the root search bar and scrolls to the top | <code>boolean</code> |
| options.popToRootType | Defines the pop to root behavior (PopToRootType); the default is to to respect the user's "Pop to Root Search" preference in Raycast | <code>[PopToRootType](../window-and-search-bar.md#poptoroottype)</code> |
| options.primaryAction | The main action on the HUD. Selecting it dismisses the HUD. | <code>[HUDAction](hud.md#hudaction)</code> |
| options.secondaryAction | An additional action, shown alongside the primary action in the HUD menu. | <code>[HUDAction](hud.md#hudaction)</code> |

#### Return

A Promise that resolves when the HUD is shown.

## Types

### HUDAction

An action the user can select on a [HUD](#showhud).

#### Properties

| Property | Description | Type |
| :--- | :--- | :--- |
| onAction<mark style="color:red;">*</mark> | Called when the user selects the action. | <code>() => void</code> |
| title<mark style="color:red;">*</mark> | The label of the action. | <code>string</code> |
