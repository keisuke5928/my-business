// 訳の指示と、答えの整え方。サーバー（functions-global）と見本版で同じものを使う。
// 日本語→ミャンマー語には、ミャンマー語を日本語に戻した文（逆翻訳）をつける。日本人スタッフが、意味が伝わったかを確かめるため。
export type AiKind = "ja2my" | "my2ja" | "easy";
export interface Ja2My { my: string; back: string; }
export interface My2Ja { ja: string; risk: string; }
export interface Easy { easy: string; my: string; back: string; }
export const RISKS = ["allergy", "body", "money", "guest", "harass", "disaster", "quit", ""];

const BASE = `あなたは、日本の旅館やホテルで働くミャンマー人スタッフと、日本人スタッフの間の通訳です。
決まり：
1. 意味を足したり、減らしたりしない。分からない所は、推測で埋めない。
2. ミャンマー語は、Unicode のミャンマー文字で書く（Zawgyi は使わない）。やさしく、短い文にする。
3. 敬意のある、ていねいな言い方にする。命令に聞こえすぎないようにする。
答えは、指定した形のJSONだけを返す。ほかの文は書かない。`;

export const PROMPTS: Record<AiKind, string> = {
  ja2my: `${BASE}
仕事：次の日本語を、ミャンマー語に訳す。そのあと、あなたのミャンマー語訳を、日本語に訳し戻す（逆翻訳）。逆翻訳は、ミャンマー語から分かることだけを書く。
形：{"my":"ミャンマー語","back":"逆翻訳の日本語"}`,
  my2ja: `${BASE}
仕事：次のミャンマー語を、自然な日本語に訳す。内容が、アレルギー、けが・体調、お金（給料、手当）、お客様とのトラブル、ハラスメント、災害、仕事を辞めたい気持ち、のどれかに当たれば、risk にそれぞれ allergy、body、money、guest、harass、disaster、quit を入れる。当たらなければ空にする。
形：{"ja":"日本語","risk":""}`,
  easy: `${BASE}
仕事：次の日本語を、外国人スタッフに伝わる「やさしい日本語」に直す（短い文、むずかしい言葉は言いかえる、あいまいな言葉は時間や数にする。元の文に時間や数がなければ、足さない）。そのあと、やさしい日本語をミャンマー語に訳し、そのミャンマー語を日本語に訳し戻す。
形：{"easy":"やさしい日本語","my":"ミャンマー語","back":"逆翻訳の日本語"}`,
};
export const prompt = (kind: AiKind, text: string): string => `${PROMPTS[kind]}\n\n元の文：\n${text}`;

export function parseJsonText(text: string): unknown {
  const t = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try { return JSON.parse(t); } catch (e) { const a = t.indexOf("{"), b = t.lastIndexOf("}"); if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1)); throw e; }
}
const s = (v: unknown, max = 2000): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
// ミャンマー文字が入っているか（訳が空や日本語のままになっていないかを見る）
export const hasMyanmar = (t: string): boolean => /[က-႟]/.test(t || "");
export function clean(kind: AiKind, raw: unknown): Ja2My | My2Ja | Easy {
  const r = (raw || {}) as Record<string, unknown>;
  if (kind === "my2ja") { const risk = s(r.risk, 20); return { ja: s(r.ja), risk: RISKS.includes(risk) ? risk : "" }; }
  if (kind === "easy") return { easy: s(r.easy), my: s(r.my), back: s(r.back) };
  return { my: s(r.my), back: s(r.back) };
}
