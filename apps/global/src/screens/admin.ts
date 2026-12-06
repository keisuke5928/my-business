// 担当者の画面：様子（わかった、気分、すれちがい、コード）、相談、訳の確認。
import { deleteDoc, updateDoc } from "firebase/firestore";
import { call } from "../fb";
import { S, mmMembers, ref, rerender, understoodCount } from "../state";
import { fmtDate, h, toast } from "../ui";
import { J } from "../common";

const RISK: Record<string, string> = { allergy: "アレルギー", body: "けが・体調", money: "お金", guest: "お客様とのトラブル", harass: "ハラスメント", disaster: "災害", quit: "辞めたい気持ち" };
let codes: Record<string, string> | null = null, loadingCodes = false;
async function loadCodes(renew = false): Promise<void> {
  if (loadingCodes) return; loadingCodes = true;
  try { codes = await call<unknown, Record<string, string>>("glbCodes", { team: S.team, renew }); } catch (e) { toast("コードを読めませんでした"); }
  loadingCodes = false; rerender();
}

export function adminTeam(): HTMLElement {
  if (!codes && !loadingCodes) void loadCodes();
  const n = mmMembers().length, ja = S.members.filter((m) => m.role === "ja").length;
  const rate = S.rules.length && n ? Math.round((S.rules.reduce((a, r) => a + understoodCount(r.id), 0) / (S.rules.length * n)) * 100) : 0;
  const last7 = S.moods.slice(-7), alert = S.moods.length ? S.moods[S.moods.length - 1].alert : 0;
  const newConsults = S.consults.filter((c) => c.status === "new").length;
  return h("div", { class: "view" },
    h("section", { class: "hero" }, h("h1", null, "チームの様子"), h("p", { class: "sub" }, `外国人スタッフ ${n}人、日本人スタッフ ${ja}人`)),
    alert ? h("p", { class: "warnbox", id: "moodalert" }, J.moodAlert.replace("{n}", String(alert))) : null,
    h("div", { class: "kpis" },
      h("div", { class: "kpi" }, h("b", null, `${rate}%`), h("span", null, "決まりの「わかった」")),
      h("div", { class: "kpi" }, h("b", null, String(S.questions.filter((q) => !q.answerJa).length)), h("span", null, "答えを待つ質問")),
      h("div", { class: "kpi" }, h("b", null, String(newConsults)), h("span", null, "新しい相談"))),
    h("section", { class: "card" }, h("h2", null, "今日の気分（人数だけ）"),
      last7.length ? h("table", { class: "moodtable" }, h("tr", null, h("th", null, "日"), h("th", null, "よい"), h("th", null, "ふつう"), h("th", null, "よくない")),
        last7.map((m) => h("tr", null, h("td", null, m.id.slice(5).replace("-", "/")), h("td", null, String(m.n3 || 0)), h("td", null, String(m.n2 || 0)), h("td", { class: m.n1 ? "low" : "" }, String(m.n1 || 0)))))
        : h("p", { class: "empty" }, "まだありません。")),
    h("section", { class: "card" }, h("h2", null, "決まりごとの「わかった」"),
      S.rules.length ? h("ol", { class: "bars" }, S.rules.map((r) => { const u = understoodCount(r.id); return h("li", null, h("span", { class: "lbl" }, r.ja), h("span", { class: "bar" }, h("i", { style: `width:${n ? (u / n) * 100 : 0}%` })), h("span", { class: "num" }, `${u}/${n}`)); }))
        : h("p", { class: "empty" }, "まだ決まりがありません。")),
    h("section", { class: "card" }, h("h2", null, "すれちがいの記録"), h("p", { class: "sub" }, "決まりを足したり、直したりするときに使ってください。"),
      S.troubles.length ? h("ol", { class: "plain" }, [...S.troubles].reverse().map((t) => h("li", null, h("b", null, S.rules.find((r) => r.id === t.ruleId)?.ja || "（決まり）"), h("br"), t.what, h("span", { class: "sub" }, `　${fmtDate(t.at)}`)))) : h("p", { class: "empty" }, "まだありません。")),
    h("section", { class: "card", id: "codes" }, h("h2", null, "チームに入るコード"),
      codes ? h("ol", { class: "plain" }, h("li", null, "外国人スタッフ：", h("code", { id: "code-mm" }, codes.mm)), h("li", null, "日本人スタッフ：", h("code", { id: "code-ja" }, codes.ja)), h("li", null, "担当者：", h("code", { id: "code-admin" }, codes.admin))) : h("p", null, "読み込んでいます…"),
      h("p", { class: "sub" }, "コードを知っている人は、だれでもチームに入れます。辞めた人がいるときや、外にもれたときは、作り直してください。"),
      h("button", { class: "btn ghost", onclick: () => { if (confirm("コードを作り直しますか？前のコードは使えなくなります。")) void loadCodes(true); } }, "コードを作り直す")));
}

