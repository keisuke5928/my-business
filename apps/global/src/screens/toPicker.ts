// 指示のあて先を選ぶ欄。「外国人スタッフ全員」か、1人ずつ印をつけて何人でも選べる（23章1の7の15）
import { mmMembers, recipientsOf } from "../state";
import { h } from "../ui";
import { toggleAll, toggleOne, type ToSel } from "../lib/to";

export const whoOf = (uid: string): string => { const ms = mmMembers(), i = ms.findIndex((m) => m.id === uid); return i < 0 ? "（チームにいない人）" : ms[i].nick || `外国人スタッフ ${i + 1}`; };
export const toLabelOf = (x: { to: string; toList?: string[] }): string => (x.to === "all" ? "外国人スタッフ全員" : recipientsOf(x).map(whoOf).join("、"));
export function toPicker(id: string, sel: ToSel, set: (s: ToSel) => void): HTMLElement {
  const ms = mmMembers();
  const box = (key: string, on: boolean, label: string, flip: () => void) => h("label", { class: "check tochk" },
    h("input", { type: "checkbox", "data-to": key, checked: on, onchange: flip }), h("span", null, label));
  const none = !sel.all && !sel.ids.some((u) => ms.some((m) => m.id === u));
  return h("fieldset", { class: "field topick", id },
    h("legend", null, "あて先（何人でも選べます）"),
    box("all", sel.all, "外国人スタッフ全員", () => set(toggleAll(sel))),
    ms.map((m) => box(m.id, !sel.all && sel.ids.includes(m.id), whoOf(m.id), () => set(toggleOne(sel, m.id)))),
    none ? h("p", { class: "sub warn", "data-tonone": "1" }, "あて先を選んでください。") : null);
}
