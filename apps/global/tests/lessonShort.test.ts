import { describe, expect, it } from "vitest";
import { lessonShort } from "../src/lib/lessonShort";
import cfg from "../config/lessons.json";
describe("教材の短い名前", () => {
  it("決まった教材は全部、6文字以内の名前がある", () => {
    for (const l of cfg.lessons) { const s = lessonShort(l.id, l.title); expect(s.length).toBeGreaterThan(0); expect(s.length).toBeLessThanOrEqual(6); }
  });
  it("宿の教材は名前の頭を短く", () => {
    expect(lessonShort("inn1", "露天風呂{ろてんぶろ}の 案内{あんない}")).toBe("露天風呂の");
    expect(lessonShort("inn2", "とても長い名前の教材でございます")).toBe("とても長い名");
  });
});
