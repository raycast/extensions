import FocusCore
import Foundation
import Testing

@Suite("FocusCore Tests")
struct FocusCoreTests {
    private static let fixturesDir: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()
        .deletingLastPathComponent()
        .deletingLastPathComponent()
        .deletingLastPathComponent()
        .appendingPathComponent("fixtures", isDirectory: true)

    private func makePlan(
        goal: String = "Deep Work",
        durationMin: Int? = 25,
        mode: FocusMode = .block,
        apps: [String] = [],
        sites: [String] = [],
        curtain: Bool = false
    ) -> FocusPlan {
        let cfg = FocusConfig(
            goal: goal,
            durationMin: durationMin,
            mode: mode,
            apps: apps,
            sites: sites,
            categoryIds: [],
            curtain: curtain
        )
        return FocusPlan(config: cfg, effective: FocusRules(apps: apps, sites: sites), art: FocusArtConfig())
    }

    @Test("Round-trip shared wire fixtures")
    func roundTripSharedFixtures() throws {
        let decoder = FocusWire.makeDecoder()
        let encoder = FocusWire.makeEncoder()

        // State fixture
        let stateData = try Data(contentsOf: Self.fixturesDir.appendingPathComponent("state-v1.json"))
        let state = try decoder.decode(FocusState.self, from: stateData).validated()
        #expect(state.id == "11111111-1111-4111-8111-111111111111")
        #expect(state.rev == 3)
        let reencodedState = try encoder.encode(state)
        let roundTrippedState = try decoder.decode(FocusState.self, from: reencodedState)
        #expect(state == roundTrippedState)

        // Requests fixture
        let reqData = try Data(contentsOf: Self.fixturesDir.appendingPathComponent("requests-v1.json"))
        let reqs = try decoder.decode([FocusRequestV1].self, from: reqData)
        #expect(reqs.count == 8)
        for req in reqs {
            let valid = try req.validated()
            let enc = try encoder.encode(valid)
            let dec = try decoder.decode(FocusRequestV1.self, from: enc)
            #expect(valid == dec)
        }

        // Acks fixture
        let ackData = try Data(contentsOf: Self.fixturesDir.appendingPathComponent("acks-v1.json"))
        let acks = try decoder.decode([FocusAck].self, from: ackData)
        #expect(acks.count == 2)
        let encAcks = try encoder.encode(acks)
        let decAcks = try decoder.decode([FocusAck].self, from: encAcks)
        #expect(acks == decAcks)

        // Events fixture
        let evData = try Data(contentsOf: Self.fixturesDir.appendingPathComponent("events-v1.json"))
        let events = try decoder.decode([FocusEventV1].self, from: evData)
        #expect(events.count == 2)
        for ev in events {
            let valid = try ev.validated()
            let enc = try encoder.encode(valid)
            let dec = try decoder.decode(FocusEventV1.self, from: enc)
            #expect(valid == dec)
        }
    }

