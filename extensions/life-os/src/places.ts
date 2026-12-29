// The fixed lists Life OS starts everyone with. Raycast never reads a person's Life OS, so these
// are the names as they come; a life area renamed on the site still gets the right star or rock,
// because only its id is sent.
export const SITE = "https://createyourlifeos.com";

export const LIFE_AREAS = [
  { id: "professional-world", icon: "🌎", title: "Professional World" },
  { id: "physical-health", icon: "🏃", title: "Physical Health" },
  { id: "romantic-world", icon: "🌹", title: "Romantic World" },
  { id: "social-health", icon: "💛", title: "Friendships" },
  { id: "family", icon: "🧬", title: "Family" },
  { id: "home", icon: "🏡", title: "Home" },
  { id: "philanthropy", icon: "🤲", title: "Philanthropy" },
  { id: "hobbies-adventure", icon: "🧭", title: "Hobbies / Adventure" },
  { id: "wealth", icon: "🏦", title: "Wealth" },
];

export const SOP_AREAS = [
  { icon: "📬", title: "Inbox management" },
  { icon: "🗓️", title: "Calendar management" },
  { icon: "✈️", title: "Travel management" },
  { icon: "📞", title: "Synchronous comms" },
  { icon: "💬", title: "Asynchronous comms" },
  { icon: "🛠️", title: "Service pro coordination" },
  { icon: "⚙️", title: "Systems improvements" },
  { icon: "📌", title: "Project management" },
];

/** Who someone is to you: the birthday reset's own choices and symbols. Any number of them. */
export const PERSON_TAGS = [
  { id: "family", icon: "🧬", title: "Family" },
  { id: "professional", icon: "🤝", title: "Professional relationship" },
  { id: "best-friends", icon: "⭐", title: "Best friend" },
  { id: "friends", icon: "❤️", title: "Friend" },
  { id: "sunlight", icon: "☀️", title: "Being around them feels like sunlight" },
  { id: "incomplete", icon: "🟩", title: "Something is incomplete in our communication" },
];

/** How often to be in touch, in My people's own words. */
export const PEOPLE_CADENCES = [
  "Daily",
  "Weekly",
  "Monthly",
  "Quarterly",
  "Yearly",
  "Every couple years",
  "Once in a blue moon",
  "Whenever paths cross",
];

export const PAGES = [
  { title: "Morning Pages", path: "/morningpages", about: "Today's page" },
  { title: "Priority Map", path: "/prioritymap", about: "Your Big Rocks, quarter by quarter" },
  { title: "Zoom Out", path: "/zoomout", about: "Your life areas and your night sky" },
  { title: "Zoom Out Goals", path: "/zoomoutgoals", about: "Where each life area is heading" },
  { title: "EA OS", path: "/delegation", about: "Your SOPs and what your EA carries" },
  { title: "My People", path: "/mypeople", about: "Who matters and how often you're in touch" },
  { title: "Compound Effect Habits", path: "/habits", about: "The small things that add up" },
  { title: "Life Experiments", path: "/experiments", about: "What you're trying out" },
  { title: "Dopamine Sculpting", path: "/dopaminesculpting", about: "Shape what pulls you" },
  { title: "Mindset Chiropractic", path: "/mindset", about: "Straighten out a stuck thought" },
  { title: "Resets", path: "/resets", about: "Monthly, quarterly, yearly and birthday" },
  { title: "Starting Point", path: "/startingpoint", about: "Where you began" },
  { title: "Session Vault", path: "/vault", about: "Your coaching sessions" },
  { title: "The Course", path: "/course", about: "Lessons" },
  { title: "Get Coaching", path: "/coaching", about: "Ask for help" },
  { title: "Settings", path: "/settings", about: "Your account and connected tools" },
];
