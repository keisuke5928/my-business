import { describe, expect, it } from "vitest";
import { clean, cleanLangs, cleanLevel, cleanLessonTr, hasMyanmar, lessonPlain, looksLike, parseJsonText, prompt, sampleInstr, sampleLessonTr, LANGS, type Instr, type LessonSrc } from "../src/lib/ai";
import lessons from "../config/lessons.json";
import { dangerKind } from "../src/lib/danger";
import { nextStreak, moodPatch, makeCode, ROLES } from "../src/lib/team";
import langsCfg from "../config/langs.json";
import examples from "../config/examples.json";
import ja from "../config/lang/ja.json";
import my from "../config/lang/my.json";
import en from "../config/lang/en.json";
import vi from "../config/lang/vi.json";
import id from "../config/lang/id.json";
import ne from "../config/lang/ne.json";

const FILES: Record<string, { strings: Record<string, unknown> }> = { ja, my, en, vi, id, ne };

describe("AIの答えを整える", () => {
  it("決まりの外の risk は空にする", () => { expect(clean("x2ja", { ja: "けがをしました", risk: "xxx" }, [])).toEqual({ ja: "けがをしました", risk: "" }); });
  it("コードの囲みがあっても読める", () => { expect(parseJsonText('```json\n{"a":1}\n```')).toEqual({ a: 1 }); });
  it("指示に、訳す言葉が全部入る", () => { const p = prompt("ja2x", ["my", "vi"]); expect(p).toContain("ミャンマー語"); expect(p).toContain("ベトナム語"); });
  it("頼んでいない言葉や、文字がちがう訳は捨てる", () => {
    const r = clean("ja2x", { tr: { my: { text: "ထပ်ပြောပါ", back: "もう一度" }, vi: { text: "もう一度", back: "" }, fr: { text: "Encore", back: "" } } }, ["my", "vi"]);
    expect(Object.keys((r as { tr: object }).tr)).toEqual(["my"]);
  });
  it("ふりがなは、文に入っている漢字とひらがなの読みだけ", () => {
    const r = clean("easy", { easy: "部屋を見ます", ruby: [["部屋", "へや"], ["窓", "まど"], ["見", "ミ"]], tr: {} }, []) as { ruby: string[][] };
    expect(r.ruby).toEqual([["部屋", "へや"]]);
  });
  it("訳す言葉は、決まった一覧の中だけ", () => { expect(cleanLangs(["my", "xx", "my", "ja", "ne"])).toEqual(["my", "ne"]); });
  it("文字の種類の見分け", () => { expect(looksLike("ne", "नमस्ते")).toBe(true); expect(looksLike("my", "hello")).toBe(false); expect(looksLike("en", "")).toBe(false); });
});
describe("指示とクイズ（P0-1）", () => {
  const q = (o: object) => ({ q: "何枚ですか？", choices: ["1枚", "2枚", "3枚"], answer: 1, tr: { my: { q: "ဘယ်နှစ်ထည်လဲ", choices: ["၁", "၂", "၃"] }, vi: { q: "何枚", choices: ["a", "b", "c"] } }, ...o });
  it("正しいクイズだけ残す（選択肢は3つ、答えは0〜2、訳は文字の種類を確かめる）", () => {
    const r = clean("instr", { easy: "タオルを 2枚 たたみます", quiz: [q({}), q({ answer: 5 }), q({ choices: ["a", "b"] }), q({ q: "" })] }, ["my", "vi"]) as Instr;
    expect(r.quiz).toHaveLength(1); expect(Object.keys(r.quiz[0].tr)).toEqual(["my"]);
  });
  it("危ない話題の印があると、クイズは作らない", () => {
    const r = clean("instr", { easy: "x", flags: ["allergy", "xxx", "quit"], quiz: [q({})] }, ["my"]) as Instr;
    expect(r.flags).toEqual(["allergy"]); expect(r.quiz).toEqual([]);
  });
  it("あいまいな言葉と、強い言い方を受け取る", () => {
    const r = clean("instr", { easy: "x", ambiguous: [{ word: "適当に", suggestion: "何枚？" }, { word: "" }], tone: [{ from: "早くしろ", to: "急いでお願いします" }, { from: "a" }] }, []) as Instr;
    expect(r.ambiguous).toEqual([{ word: "適当に", suggestion: "何枚？" }]); expect(r.tone).toHaveLength(1);
  });
  it("レベルは N5、N4、N3 だけ（ほかは N4）。指示の中に入る", () => { expect(cleanLevel("N1")).toBe("N4"); expect(cleanLevel("N5")).toBe("N5"); expect(prompt("instr", ["vi"], "N5")).toContain("ひらがな"); });
  it("AIが使えないときも、あいまいな言葉は見つける", () => { expect(sampleInstr("適当にまとめといて", ["en"], () => "x").ambiguous[0].word).toBe("適当に"); });
});
describe("教材（P0-2）", () => {
  const L = lessons.lessons as LessonSrc[];
  it("10本。idは重ならない。クイズは3択で、答えは0〜2", () => {
    expect(L).toHaveLength(10); expect(new Set(L.map((l) => l.id)).size).toBe(10);
    for (const l of L) { expect(l.quiz.length).toBeGreaterThan(0); for (const q of l.quiz) { expect(q.choices).toHaveLength(3); expect([0, 1, 2]).toContain(q.answer); } }
  });
  it("正解の位置が1つにかたよらない", () => { const n = [0, 1, 2].map((a) => L.flatMap((l) => l.quiz).filter((q) => q.answer === a).length); expect(Math.min(...n)).toBeGreaterThan(2); });
  it("ふりがなの書き方がこわれていない", () => { for (const v of JSON.stringify(lessons).match(/"[^"]*"/g) || []) expect(v).not.toMatch(/\{[^}]*\{|\{\}/); });
  it("避難誘導は入れない。アレルギーと苦情は手順を教えない注意がある", () => {
    expect(JSON.stringify(L)).not.toMatch(/避難/);
    expect(L.find((l) => l.id === "l05")!.note).toMatch(/アレルギー/); expect(L.find((l) => l.id === "l10")!.note).toMatch(/苦情/);
  });
  it("訳は、配列の数がそろっていて、その言葉の文字のときだけ使う", () => {
    const src = lessonPlain(L[0]);
    expect(cleanLessonTr(sampleLessonTr(src, "(sample)"), src, "en")).not.toBeNull();
    expect(cleanLessonTr(sampleLessonTr(src, "(sample)"), src, "my")).toBeNull();
    expect(cleanLessonTr({ ...sampleLessonTr(src, "x"), steps: ["a"] }, src, "en")).toBeNull();
  });
});
describe("言葉のファイル", () => {
  const keys = Object.keys(ja.strings);
  it("選べる言葉は6つで、全部ファイルがある", () => { expect(langsCfg.langs.map((l) => l.code)).toEqual(["ja", "en", "vi", "id", "my", "ne"]); expect(LANGS).toEqual(["en", "vi", "id", "my", "ne"]); });
  for (const [code, f] of Object.entries(FILES)) {
    it(`${code}：鍵がそろっていて、空がない`, () => {
      expect(Object.keys(f.strings).sort()).toEqual([...keys].sort());
      for (const k of keys) { const v = f.strings[k]; if (Array.isArray(v)) expect(v.length).toBe((ja.strings as unknown as Record<string, unknown[]>)[k].length); else expect(String(v).length).toBeGreaterThan(0); }
    });
  }
  it("ミャンマー語は Unicode（Zawgyi だけで使う並びがない）", () => {
    const all = Object.values(my.strings).flat().map(String).concat(examples.phrases.map((p) => p.my), examples.rules.flatMap((r) => [r.my, r.whyMy]));
    expect(all.every(hasMyanmar)).toBe(true); expect(all.filter((t) => /(^|\s)ေ/.test(t))).toEqual([]);
  });
  it("ネパール語はデーヴァナーガリー文字", () => { expect(Object.values(ne.strings).flat().every((t) => looksLike("ne", String(t)))).toBe(true); });
  it("やさしい日本語のふりがなの書き方がこわれていない", () => { for (const v of Object.values(ja.strings).flat()) expect(String(v)).not.toMatch(/\{[^}]*\{|\}[^{]*\}|\{\}/); });
});
describe("チームの決まり", () => {
  it("気分は1日1回。よくないが続くと数える", () => {
    const a = nextStreak(null, "2026-12-01", 1)!; expect(a.lowRun).toBe(1);
    expect(nextStreak(a, "2026-12-01", 3)).toBeNull();
    const b = nextStreak(a, "2026-12-03", 1)!; expect(b.lowRun).toBe(2);
    expect(moodPatch(null, "2026-12-03", b)).toEqual({ day: "2026-12-03", n1: 1, n2: 0, n3: 0, alert: 1 });
  });
  it("コードは見まちがえやすい字を使わない", () => { const c = makeCode((n) => new Uint8Array(n).map((_, i) => i * 37)); expect(c).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/); });
  it("役割は4つ", () => { expect([...ROLES]).toEqual(["mm", "ja", "leader", "admin"]); });
  it("急ぐ内容の見分け（日本語に訳したあと）", () => { expect(dangerKind("手をけがしました")).toBe("body"); });
});
