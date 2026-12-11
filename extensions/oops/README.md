<p align="center"><img src="media/logo.svg" width="128" alt="Oops logo: a smiling face"></p>

# 🙊 Oops

A Raycast extension that fixes text typed in the wrong keyboard layout.

You meant to type `привет` but the keyboard was on English, so you got `ghbdtn`. Select it and run
**Fix It**: the converted text is copied to the clipboard and the keyboard switches to Russian. Works with any
keyboard layouts you have enabled on macOS, in both directions.

🌍 Supports all **262 keyboard layouts that ship with macOS**, from Arabic, Greek and Hebrew to Hindi, Korean and Thai.
Every one of them is covered by the tests.

## 🚀 Setup

Install **Oops** from the [Raycast Store](https://www.raycast.com/store), then give it a hotkey. You need at least
two keyboard layouts enabled in System Settings → Keyboard → Input Sources.

### ⌨️ Assign a hotkey

Raycast does not let an extension pick its own hotkey, so set one:

1. Run **Fix It Settings** in Raycast. It opens the Oops page in Raycast Settings
   (or go there yourself: Raycast Settings (⌘,) → **Extensions** → **Oops**).
2. Click the **Hotkey** field next to **Fix It** and press a shortcut, for example ⌥⇧Space.

Then fixing text is: select it, press the hotkey, paste.

## 🧰 Commands

### 🪄 Fix It

Takes the text from, in order: the **Text** box (press Tab after typing `fix it` in Raycast), the selected text in
the frontmost app, or the clipboard. Then it:

1. Detects which layout the text was typed in.
2. Converts it key by key to the target layout.
3. Copies the result and switches the keyboard to the target layout.

Choosing the target:

- With two layouts, it is the other one.
- With three or more, it is the layout you last converted to from that source.
- The first time from a source, when more than one layout fits, it opens **Fix It as** so you can choose.
- Wrong target? Run Fix It again within 10 seconds on the same text (or on its result) to try the next layout.

After a run, its subtitle in Raycast shows the last conversion, e.g. `ghbdtn → привет · ABC → Russian`.

### ⚙️ Fix It Settings

Opens the Oops page in Raycast Settings, where you can give **Fix It** (or **Fix It as**) a keyboard shortcut.

### 🎯 Fix It as

![Fix It as: previews of the text in each layout](media/fix-it-as.png)

Lists every layout with a preview of the text converted into it. Last used and recent layouts come first, and the
search box filters by layout name.

| Key | Action                                                           |
| --- | ---------------------------------------------------------------- |
| ↵   | Copy, switch the keyboard and remember the choice for next time  |
| ⌘C  | Copy only                                                        |
| ⌘T  | "Typed in…": tell Oops which layout the text was really typed in |

A ⌘T correction is remembered, but only to break ties: when two layouts fit the text equally well (Russian and
Ukrainian share most letters), Fix It picks the one you chose. Text that only one layout can type is never redirected.

## 🔧 How it works

- `swift/Sources/OopsKeyboard.swift` uses macOS Text Input Sources to list the enabled layouts, read what each key
  types (plain and with Shift), and switch layouts. Raycast compiles it with the extension.
- `src/convert.ts` holds the logic, free of Raycast APIs so it can be tested:
  - Detection: a layout scores by how many of the text's characters it can type, then by how many only it can type;
    ties go to the active layout.
  - Conversion: each character maps to the one on the same physical key in the target layout.
- Remembered targets, recent targets, corrections and the last run live in Raycast's LocalStorage.

Rules worth knowing:

- Digits stay as typed (`123` and Arabic-Indic `١٢٣` are never converted) and do not count towards detection.
- Keys that type several characters at once (Hebrew Shift+A `שׁ`, Arabic lam-alef `لا`) convert as one key.
- A half-space typed with Shift+B maps back to Shift+B, so a capital B survives a round trip.

## ⚠️ Known limits

- When a layout puts the same character on two keys (Hebrew ו, Arabic PC ذ), Oops cannot tell which key you pressed,
  so those characters may convert back to the other key.
- `gh` typed on Arabic PC reads back as `b`, because the B key types the same `لا`.
- Mostly-Latin layouts (Dvorak, Cherokee QWERTY) cannot be told apart from ABC by the text alone.
- A conversion made in **Fix It as** does not update Fix It's subtitle: Raycast only lets a command change its own.

## 🧪 Development

Building from source needs Node.js and Xcode (Raycast compiles the Swift package).

```sh
npm install
npm run dev        # load into Raycast and rebuild on changes; the extension stays installed afterwards
npm test           # 370+ tests, including all 262 keyboard layouts that ship with macOS
npm run typecheck
npm run lint
npm run build      # production build, also updates the installed extension
npm run fixtures   # re-dump the key maps in test/fixtures/layouts after a macOS update
```

`PLAN.md` describes how the extension was built, phase by phase.
