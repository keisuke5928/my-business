// 前もって作った教材の訳（無料の形で使う）が、元の教材とそろっているか
import { describe, expect, it } from "vitest";
import lessons from "../config/lessons.json";
import { bundledLangs, bundledLessonTr } from "../src/lessonTr";
import type { LessonSrc } from "../src/lib/ai";

const L = (lessons as unknown as { lessons: LessonSrc[] }).lessons;
describe("前もって作った教材の訳", () => {
  for (const lang of bundledLangs()) it(`${lang}：全部の教材があり、数がそろっている`, () => {
    for (const l of L) {
      const tr = bundledLessonTr(l.id, lang, l.ver);
      expect(tr, `${l.id}`).not.toBeNull();
      expect(tr!.steps.length).toBe(l.steps.length);
      expect(tr!.ok.length).toBe(l.ok.length);
      expect(tr!.ng.length).toBe(l.ng.length);
      expect(tr!.quiz.length).toBe(l.quiz.length);
      tr!.quiz.forEach((q, i) => expect(q.choices.length).toBe(l.quiz[i].choices.length));
      expect(!!tr!.note).toBe(!!l.note);
    }
  });
  it("教材を直して ver が上がったら、古い訳は使わない", () => {
    expect(bundledLessonTr(L[0].id, "my", L[0].ver + 1)).toBeNull();
    expect(bundledLessonTr(L[0].id, "zz", L[0].ver)).toBeNull();
  });
});
