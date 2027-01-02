// What an epiphany is: the same five as the Zoom Out sky (src/lib/epiphanyKinds.ts in Life OS).

export const EPIPHANY_KINDS = [
  { id: "epiphany", icon: "💡", title: "Epiphany", about: "A breakthrough realization." },
  { id: "golden-rule", icon: "📏", title: "Golden Rule", about: "A principle I want to make decisions by." },
  { id: "quote", icon: "💬", title: "Quote", about: "Someone else's words I want to remember." },
  {
    id: "jar-of-awesome",
    icon: "🫙",
    title: "Jar of Awesome",
    about: "A win, compliment, or moment worth celebrating.",
  },
  {
    id: "powerful-question",
    icon: "❓",
    title: "Powerful Question",
    about: "A question that helps me see things differently.",
  },
] as const;

export type EpiphanyKind = (typeof EPIPHANY_KINDS)[number]["id"];
