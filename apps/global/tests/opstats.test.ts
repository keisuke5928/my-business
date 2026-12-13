import { describe, expect, it } from "vitest";
import { makeStats, needsPush, opOrder, STAT_KEYS, HOUR } from "../src/lib/opstats";

const src = { name: "テスト用チーム", trialUntil: 123, members: [{ id: "a", role: "mm" }, { id: "b", role: "mm" }, { id: "c", role: "admin" }, { id: "d", role: "leader" }], lessons: 10, latestOk: 5, today: { ok: 1, total: 2, unsure: 1 } };
describe("運営者のまとめ（名前なし）", () => {
  it("数だけを作る。名前やIDは入らない", () => {
    const s = makeStats(src, 1000);
    expect(Object.keys(s).sort()).toEqual([...STAT_KEYS].sort());
    expect(s).toMatchObject({ mm: 2, ja: 0, leader: 1, admin: 1, trialUntil: 123, paid: false, lessonPct: 25, okN: 1, okTotal: 2, unsure: 1 });
    expect(JSON.stringify(s)).not.toMatch(/"a"|"b"|"c"|"d"/);
  });
  it("外国人スタッフがいなければ教材は0%", () => { expect(makeStats({ ...src, members: [] }, 1).lessonPct).toBe(0); });
  it("数が変わったときと、1時間たったときだけ書き直す", () => {
    const a = makeStats(src, 0);
    expect(needsPush(null, a)).toBe(true);
    expect(needsPush(a, makeStats(src, 1000))).toBe(false);
    expect(needsPush(a, makeStats({ ...src, today: { ok: 2, total: 2, unsure: 0 } }, 1000))).toBe(true);
    expect(needsPush(a, makeStats(src, HOUR))).toBe(true);
  });
  it("「分からない」が多い施設が先", () => {
    const x = { ...makeStats(src, 5), id: "x", unsure: 0 }, y = { ...makeStats(src, 9), id: "y", unsure: 3 };
    expect([x, y].sort(opOrder).map((z) => z.id)).toEqual(["y", "x"]);
  });
});

describe("モニターの印", () => {
  it("チームの文書の monitor をそのまま入れる。なければ false", () => {
    expect(makeStats({ ...src, monitor: true }, 1).monitor).toBe(true);
    expect(makeStats(src, 1).monitor).toBe(false);
  });
});
