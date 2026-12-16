// 担当者の画面：様子（わかった、気分、すれちがい、コード）、相談、訳の確認（言葉ごと）、AIの記録。
import { briefAlerts, briefStatsToday, briefToday, briefUnsureOpen } from "./brief";
import { fixInbox } from "./fixes";
import { deleteDoc, updateDoc } from "firebase/firestore";
import { call } from "../fb";
import { SERVER } from "../plan";
import { codesFree } from "../freeteam";
import { S, mmMembers, ref, rerender, understoodCount } from "../state";
import { fmtDate, h, toast, tip } from "../ui";
import { J } from "../common";
import { plain } from "../i18n";
import { langName } from "../lib/ai";
import { adminAccess, adminCond, adminStaff, adminTodo, logView, adminRetired } from "./cond";
import { adminLifeSettings } from "./life";
import { staffReports } from "./report";
import { trialSummary } from "./trial";
import { openWorkNote } from "./worknote";
import { inTrial, TRIAL_MM } from "../lib/trial";

const CATJA: Record<string, string> = { work: "仕事", people: "職場の人", life: "生活", money: "お金、税金", visa: "ビザ、在留", body: "体、こころ", other: "そのほか" };
const CRISIS: Record<string, string> = { self: "死にたい気持ち", violence: "暴力", confine: "閉じ込め", papers: "パスポートや在留カード" };
const RISK: Record<string, string> = { allergy: "アレルギー", body: "けが・体調", money: "お金", guest: "お客様とのトラブル", harass: "ハラスメント", disaster: "災害", quit: "辞めたい気持ち" };
let codes: Record<string, string> | null = null, loadingCodes = false;
async function loadCodes(renew = false): Promise<void> {
  if (loadingCodes) return; loadingCodes = true;
  try { codes = SERVER ? await call<unknown, Record<string, string>>("glbCodes", { team: S.team, renew }) : await codesFree(S.team, renew); } catch (e) { toast("コードを読めませんでした"); }
  loadingCodes = false; rerender();
}