    @Test("Reject unknown wire version")
    func rejectUnknownWireVersion() {
        let json = """
        {"v":2,"requestId":"22222222-2222-4222-8222-222222222221","sessionId":"11111111-1111-4111-8111-111111111111","expiresAt":1000,"op":"pause"}
        """.data(using: .utf8)!
        #expect(throws: Error.self) {
            _ = try FocusWire.makeDecoder().decode(FocusRequestV1.self, from: json)
        }
    }

    @Test("Rules match shared fixture cases")
    func rulesSharedFixtures() throws {
        struct RulesFixture: Decodable {
            struct ValidPat: Decodable { let input: String; let expected: String }
            struct MatchCase: Decodable { let url: String; let mode: FocusMode; let patterns: [String]; let expected: String }
            let validPatterns: [ValidPat]
            let invalidPatterns: [String]
            let siteMatches: [MatchCase]
        }

        let data = try Data(contentsOf: Self.fixturesDir.appendingPathComponent("rules-cases.json"))
        let fixture = try JSONDecoder().decode(RulesFixture.self, from: data)

        for vp in fixture.validPatterns {
            #expect(FocusRulesEngine.normalizeSitePattern(vp.input) == vp.expected)
        }
        for invalid in fixture.invalidPatterns {
            #expect(FocusRulesEngine.normalizeSitePattern(invalid) == nil)
        }
        for mc in fixture.siteMatches {
            let decision = FocusRulesEngine.evaluateSite(urlString: mc.url, mode: mc.mode, patterns: mc.patterns)
            #expect((decision == .blocked ? "blocked" : "allowed") == mc.expected)
        }
    }

    @Test("Exempt apps and Block/Allow modes")
    func exemptAppsAndModes() {
        let ownPid: Int32 = 4242
        for exempt in ["com.apple.finder", "com.raycast.macos", "com.apple.systempreferences", "com.aesadde.deep-work-focus"] {
            #expect(
                FocusRulesEngine.evaluateApp(bundleId: exempt, pid: 100, ownPid: ownPid, mode: .allow, apps: []) == .allowed
            )
        }
        #expect(
            FocusRulesEngine.evaluateApp(bundleId: "com.example.Other", pid: ownPid, ownPid: ownPid, mode: .allow, apps: []) == .allowed
        )
        #expect(
            FocusRulesEngine.evaluateApp(bundleId: "com.tinyspeck.slackmacgap", pid: 99, ownPid: ownPid, mode: .allow, apps: []) == .blocked
        )
        #expect(
            FocusRulesEngine.evaluateApp(bundleId: "com.tinyspeck.slackmacgap", pid: 99, ownPid: ownPid, mode: .block, apps: []) == .allowed
        )
    }

    @Test("Pause across sleep and expiry during sleep")
    func pauseAcrossSleepAndExpiryDuringSleep() throws {
        let sid = "11111111-1111-4111-8111-111111111111"
        let t0: Int64 = 1_700_000_000_000
        let started = try SessionReducer.start(sessionId: sid, plan: makePlan(durationMin: 10), now: t0)
        #expect(started.state.endsAt == t0 + 600_000)
        #expect(started.event?.event == .onStart)

        let t1 = t0 + 120_000
        guard case let .applied(paused) = SessionReducer.apply(op: .pause, to: started.state, now: t1) else {
            Issue.record("Expected pause to succeed")
            return
        }
        #expect(paused.state.accumulatedMs == 120_000)
        #expect(paused.state.runningSince == nil)
        #expect(paused.state.endsAt == nil)
        #expect(paused.event?.event == .onPause)

        let t2 = t1 + 7_200_000
        #expect(SessionReducer.reconcile(state: paused.state, now: t2) == nil)
        #expect(SessionReducer.elapsedMs(for: paused.state, at: t2) == 120_000)

        guard case let .applied(repeatPause) = SessionReducer.apply(op: .pause, to: paused.state, now: t2) else {
            Issue.record("Expected repeat pause to no-op")
            return
        }
        #expect(repeatPause.changed == false)
        #expect(repeatPause.event == nil)

        guard case let .applied(resumed) = SessionReducer.apply(op: .resume, to: paused.state, now: t2) else {
            Issue.record("Expected resume")
            return
        }
        #expect(resumed.state.endsAt == t2 + 480_000)
        #expect(resumed.event?.event == .onResume)

        let t3 = t2 + 900_000
        guard let expired = SessionReducer.reconcile(state: resumed.state, now: t3) else {
            Issue.record("Expected expiry")
            return
        }
        #expect(expired.state.phase == .completed)
        #expect(expired.state.reason == .expired)
        #expect(expired.state.accumulatedMs == 600_000)
        #expect(expired.state.endedAt == t2 + 480_000)
        #expect(expired.event?.event == .onComplete)
        #expect(expired.event?.at == t2 + 480_000)
    }

    @Test("Stale edit and shortened edit immediate completion")
    func staleEditAndShortenedEditImmediateCompletion() throws {
        let sid = "11111111-1111-4111-8111-111111111111"
        let t0: Int64 = 1_700_000_000_000
        let started = try SessionReducer.start(sessionId: sid, plan: makePlan(durationMin: 30), now: t0)

        let staleOutcome = SessionReducer.apply(op: .edit(plan: makePlan(durationMin: 20), expectedRev: 99), to: started.state, now: t0 + 1000)
        guard case .rejected(.stale, nil) = staleOutcome else {
            Issue.record("Expected stale rejection")
            return
        }

        let t1 = t0 + 600_000
        let shortenOutcome = SessionReducer.apply(op: .edit(plan: makePlan(durationMin: 5), expectedRev: 1), to: started.state, now: t1)
        guard case let .applied(completed) = shortenOutcome else {
            Issue.record("Expected immediate completion on shortened edit")
            return
        }
        #expect(completed.state.phase == .completed)
        #expect(completed.state.endedAt == t1)
        #expect(completed.event?.event == .onComplete)
    }

    @Test("Unlimited session and snooze across wake")
    func unlimitedSessionAndSnoozeAcrossWake() throws {
        let sid = "11111111-1111-4111-8111-111111111111"
        let t0: Int64 = 1_700_000_000_000
        let started = try SessionReducer.start(sessionId: sid, plan: makePlan(durationMin: nil), now: t0)
        #expect(started.state.endsAt == nil)
        #expect(SessionReducer.displayRemainingSec(for: started.state, at: t0 + 10_000) == nil)

        guard case let .applied(snoozed) = SessionReducer.apply(op: .snooze, to: started.state, now: t0 + 10_000) else {
            Issue.record("Expected snooze")
            return
        }
        #expect(snoozed.event == nil)
        #expect(snoozed.state.snoozeUntil == t0 + 310_000)
        #expect(SessionReducer.isEnforcementActive(snoozed.state, at: t0 + 200_000) == false)

        guard let cleared = SessionReducer.reconcile(state: snoozed.state, now: t0 + 350_000) else {
            Issue.record("Expected snooze clear")
            return
        }
        #expect(cleared.state.snoozeUntil == nil)
        #expect(SessionReducer.isEnforcementActive(cleared.state, at: t0 + 350_000) == true)
    }

    @Test("Escape requires a continuous three seconds and resets on release or focus loss")
    func escapeHold() {
        var hold = EscapeHold()
        #expect(hold.begin(at: 0) == true)
        #expect(hold.begin(at: 1_000_000_000) == false)
        #expect(hold.progress(at: 2_999_999_999, held: true)! < 1)
        #expect(hold.progress(at: 3_000_000_000, held: false) == nil)
        #expect(hold.progress(at: 4_000_000_000, held: true) == nil)
        #expect(hold.begin(at: 5_000_000_000) == true)
        hold.reset()
        #expect(hold.progress(at: 8_000_000_000, held: true) == nil)
        #expect(hold.begin(at: 9_000_000_000) == true)
        #expect(hold.progress(at: 12_000_000_000, held: true) == 1)
    }

    @Test("Expiry wins over SIGTERM and delayed block callbacks")
    func expiryRaces() throws {
        let state = try SessionReducer.start(sessionId: UUID().uuidString, plan: makePlan(durationMin: 1), now: 1000).state
        #expect(SessionReducer.recordBlock(state: state, resource: .site, now: 61000) == nil)
        let terminal = try #require(SessionReducer.terminate(state: state, now: 63000))
        #expect(terminal.event?.event == .onComplete)
        #expect(terminal.state.endedAt == 61000)
        #expect(SessionReducer.terminate(state: terminal.state, now: 64000) == nil)
    }

    @Test("Manual clock jumps preserve remaining time and curtain dismissal survives edits")
    func clockShiftAndCurtain() throws {
        let state = try SessionReducer.start(sessionId: UUID().uuidString, plan: makePlan(curtain: true), now: 100000).state
        let corrected = try #require(SessionReducer.adjustForClockShift(state: state, now: 50000, monotonicDeltaMs: 1500))
        #expect(SessionReducer.remainingMs(for: corrected.state, at: 50000) == 1498500)
        guard case let .applied(hidden) = SessionReducer.apply(op: .curtain(enabled: false), to: corrected.state, now: 50000) else {
            Issue.record("Expected curtain dismissal")
            return
        }
        #expect(hidden.state.phase == .running && !hidden.state.plan.config.curtain)
        #expect(hidden.event == nil)
        #expect(hidden.state.endsAt == corrected.state.endsAt)
    }

    @Test("Protected apps and all browser identifiers are recognized")
    func protectedApps() {
        for id in ["com.apple.loginwindow", "com.apple.SecurityAgent", "com.apple.ScreenSaver.Engine"] {
            #expect(FocusRulesEngine.evaluateApp(bundleId: id, pid: 2, ownPid: 3, mode: .block, apps: [id]) == .allowed)
            #expect(FocusRulesEngine.evaluateApp(bundleId: id, pid: 2, ownPid: 3, mode: .allow, apps: []) == .allowed)
        }
        for id in ["com.apple.Safari", "com.google.Chrome", "company.thebrowser.Browser", "com.brave.Browser",
                   "com.microsoft.edgemac", "com.vivaldi.Vivaldi", "com.kagi.kagimacOS"] {
            #expect(FocusRulesEngine.isSupportedBrowser(bundleId: id))
        }
    }

    @Test("Art catalog allowlist, LRU eviction, and pool scheduler")
    func artCatalogAllowlistEvictionAndScheduler() {
        #expect(URL(string: ArtCatalog.metSearchBaseURL)?.path == "/public/collection/v1.1/search")
        #expect(ArtCatalog.isAllowedMuseumImageURL(URL(string: "https://www.artic.edu/iiif/2/abc/full/1686,/0/default.jpg")!) == true)
        #expect(ArtCatalog.isAllowedMuseumImageURL(URL(string: "https://images.metmuseum.org/CRDImages/ep/original/DT1567.jpg")!) == true)
        #expect(ArtCatalog.isAllowedMuseumImageURL(URL(string: "http://www.artic.edu/iiif/2/abc.jpg")!) == false)
        #expect(ArtCatalog.isAllowedMuseumImageURL(URL(string: "https://evil.example.com/a.jpg")!) == false)

        let evicted = ArtCatalog.computeEvictions(entries: [
            ArtCacheEntry(key: "a", sizeBytes: 100, lastUsedAt: 10),
            ArtCacheEntry(key: "b", sizeBytes: 100, lastUsedAt: 30),
            ArtCacheEntry(key: "c", sizeBytes: 100, lastUsedAt: 20),
        ], maxBytes: 150)
        #expect(evicted == ["a", "c"])

        var sched = ArtPoolScheduler()
        sched.updatePools(local: ["l1", "l2"], museum: ["m1", "m2"])
        var rng = SystemRandomNumberGenerator()
        let first = sched.nextId(using: &rng)!
        let second = sched.nextId(using: &rng)!
        #expect(first.hasPrefix("l"))
        #expect(second.hasPrefix("m"))
    }

    @Test("Helium, Zen, and Chromium installed web apps are recognized as browsers")
    func heliumAndWebApps() {
        #expect(FocusRulesEngine.isSupportedBrowser(bundleId: "net.imput.helium"))
        #expect(FocusRulesEngine.isSupportedBrowser(bundleId: "app.zen-browser.zen"))
        #expect(FocusRulesEngine.webAppHostBrowser(bundleId: "net.imput.helium.app.lodlkdfmihgonocnmddehnfgiljnadcf") == "net.imput.helium")
        #expect(FocusRulesEngine.isSupportedBrowser(bundleId: "net.imput.helium.app.lodlkdfmihgonocnmddehnfgiljnadcf"))
        #expect(FocusRulesEngine.webAppHostBrowser(bundleId: "com.tinyspeck.slackmacgap") == nil)
        #expect(FocusRulesEngine.evaluateSite(urlString: "https://x.com/?utm_source=homescreen", mode: .block, patterns: ["x.com"]) == .blocked)
    }
}
