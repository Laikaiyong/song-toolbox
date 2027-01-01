import AppKit
import UniformTypeIdentifiers
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate {
    private let engine = Engine()
    private var window: NSWindow!
    private(set) var web: WKWebView!
    private let starting = NSTextField(labelWithString: t("Starting Song Toolbox…"))

    func applicationDidFinishLaunching(_: Notification) {
        makeWindow()
        do {
            try engine.start { [weak self] in self?.fail() }
        } catch {
            return fail()
        }
        engine.whenReady { [weak self] in
            guard let self else { return }
            web.load(URLRequest(url: engine.address))
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_: NSApplication) -> Bool { true }
    func applicationWillTerminate(_: Notification) { engine.stop() }

    private func makeWindow() {
        let settings = WKWebViewConfiguration()
        settings.mediaTypesRequiringUserActionForPlayback = []
        settings.preferences.isElementFullscreenEnabled = true
        #if PROBE
        Probe.prepare(settings)
        #endif
        web = WKWebView(frame: .zero, configuration: settings)
        web.uiDelegate = self
        web.navigationDelegate = self
        web.isHidden = true

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
            styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Song Toolbox"
        window.backgroundColor = NSColor(name: nil) { $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? NSColor(white: 0x12 / 255, alpha: 1) : .white }
        window.titlebarAppearsTransparent = true
        window.isReleasedWhenClosed = false
        window.minSize = NSSize(width: 760, height: 560)
        window.center()
        window.setFrameAutosaveName("Song Toolbox")

        let content = window.contentView!
        starting.font = .systemFont(ofSize: 17)
        for view in [starting, web!] {
            view.translatesAutoresizingMaskIntoConstraints = false
            content.addSubview(view)
        }
        NSLayoutConstraint.activate([
            starting.centerXAnchor.constraint(equalTo: content.centerXAnchor),
            starting.centerYAnchor.constraint(equalTo: content.centerYAnchor),
            web.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            web.topAnchor.constraint(equalTo: content.topAnchor),
            web.bottomAnchor.constraint(equalTo: content.bottomAnchor),
        ])
        window.makeKeyAndOrderFront(nil)
        NSApp.activate()
    }

    private func fail() {
        let alert = NSAlert()
        alert.messageText = t("Song Toolbox stopped working")
        alert.informativeText = t("Your songs are safe. Open Song Toolbox again. If this keeps happening, the log file shows what went wrong.")
        alert.addButton(withTitle: t("Quit"))
        alert.addButton(withTitle: t("Show log file"))
        if alert.runModal() == .alertSecondButtonReturn {
            NSWorkspace.shared.activateFileViewerSelecting([engine.log])
        }
        NSApp.terminate(nil)
    }
}

extension AppDelegate: WKNavigationDelegate, WKDownloadDelegate {
    func webView(_: WKWebView, didFinish _: WKNavigation!) {
        web.isHidden = false
        window.makeFirstResponder(web)
        #if PROBE
        Probe.run(self)
        #endif
    }

    func webViewWebContentProcessDidTerminate(_: WKWebView) { web.reload() }

    func webView(_: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if action.shouldPerformDownload { return decisionHandler(.download) }
        // YouTube and the others play inside a frame. The window itself never leaves the app.
        if action.targetFrame?.isMainFrame == false { return decisionHandler(.allow) }
        if url.host() == engine.address.host() || url.scheme == "blob" || url.scheme == "about" { return decisionHandler(.allow) }
        openOutside(url)
        decisionHandler(.cancel)
    }

    func webView(_: WKWebView, navigationAction _: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_: WKDownload, decideDestinationUsing _: URLResponse, suggestedFilename name: String, completionHandler: @escaping (URL?) -> Void) {
        let folder = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        let wanted = folder.appendingPathComponent((name as NSString).lastPathComponent)
        let stem = wanted.deletingPathExtension().lastPathComponent
        var target = wanted
        var copy = 2
        while FileManager.default.fileExists(atPath: target.path) {
            target = folder.appendingPathComponent("\(stem) \(copy)").appendingPathExtension(wanted.pathExtension)
            copy += 1
        }
        completionHandler(target)
    }

    fileprivate func openOutside(_ url: URL) {
        if ["http", "https"].contains(url.scheme) { NSWorkspace.shared.open(url) }
    }
}

extension AppDelegate: WKUIDelegate {
    func webView(_: WKWebView, createWebViewWith _: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures _: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { openOutside(url) }
        return nil
    }

    func webView(_: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame _: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowedContentTypes = [.audio, .movie, UTType(filenameExtension: "mkv") ?? .movie, .zip, .json, .commaSeparatedText, .plainText]
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    // The page is our own. macOS still asks the user the first time.
    func webView(_: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame _: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host == engine.address.host() && type == .microphone ? .grant : .deny)
    }
}
