/* Background counter. Listens to key presses (it cannot change or block them)
 * and keeps two kinds of numbers: presses per key per day, and presses per hour.
 * The order of keys is never stored.
 *
 * Nothing leaves this Mac: before the first key is counted, the process asks macOS
 * to deny it all networking. That cannot be undone while it runs, and if macOS
 * refuses, it does not count. */
#include <ApplicationServices/ApplicationServices.h>
#include <sandbox.h>
#include <signal.h>
#include <sqlite3.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>
#include "core.h"

#define FLUSH_SECONDS 30
#define SLOTS 256

static struct { char name[32]; long n; } counts[SLOTS];
static long hour_total;
static char day[11];
static int hour = -1;
static sqlite3 *db;
static Core core;
static CFMachPortRef tap;
static const char *marker; /* optional file; when it is deleted, stop */
static volatile sig_atomic_t quitting; /* the timer notices it within a second */

static void stop(int s) { (void)s; quitting = 1; }

static int64_t now_ms(void) { return clock_gettime_nsec_np(CLOCK_UPTIME_RAW) / 1000000; }

static bool put(const char *sql, const char *key, int h, long n) {
    sqlite3_stmt *s;
    if (sqlite3_prepare_v2(db, sql, -1, &s, NULL) != SQLITE_OK) return false;
    sqlite3_bind_text(s, 1, day, -1, SQLITE_STATIC);
    if (key) sqlite3_bind_text(s, 2, key, -1, SQLITE_STATIC);
    else sqlite3_bind_int(s, 2, h);
    sqlite3_bind_int64(s, 3, n);
    bool ok = sqlite3_step(s) == SQLITE_DONE;
    sqlite3_finalize(s);
    return ok;
}

static bool flush(void) {
    if (!hour_total) return true;
    bool ok = sqlite3_exec(db, "BEGIN IMMEDIATE", 0, 0, 0) == SQLITE_OK;
    for (int i = 0; ok && i < SLOTS && counts[i].n; i++)
        ok = put("INSERT INTO keys VALUES (?,?,?) ON CONFLICT DO UPDATE SET n = n + excluded.n",
                 counts[i].name, 0, counts[i].n);
    ok = ok && put("INSERT INTO hours VALUES (?,?,?) ON CONFLICT DO UPDATE SET n = n + excluded.n",
                   NULL, hour, hour_total);
    ok = ok && sqlite3_exec(db, "COMMIT", 0, 0, 0) == SQLITE_OK;
    if (!ok) { /* keep the counts in memory and try again next time */
        fprintf(stderr, "save delayed: %s\n", sqlite3_errmsg(db));
        sqlite3_exec(db, "ROLLBACK", 0, 0, 0);
        return false;
    }
    memset(counts, 0, sizeof counts);
    hour_total = 0;
    return true;
}

static void roll_clock(void) {
    time_t t = time(NULL);
    struct tm tm;
    char d[11];
    localtime_r(&t, &tm);
    strftime(d, sizeof d, "%Y-%m-%d", &tm);
    if (tm.tm_hour == hour && !strcmp(d, day)) return;
    if (flush()) { strcpy(day, d); hour = tm.tm_hour; }
}

static void count(const char *name) {
    roll_clock();
    for (int i = 0; i < SLOTS; i++) {
        if (counts[i].n && strcmp(counts[i].name, name)) continue;
        if (!counts[i].n) snprintf(counts[i].name, sizeof counts[i].name, "%s", name);
        counts[i].n++;
        hour_total++;
        return;
    }
}