export function adminTeam(): HTMLElement {
  if (!codes && !loadingCodes) void loadCodes();
  const n = mmMembers().length, ja = S.members.filter((m) => m.role === "ja").length, leaders = S.members.filter((m) => m.role === "leader").length;
  const rate = S.rules.length && n ? Math.round((S.rules.reduce((a, r) => a + understoodCount(r.id), 0) / (S.rules.length * n)) * 100) : 0;
  const last7 = S.moods.slice(-7), alert = S.moods.length ? S.moods[S.moods.length - 1].alert : 0;
  const newConsults = S.consults.filter((c) => c.status === "new").length, bs = briefStatsToday(), unsureN = briefUnsureOpen();
  return h("div", { class: "view" },
    h("section", { class: "hero" }, h("h1", null, "今日"), h("p", { class: "sub" }, `外国人スタッフ ${n}人、日本人スタッフ ${ja}人、現場リーダー ${leaders}人`)),
    // 一番上は、今日の指示書が伝わったか（了解と「分からない」）。決まりと相談は、あるときだけ
    h("div", { class: "kpis", id: "kpis" },
      h("div", { class: "kpi" }, h("b", null, bs.total ? `${bs.ok}/${bs.total}` : "－"), h("span", null, "今日の指示書の了解")),
      h("div", { class: unsureN ? "kpi hot" : "kpi" }, h("b", null, String(unsureN)), h("span", null, "「分からない」まだ見ていない")),
      S.rules.length ? h("div", { class: "kpi" }, h("b", null, `${rate}%`), h("span", null, "決まりの「わかった」")) : null,
      SERVER ? h("div", { class: "kpi" }, h("b", null, String(newConsults)), h("span", null, "新しい相談")) : null),
    // お試しが終わる7日前から、結果のまとめ（26章）
    trialSummary(),
    briefAlerts(), briefToday(() => { S.tab = "instr"; rerender(); }), fixInbox(), staffReports(), adminTodo(), adminCond(), adminStaff(), adminRetired(),
    alert ? h("p", { class: "warnbox", id: "moodalert" }, J.moodAlert.replace("{n}", String(alert))) : null,
    last7.length ? h("section", { class: "card" }, h("h2", null, "今日の気分（人数だけ）"),
      last7.length ? h("table", { class: "moodtable" }, h("tr", null, h("th", null, "日"), h("th", null, "よい"), h("th", null, "ふつう"), h("th", null, "よくない")),
        last7.map((m) => h("tr", null, h("td", null, m.id.slice(5).replace("-", "/")), h("td", null, String(m.n3 || 0)), h("td", null, String(m.n2 || 0)), h("td", { class: m.n1 ? "low" : "" }, String(m.n1 || 0)))))
        : null) : null,
    S.rules.length ? h("section", { class: "card" }, h("h2", null, "決まりごとの「わかった」"),
      S.rules.length ? h("ol", { class: "bars" }, S.rules.map((r) => { const u = understoodCount(r.id); return h("li", null, h("span", { class: "lbl" }, r.ja), h("span", { class: "bar" }, h("i", { style: `width:${n ? (u / n) * 100 : 0}%` })), h("span", { class: "num" }, `${u}/${n}`)); }))
        : null) : null,
    // ふだんは開かない記録と設定は、たたんでおく（開いてすぐ見たいのは、指示書と、迷っている人の知らせのため）
    h("details", { class: "card", id: "adminmore" }, h("summary", null, "記録と設定（すれちがいの記録、チームに入るコード、日本人スタッフに渡す紙、見た記録）"),
      h("section", { class: "more-sec" }, h("h2", null, "すれちがいの記録"), tip("決まりを足したり、直したりするときに使ってください。"),
        S.troubles.length ? h("ol", { class: "plain" }, [...S.troubles].reverse().map((t) => h("li", null, h("b", null, S.rules.find((r) => r.id === t.ruleId)?.ja || "（決まり）"), h("br"), t.what, h("span", { class: "sub" }, `　${fmtDate(t.at)}`)))) : h("p", { class: "empty" }, "まだありません。")),
      h("section", { class: "more-sec", id: "codes" }, h("h2", null, "チームに入るコード"),
        codes ? h("ol", { class: "plain" }, h("li", null, "外国人スタッフ：", h("code", { id: "code-mm" }, codes.mm)), h("li", null, "日本人スタッフ：", h("code", { id: "code-ja" }, codes.ja)), h("li", null, "現場リーダー：", h("code", { id: "code-leader" }, codes.leader || "")), h("li", null, "担当者：", h("code", { id: "code-admin" }, codes.admin))) : h("p", null, "読み込んでいます…"),
        inTrial(S.teamInfo) ? h("p", { class: "sub", id: "triallimit" }, `お試しのあいだ、外国人スタッフは${TRIAL_MM}人まで入れます（今 ${n}人）。`) : null,
        tip("コードを知っている人は、だれでもチームに入れます。辞めた人がいるときや、外にもれたときは、作り直してください。"),
        h("button", { class: "btn ghost", onclick: () => { if (confirm("コードを作り直しますか？前のコードは使えなくなります。")) void loadCodes(true); } }, "コードを作り直す")),
      h("section", { class: "more-sec", id: "worknotesec" }, h("h2", null, "日本人スタッフに渡す紙"),
        h("p", { class: "small" }, "宿の名前を入れた1枚です。「仕事中に使うアプリです」と伝えます。休憩室に貼るか、配ってください。"),
        h("button", { class: "btn ghost", id: "wnopen", onclick: openWorkNote }, "紙を開く")),
      adminAccess("more-sec")));
}

let consultsLogged = "";
export function adminConsults(): HTMLElement {
  // 相談を開いたら、見た記録を残す（開くたびではなく、画面を開いた回ごと）
  if (consultsLogged !== S.uid) { consultsLogged = S.uid; logView("consults", ""); }
  return h("div", { class: "view" }, h("h1", null, "相談"), tip("外国人スタッフの相談を、日本語に訳したものです。印は、AIが内容から付けた目安です。"),
    S.consults.length ? h("ul", { class: "cards" }, S.consults.map((c) => h("li", { class: `card consult ${c.status}` },
      h("div", { class: "row wrap" }, h("span", { class: "sub" }, `${fmtDate(c.at)}　${c.anon ? "名前なし" : c.nick || "名前の入力なし"}`), c.crisis ? h("span", { class: "tag danger" }, `急ぎ：${CRISIS[c.crisis] || c.crisis}`) : null, c.cat ? h("span", { class: "tag" }, CATJA[c.cat] || c.cat) : null, c.risk ? h("span", { class: "tag danger" }, RISK[c.risk] || c.risk) : null, c.status === "done" ? h("span", { class: "tag ok" }, "対応済み") : null),
      h("p", { class: "jbig" }, c.ja || "（訳せませんでした）"), h("details", null, h("summary", null, `元の文（${langName(c.lang || "my")}）`), h("p", { lang: c.lang || "my" }, c.text || (c as unknown as { my?: string }).my || "")),
      c.crisis ? h("p", { class: "warnbox" }, "本人の安全を、今日中に確かめてください。今危ないときは110です。本人の画面には、公的な窓口を出しています。相談の中身を外の人に伝えるときは、本人の同意を取ってください。") : c.risk ? h("p", { class: "warnbox" }, "早めに、直接話を聞いてください。必要なら、職場の決まった窓口につないでください。") : null,
      h("button", { class: "btn ghost", onclick: () => updateDoc(ref(`consults/${c.id}`), { status: c.status === "done" ? "new" : "done" }) }, c.status === "done" ? "対応済みを外す" : "対応済みにする"))))
      : h("p", { class: "empty" }, "まだ相談はありません。"),
    adminLifeSettings());
}

