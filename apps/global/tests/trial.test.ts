import { describe, expect, it } from "vitest";
import { DAY, daysLeft, inTrial, overTrialLimit, summaryOpen, weekRows, pct } from "../src/lib/trial";

describe("お試し", () => {
  const now = Date.UTC(2027, 0, 20);
  it("trialUntil があり、paid でなければお試し中", () => {
    expect(inTrial({ trialUntil: now })).toBe(true);
    expect(inTrial({ trialUntil: now, paid: true })).toBe(false);
    expect(inTrial({ name: "x" })).toBe(false);
    expect(inTrial(null)).toBe(false);
  });
  it("まとめは終わる7日前から、決めるまで出す", () => {
    expect(summaryOpen({ trialUntil: now + 8 * DAY }, now)).toBe(false);
    expect(summaryOpen({ trialUntil: now + 7 * DAY }, now)).toBe(true);
    expect(summaryOpen({ trialUntil: now - 3 * DAY }, now)).toBe(true);
    expect(summaryOpen({ trialUntil: now - 3 * DAY, paid: true }, now)).toBe(false);
    expect(daysLeft({ trialUntil: now + 2.5 * DAY }, now)).toBe(3);
    expect(daysLeft({ trialUntil: now - DAY }, now)).toBe(0);
  });
  it("外国人スタッフは入った順に3人まで", () => {
    const ms = [
      { id: "a", role: "mm", joinedAt: 1 }, { id: "j", role: "ja", joinedAt: 2 }, { id: "b", role: "mm", joinedAt: 3 },
      { id: "c", role: "mm", joinedAt: 4 }, { id: "d", role: "mm", joinedAt: 4 }, { id: "e", role: "admin", joinedAt: 9 },
    ];
    expect(overTrialLimit(ms, "c")).toBe(false);
    expect(overTrialLimit(ms, "d")).toBe(true);
    expect(overTrialLimit(ms, "e")).toBe(false);
  });
  it("指示書を週ごとにまとめる（最後の2日は4週目）", () => {
    const s = now - 30 * DAY;
    const rows = weekRows(s, [
      { at: s - DAY, n: 2, ok: 2, unsure: 0 },
      { at: s + DAY, n: 2, ok: 1, unsure: 1 },
      { at: s + 2 * DAY, n: 2, ok: 2, unsure: 1 },
      { at: s + 29 * DAY, n: 3, ok: 3, unsure: 0 },
      { at: s + 10 * DAY, n: 0, ok: 0, unsure: 0 },
    ]);
    expect(rows).toEqual([{ week: 0, sent: 2, n: 4, ok: 3, unsure: 2 }, { week: 3, sent: 1, n: 3, ok: 3, unsure: 0 }]);
    expect(pct(3, 4)).toBe(75);
    expect(pct(1, 0)).toBe(0);
  });
});

describe("モニター（期限なし、ずっと無料。26章の11）", () => {
  it("trialUntil がないのでお試し中ではない。まとめも出ない", () => {
    const t = { name: "見本", createdAt: 0, monitor: true };
    expect(inTrial(t)).toBe(false);
    expect(summaryOpen(t, 100 * DAY)).toBe(false);
  });
});
