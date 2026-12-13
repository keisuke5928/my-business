// スタッフ1人の理解度を1行で（担当者のスタッフの一覧、スキルマップ、現場リーダーの「今日やること」。23章1の7の24）。
// 指示書は直近7日：了解した数/届いた数、片づいていない「分からない」。教材は1人でできた数/全部の数。
// 名前つきの結果なので、担当者と現場リーダーだけに出す（25章）。教え方を良くするためで、人の評価には使わない。
import { S } from "../state";
import { ALL_LESSONS } from "../innPack";
import { briefOfPerson } from "./brief";
import { h } from "../ui";

export function staffNums(uid: string): { ok: number; total: number; unsure: number; solo: number; lessons: number } {
  const b = briefOfPerson(uid), ids = new Set(ALL_LESSONS.map((l) => l.id));
  return { ...b, solo: S.ojt.filter((o) => o.uid === uid && o.level === 3 && ids.has(o.lesson)).length, lessons: ALL_LESSONS.length };
}
export function staffLine(uid: string): HTMLElement {
  const n = staffNums(uid);
  return h("span", { class: "staffline", "data-staffline": uid },
    h("span", { class: n.total && n.ok === n.total ? "tag ok" : "tag" }, `了解 ${n.ok}/${n.total}`),
    h("span", { class: n.unsure ? "tag danger" : "tag" }, `分からない ${n.unsure}`),
    h("span", { class: "tag" }, `1人でできた ${n.solo}/${n.lessons}`));
}
