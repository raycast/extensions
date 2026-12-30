export enum RemoteDirection {
  UNKNOWN = 0,
  START_LONG = 1,
  END_LONG = 2,
  SHORT = 3,
}

/**
 * Verified Android KeyEvent.KEYCODE_* integers used by Android TV Remote Protocol v2.
 */
export enum RemoteKeyCode {
  KEYCODE_SOFT_LEFT = 1,
  KEYCODE_SOFT_RIGHT = 2,
  KEYCODE_HOME = 3,
  KEYCODE_BACK = 4,
  KEYCODE_0 = 7,
  KEYCODE_1 = 8,
  KEYCODE_2 = 9,
  KEYCODE_3 = 10,
  KEYCODE_4 = 11,
  KEYCODE_5 = 12,
  KEYCODE_6 = 13,
  KEYCODE_7 = 14,
  KEYCODE_8 = 15,
  KEYCODE_9 = 16,
  KEYCODE_DPAD_UP = 19,
  KEYCODE_DPAD_DOWN = 20,
  KEYCODE_DPAD_LEFT = 21,
  KEYCODE_DPAD_RIGHT = 22,
  KEYCODE_DPAD_CENTER = 23,
  KEYCODE_VOLUME_UP = 24,
  KEYCODE_VOLUME_DOWN = 25,
  KEYCODE_POWER = 26,
  KEYCODE_A = 29,
  KEYCODE_B = 30,
  KEYCODE_C = 31,
  KEYCODE_D = 32,
  KEYCODE_E = 33,
  KEYCODE_F = 34,
  KEYCODE_G = 35,
  KEYCODE_H = 36,
  KEYCODE_I = 37,
  KEYCODE_J = 38,
  KEYCODE_K = 39,
  KEYCODE_L = 40,
  KEYCODE_M = 41,
  KEYCODE_N = 42,
  KEYCODE_O = 43,
  KEYCODE_P = 44,
  KEYCODE_Q = 45,
  KEYCODE_R = 46,
  KEYCODE_S = 47,
  KEYCODE_T = 48,
  KEYCODE_U = 49,
  KEYCODE_V = 50,
  KEYCODE_W = 51,
  KEYCODE_X = 52,
  KEYCODE_Y = 53,
  KEYCODE_Z = 54,
  KEYCODE_COMMA = 55,
  KEYCODE_PERIOD = 56,
  KEYCODE_TAB = 61,
  KEYCODE_SPACE = 62,
  KEYCODE_ENTER = 66,
  KEYCODE_DEL = 67, // Backspace
  KEYCODE_GRAVE = 68,
  KEYCODE_MINUS = 69,
  KEYCODE_EQUALS = 70,
  KEYCODE_LEFT_BRACKET = 71,
  KEYCODE_RIGHT_BRACKET = 72,
  KEYCODE_BACKSLASH = 73,
  KEYCODE_SEMICOLON = 74,
  KEYCODE_APOSTROPHE = 75,
  KEYCODE_SLASH = 76,
  KEYCODE_AT = 77,
  KEYCODE_PLUS = 81,
  KEYCODE_MENU = 82,
  KEYCODE_SEARCH = 84,
  KEYCODE_MEDIA_PLAY_PAUSE = 85,
  KEYCODE_MEDIA_STOP = 86,
  KEYCODE_MEDIA_NEXT = 87,
  KEYCODE_MEDIA_PREVIOUS = 88,
  KEYCODE_MEDIA_REWIND = 89,
  KEYCODE_MEDIA_FAST_FORWARD = 90,
  KEYCODE_MUTE = 91,
  KEYCODE_PAGE_UP = 92,
  KEYCODE_PAGE_DOWN = 93,
  KEYCODE_ESCAPE = 111,
  KEYCODE_FORWARD_DEL = 112,
  KEYCODE_MEDIA_PLAY = 126,
  KEYCODE_MEDIA_PAUSE = 127,
  KEYCODE_VOLUME_MUTE = 164,
  KEYCODE_INFO = 165,
  KEYCODE_CHANNEL_UP = 166,
  KEYCODE_CHANNEL_DOWN = 167,
  KEYCODE_GUIDE = 172,
  KEYCODE_CAPTIONS = 175,
  KEYCODE_SETTINGS = 176,
  KEYCODE_TV_INPUT = 178,
  KEYCODE_PROG_RED = 183,
  KEYCODE_PROG_GREEN = 184,
  KEYCODE_PROG_YELLOW = 185,
  KEYCODE_PROG_BLUE = 186,
  KEYCODE_APP_SWITCH = 187,
  KEYCODE_MEDIA_AUDIO_TRACK = 222,
  KEYCODE_SLEEP = 223,
  KEYCODE_WAKEUP = 224,
  KEYCODE_VOICE_ASSIST = 231,
  KEYCODE_TV_INPUT_HDMI_1 = 243,
  KEYCODE_TV_INPUT_HDMI_2 = 244,
  KEYCODE_TV_INPUT_HDMI_3 = 245,
  KEYCODE_TV_INPUT_HDMI_4 = 246,
  KEYCODE_ALL_APPS = 284,
}

