import Foundation

struct Display: Decodable, Equatable {
    let timeText, titleText, badgeText: String
    let tags, lines: [String]
}

struct AlarmState: Decodable {
    struct Row: Decodable {
        let id, status: String
        let ringingSessionId: String?
    }
    let alarms: [Row]

    func activeIDs(in session: String) -> Set<String> {
        Set(alarms.filter { $0.ringingSessionId == session && $0.status == "ringing" }.map(\.id))
    }
}

// Keep the original due order and the same localized labels as the Raycast list.
struct BatchItem: Decodable {
    let id: String
    let display: Display
    let line: String

    static func display(for items: [BatchItem], active: Set<String>) -> Display? {
        let remaining = items.filter { active.contains($0.id) }
        guard let first = remaining.first?.display else { return nil }
        guard remaining.count > 1 else { return first }
        return Display(timeText: first.timeText, titleText: first.titleText,
                       badgeText: "\(remaining.count) ALARMS", tags: first.tags,
                       lines: remaining.dropFirst().map(\.line))
    }
}
