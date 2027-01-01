#if PROBE
import AppKit
import WebKit

/// Only in test builds. Runs check.js inside the real window, prints what it returns, then quits.
enum Probe {
    private static var started = false

    static func prepare(_ settings: WKWebViewConfiguration) {
        // WebKit's own pretend microphone, so a test never asks for or uses the real one.
        settings.preferences.setValue(true, forKey: "mockCaptureDevicesEnabled")
        // The pretend microphone beeps, and someone may be working at this Mac.
        let silent = """
        const connect = AudioNode.prototype.connect;
        AudioNode.prototype.connect = function (to, ...rest) {
          if (!(to instanceof AudioDestinationNode)) return connect.call(this, to, ...rest);
          const quiet = new GainNode(this.context, { gain: 0 });
          connect.call(quiet, to);
          return connect.call(this, quiet, ...rest);
        };
        """
        settings.userContentController.addUserScript(WKUserScript(source: silent, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    static func run(_ delegate: AppDelegate) {
        guard !started else { return }
        started = true
        // WebKit holds microphone requests while a window is covered by others.
        delegate.web.setValue(false, forKey: "windowOcclusionDetectionEnabled")
        delegate.web.window?.level = .floating
        delegate.web.window?.orderFrontRegardless()
        let folder = URL(fileURLWithPath: ProcessInfo.processInfo.environment["PROBE_DIR"]!)
        let script = try! String(contentsOf: folder.appendingPathComponent("check.js"), encoding: .utf8)
        delegate.web.callAsyncJavaScript(script, in: nil, in: .page) { result in
            switch result {
            case .success(let value): print("RESULT", value)
            case .failure(let error): print("FAILED", error)
            }
            delegate.web.takeSnapshot(with: nil) { image, _ in
                if let data = image?.tiffRepresentation {
                    try? data.write(to: folder.appendingPathComponent("window.tiff"))
                }
                fflush(stdout)
                NSApp.terminate(nil)
            }
        }
    }
}
#endif
