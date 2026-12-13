import { describe, expect, it } from "vitest";
import { DONT_KNOW, catOf, classify, countDontKnow, countRight, tally } from "../src/lib/understand";

describe("伝わったかの確かめ（日本語だけ → 本人の言葉）", () => {
  const ans = [1, 0];
  it("どちらも正しい：伝わった", () => expect(classify(ans, [1, 0], [1, 0])).toBe("ok"));
  it("日本語だけでまちがい、本人の言葉で正しい：日本語が課題", () => expect(classify(ans, [2, 0], [1, 0])).toBe("lang"));
  it("日本語で「わかりません」、本人の言葉で正しい：日本語が課題", () => expect(classify(ans, [DONT_KNOW, DONT_KNOW], [1, 0])).toBe("lang"));
  it("本人の言葉でもまちがい：やり方が課題", () => expect(classify(ans, [2, 1], [1, 2])).toBe("work"));
  it("日本語で正しくても、本人の言葉でまちがいなら：やり方が課題", () => expect(classify(ans, [1, 0], [1, DONT_KNOW])).toBe("work"));
  it("日本語だけで確かめたとき：正しければ伝わった、ほかはもう一度（分けられない）", () => {
    expect(classify(ans, [1, 0], null)).toBe("ok");
    expect(classify(ans, [1, 2], null)).toBe("again");
  });
  it("数える", () => {
    expect(countRight(ans, [1, DONT_KNOW])).toBe(1);
    expect(countDontKnow([DONT_KNOW, 0, DONT_KNOW])).toBe(2);
  });
  it("前の形の結果も読める", () => {
    expect(catOf({ correct: 2, total: 2 })).toBe("ok");
    expect(catOf({ correct: 1, total: 2 })).toBe("again");
    expect(catOf({ correct: 1, total: 2, cat: "lang" })).toBe("lang");
    expect(catOf({ correct: 1, total: 2, cat: "x" })).toBe("again");
  });
  it("教材ごとに、人数で数える（1人はいちばん新しい結果だけ）", () => {
    const rs = [
      { uid: "a", lesson: "l01", correct: 1, total: 2, cat: "lang", at: 1 },
      { uid: "a", lesson: "l01", correct: 2, total: 2, cat: "ok", at: 2 },
      { uid: "b", lesson: "l01", correct: 0, total: 2, cat: "work", at: 1 },
      { uid: "b", lesson: "l02", correct: 2, total: 2, cat: "ok", at: 1 },
      { uid: "x", lesson: "l01", correct: 2, total: 2, cat: "ok", at: 1 }, // 外国人スタッフでない人は数えない
    ];
    expect(tally(rs, "l01", ["a", "b", "c"])).toEqual({ ok: 1, lang: 0, work: 1, again: 0, none: 1 });
  });
});
