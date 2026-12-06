// 訳の指示と、答えの整え方。サーバー（functions-global）と見本版で同じものを使う。
// 日本語→外国語には、その訳を日本語に戻した文（逆翻訳、back）をつける。日本人スタッフが、意味が伝わったかを確かめるため。
import langsCfg from "../../config/langs.json";

export type AiKind = "ja2x" | "x2ja" | "easy" | "instr";
export interface Tr { text: string; back: string; }
export interface Ja2X { tr: Record<string, Tr>; }
export interface X2Ja { ja: string; risk: string; }
export interface Easy { easy: string; ruby: [string, string][]; tr: Record<string, Tr>; }
// 指示：やさしい日本語、ふりがな、訳、あいまいな言葉、強すぎる言い方、危ない話題、理解確認クイズ
export interface QuizItem { q: string; choices: string[]; answer: number; tr: Record<string, { q: string; choices: string[] }>; }
export interface Instr extends Easy { ambiguous: { word: string; suggestion: string }[]; tone: { from: string; to: string }[]; flags: string[]; quiz: QuizItem[]; }
export const LEVELS = ["N5", "N4", "N3"] as const;
export const cleanLevel = (v: unknown): string => (LEVELS as readonly string[]).includes(String(v)) ? String(v) : "N4";
const LEVEL_TEXT: Record<string, string> = { N5: "ひらがなと、ごく基本の漢字（日、月、人、山、上、下など）だけ", N4: "日本語能力試験N4までの漢字", N3: "日本語能力試験N3までの漢字" };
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

