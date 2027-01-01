import type { Word } from "./api";

const CJK = /[\u3040-\u30ff\u3400-\u9fff]/;
/** Chinese and Japanese are timed per character but written without spaces. */
export const gapAfter = (word: string, next = "") => (CJK.test(word) && CJK.test(next.charAt(0)) ? "" : " ");
export const lineText = (words: Word[]) => words.map((w, i) => w.text + gapAfter(w.text, words[i + 1]?.text)).join("").trim();
