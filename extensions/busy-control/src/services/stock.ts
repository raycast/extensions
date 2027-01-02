/**
 * Media that is part of BUSY Bar firmware. The HTTP API does not list it, so
 * the names are kept here. Titles are what the user sees.
 */
export interface StockItem {
  title: string;
  path: string;
}

const animation = (title: string, name: string): StockItem => ({
  title,
  path: `shared/animations/${name}_72x16.anim`,
});
const image = (title: string, name: string): StockItem => ({ title, path: `shared/${name}.image` });
const sound = (title: string, name: string): StockItem => ({ title, path: `shared/${name}.snd` });

export const STOCK_ANIMATIONS: StockItem[] = [
  animation("On Air", "on_air"),
  animation("On Call", "on_call"),
  animation("Meeting", "meeting"),
  animation("Do Not Disturb", "dnd"),
  animation("Flow", "flow"),
  animation("Coding", "coding"),
  animation("Booked", "booked"),
  animation("Keep Out", "keep_out"),
  animation("Back Soon", "back_soon"),
  animation("Lunch", "lunch"),
  animation("Chill Time", "chill_time"),
  animation("Low Social Battery", "low_social_battery"),
  animation("Wave", "wave_invitation"),
];

export const STOCK_IMAGES: StockItem[] = [
  image("Coffee", "dt_coffee"),
  image("Tea", "dt_tea"),
  image("Pizza", "dt_pizza"),
  image("Burger", "dt_burger"),
  image("Work", "dt_work"),
  image("Study", "dt_study"),
  image("Home", "dt_home"),
  image("Book", "dt_book"),
  image("Yes", "dt_yes"),
  image("No", "dt_no"),
  image("Available", "dt_available"),
  image("Unavailable", "dt_unavailable"),
  image("Red Heart", "dt_heart_red"),
  image("Happy Face", "dt_emoji_happy"),
  image("Sleeping Face", "dt_emoji_sleep"),
  image("Sparkles", "dt_sparkls_1"),
];

export const STOCK_SOUNDS: StockItem[] = [
  sound("Event Starts", "calendar_event_starts"),
  sound("Reminder Ends", "calendar_reminder_ends"),
  sound("Volume Change", "volume_change"),
];
