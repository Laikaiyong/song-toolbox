import de from "../i18n/de.json";
import es from "../i18n/es.json";
import fr from "../i18n/fr.json";
import id from "../i18n/id.json";
import ja from "../i18n/ja.json";
import ko from "../i18n/ko.json";
import ms from "../i18n/ms.json";
import ptBR from "../i18n/pt-BR.json";
import th from "../i18n/th.json";
import vi from "../i18n/vi.json";
import zhHans from "../i18n/zh-Hans.json";
import zhHant from "../i18n/zh-Hant.json";

/** The English words are the keys, so a text without a translation does not compile. */
export type Text = keyof typeof zhHans;

export const LANGUAGES = {
  en: "English", de: "Deutsch", es: "Español", fr: "Français", id: "Bahasa Indonesia", ms: "Bahasa Melayu", "pt-BR": "Português (Brasil)",
  vi: "Tiếng Việt", th: "ไทย", ja: "日本語", ko: "한국어", "zh-Hans": "简体中文", "zh-Hant": "繁體中文",
} as const;
export type Language = keyof typeof LANGUAGES;
const WORDS: Record<Exclude<Language, "en">, Record<Text, string>> = { de, es, fr, id, ja, ko, ms, "pt-BR": ptBR, th, vi, "zh-Hans": zhHans, "zh-Hant": zhHant };

function fromSystem(): Language {
  for (const tag of navigator.languages) {
    const place = new Intl.Locale(tag).maximize();
    if (place.language === "zh" || place.language === "yue") return place.script === "Hant" ? "zh-Hant" : "zh-Hans";
    const same = (Object.keys(LANGUAGES) as Language[]).find((code) => code.split("-")[0] === place.language);
    if (same) return same;
  }
  return "en";
}

const saved = localStorage.getItem("language");
export const chosen = saved && saved in LANGUAGES ? (saved as Language) : "";
export const language: Language = chosen || fromSystem();
document.documentElement.lang = language;
const words: Record<string, string> = language === "en" ? {} : WORDS[language];

/** Texts are read once when the page opens, so a change loads it again. */
export function setLanguage(next: Language | "") {
  if (next) localStorage.setItem("language", next);
  else localStorage.removeItem("language");
  location.reload();
}

const fill = (text: string, values: unknown[]) => text.replace(/\{(\d)\}/g, (_, i) => String(values[Number(i)] ?? ""));
export const t = (text: Text, ...values: unknown[]) => fill(words[text] ?? text, values);

/** "1 song" or "2 songs". Chinese has one form for both. */
export const count = (n: number, one: Text, many: Text) => t(n === 1 ? one : many, n.toLocaleString());

const shapes = Object.keys(words)
  .filter((text) => text.includes("{0}"))
  .map((text) => ({ text, shape: new RegExp(`^${text.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\d\}/g, "(.+?)")}$`, "s") }));

/** A message from the engine, which always writes English. */
export function fromEngine(message: string): string {
  if (words[message]) return words[message];
  for (const { text, shape } of shapes) {
    const found = shape.exec(message);
    if (found) return fill(words[text]!, found.slice(1));
  }
  return message;
}