export type RemoteActionName =
  | "up"
  | "down"
  | "left"
  | "right"
  | "select"
  | "long_select"
  | "back"
  | "home"
  | "long_home"
  | "menu"
  | "app_switch"
  | "play_pause"
  | "play"
  | "pause"
  | "stop"
  | "next"
  | "previous"
  | "rewind"
  | "fast_forward"
  | "volume_up"
  | "volume_down"
  | "mute"
  | "power_toggle"
  | "wakeup"
  | "sleep"
  | "captions"
  | "audio_track"
  | "tv_input"
  | "hdmi_1"
  | "hdmi_2"
  | "hdmi_3"
  | "hdmi_4"
  | "settings"
  | "search"
  | "guide"
  | "info"
  | "channel_up"
  | "channel_down"
  | "backspace"
  | "all_apps"
  | "voice_assist";

export const ACTION_TO_KEYCODE: Record<Exclude<RemoteActionName, "long_select" | "long_home">, RemoteKeyCode> = {
  up: RemoteKeyCode.KEYCODE_DPAD_UP,
  down: RemoteKeyCode.KEYCODE_DPAD_DOWN,
  left: RemoteKeyCode.KEYCODE_DPAD_LEFT,
  right: RemoteKeyCode.KEYCODE_DPAD_RIGHT,
  select: RemoteKeyCode.KEYCODE_DPAD_CENTER,
  back: RemoteKeyCode.KEYCODE_BACK,
  home: RemoteKeyCode.KEYCODE_HOME,
  menu: RemoteKeyCode.KEYCODE_MENU,
  app_switch: RemoteKeyCode.KEYCODE_APP_SWITCH,
  play_pause: RemoteKeyCode.KEYCODE_MEDIA_PLAY_PAUSE,
  play: RemoteKeyCode.KEYCODE_MEDIA_PLAY,
  pause: RemoteKeyCode.KEYCODE_MEDIA_PAUSE,
  stop: RemoteKeyCode.KEYCODE_MEDIA_STOP,
  next: RemoteKeyCode.KEYCODE_MEDIA_NEXT,
  previous: RemoteKeyCode.KEYCODE_MEDIA_PREVIOUS,
  rewind: RemoteKeyCode.KEYCODE_MEDIA_REWIND,
  fast_forward: RemoteKeyCode.KEYCODE_MEDIA_FAST_FORWARD,
  volume_up: RemoteKeyCode.KEYCODE_VOLUME_UP,
  volume_down: RemoteKeyCode.KEYCODE_VOLUME_DOWN,
  mute: RemoteKeyCode.KEYCODE_VOLUME_MUTE,
  power_toggle: RemoteKeyCode.KEYCODE_POWER,
  wakeup: RemoteKeyCode.KEYCODE_WAKEUP,
  sleep: RemoteKeyCode.KEYCODE_SLEEP,
  captions: RemoteKeyCode.KEYCODE_CAPTIONS,
  audio_track: RemoteKeyCode.KEYCODE_MEDIA_AUDIO_TRACK,
  tv_input: RemoteKeyCode.KEYCODE_TV_INPUT,
  hdmi_1: RemoteKeyCode.KEYCODE_TV_INPUT_HDMI_1,
  hdmi_2: RemoteKeyCode.KEYCODE_TV_INPUT_HDMI_2,
  hdmi_3: RemoteKeyCode.KEYCODE_TV_INPUT_HDMI_3,
  hdmi_4: RemoteKeyCode.KEYCODE_TV_INPUT_HDMI_4,
  settings: RemoteKeyCode.KEYCODE_SETTINGS,
  search: RemoteKeyCode.KEYCODE_SEARCH,
  guide: RemoteKeyCode.KEYCODE_GUIDE,
  info: RemoteKeyCode.KEYCODE_INFO,
  channel_up: RemoteKeyCode.KEYCODE_CHANNEL_UP,
  channel_down: RemoteKeyCode.KEYCODE_CHANNEL_DOWN,
  backspace: RemoteKeyCode.KEYCODE_DEL,
  all_apps: RemoteKeyCode.KEYCODE_ALL_APPS,
  voice_assist: RemoteKeyCode.KEYCODE_VOICE_ASSIST,
};

