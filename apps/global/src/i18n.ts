// 外国人スタッフの画面の言葉。本人が選んだ言葉（大きく）と、やさしい日本語（小さく、ふりがなつき）を並べて出す。
// 言葉を足すときは config/langs.json に1行足し、config/lang/<code>.json を作る。
import langsCfg from "../config/langs.json";
import ja from "../config/lang/ja.json";
import my from "../config/lang/my.json";
import en from "../config/lang/en.json";
import vi from "../config/lang/vi.json";
import id from "../config/lang/id.json";
import ne from "../config/lang/ne.json";
import { h } from "./ui";

type Strings = typeof ja.strings;
export type Key = { [K in keyof Strings]: Strings[K] extends string ? K : never }[keyof Strings];
export type ListKey = { [K in keyof Strings]: Strings[K] extends string[] ? K : never }[keyof Strings];
const FILES: Record<string, { checked: boolean; strings: Strings }> = { ja, my, en, vi, id, ne };
export const LANG_LIST = langsCfg.langs.filter((l) => FILES[l.code]);
export type Bi = { l: string; ja: string };

let lang = "ja", ruby = true;
const KEY = "glb-lang";
try { const v = localStorage.getItem(KEY); if (v && FILES[v]) lang = v; if (localStorage.getItem(KEY + "-ruby") === "0") ruby = false; } catch (e) { /* なし */ }
export const curLang = (): string => lang;
export const rubyOn = (): boolean => ruby;
export function setLang(code: string, withRuby?: boolean): void {
  if (FILES[code]) lang = code;
  if (typeof withRuby === "boolean") ruby = withRuby;
  try { localStorage.setItem(KEY, lang); localStorage.setItem(KEY + "-ruby", ruby ? "1" : "0"); } catch (e) { /* なし */ }
  document.documentElement.classList.toggle("noruby", !ruby);
}
document.documentElement.classList.toggle("noruby", !ruby);
export const langChecked = (): boolean => FILES[lang]?.checked ?? false;

export const t = (k: Key): Bi => ({ l: (FILES[lang].strings[k] as string) || "", ja: ja.strings[k] as string });
export const tl = (k: ListKey): Bi[] => (ja.strings[k] as string[]).map((x, i) => ({ l: ((FILES[lang].strings[k] as string[]) || [])[i] || "", ja: x }));
// 「漢字{よみ}」の形の文を、ふりがなつきで出す。ふりがなを外すと、文字だけになる
export const plain = (s: string): string => s.replace(/\{[^}]*\}/g, "");
export function rb(s: string): DocumentFragment {
  const f = document.createDocumentFragment(); const re = /([^\s{}]+?)\{([^}]+)\}/g; let i = 0, m: RegExpExecArray | null;
  // 漢字の部分だけにふりがなを付ける（前のひらがなは外に出す）
  while ((m = re.exec(s))) {
    const word = m[1], k = word.search(/[一-龯々〆ヵヶ]/), head = k > 0 ? word.slice(0, k) : "", kanji = k > 0 ? word.slice(k) : word;
    f.append(s.slice(i, m.index) + head, h("ruby", null, kanji, h("rt", null, m[2]))); i = m.index + m[0].length;
  }
  f.append(s.slice(i)); return f;
}
// AIが付けたふりがな（[漢字, よみ] の組）を、文に当てる
export function rbPairs(s: string, pairs: [string, string][]): string {
  const keys = [...new Map(pairs).entries()].sort((a, b) => b[0].length - a[0].length);
  let out = "", i = 0;
  while (i < s.length) { const m = keys.find(([k]) => s.startsWith(k, i)); if (m) { out += `${m[0]}{${m[1]}}`; i += m[0].length; } else { out += s[i]; i++; } }
  return out;
}
// 本人の言葉を大きく、やさしい日本語を小さく。本人が「にほんご」なら、やさしい日本語だけ
export function bi(x: Bi, cls = ""): HTMLElement {
  if (lang === "ja" || !x.l) return h("span", { class: `bi ${cls}` }, h("span", { class: "l1", lang: "ja" }, rb(x.ja)));
  return h("span", { class: `bi ${cls}` }, h("span", { class: "l1", lang }, x.l), h("span", { class: "ja" }, rb(x.ja)));
}
export const btnBi = (x: Bi, props: Record<string, unknown>): HTMLElement => h("button", props, bi(x));
export const textBi = (x: Bi): string => (lang === "ja" || !x.l ? plain(x.ja) : `${x.l}（${plain(x.ja)}）`);
// 中身（決まり、言い方）の、本人の言葉の訳
export interface HasTr { tr?: Record<string, { text?: string; why?: string; back?: string }> }
export const trOf = (o: HasTr, field: "text" | "why" = "text"): string => o.tr?.[lang]?.[field] || "";
// 言葉を選ぶ帯（1タップで切りかえ）とふりがなのON/OFF
export function langBar(onChange: (code: string) => void, onRuby: (on: boolean) => void): HTMLElement {
  return h("div", { class: "langbar", role: "group", "aria-label": "Language" },
    h("div", { class: "chips" }, LANG_LIST.map((l) => h("button", { class: l.code === lang ? "on" : "", lang: l.code === "ja" ? "ja" : l.code, "data-lang": l.code, "aria-pressed": l.code === lang ? "true" : "false", onclick: () => onChange(l.code) }, l.label))),
    h("button", { class: `rubybtn ${ruby ? "on" : ""}`, id: "rubybtn", "aria-pressed": ruby ? "true" : "false", onclick: () => onRuby(!ruby) }, h("ruby", null, "漢", h("rt", null, "かん")), " ", "ふりがな"));
}