static CGEventRef on_event(CGEventTapProxy p, CGEventType type, CGEventRef e, void *x) {
    (void)p; (void)x;
    if (type == kCGEventTapDisabledByTimeout || type == kCGEventTapDisabledByUserInput) {
        CGEventTapEnable(tap, true);
        return e;
    }
    /* Keystrokes sent by apps (dictation pasting text, for example) are not yours. */
    if (CGEventGetIntegerValueField(e, kCGEventSourceUnixProcessID) != 0) return e;
    int code = (int)CGEventGetIntegerValueField(e, kCGKeyboardEventKeycode);
    uint64_t flags = CGEventGetFlags(e);
    if (type == kCGEventFlagsChanged)
        core_modifier(&core, now_ms(), code, flags);
    else
        core_key(&core, now_ms(), code, flags, type == kCGEventKeyDown,
                 CGEventGetIntegerValueField(e, kCGKeyboardEventAutorepeat) != 0);
    return e;
}

static void on_timer(CFRunLoopTimerRef t, void *x) {
    (void)t; (void)x;
    static int n;
    if (quitting) { CFRunLoopStop(CFRunLoopGetMain()); return; }
    core_tick(&core, now_ms());
    if (++n % FLUSH_SECONDS == 0) {
        flush();
        if (marker && access(marker, F_OK) != 0) {
            fprintf(stderr, "stopped: the extension was removed\n");
            quitting = 1;
        }
    }
}

int main(int argc, char **argv) {
    if (argc < 2 || argc > 3) { fprintf(stderr, "usage: counter DATABASE [MARKER]\n"); return 2; }
    if (argc == 3) marker = argv[2];
    if (marker && access(marker, F_OK) != 0) return 0;
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    char *why = NULL;
    if (sandbox_init(kSBXProfileNoNetwork, SANDBOX_NAMED, &why) != 0) {
        fprintf(stderr, "macOS would not block networking, so nothing is counted: %s\n",
                why ? why : "no reason given");
        sleep(10);
        return 1;
    }
#pragma clang diagnostic pop
    if (!CGPreflightListenEventAccess()) {
        CGRequestListenEventAccess(); /* shows the macOS permission prompt */
        fprintf(stderr, "waiting for Input Monitoring permission\n");
        sleep(10);
        return 1; /* launchd starts it again */
    }
    if (sqlite3_open(argv[1], &db) != SQLITE_OK) { fprintf(stderr, "cannot open database\n"); return 1; }
    sqlite3_busy_timeout(db, 500);
    if (sqlite3_exec(db,
            "CREATE TABLE IF NOT EXISTS keys (day TEXT, key TEXT, n INTEGER NOT NULL,"
            " PRIMARY KEY (day, key)) WITHOUT ROWID;"
            "CREATE TABLE IF NOT EXISTS hours (day TEXT, hour INTEGER, n INTEGER NOT NULL,"
            " PRIMARY KEY (day, hour)) WITHOUT ROWID;", 0, 0, 0) != SQLITE_OK) return 1;

    core_init(&core, count);
    roll_clock();
    CGEventMask mask = CGEventMaskBit(kCGEventKeyDown) | CGEventMaskBit(kCGEventKeyUp) |
                       CGEventMaskBit(kCGEventFlagsChanged);
    tap = CGEventTapCreate(kCGSessionEventTap, kCGHeadInsertEventTap, kCGEventTapOptionListenOnly,
                           mask, on_event, NULL);
    if (!tap) { fprintf(stderr, "macOS refused the listener\n"); sleep(10); return 1; }
    CFRunLoopSourceRef src = CFMachPortCreateRunLoopSource(NULL, tap, 0);
    CFRunLoopAddSource(CFRunLoopGetMain(), src, kCFRunLoopCommonModes);
    CFRunLoopTimerRef timer = CFRunLoopTimerCreate(NULL, CFAbsoluteTimeGetCurrent() + 1, 1, 0, 0,
                                                   on_timer, NULL);
    CFRunLoopAddTimer(CFRunLoopGetMain(), timer, kCFRunLoopCommonModes);
    signal(SIGTERM, stop);
    signal(SIGINT, stop);
    fprintf(stderr, "listening\n");
    CFRunLoopRun();
    core_tick(&core, now_ms() + GAP + 1);
    flush();
    sqlite3_close(db);
    return 0;
}
