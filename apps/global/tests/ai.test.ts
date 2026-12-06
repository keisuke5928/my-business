import { describe, expect, it } from "vitest";
import { clean, cleanLangs, hasMyanmar, looksLike, parseJsonText, prompt, LANGS } from "../src/lib/ai";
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
