// P1-5：報連相ボタン。外国人スタッフが、決まった6つのボタンで日本の側に伝える。AIは使わない。
//   けがや体調はボタンにしない（近くの人に直接言う）。部屋番号やお客様の名前は入れられない（自由な文を入れる所がない）。
import { addDoc, updateDoc } from "firebase/firestore";
import { S, col, ref, rerender } from "../state";
import { h, toast, tip } from "../ui";
import { toastBi } from "../common";
import { bi, plain, t, textBi, tl } from "../i18n";
import { who } from "./cond";
import jaLang from "../../config/lang/ja.json";

const ICON = ["✅", "🙋", "❓", "⏰", "⚠", "📦", "🔧", "🧳"];
const JA = (jaLang.strings.hrs as string[]).map((x) => plain(x).replace(/ /g, ""));
const hm = (ms: number) => new Date(ms + 9 * 3600000).toISOString().slice(11, 16);
let last = 0;
export function mmReports(): HTMLElement {
  const mine = [...S.reports].reverse().slice(0, 3);
  return h("section", { class: "card", id: "hrs" }, h("h2", null, bi(t("hrsTitle"))),
    h("div", { class: "hrs" }, tl("hrs").map((x, i) => h("button", { class: "btn ghost hr", "data-hr": String(i), onclick: async () => {
      if (Date.now() - last < 3000) return; last = Date.now(); // 2回押しを防ぐ
      try { await addDoc(col("reports"), { kind: i, by: S.uid, at: Date.now() }); toastBi(t("hrsSent")); } catch (e) { toast("送れませんでした"); }
    } }, h("span", { class: "hric", "aria-hidden": "true" }, ICON[i] || ""), bi(x)))),
    tip(bi(t("hrsNote"))),
    mine.length ? h("ol", { class: "plain small", id: "myhrs" }, mine.map((r) => h("li", null, `${hm(r.at)} ${ICON[r.kind] || ""} `, bi(tl("hrs")[r.kind] || t("hrsSent")), " ", h("span", { class: r.seenAt ? "tag ok" : "tag" }, textBi(r.seenAt ? t("hrsSeen") : t("hrsSent")))))) : null);
}
// 日本の側：まだだれも「見た」にしていない報告（この2日）
export const openReports = () => S.reports.filter((r) => !r.seenAt && r.by !== S.uid);
export function staffReports(): HTMLElement | null {
  const list = [...openReports()].reverse();
  if (!list.length) return null;
  return h("section", { class: "card hot", id: "reports" }, h("h2", null, `外国人スタッフからの報告 ${list.length}`),
    h("ul", { class: "cards" }, list.map((r) => h("li", { class: "card small row wrap", "data-report": r.id },
      h("span", null, `${hm(r.at)}　${ICON[r.kind] || ""} `, h("b", null, who(S.members.find((m) => m.id === r.by))), `：${JA[r.kind] || ""}`),
      h("button", { class: "btn", "data-seen": r.id, onclick: async () => { try { await updateDoc(ref(`reports/${r.id}`), { seenAt: Date.now(), seenBy: S.uid }); rerender(); } catch (e) { toast("保存できませんでした"); } } }, "見た")))),
    tip("「見た」を押すと、本人に「見ました」と出ます。直接、声をかけてください。"));
}
