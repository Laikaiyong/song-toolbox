import Foundation

/// words.json is made by packaging/words.py from the translations of the pages.
private let words: [String: String] = {
    guard let language = Bundle.main.preferredLocalizations.first,
          let file = Bundle.main.url(forResource: "words", withExtension: "json"),
          let data = try? Data(contentsOf: file),
          let all = try? JSONDecoder().decode([String: [String: String]].self, from: data) else { return [:] }
    return all[language] ?? [:]
}()

func t(_ text: String) -> String { words[text] ?? text }
