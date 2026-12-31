import Foundation

/// The Python engine, run as a child. It stops by itself when our end of its input closes, even if we crash.
final class Engine {
    let port: UInt16
    let log: URL
    private let process = Process()
    private let input = Pipe()
    private var stopping = false

    var address: URL { URL(string: "http://127.0.0.1:\(port)/")! }

    init() {
        port = Engine.freePort()
        let library = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0]
        log = library.appendingPathComponent("Logs/Song Toolbox.log")
    }

    func start(onExit: @escaping () -> Void) throws {
        let resources = Bundle.main.resourceURL!
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("Song Toolbox")
        try FileManager.default.createDirectory(at: caches, withIntermediateDirectories: true)
        try FileManager.default.createDirectory(at: log.deletingLastPathComponent(), withIntermediateDirectories: true)
        FileManager.default.createFile(atPath: log.path, contents: nil)
        let output = try FileHandle(forWritingTo: log)

        var environment = ProcessInfo.processInfo.environment
        environment["PATH"] = resources.appendingPathComponent("bin").path + ":/usr/bin:/bin"
        environment["SONG_TOOLBOX_PORT"] = String(port)
        environment["SONG_TOOLBOX_NO_BROWSER"] = "1"
        environment["SONG_TOOLBOX_CHILD"] = "1"
        environment["NUMBA_CACHE_DIR"] = caches.path

        process.executableURL = resources.appendingPathComponent("python/bin/python3.12")
        // -I ignores the user's own Python set-up. -B keeps the signed app unchanged.
        process.arguments = ["-I", "-B", "-c", "from song_toolbox.app import main; main()"]
        process.environment = environment
        process.standardInput = input
        process.standardOutput = output
        process.standardError = output
        process.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async { if self?.stopping == false { onExit() } }
        }
        try process.run()
    }

    func whenReady(_ ready: @escaping () -> Void) {
        URLSession.shared.dataTask(with: address.appendingPathComponent("api/settings")) { [weak self] _, response, _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
                guard let self, !self.stopping else { return }
                (response as? HTTPURLResponse)?.statusCode == 200 ? ready() : self.whenReady(ready)
            }
        }.resume()
    }

    func stop() {
        stopping = true
        try? input.fileHandleForWriting.close()
    }

    /// 4870 when it is free, so the page keeps the same address and its saved choices.
    private static func freePort() -> UInt16 {
        bind(to: 4870) ?? bind(to: 0) ?? 4870
    }

    private static func bind(to port: UInt16) -> UInt16? {
        let handle = socket(AF_INET, SOCK_STREAM, 0)
        defer { close(handle) }
        var address = sockaddr_in()
        address.sin_family = sa_family_t(AF_INET)
        address.sin_port = port.bigEndian
        address.sin_addr.s_addr = inet_addr("127.0.0.1")
        var size = socklen_t(MemoryLayout<sockaddr_in>.size)
        return withUnsafeMutablePointer(to: &address) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                Darwin.bind(handle, $0, size) == 0 && getsockname(handle, $0, &size) == 0
            }
        } ? UInt16(bigEndian: address.sin_port) : nil
    }
}
