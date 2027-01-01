import AppKit
import SwiftUI

struct ReplyResult: Encodable, Sendable {
    let body: String
    let send: Bool
}

@MainActor
final class ReplyWindow: NSPanel, NSWindowDelegate {
    override var canBecomeKey: Bool { true }

    static func present(_ reply: ReplyContent) -> ReplyResult {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        let window = ReplyWindow(
            contentRect: NSRect(x: 0, y: 0, width: 862, height: 548),
            styleMask: [.titled, .fullSizeContentView, .resizable, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        window.isReleasedWhenClosed = false
        window.isMovableByWindowBackground = true
        window.hidesOnDeactivate = false
        window.title = reply.replyAll ? "Reply All" : "Reply"
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.isOpaque = false
        window.backgroundColor = .clear
        window.level = .popUpMenu
        window.collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary]
        window.delegate = window

        let editor = ReplyEditor()
        editor.string = reply.body
        editor.setSelectedRange(NSRange(location: (reply.body as NSString).length, length: 0))
        let content = NSHostingView(rootView: ReplyView(reply: reply, editor: editor))
        content.sizingOptions = [.minSize]
        window.contentView = content
        content.layoutSubtreeIfNeeded()
        window.initialFirstResponder = editor
        window.center()
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(editor)
        let response = app.runModal(for: window)
        window.orderOut(nil)
        return ReplyResult(body: editor.string, send: response == .OK)
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.stopModal(withCode: .cancel)
        return false
    }

    override func cancelOperation(_ sender: Any?) {
        NSApp.stopModal(withCode: .cancel)
    }

    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        let modifiers = event.modifierFlags.intersection([.command, .shift, .option, .control])
        if modifiers == .command {
            switch event.charactersIgnoringModifiers {
            case "w": NSApp.stopModal(withCode: .cancel)
            case "\r": NSApp.stopModal(withCode: .OK)
            case "a": firstResponder?.tryToPerform(#selector(NSText.selectAll(_:)), with: nil)
            case "c": firstResponder?.tryToPerform(#selector(NSText.copy(_:)), with: nil)
            case "x": firstResponder?.tryToPerform(#selector(NSText.cut(_:)), with: nil)
            case "v": firstResponder?.tryToPerform(#selector(NSText.paste(_:)), with: nil)
            case "z": firstResponder?.undoManager?.undo()
            default: return super.performKeyEquivalent(with: event)
            }
            return true
        }
        if modifiers == [.command, .shift], event.charactersIgnoringModifiers?.lowercased() == "z" {
            firstResponder?.undoManager?.redo()
            return true
        }
        return super.performKeyEquivalent(with: event)
    }
}

private struct ReplyView: View {
    let reply: ReplyContent
    let editor: ReplyEditor

    var body: some View {
        VStack(spacing: 18) {
            HStack {
                Button { NSApp.stopModal(withCode: .cancel) } label: {
                    Label("Back to Raycast", systemImage: "chevron.left")
                }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
                .help("Keep your text and return to Raycast (Esc)")
                Spacer()
                Label("mxr", systemImage: "envelope")
                    .foregroundStyle(.secondary)
            }
            HStack(alignment: .top, spacing: 24) {
                VStack(alignment: .leading, spacing: 10) {
                    Text(reply.replyAll ? "Reply All" : "Reply")
                        .fontWeight(.medium)
                        .foregroundStyle(.secondary)
                    VStack(spacing: 0) {
                        EditorScrollView(editor: editor)
                            .padding(.horizontal, 10)
                            .padding(.top, 12)
                        HStack(spacing: 14) {
                            Button { editor.emphasize("**") } label: {
                                Label("Bold", systemImage: "bold")
                            }
                            .keyboardShortcut("b")
                            .help("Bold (⌘B)")
                            Button { editor.emphasize("*") } label: {
                                Label("Italic", systemImage: "italic")
                            }
                            .keyboardShortcut("i")
                            .help("Italic (⌘I)")
                            Spacer()
                            Text("Markdown").font(.caption)
                        }
                        .labelStyle(.iconOnly)
                        .buttonStyle(.plain)
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 16)
                        .frame(height: 40)
                    }
                    .background(.primary.opacity(0.035), in: RoundedRectangle(cornerRadius: 13))
                    .overlay(RoundedRectangle(cornerRadius: 13).strokeBorder(.primary.opacity(0.34), lineWidth: 1.5))
                }
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        detail("To", reply.to)
                        detail("Cc", reply.cc)
                        detail("Bcc", reply.bcc)
                        detail("From", reply.from)
                        detail("Subject", reply.subject.isEmpty ? "(no subject)" : reply.subject)
                        if !reply.original.isEmpty {
                            Divider()
                            detail("Original message", reply.original)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .textSelection(.enabled)
                }
                .frame(minWidth: 244, idealWidth: 295, maxWidth: 320)
            }
            HStack {
                Text("Esc keeps your reply in Raycast")
                    .font(.callout)
                    .foregroundStyle(.secondary)
                Spacer()
                Button { NSApp.stopModal(withCode: .OK) } label: {
                    HStack(spacing: 10) {
                        Text(reply.replyAll ? "Send Reply to All" : "Send Reply").fontWeight(.medium)
                        Text("⌘ ↩").opacity(0.85)
                    }
                    .padding(.horizontal, 6)
                }
                .controlSize(.large)
                .buttonStyle(.borderedProminent)
                .keyboardShortcut(.return, modifiers: .command)
            }
        }
        .padding(.horizontal, 26)
        .padding(.vertical, 20)
        .frame(minWidth: 660, minHeight: 416)
        .background(.ultraThickMaterial)
        .ignoresSafeArea()
    }

    @ViewBuilder
    private func detail(_ label: String, _ text: String) -> some View {
        if !text.isEmpty {
            VStack(alignment: .leading, spacing: 5) {
                Text(label).fontWeight(.medium).foregroundStyle(.secondary)
                Text(text).font(.system(size: 14)).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

private struct EditorScrollView: NSViewRepresentable {
    let editor: ReplyEditor

    func makeNSView(context: Context) -> NSScrollView {
        let scroll = NSScrollView()
        scroll.drawsBackground = false
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        editor.frame = scroll.contentView.bounds
        editor.isRichText = false
        editor.allowsUndo = true
        editor.isAutomaticQuoteSubstitutionEnabled = false
        editor.isAutomaticDashSubstitutionEnabled = false
        editor.drawsBackground = false
        editor.isHorizontallyResizable = false
        editor.isVerticallyResizable = true
        editor.autoresizingMask = [.width]
        editor.textContainer?.widthTracksTextView = true
        editor.font = .systemFont(ofSize: 15)
        editor.textColor = .labelColor
        editor.setAccessibilityLabel("Reply body")
        scroll.documentView = editor
        return scroll
    }

    func updateNSView(_ nsView: NSScrollView, context: Context) {}
}

private final class ReplyEditor: NSTextView {
    override func cancelOperation(_ sender: Any?) {
        NSApp.stopModal(withCode: .cancel)
    }

    func emphasize(_ marker: String) {
        let selection = selectedRange()
        let selected = (string as NSString).substring(with: selection)
        let replacement = marker + selected + marker
        guard shouldChangeText(in: selection, replacementString: replacement) else { return }
        textStorage?.replaceCharacters(in: selection, with: replacement)
        didChangeText()
        setSelectedRange(NSRange(location: selection.location + marker.utf16.count, length: selection.length))
        window?.makeFirstResponder(self)
    }
}
