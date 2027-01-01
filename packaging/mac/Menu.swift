import AppKit

func makeMenu() -> NSMenu {
    func item(_ title: String, _ action: Selector, _ key: String, _ modifiers: NSEvent.ModifierFlags = .command) -> NSMenuItem {
        let item = NSMenuItem(title: t(title), action: action, keyEquivalent: key)
        item.keyEquivalentModifierMask = modifiers
        return item
    }
    let menus: [(String, [NSMenuItem])] = [
        ("Song Toolbox", [
            item("About Song Toolbox", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""),
            .separator(),
            item("Hide Song Toolbox", #selector(NSApplication.hide(_:)), "h"),
            item("Quit Song Toolbox", #selector(NSApplication.terminate(_:)), "q"),
        ]),
        // Without this menu, copy and paste do not work in the lyrics box.
        ("Edit", [
            item("Undo", Selector(("undo:")), "z"),
            item("Redo", Selector(("redo:")), "z", [.command, .shift]),
            .separator(),
            item("Cut", #selector(NSText.cut(_:)), "x"),
            item("Copy", #selector(NSText.copy(_:)), "c"),
            item("Paste", #selector(NSText.paste(_:)), "v"),
            item("Select All", #selector(NSText.selectAll(_:)), "a"),
        ]),
        ("Window", [
            item("Minimise", #selector(NSWindow.performMiniaturize(_:)), "m"),
            item("Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
            item("Close", #selector(NSWindow.performClose(_:)), "w"),
        ]),
    ]
    let bar = NSMenu()
    for (title, items) in menus {
        let holder = NSMenuItem()
        holder.submenu = NSMenu(title: t(title))
        items.forEach { holder.submenu!.addItem($0) }
        bar.addItem(holder)
    }
    return bar
}
