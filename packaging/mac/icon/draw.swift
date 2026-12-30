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
        let page = NSGraphicsContext.current!.cgContext
        page.translateBy(x: 512, y: 512)
        page.rotate(by: -40 * .pi / 180)
        shape(-55, -390, 110, 380, 0xFF6D52)
        shape(-165, -60, 330, 420, 0xF3F3F3)
        for row in 0..<4 { for column in -1...1 { shape(Double(column) * 80 - 21, Double(row) * 78 + 12, 42, 42, 0x181818) } }
        let name = "icon_\(points)x\(points)\(scale == 2 ? "@2x" : "").png"
        try image.representation(using: .png, properties: [:])!.write(to: folder.appendingPathComponent(name))
    }
}