const CHAR_KEYCODE_MAP: Record<string, RemoteKeyCode> = {
  "0": RemoteKeyCode.KEYCODE_0,
  "1": RemoteKeyCode.KEYCODE_1,
  "2": RemoteKeyCode.KEYCODE_2,
  "3": RemoteKeyCode.KEYCODE_3,
  "4": RemoteKeyCode.KEYCODE_4,
  "5": RemoteKeyCode.KEYCODE_5,
  "6": RemoteKeyCode.KEYCODE_6,
  "7": RemoteKeyCode.KEYCODE_7,
  "8": RemoteKeyCode.KEYCODE_8,
  "9": RemoteKeyCode.KEYCODE_9,
  " ": RemoteKeyCode.KEYCODE_SPACE,
  ",": RemoteKeyCode.KEYCODE_COMMA,
  ".": RemoteKeyCode.KEYCODE_PERIOD,
  "-": RemoteKeyCode.KEYCODE_MINUS,
  "=": RemoteKeyCode.KEYCODE_EQUALS,
  "+": RemoteKeyCode.KEYCODE_PLUS,
  "@": RemoteKeyCode.KEYCODE_AT,
  "/": RemoteKeyCode.KEYCODE_SLASH,
  ";": RemoteKeyCode.KEYCODE_SEMICOLON,
  "'": RemoteKeyCode.KEYCODE_APOSTROPHE,
  "[": RemoteKeyCode.KEYCODE_LEFT_BRACKET,
  "]": RemoteKeyCode.KEYCODE_RIGHT_BRACKET,
  "\\": RemoteKeyCode.KEYCODE_BACKSLASH,
  "`": RemoteKeyCode.KEYCODE_GRAVE,
  "\n": RemoteKeyCode.KEYCODE_ENTER,
  "\t": RemoteKeyCode.KEYCODE_TAB,
};

/**
 * Best-effort ASCII character -> KeyEvent mapping for custom TV keyboards
 * that do not attach an Android InputConnection (where RemoteImeBatchEdit is inactive).
 */
export function charToKeyCode(ch: string): RemoteKeyCode | undefined {
  if (ch.length !== 1) return undefined;
  const lower = ch.toLowerCase();
  if (lower >= "a" && lower <= "z") {
    return RemoteKeyCode.KEYCODE_A + (lower.charCodeAt(0) - "a".charCodeAt(0));
  }
  return CHAR_KEYCODE_MAP[ch];
}

/**
 * Returns true only when every character in `text` can be injected via `RemoteKeyInject`
 * without case folding (`A-Z` -> `a-z`) or dropping unsupported symbols/Unicode.
 */
export function canSendLosslessKeycodes(text: string): boolean {
  for (const ch of text) {
    if (ch >= "a" && ch <= "z") continue;
    if (Object.prototype.hasOwnProperty.call(CHAR_KEYCODE_MAP, ch)) continue;
    return false;
  }
  return true;
}
