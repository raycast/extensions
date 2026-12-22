/// Decides which key events count as a press, and under which name.
///
/// It sees keys after remapping tools such as Karabiner-Elements. Those often press or lift
/// modifiers themselves, and that isn't the person typing:
///
///     Hyper+Q -> "!"            lifts Hyper, presses Shift+1, puts Hyper back
///     Hyper+H -> left arrow     lifts Hyper, presses the arrow, puts Hyper back
///     Space as Shift when held  presses Shift, lifts it, then taps Space
///
/// Such changes come within `gap` milliseconds of the key, far faster than fingers do. So a
/// modifier counts once it's clear that it was meant: when another key is pressed while it's held,
/// or when it's released and no key follows at once.
final class PressRules {
    private enum State {
        case idle, undecided, dropped, confirmed, counted
    }

    private struct Modifier {
        let name: String
        let keyCode: Int
        /// The bit for this side of the keyboard in the event flags.
        let bit: UInt64
        var state = State.idle
        var isHeld = false
        var pressedAt = -1_000_000
        var releasedAt = -1_000_000
        /// The keys that are down and that this modifier was lifted for.
        var liftedFor = Set<Int>()
        var liftEndedAt = -1_000_000

        init(_ name: String, _ keyCode: Int, _ bit: UInt64) {
            self.name = name
            self.keyCode = keyCode
            self.bit = bit
        }
    }

    static let gap = 25
    /// Stop expecting a lifted modifier to come back after this long.
    private static let patience = 3000
    private static let shiftFlag: UInt64 = 0x20000
    private static let capsLock = 57
    /// macOS sends codes above these for things like the globe key, on top of the change of fn.
    private static let keyCodes = 0..<128

    private let count: (String) -> Void
    // Four on the left, four on the right, then fn.
    private var modifiers = [
        Modifier("left_control", 59, 0x1), Modifier("left_shift", 56, 0x2),
        Modifier("left_command", 55, 0x8), Modifier("left_option", 58, 0x20),
        Modifier("right_control", 62, 0x2000), Modifier("right_shift", 60, 0x4),
        Modifier("right_command", 54, 0x10), Modifier("right_option", 61, 0x40),
        Modifier("fn", 63, 0x800000),
    ]
    /// When each key that is down was pressed.
    private var keysDown: [Int: Int] = [:]
    private var lastKeyAt = -1_000_000
    private var modifiersChangedAt = -1_000_000

    init(count: @escaping (String) -> Void) {
        self.count = count
    }

    /// Counts the modifiers that turned out to be meant. Call it now and then.
    func tick(at time: Int) {
        for index in modifiers.indices {
            if time - lastKeyAt > Self.patience { modifiers[index].liftedFor.removeAll() }
            let isReleased = !modifiers[index].isHeld && time - modifiers[index].releasedAt > Self.gap
            if modifiers[index].state == .undecided && isReleased && modifiers[index].liftedFor.isEmpty {
                modifiers[index].state = .confirmed // released, and no key followed
            }
        }
        // The four of Hyper change one after the other, so wait for all of them.
        guard time - modifiersChangedAt > Self.gap else { return }
        for side in [0..<4, 4..<8] where side.allSatisfy({ modifiers[$0].state == .confirmed }) {
            for index in side { modifiers[index].state = .counted }
            count("hyper") // all four together
        }
        for index in modifiers.indices where modifiers[index].state == .confirmed {
            modifiers[index].state = .counted
            count(modifiers[index].name)
        }
    }

    func modifierChanged(at time: Int, keyCode: Int, flags: UInt64) {
        tick(at: time)
        if keyCode == Self.capsLock {
            count("caps_lock")
            return
        }
        guard let index = modifiers.firstIndex(where: { $0.keyCode == keyCode }) else { return }

        let isDown = flags & modifiers[index].bit != 0
        guard isDown != modifiers[index].isHeld else { return }
        modifiers[index].isHeld = isDown
        modifiersChangedAt = time
        if !isDown {
            modifiers[index].releasedAt = time
            return
        }
        let isPutBack = !modifiers[index].liftedFor.isEmpty || time - modifiers[index].liftEndedAt <= Self.gap
        if isPutBack {
            // It was only lifted for a remapped key, so the person is still holding it.
            if modifiers[index].state != .counted { modifiers[index].state = .confirmed }
            modifiers[index].liftedFor.removeAll()
        } else if time - modifiers[index].releasedAt > Self.gap {
            if modifiers[index].state == .confirmed { count(modifiers[index].name) }
            modifiers[index].state = .undecided
            modifiers[index].pressedAt = time
        }
    }

