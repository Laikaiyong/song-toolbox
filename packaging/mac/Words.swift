import Foundation

/// English, then Simplified and Traditional Chinese. The pages have their own in web/src/i18n.
private let chinese: [String: (String, String)] = [
    "Starting Song Toolbox…": ("正在启动 Song Toolbox…", "正在啟動 Song Toolbox…"),
    "Song Toolbox stopped working": ("Song Toolbox 停止运行了", "Song Toolbox 停止執行了"),
    "Your songs are safe. Open Song Toolbox again. If this keeps happening, the log file shows what went wrong.": ("你的歌曲没有丢失。请重新打开 Song Toolbox。如果一直这样，日志文件会显示原因。", "你的歌曲沒有丟失。請重新開啟 Song Toolbox。如果一直這樣，日誌檔案會顯示原因。"),
    "Quit": ("退出", "退出"),
    "Show log file": ("显示日志文件", "顯示日誌檔案"),
    "About Song Toolbox": ("关于 Song Toolbox", "關於 Song Toolbox"),
    "Hide Song Toolbox": ("隐藏 Song Toolbox", "隱藏 Song Toolbox"),
    "Quit Song Toolbox": ("退出 Song Toolbox", "退出 Song Toolbox"),
    "Edit": ("编辑", "編輯"),
    "Undo": ("撤销", "還原"),
    "Redo": ("重做", "重做"),
    "Cut": ("剪切", "剪下"),
    "Copy": ("复制", "拷貝"),
    "Paste": ("粘贴", "貼上"),
    "Select All": ("全选", "全選"),
    "Window": ("窗口", "視窗"),
    "Minimise": ("最小化", "縮到最小"),
    "Full Screen": ("全屏", "全屏"),
    "Close": ("关闭", "關閉"),
]

func t(_ text: String) -> String {
    let system = Bundle.main.preferredLocalizations.first ?? "en"
    guard system.hasPrefix("zh"), let words = chinese[text] else { return text }
    return system.hasPrefix("zh-Hant") ? words.1 : words.0
}
