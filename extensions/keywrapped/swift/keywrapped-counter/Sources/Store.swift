import Foundation
import SQLite3

/// Keeps presses per key per day, and presses per hour. Never the order of keys.
final class Store {
    private static let copyText = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

    private var database: OpaquePointer?
    private var day = ""
    private var hour: Int32 = -1
    private var pending: [String: Int64] = [:]

    init(path: String) throws {
        guard sqlite3_open(path, &database) == SQLITE_OK else {
            throw CounterError("The counts file couldn't be opened")
        }
        sqlite3_busy_timeout(database, 500)
        let ready = execute("""
            CREATE TABLE IF NOT EXISTS keys (day TEXT, key TEXT, n INTEGER NOT NULL,
                PRIMARY KEY (day, key)) WITHOUT ROWID;
            CREATE TABLE IF NOT EXISTS hours (day TEXT, hour INTEGER, n INTEGER NOT NULL,
                PRIMARY KEY (day, hour)) WITHOUT ROWID;
            """)
        guard ready else { throw CounterError("The counts file couldn't be prepared") }
    }

    deinit {
        sqlite3_close(database)
    }

    func add(_ key: String) {
        followClock()
        pending[key, default: 0] += 1
    }

    /// Writes what was counted since the last save. On failure it stays in memory for the next try.
    @discardableResult
    func save() -> Bool {
        if pending.isEmpty { return true }
        guard execute("BEGIN IMMEDIATE") else { return false }
        var saved = pending.allSatisfy { key, presses in
            upsert("INSERT INTO keys VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET n = n + excluded.n", presses) {
                sqlite3_bind_text($0, 2, key, -1, Self.copyText)
            }
        }
        saved = saved && upsert(
            "INSERT INTO hours VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET n = n + excluded.n",
            pending.values.reduce(0, +)
        ) {
            sqlite3_bind_int($0, 2, hour)
        }
        guard saved, execute("COMMIT") else {
            _ = execute("ROLLBACK")
            return false
        }
        pending.removeAll()
        return true
    }

    /// Everything pending belongs to one hour, so save before moving on to the next.
    private func followClock() {
        var now = time(nil)
        var local = tm()
        localtime_r(&now, &local)
        let today = String(format: "%04d-%02d-%02d", local.tm_year + 1900, local.tm_mon + 1, local.tm_mday)
        if today == day, local.tm_hour == hour { return }
        if save() {
            day = today
            hour = local.tm_hour
        }
    }

    private func execute(_ sql: String) -> Bool {
        sqlite3_exec(database, sql, nil, nil, nil) == SQLITE_OK
    }

    private func upsert(_ sql: String, _ presses: Int64, bindSecond: (OpaquePointer?) -> Void) -> Bool {
        var statement: OpaquePointer?
        guard sqlite3_prepare_v2(database, sql, -1, &statement, nil) == SQLITE_OK else { return false }
        defer { sqlite3_finalize(statement) }
        sqlite3_bind_text(statement, 1, day, -1, Self.copyText)
        bindSecond(statement)
        sqlite3_bind_int64(statement, 3, presses)
        return sqlite3_step(statement) == SQLITE_DONE
    }
}