export function adminConsults(): HTMLElement {
  return h("div", { class: "view" }, h("h1", null, "相談"), h("p", { class: "sub" }, "外国人スタッフの相談を、日本語に訳したものです。印は、AIが内容から付けた目安です。"),
    S.consults.length ? h("ul", { class: "cards" }, S.consults.map((c) => h("li", { class: `card consult ${c.status}` },
      h("div", { class: "row wrap" }, h("span", { class: "sub" }, `${fmtDate(c.at)}　${c.anon ? "名前なし" : c.nick || "名前の入力なし"}`), c.risk ? h("span", { class: "tag danger" }, RISK[c.risk] || c.risk) : null, c.status === "done" ? h("span", { class: "tag ok" }, "対応済み") : null),
      h("p", { class: "jbig" }, c.ja || "（訳せませんでした）"), h("details", null, h("summary", null, "元のミャンマー語"), h("p", { class: "my", lang: "my" }, c.my)),
      c.risk ? h("p", { class: "warnbox" }, "早めに、直接話を聞いてください。必要なら、職場の決まった窓口につないでください。") : null,
      h("button", { class: "btn ghost", onclick: () => updateDoc(ref(`consults/${c.id}`), { status: c.status === "done" ? "new" : "done" }) }, c.status === "done" ? "対応済みを外す" : "対応済みにする"))))
      : h("p", { class: "empty" }, "まだ相談はありません。"));
}

export function adminCheck(): HTMLElement {
  const rules = S.rules.filter((r) => !r.checked), phrases = S.phrases.filter((p) => !p.checked);
  const fl = (id: string) => S.flags.filter((f) => f.target === id);
  const item = (kind: "rules" | "phrases", id: string, ja: string, my: string, back: string) => h("li", { class: "card" },
    fl(id).length ? h("span", { class: "tag warn" }, `わかりにくい ${fl(id).length}`) : null,
    h("p", { class: "jbig" }, ja), h("p", { class: "my", lang: "my" }, my), back ? h("p", { class: "back" }, h("b", null, "戻した日本語："), back) : null,
    h("button", { class: "btn", "data-check": id, onclick: async () => { await updateDoc(ref(`${kind}/${id}`), { checked: true }); await Promise.all(fl(id).map((f) => deleteDoc(ref(`flags/${f.id}`)))); toast("確認済みにしました"); } }, "確認済みにする"));
  return h("div", { class: "view" }, h("h1", null, "訳の確認"),
    h("ol", { class: "plain small" }, h("li", null, "ミャンマー語が分かる人に、ミャンマー語を読んでもらってください。"), h("li", null, "意味が合っていたら「確認済みにする」を押します。ちがっていたら、日本人スタッフの画面で直します。")),
    h("h2", null, `決まり ${rules.length}`), h("ul", { class: "cards" }, rules.map((r) => item("rules", r.id, r.ja, r.my, r.back))),
    h("h2", null, `言い方 ${phrases.length}`), h("ul", { class: "cards" }, phrases.map((p) => item("phrases", p.id, p.ja, p.my, p.back))));
}
