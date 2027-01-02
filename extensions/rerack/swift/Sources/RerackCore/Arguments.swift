struct Arguments {
    enum Action: String {
        case save, restore, undo, list, show, delete, apps, allow, demo, help, version
    }

    var action: Action = .restore
    var name = "default"
    var apps: [String] = []
    var preview = false
    var overwrite = false
    var json = false
    var details = false

    init(_ arguments: [String]) throws {
        var remaining = arguments.makeIterator()
        var positional: [String] = []
        var flags = true
        while let argument = remaining.next() {
            guard flags && argument.hasPrefix("-") else {
                positional.append(argument)
                continue
            }
            switch argument {
            case "--": flags = false
            case "-h", "--help":
                action = .help
                return
            case "-V", "--version":
                action = .version
                return
            case "--dry-run": preview = true
            case "--force": overwrite = true
            case "--json": json = true
            case "--details": details = true
            case "--app":
                guard let id = remaining.next(), Windows.validApp(id) else {
                    throw RerackError("Use --app with a bundle ID from 'rerack apps'.")
                }
                if !apps.contains(id) { apps.append(id) }
            default:
                throw RerackError("Unknown option. See 'rerack --help'.")
            }
        }

        if let first = positional.first {
            if let command = Action(rawValue: first) {
                action = command
                switch command {
                case .save, .show, .restore, .delete, .allow:
                    let required = command == .delete || command == .allow
                    guard positional.count <= 2, !required || positional.count == 2 else {
                        throw RerackError("Expected one argument for '\(first)'. See 'rerack --help'.")
                    }
                    if positional.count == 2 { name = positional[1] }
                default:
                    guard positional.count == 1 else { throw RerackError("'\(first)' takes no layout name.") }
                }
            } else {
                guard positional.count == 1 else { throw RerackError("Quote layout names that contain spaces.") }
                name = first
            }
        }

        if action == .allow {
            guard name == Spaces.missionHost || Windows.validApp(name) else {
                throw RerackError("Supply a bundle ID from 'rerack apps'.")
            }
        } else if !Store.validName(name) {
            throw RerackError("Use 1–64 letters, digits, spaces, - or _. Start with a letter or digit.")
        }
        if action != .save && (overwrite || !apps.isEmpty) {
            throw RerackError("Only save accepts --force and --app.")
        }
        if preview && action != .restore && action != .undo {
            throw RerackError("Only restore and undo accept --dry-run.")
        }
        if details && (action != .list || !json) {
            throw RerackError("Use --details with list --json.")
        }
        if json && !preview && action != .list && action != .show && action != .apps {
            throw RerackError("Use --json with list, show, apps, restore --dry-run or undo --dry-run.")
        }
    }

    static let help = """
    Rerack  ·  Save and restore macOS window layouts

      rerack                       Restore the layout called default
      rerack NAME                  Reopen missing apps and restore their windows
      rerack save [NAME]           Save the current arrangement
      rerack restore [NAME]        Restore a layout, including reserved names
      rerack undo                  Reverse the previous placement
      rerack list                  List saved layouts
      rerack show [NAME]           Inspect a saved layout
      rerack delete NAME           Delete a layout from this Mac
      rerack apps                  List regular apps, bundle IDs and permissions
      rerack allow BUNDLE          Ask macOS for window control
      rerack demo                  Preview two sample desktops without access

    Options
      --app BUNDLE    Limit save to one app. Repeat for more apps.
      --force         Replace an existing named layout on save.
      --dry-run       Preview restore or undo without making changes.
      --json          Print list, show, apps or --dry-run results as JSON.
      --details       Include layout details with list --json.
      --help          Show this help.
      --version       Show the CLI version.

    Examples
      rerack save code --app com.apple.Terminal --app com.openai.codex
      rerack code --dry-run
      rerack code

    Save includes running apps and accessible windows across desktops.
    Restore uses the original desktops and physical screens when available.
    """
}