export function prompt(kind: AiKind, langs: string[], level = "N4"): string {
  if (kind === "x2ja") return `${BASE}
仕事：次の文（外国人スタッフが、自分の言葉で書いたもの）を、自然な日本語に訳す。内容が、アレルギー、けが・体調、お金（給料、手当）、お客様とのトラブル、ハラスメント、災害、仕事を辞めたい気持ち、のどれかに当たれば、risk にそれぞれ allergy、body、money、guest、harass、disaster、quit を入れる。当たらなければ空にする。
形：{"ja":"日本語","risk":""}`;
  const tr = `"tr":{${langs.map((c) => `"${c}":{"text":"${langName(c)}の訳","back":"その訳を日本語に戻した文"}`).join(",")}}`;
  if (kind === "instr") return `${BASE}
仕事：担当者が書いた日本語の指示を、外国人スタッフに伝わる形にする。
手順：
1. あいまいな言葉（適当に、あれ、それ、早めに、なるべく、ちゃんと、きれいに、とりあえず、など）を見つけ、ambiguous に入れる。元の文に時間や数や物の名前がなければ、勝手に決めない。担当者への質問（例：「何枚ですか？」「何時までですか？」）を suggestion に書く。
2. 強すぎる言い方や、叱る言い方があれば、tone に元の言い方（from）と、敬意のある言い方（to）を入れる。
3. やさしい日本語にする。1文は20字くらいまで。1文に1つのこと。順番があれば「1.」「2.」と番号をつける。漢字は${LEVEL_TEXT[cleanLevel(level)]}。それ以外はひらがなにする。
4. やさしい日本語の漢字のふりがなを ruby に入れる（[漢字, よみ] の組）。
5. やさしい日本語を ${targets(langs)} に訳し、それぞれの訳を日本語に訳し戻す（back。訳から分かることだけを書く）。
6. 内容を分かったか確かめる問題を2〜3問作る（quiz）。指示に書いてあることだけで答えられる問題にする。「いつ」「どこ」「何を」「いくつ」「どの順番」を問う。ひっかけは作らない。選択肢は3つで、正解は1つ（answer は 0〜2 の番号）。問題と選択肢は、やさしい日本語で書き、${targets(langs)} にも訳す。
7. アレルギー、けが・体調、お金（給料、手当、税金）、お客様とのトラブル、ハラスメント、災害の内容があれば、flags にそれぞれ allergy、body、money、guest、harass、disaster を入れる。そのときは手順を足さず、quiz は空にする。
形：{"easy":"やさしい日本語","ruby":[["漢字","よみ"]],${tr},"ambiguous":[{"word":"適当に","suggestion":"何枚ですか？"}],"tone":[{"from":"元の言い方","to":"敬意のある言い方"}],"flags":[],"quiz":[{"q":"問題","choices":["選択肢","選択肢","選択肢"],"answer":0,"tr":{${langs.map((c) => `"${c}":{"q":"${langName(c)}の問題","choices":["","",""]}`).join(",")}}}]}`;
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
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") as Record<string, unknown>[] : []);
function cleanQuiz(v: unknown, langs: string[]): QuizItem[] {
  return arr(v).slice(0, 3).map((x) => {
    const choices = Array.isArray(x.choices) ? x.choices.map((c) => s(c, 80)) : [];
    const answer = Number(x.answer), q = s(x.q, 200);
    if (!q || choices.length !== 3 || choices.some((c) => !c) || !Number.isInteger(answer) || answer < 0 || answer > 2) return null;
    const trIn = (x.tr || {}) as Record<string, Record<string, unknown>>, tr: QuizItem["tr"] = {};
    for (const c of langs) { const y = trIn[c] || {}; const tq = s(y.q, 300), tc = Array.isArray(y.choices) ? y.choices.map((z) => s(z, 120)) : [];
      if (looksLike(c, tq) && tc.length === 3 && tc.every((z) => z)) tr[c] = { q: tq, choices: tc }; }
    return { q, choices, answer, tr };
  }).filter((x): x is QuizItem => !!x);
}
export function clean(kind: AiKind, raw: unknown, langs: string[]): Ja2X | X2Ja | Easy | Instr {
  const r = (raw || {}) as Record<string, unknown>;
  if (kind === "x2ja") { const risk = s(r.risk, 20); return { ja: s(r.ja), risk: RISKS.includes(risk) ? risk : "" }; }
  if (kind === "easy") { const easy = s(r.easy); return { easy, ruby: cleanRuby(r.ruby, easy), tr: cleanTr(r.tr, langs) }; }
  if (kind === "instr") {
    const easy = s(r.easy, 1500), flags = [...new Set((Array.isArray(r.flags) ? r.flags : []).map((f) => s(f, 20)).filter((f) => f && RISKS.includes(f) && f !== "quit"))];
    return { easy, ruby: cleanRuby(r.ruby, easy), tr: cleanTr(r.tr, langs),
      ambiguous: arr(r.ambiguous).slice(0, 8).map((x) => ({ word: s(x.word, 30), suggestion: s(x.suggestion, 120) })).filter((x) => x.word),
      tone: arr(r.tone).slice(0, 5).map((x) => ({ from: s(x.from, 120), to: s(x.to, 200) })).filter((x) => x.from && x.to),
      flags, quiz: flags.length ? [] : cleanQuiz(r.quiz, langs) };
  }
  return { tr: cleanTr(r.tr, langs) };
}

// AIが使えないとき（見本版、エミュレーター）の指示の答え。あいまいな言葉だけは、言葉の一覧で見つける
const VAGUE: [RegExp, string][] = [[/適当に/, "何をいくつですか？"], [/なるべく|早めに/, "何時までですか？"], [/とりあえず/, "何を先にしますか？"], [/ちゃんと|きれいに/, "どうなればよいですか？"], [/あれ|それ/, "何のことですか？"]];
export function sampleInstr(text: string, langs: string[], trText: (c: string) => string): Instr {
  const easy = text.replace(/適当に|なるべく|とりあえず|ちゃんと/g, "").replace(/\s+/g, " ").trim();
  const tr = Object.fromEntries(langs.map((c) => [c, { text: trText(c), back: "（見本）" }]));
  return { easy, ruby: [], tr, ambiguous: VAGUE.filter(([re]) => re.test(text)).map(([re, suggestion]) => ({ word: (text.match(re) || [""])[0], suggestion })),
    tone: /何回言ったら|早くしろ|なんで.*できない/.test(text) ? [{ from: (text.match(/何回言ったら[^。]*|早くしろ|なんで[^。]*できない/) || [""])[0], to: "もう一度、いっしょに確かめましょう。" }] : [],
    flags: [], quiz: [{ q: "これは何の話ですか？", choices: [easy.slice(0, 18), "休みの話", "ごはんの話"], answer: 0, tr: Object.fromEntries(langs.map((c) => [c, { q: trText(c), choices: [trText(c) + " 1", trText(c) + " 2", trText(c) + " 3"] }])) }] };
}

// ---------- 教材（P0-2）の訳 ----------
// 教材の文は config/lessons.json（やさしい日本語、ふりがなの印つき）。言葉ごとの訳は、はじめて開いたときにサーバーが作って残す。
export interface LessonText { title: string; goal: string; steps: string[]; ok: string[]; ng: string[]; why: string; phrase: string; note?: string; quiz: { q: string; choices: string[] }[]; }
export interface LessonSrc extends Omit<LessonText, "quiz"> { id: string; ver: number; icon: string; quiz: { q: string; choices: string[]; answer: number }[]; }
const noRuby = (t: string): string => t.replace(/\{[^}]*\}/g, "");
export function lessonPlain(l: LessonSrc): LessonText {
  return { title: noRuby(l.title), goal: noRuby(l.goal), steps: l.steps.map(noRuby), ok: l.ok.map(noRuby), ng: l.ng.map(noRuby), why: noRuby(l.why), phrase: noRuby(l.phrase),
    ...(l.note ? { note: noRuby(l.note) } : {}), quiz: l.quiz.map((q) => ({ q: noRuby(q.q), choices: q.choices.map(noRuby) })) };
}
export function lessonPrompt(lang: string): string {
  return `${BASE}
仕事：旅館の新人向け教材の1枚（JSON）を、${lang}（${langName(lang)}）に訳す。
決まり：
1. 項目と、配列の数と順番は変えない。足さない、減らさない。
2. 旅館の言葉（お膳、ふすま、敷居、大浴場など）は、日本語の読みを残して、短い説明を付ける。
3. 「〇〇」は、そのまま残す。
4. アレルギー、けが、苦情の手順は足さない。元の文にあることだけを訳す。
形：入力と同じ形のJSON（title、goal、steps、ok、ng、why、phrase、note、quiz）。quiz は [{"q":"…","choices":["…","…","…"]}]。`;
}
export function cleanLessonTr(raw: unknown, src: LessonText, lang: string): LessonText | null {
  const r = (raw || {}) as Record<string, unknown>;
  const list = (v: unknown, n: number): string[] | null => { const a = Array.isArray(v) ? v.map((x) => s(x, 400)) : []; return a.length === n && a.every((x) => x) ? a : null; };
  const title = s(r.title, 200), goal = s(r.goal, 400), why = s(r.why, 400), phrase = s(r.phrase, 300), note = s(r.note, 400);
  const steps = list(r.steps, src.steps.length), ok = list(r.ok, src.ok.length), ng = list(r.ng, src.ng.length);
  const qin = Array.isArray(r.quiz) ? r.quiz as Record<string, unknown>[] : [];
  const quiz = src.quiz.map((q, i) => { const x = qin[i] || {}; const c = list(x.choices, q.choices.length); const qq = s(x.q, 300); return qq && c ? { q: qq, choices: c } : null; });
  if (!looksLike(lang, title) || !goal || !why || !phrase || !steps || !ok || !ng || quiz.some((q) => !q) || (src.note && !note)) return null;
  return { title, goal, steps, ok, ng, why, phrase, ...(src.note ? { note } : {}), quiz: quiz as LessonText["quiz"] };
}
export function sampleLessonTr(src: LessonText, mark: string): LessonText {
  const m = (t: string) => `${mark} ${t}`;
  return { title: m(src.title), goal: m(src.goal), steps: src.steps.map(m), ok: src.ok.map(m), ng: src.ng.map(m), why: m(src.why), phrase: m(src.phrase), ...(src.note ? { note: m(src.note) } : {}), quiz: src.quiz.map((q) => ({ q: m(q.q), choices: q.choices.map(m) })) };
}
