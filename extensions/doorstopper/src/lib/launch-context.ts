// Passed by the Doorstopper Status widget when it launches a command, so the command omits its HUD:
// the widget card shows the new state itself, and a HUD over the widget would be noise.
export type WidgetLaunchContext = { suppressHUD?: boolean };
