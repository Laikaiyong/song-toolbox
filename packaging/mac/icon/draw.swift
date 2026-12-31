import AppKit

let folder = URL(fileURLWithPath: CommandLine.arguments[1])
try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)

func color(_ hex: Int) -> NSColor {
    NSColor(srgbRed: CGFloat(hex >> 16) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1)
}

func shape(_ x: Double, _ y: Double, _ width: Double, _ height: Double, _ hex: Int) {
    color(hex).setFill()
    let round = min(width, height) / 2
    NSBezierPath(roundedRect: NSRect(x: x, y: y, width: width, height: height), xRadius: round, yRadius: round).fill()
}

for points in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let pixels = points * scale
        let image = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels, bitsPerSample: 8, samplesPerPixel: 4,
            hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: image)
        NSGraphicsContext.current!.cgContext.scaleBy(x: CGFloat(pixels) / 1024, y: CGFloat(pixels) / 1024)
        color(0x181818).setFill()
        NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 185, yRadius: 185).fill()
        color(0xFF6D52).setStroke()
        let handle = NSBezierPath(roundedRect: NSRect(x: 392, y: 480, width: 240, height: 270), xRadius: 80, yRadius: 80)
        handle.lineWidth = 56
        handle.stroke()
        color(0xF3F3F3).setFill()
        NSBezierPath(roundedRect: NSRect(x: 232, y: 270, width: 560, height: 380), xRadius: 80, yRadius: 80).fill()
        for (column, height) in [80.0, 180, 250, 130, 80].enumerated() {
            shape(Double(column) * 84 + 321, 460 - height / 2, 46, height, 0x181818)
        }
        let name = "icon_\(points)x\(points)\(scale == 2 ? "@2x" : "").png"
        try image.representation(using: .png, properties: [:])!.write(to: folder.appendingPathComponent(name))
    }
}
