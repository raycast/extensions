import { Icon } from "@raycast/api";

export const assistant = {
  name: "Muse",
  chatLabel: "Muse",
  chatLocation: "the Muse app",
  emailPreference: "museEmail",
  recipientPattern: /@muse\.ai$/i,
  recipientHint: "Enter your Muse assistant’s email address ending in @muse.ai.",
  extraActions: (silent: boolean) => [
    {
      id: "remember",
      title: "Remember This",
      icon: Icon.Brain,
      instruction: silent
        ? "Remember the key facts from this for future conversations if possible. Do not send a confirmation."
        : "Remember the key facts from this for future conversations. Tell me what you remembered or if you could not save it.",
    },
    {
      id: "monitor",
      title: "Keep an Eye on This",
      icon: Icon.Binoculars,
      instruction: silent
        ? "Monitor this for changes. Notify me only when a relevant change occurs. If the source, the change to watch for, or when to stop is unclear, leave monitoring pending."
        : "Monitor this for changes and notify me when something relevant changes. Ask me if the source, the change to watch for, or when to stop is unclear. Confirm what you can monitor.",
    },
  ],
} as const;
