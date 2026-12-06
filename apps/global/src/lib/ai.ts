// 訳の指示と、答えの整え方。サーバー（functions-global）と見本版で同じものを使う。
// 日本語→外国語には、その訳を日本語に戻した文（逆翻訳、back）をつける。日本人スタッフが、意味が伝わったかを確かめるため。
import langsCfg from "../../config/langs.json";

export type AiKind = "ja2x" | "x2ja" | "easy";
export interface Tr { text: string; back: string; }
export interface Ja2X { tr: Record<string, Tr>; }
export interface X2Ja { ja: string; risk: string; }
export interface Easy { easy: string; ruby: [string, string][]; tr: Record<string, Tr>; }
export const RISKS = ["allergy", "body", "money", "guest", "harass", "disaster", "quit", ""];
// 訳す先にできる言葉（やさしい日本語 ja は訳さない）
export const LANGS = langsCfg.langs.map((l) => l.code).filter((c) => c !== "ja");
export const langName = (c: string): string => langsCfg.langs.find((l) => l.code === c)?.name || c;
export const cleanLangs = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.map(String))].filter((c) => LANGS.includes(c)) : []).slice(0, LANGS.length);

const BASE = `あなたは、日本の旅館やホテルで働く外国人スタッフと、日本人スタッフの間の通訳です。
決まり：
1. 意味を足したり、減らしたりしない。分からない所は、推測で埋めない。数、時間、「〜しない」を変えない。
2. ミャンマー語は Unicode のミャンマー文字（Zawgyi は使わない）、ネパール語はデーヴァナーガリー文字で書く。どの言葉も、やさしく短い文にする。
3. 敬意のある、ていねいな言い方にする。命令に聞こえすぎないようにする。国籍で人を決めつけない。
4. 旅館の言葉（下膳、中抜け、仲居など）は、訳では日本語の読みを残し、短い説明を付ける。
答えは、指定した形のJSONだけを返す。ほかの文は書かない。`;
const targets = (langs: string[]) => langs.map((c) => `${c}（${langName(c)}）`).join("、");

export function prompt(kind: AiKind, langs: string[]): string {
  if (kind === "x2ja") return `${BASE}
仕事：次の文（外国人スタッフが、自分の言葉で書いたもの）を、自然な日本語に訳す。内容が、アレルギー、けが・体調、お金（給料、手当）、お客様とのトラブル、ハラスメント、災害、仕事を辞めたい気持ち、のどれかに当たれば、risk にそれぞれ allergy、body、money、guest、harass、disaster、quit を入れる。当たらなければ空にする。
形：{"ja":"日本語","risk":""}`;
  const tr = `"tr":{${langs.map((c) => `"${c}":{"text":"${langName(c)}の訳","back":"その訳を日本語に戻した文"}`).join(",")}}`;
  if (kind === "easy") return `${BASE}
仕事：次の日本語を、外国人スタッフに伝わる「やさしい日本語」に直す（1文は20字くらいまで、1文に1つのこと、むずかしい言葉は言いかえる。元の文に時間や数がなければ、足さない）。やさしい日本語の漢字には、ふりがなを ruby に入れる（[漢字, よみ] の組）。そのあと、やさしい日本語を ${targets(langs)} に訳し、それぞれの訳を日本語に訳し戻す（back。訳から分かることだけを書く）。
形：{"easy":"やさしい日本語","ruby":[["漢字","よみ"]],${tr}}`;
  return `${BASE}
仕事：次の日本語を ${targets(langs)} に訳す。そのあと、それぞれの訳を日本語に訳し戻す（back。訳から分かることだけを書く）。
形：{${tr}}`;
}
export const userText = (text: string): string => `元の文：\n${text}`;

export function parseJsonText(text: string): unknown {
  const t = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try { return JSON.parse(t); } catch (e) { const a = t.indexOf("{"), b = t.lastIndexOf("}"); if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1)); throw e; }
}
const s = (v: unknown, max = 2000): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
// 文字の種類で、訳がその言葉になっているかを大まかに見る（空や日本語のままを防ぐ）
export const hasMyanmar = (t: string): boolean => /[က-႟]/.test(t || "");
const hasDeva = (t: string): boolean => /[ऀ-ॿ]/.test(t || "");
const hasLatin = (t: string): boolean => /[A-Za-z]/.test(t || "");
export function looksLike(lang: string, t: string): boolean {
  if (!t) return false;
  if (lang === "my") return hasMyanmar(t);
  if (lang === "ne") return hasDeva(t);
  return hasLatin(t);
}
function cleanTr(v: unknown, langs: string[]): Record<string, Tr> {
  const r = (v || {}) as Record<string, Record<string, unknown>>, out: Record<string, Tr> = {};
  for (const c of langs) { const x = r[c] || {}; const text = s(x.text); if (looksLike(c, text)) out[c] = { text, back: s(x.back) }; }
  return out;
}
function cleanRuby(v: unknown, easy: string): [string, string][] {
  if (!Array.isArray(v)) return [];
  return v.filter((p) => Array.isArray(p) && typeof p[0] === "string" && typeof p[1] === "string" && p[0] && easy.includes(p[0]) && /^[ぁ-ゖー]+$/.test(p[1]))
    .slice(0, 80).map((p) => [String(p[0]).slice(0, 20), String(p[1]).slice(0, 40)] as [string, string]);
}
export function clean(kind: AiKind, raw: unknown, langs: string[]): Ja2X | X2Ja | Easy {
  const r = (raw || {}) as Record<string, unknown>;
  if (kind === "x2ja") { const risk = s(r.risk, 20); return { ja: s(r.ja), risk: RISKS.includes(risk) ? risk : "" }; }
  if (kind === "easy") { const easy = s(r.easy); return { easy, ruby: cleanRuby(r.ruby, easy), tr: cleanTr(r.tr, langs) }; }
  return { tr: cleanTr(r.tr, langs) };
}
