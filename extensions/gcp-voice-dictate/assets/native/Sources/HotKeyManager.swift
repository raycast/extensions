import Carbon.HIToolbox
import Foundation

final class HotKeyManager {
    enum Mode {
        case inactive
        case listening
        case review
    }

    private var eventHandlerRef: EventHandlerRef?
    private var registeredRefs: [EventHotKeyRef] = []

    var onEscapePressed: (() -> Void)?
    var onFinishPressed: (() -> Void)?
    var onReviewPastePressed: (() -> Void)?
    var onReviewCopyPressed: (() -> Void)?
    var onReviewToggleRawPressed: (() -> Void)?

    private static weak var sharedInstance: HotKeyManager?

    init() {
        Self.sharedInstance = self
        installHandlerIfNeeded()
    }

    deinit {
        setMode(.inactive)
        if let handler = eventHandlerRef {
            RemoveEventHandler(handler)
        }
    }

    func setMode(_ mode: Mode) {
        unregisterAll()
        switch mode {
        case .inactive:
            break
        case .listening:
            // ID 1: Esc -> Cancel recording cleanly without sending Esc to focused terminal/editor
            register(id: 1, keyCode: UInt32(kVK_Escape), modifiers: 0)
            // ID 2: Cmd + Return -> Finish & paste clean transcript
            register(id: 2, keyCode: UInt32(kVK_Return), modifiers: UInt32(cmdKey))
        case .review:
            // ID 1: Esc -> Dismiss review
            register(id: 1, keyCode: UInt32(kVK_Escape), modifiers: 0)
            // ID 3: Return -> Paste clean transcript
            register(id: 3, keyCode: UInt32(kVK_Return), modifiers: 0)
            // ID 4: Cmd + C -> Copy clean transcript
            register(id: 4, keyCode: UInt32(kVK_ANSI_C), modifiers: UInt32(cmdKey))
            // ID 5: Tab -> Toggle Clean vs Raw preview
            register(id: 5, keyCode: UInt32(kVK_Tab), modifiers: 0)
        }
    }

    private func installHandlerIfNeeded() {
        guard eventHandlerRef == nil else { return }

        var eventType = EventTypeSpec(
            eventClass: OSType(kEventClassKeyboard),
            eventKind: UInt32(kEventHotKeyPressed)
        )

        let callback: EventHandlerUPP = { _, eventRef, _ -> OSStatus in
            guard let eventRef = eventRef else { return OSStatus(eventNotHandledErr) }
            var hotKeyID = EventHotKeyID()
            let status = GetEventParameter(
                eventRef,
                EventParamName(kEventParamDirectObject),
                EventParamType(typeEventHotKeyID),
                nil,
                MemoryLayout<EventHotKeyID>.size,
                nil,
                &hotKeyID
            )
            guard status == noErr else { return status }

            DispatchQueue.main.async {
                HotKeyManager.sharedInstance?.handleHotKey(id: hotKeyID.id)
            }
            return noErr
        }

        InstallEventHandler(
            GetApplicationEventTarget(),
            callback,
            1,
            &eventType,
            nil,
            &eventHandlerRef
        )
    }

    private func register(id: UInt32, keyCode: UInt32, modifiers: UInt32) {
        let signature = OSType(0x47564454) // 'GVDT'
        let hotKeyID = EventHotKeyID(signature: signature, id: id)
        var ref: EventHotKeyRef?
        let status = RegisterEventHotKey(
            keyCode,
            modifiers,
            hotKeyID,
            GetApplicationEventTarget(),
            0,
            &ref
        )
        if status == noErr, let ref = ref {
            registeredRefs.append(ref)
        }
    }

    private func unregisterAll() {
        for ref in registeredRefs {
            UnregisterEventHotKey(ref)
        }
        registeredRefs.removeAll()
    }

    private func handleHotKey(id: UInt32) {
        switch id {
        case 1:
            onEscapePressed?()
        case 2:
            onFinishPressed?()
        case 3:
            onReviewPastePressed?()
        case 4:
            onReviewCopyPressed?()
        case 5:
            onReviewToggleRawPressed?()
        default:
            break
        }
    }
}