export function adminCheck(): HTMLElement {
  // 確かめていない訳を、決まり・言い方と言葉の組ごとに出す
  type Row = { kind: "rules" | "phrases"; id: string; ja: string; lang: string; text: string; back: string; checked: Record<string, boolean> };
  const rows: Row[] = [];
  for (const r of S.rules) for (const [c, x] of Object.entries(r.tr)) if (!r.checked[c]) rows.push({ kind: "rules", id: r.id, ja: r.ja, lang: c, text: x.text, back: x.back || "", checked: r.checked });
  for (const p of S.phrases) for (const [c, x] of Object.entries(p.tr)) if (!p.checked[c] && p.srcLang !== c) rows.push({ kind: "phrases", id: p.id, ja: p.ja, lang: c, text: x.text, back: x.back || "", checked: p.checked });
  const fl = (id: string, lang: string) => S.flags.filter((f) => f.target === id && (!f.lang || f.lang === lang));
  const item = (x: Row) => h("li", { class: "card" },
    h("div", { class: "row wrap" }, h("span", { class: "tag" }, langName(x.lang)), fl(x.id, x.lang).length ? h("span", { class: "tag warn" }, `わかりにくい ${fl(x.id, x.lang).length}`) : null),
    h("p", { class: "jbig" }, x.ja), h("p", { lang: x.lang }, x.text), x.back ? h("p", { class: "back" }, h("b", null, "戻した日本語："), x.back) : null,
    h("button", { class: "btn", "data-check": `${x.id}:${x.lang}`, onclick: async () => {
      await updateDoc(ref(`${x.kind}/${x.id}`), { checked: { ...x.checked, [x.lang]: true } });
      await Promise.all(fl(x.id, x.lang).map((f) => deleteDoc(ref(`flags/${f.id}`)))); toast("確認済みにしました");
    } }, "確認済みにする"));
  const by = (k: Row["kind"]) => rows.filter((x) => x.kind === k);
  // 指示書のプルダウンに宿が足した場所と仕事（23章1の7の21）。訳はサーバーの形のときだけある
  const items = S.briefItems.filter((x) => !x.off).flatMap((x) => Object.entries(x.tr).filter(([c, v]) => v && !x.checked[c]).map(([c, v]) => ({ x, c, v })));
  const itemRow = ({ x, c, v }: (typeof items)[number]) => h("li", { class: "card" }, h("span", { class: "tag" }, langName(c)), " ", h("span", { class: "tag" }, x.kind === "place" ? "場所" : "仕事"),
    h("p", { class: "jbig" }, plain(x.ja)), h("p", { lang: c }, v),
    h("button", { class: "btn", "data-check": `${x.id}:${c}`, onclick: async () => { try { await updateDoc(ref(`briefItems/${x.id}`), { checked: { ...x.checked, [c]: true } }); toast("確認済みにしました"); } catch (e) { toast("保存できませんでした"); } } }, "確認済みにする"));
  return h("div", { class: "view" }, h("h1", null, "訳の確認"),
    h("ol", { class: "plain small" }, h("li", null, "その言葉が分かる人に、訳を読んでもらってください。"), h("li", null, "意味が合っていたら「確認済みにする」を押します。ちがっていたら、日本人スタッフの画面で直します。"), h("li", null, "安全、衛生、お金、在留に関わる文は、確認済みになるまで、外国人スタッフの画面に注意が出ます。")),
    h("h2", null, `決まり ${by("rules").length}`), h("ul", { class: "cards" }, by("rules").map(item)),
    h("h2", null, `言い方 ${by("phrases").length}`), h("ul", { class: "cards" }, by("phrases").map(item)),
    items.length ? [h("h2", null, `指示書の場所と仕事 ${items.length}`), h("ul", { class: "cards", id: "checkitems" }, items.map(itemRow))] : null,
    h("h2", null, "AIの記録（新しい順）"), tip("AIが作った訳と、やさしい日本語の記録です。"),
    S.aiLogs.length ? h("ul", { class: "cards" }, S.aiLogs.map((l) => h("li", { class: "card small" }, h("p", { class: "sub" }, `${fmtDate(l.at)}　${l.kind === "easy" ? "やさしい日本語" : l.kind === "manual" ? "マニュアルの読み取り" : "訳"}（${(l.langs || []).map(langName).join("、")}）`), h("p", null, l.input), h("details", null, h("summary", null, "AIの答え"), h("pre", { class: "log" }, l.output))))) : h("p", { class: "empty" }, "まだありません。"));
}