    func keyUp(at time: Int, keyCode: Int) {
        tick(at: time)
        guard let pressedAt = keysDown.removeValue(forKey: keyCode) else { return }
        lastKeyAt = time
        let isInstantTap = time - pressedAt <= Self.gap
        for index in modifiers.indices where modifiers[index].liftedFor.contains(keyCode) {
            modifiers[index].liftedFor.remove(keyCode)
            modifiers[index].liftEndedAt = time
            if modifiers[index].state == .undecided {
                // An instant tap right after the release: the modifier was that key all along.
                modifiers[index].state = isInstantTap ? .dropped : .confirmed
                modifiersChangedAt = time
            }
        }
    }

    func keyDown(at time: Int, keyCode: Int, flags: UInt64, isRepeat: Bool) {
        tick(at: time)
        guard Self.keyCodes.contains(keyCode) else { return }
        lastKeyAt = time
        if isRepeat { return } // holding a key is one press
        keysDown[keyCode] = time
        for index in modifiers.indices {
            if time - modifiers[index].releasedAt <= Self.gap || !modifiers[index].liftedFor.isEmpty {
                modifiers[index].liftedFor.insert(keyCode)
            } else if modifiers[index].state == .undecided {
                // Pressed at the same instant as the key means that it's part of a remap.
                modifiers[index].state = time - modifiers[index].pressedAt <= Self.gap ? .idle : .confirmed
                modifiersChangedAt = time
            }
        }
        guard let key = Self.keys[keyCode] else { return }
        let isShifted = flags & Self.shiftFlag != 0
        count(isShifted ? key.shifted ?? key.name : key.name)
    }

    /// Names for the macOS virtual key codes, and the symbol that Shift gives on a US keyboard.
    private static let keys: [Int: (name: String, shifted: String?)] = [
        0: ("a", nil), 1: ("s", nil), 2: ("d", nil), 3: ("f", nil), 4: ("h", nil), 5: ("g", nil),
        6: ("z", nil), 7: ("x", nil), 8: ("c", nil), 9: ("v", nil), 10: ("non_us_backslash", nil),
        11: ("b", nil), 12: ("q", nil), 13: ("w", nil), 14: ("e", nil), 15: ("r", nil),
        16: ("y", nil), 17: ("t", nil), 18: ("1", "!"), 19: ("2", "@"), 20: ("3", "#"),
        21: ("4", "$"), 22: ("6", "^"), 23: ("5", "%"), 24: ("equal_sign", "+"), 25: ("9", "("),
        26: ("7", "&"), 27: ("hyphen", "_"), 28: ("8", "*"), 29: ("0", ")"),
        30: ("close_bracket", "}"), 31: ("o", nil), 32: ("u", nil), 33: ("open_bracket", "{"),
        34: ("i", nil), 35: ("p", nil), 36: ("return_or_enter", nil), 37: ("l", nil),
        38: ("j", nil), 39: ("quote", "\""), 40: ("k", nil), 41: ("semicolon", ":"),
        42: ("backslash", "|"), 43: ("comma", "<"), 44: ("slash", "?"), 45: ("n", nil),
        46: ("m", nil), 47: ("period", ">"), 48: ("tab", nil), 49: ("spacebar", nil),
        50: ("grave_accent_and_tilde", "~"), 51: ("delete_or_backspace", nil), 53: ("escape", nil),
        64: ("f17", nil), 65: ("keypad_period", nil), 67: ("keypad_asterisk", nil),
        69: ("keypad_plus", nil), 71: ("keypad_num_lock", nil), 75: ("keypad_slash", nil),
        76: ("keypad_enter", nil), 78: ("keypad_hyphen", nil), 79: ("f18", nil), 80: ("f19", nil),
        81: ("keypad_equal_sign", nil), 82: ("keypad_0", nil), 83: ("keypad_1", nil),
        84: ("keypad_2", nil), 85: ("keypad_3", nil), 86: ("keypad_4", nil), 87: ("keypad_5", nil),
        88: ("keypad_6", nil), 89: ("keypad_7", nil), 90: ("f20", nil), 91: ("keypad_8", nil),
        92: ("keypad_9", nil), 96: ("f5", nil), 97: ("f6", nil), 98: ("f7", nil), 99: ("f3", nil),
        100: ("f8", nil), 101: ("f9", nil), 103: ("f11", nil), 105: ("f13", nil), 106: ("f16", nil),
        107: ("f14", nil), 109: ("f10", nil), 111: ("f12", nil), 113: ("f15", nil),
        114: ("help", nil), 115: ("home", nil), 116: ("page_up", nil), 117: ("delete_forward", nil),
        118: ("f4", nil), 119: ("end", nil), 120: ("f2", nil), 121: ("page_down", nil),
        122: ("f1", nil), 123: ("left_arrow", nil), 124: ("right_arrow", nil),
        125: ("down_arrow", nil), 126: ("up_arrow", nil),
    ]
}
