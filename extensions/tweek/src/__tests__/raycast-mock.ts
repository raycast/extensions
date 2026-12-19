export const Color = {
  PrimaryText: "PrimaryText",
  SecondaryText: "SecondaryText",
  Green: "Green",
  Red: "Red",
  Blue: "Blue",
  Yellow: "Yellow",
  Orange: "Orange",
  Purple: "Purple",
};

export const Icon = new Proxy(
  {
    CheckCircle: "CheckCircle",
    Circle: "Circle",
    CircleFilled: "CircleFilled",
    Calendar: "Calendar",
    Repeat: "Repeat",
    CheckList: "CheckList",
    Trash: "Trash",
    Filter: "Filter",
    RotateAntiClockwise: "RotateAntiClockwise",
    Eye: "Eye",
    EyeDisabled: "EyeDisabled",
    ExclamationMark: "ExclamationMark",
    AppWindowList: "AppWindowList",
    Plus: "Plus",
    Gear: "Gear",
    Key: "Key",
    CheckRosette: "CheckRosette",
    ArrowRight: "ArrowRight",
    Clock: "Clock",
  } as Record<string, string>,
  {
    get(target, prop: string) {
      return target[prop] ?? prop;
    },
  },
);

export const Action = Object.assign(() => null, {
  Style: {
    Regular: "regular",
    Destructive: "destructive",
  },
  Push: () => null,
  CopyToClipboard: () => null,
  OpenInBrowser: () => null,
  SubmitForm: () => null,
});

export const ActionPanel = Object.assign(() => null, {
  Section: () => null,
  Submenu: () => null,
});

export const List = Object.assign(() => null, {
  Section: () => null,
  Item: Object.assign(() => null, {
    Detail: Object.assign(() => null, {
      Metadata: Object.assign(() => null, {
        TagList: Object.assign(() => null, {
          Item: () => null,
        }),
        Label: () => null,
        Separator: () => null,
      }),
    }),
  }),
  Dropdown: Object.assign(() => null, {
    Section: () => null,
    Item: () => null,
  }),
  EmptyView: () => null,
});

export const Toast = {
  Style: {
    Animated: "Animated",
    Success: "Success",
    Failure: "Failure",
  },
};

export async function showToast() {
  return { style: "", title: "", message: "" };
}

export function getPreferenceValues() {
  return {
    apiKey: "test_api_key_123",
    dateFormat: "dd/MM/yyyy",
    weekStartsOn: "Monday",
    defaultTaskColor: "blank",
    hideCompleted: false,
  };
}

export class Cache {
  private map = new Map<string, string>();
  get(key: string) {
    return this.map.get(key);
  }
  set(key: string, val: string) {
    this.map.set(key, val);
  }
  remove(key: string) {
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
}

export const Keyboard = {
  Shortcut: {
    Common: {
      New: { modifiers: ["cmd"], key: "n" },
      Edit: { modifiers: ["cmd"], key: "e" },
      Remove: { modifiers: ["cmd"], key: "d" },
      Refresh: { modifiers: ["cmd"], key: "r" },
    },
  },
};

export async function popToRoot() {
  return;
}

export const LaunchType = {
  UserInitiated: "userInitiated",
  Background: "background",
};

export async function launchCommand() {
  return;
}

export async function openCommandPreferences() {
  return;
}

export async function openExtensionPreferences() {
  return;
}

export const Widget = {
  EmptyState: () => null,
  Status: () => null,
  Media: () => null,
  Timer: () => null,
  List: Object.assign(() => null, {
    Item: () => null,
    Layout: {
      Tiles: "tiles",
      Rows: "rows",
    },
  }),
  Stats: Object.assign(() => null, {
    Item: () => null,
  }),
  Gauges: Object.assign(() => null, {
    Item: () => null,
    Variant: {
      Ring: "ring",
      Dial: "dial",
    },
  }),
  Charts: Object.assign(() => null, {
    Item: () => null,
  }),
};
