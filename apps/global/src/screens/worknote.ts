// 日本人スタッフに渡す紙（23章3の2）。仕事中にスマホを見ている外国人スタッフが、さぼりと見られないように。
// 宿の名前を入れた1枚を出して、印刷する。文言は config/worknote.json。
import { h } from "../ui";
import { S } from "../state";
import { PACK } from "../innPack";
import note from "../../config/worknote.json";

const innName = (): string => (PACK.inn || S.teamInfo?.name || "").trim() || "この宿";

export function workNoteSheet(): HTMLElement {
  const fill = (s: string) => s.replace("{inn}", innName());
  return h("div", { class: "worknote", id: "worknote" },
    h("p", { class: "wn-inn" }, innName(), h("span", { class: "wptag" }, "業務用")),
    h("h1", null, note.title), h("p", { class: "wn-lead" }, fill(note.lead)),
    h("ol", null, note.items.map((x) => h("li", null, fill(x)))),
    h("p", { class: "wn-ask" }, note.ask), h("p", { class: "wn-staff" }, note.staff, h("span", { class: "wn-line" })),
    h("p", { class: "wn-foot" }, note.foot));
}

// 画面いっぱいに出す。印刷のときは、この紙だけが出る
export function openWorkNote(): void {
  document.getElementById("printwrap")?.remove();
  const close = () => { wrap.remove(); document.body.classList.remove("printing"); };
  const wrap = h("div", { id: "printwrap", role: "dialog", "aria-label": "日本人スタッフに渡す紙" },
    h("div", { class: "row wrap noprint" },
      h("button", { class: "btn", id: "wnprint", onclick: () => window.print() }, "印刷する"),
      h("button", { class: "btn ghost", id: "wnclose", onclick: close }, "閉じる")),
    h("p", { class: "sub noprint" }, "印刷できないときは、この画面を写真にとって送ってください。"),
    workNoteSheet());
  document.body.appendChild(wrap); document.body.classList.add("printing"); window.scrollTo(0, 0);
}
