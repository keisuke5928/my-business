// P0-3：月1回のコンディション、入社90日・1年目の流れ、面談、今日やること。
//   外国人スタッフ：今月の4問（人数だけ。名前つきは本人が同意したときだけ）、はじめてから何日目か、面談の予定と記録
//   担当者：今日やること、コンディションの人数と声かけ例、スタッフ（入社日、時期、面談）、見た記録
//   現場リーダー：今日やること（指示、クイズ、OJT）。コンディションと面談は見ない
import { staffLine } from "./staffLine";
import { briefAlerts, briefToday } from "./brief";
import { fixInbox } from "./fixes";
import { addDoc, setDoc, updateDoc } from "firebase/firestore";
import { call } from "../fb";
import { S, col, mmMembers, recipientsOf, ref, rerender, readOf, type Member, type Retired } from "../state";
import { REASONS, REASON_JA } from "../lib/retire";
import { fmtDate, h, sheet, toast, tip, fold } from "../ui";
import { busy, toastBi } from "../common";
import { bi, btnBi, plain, t, textBi, tl, type Bi } from "../i18n";
import { jstDay, monthOf } from "../lib/team";
import { STEPS, addDays, dayNo, daysUntil, inYearly, dueInterviews, isDate, nextInterview, stepIndex, taxNoticeOn, taxStartYear, type Interview } from "../lib/program";
import program from "../../config/program.json";
import rem from "../../config/reminders.json";
import { staffReports } from "./report";
import { ALL_LESSONS } from "../innPack";
import { SERVER } from "../plan";

export const NOT_EVAL = program.notEval;
const today = () => jstDay(Date.now());
const subst = (x: Bi, n: number): Bi => ({ l: x.l.replace("%n", String(n)), ja: x.ja.replace("%n", String(n)) });
// 外国人スタッフの呼び名。名前を入れていない人は、入った順の番号
export const who = (m: Member | undefined): string => { if (!m) return "（チームにいない人）"; const i = mmMembers().findIndex((x) => x.id === m.id); return m.nick || (m.role === "mm" ? `外国人スタッフ${i + 1}` : "名前なし"); };
const member = (uid: string) => S.members.find((m) => m.id === uid);
const stepTitle = (step: number) => (step < 0 ? "そのほか" : STEPS.find((s) => s.day === step)?.title || `${step}日目`);
// 見た記録を残す（相談、面談の記録）。名前つきのコンディションはサーバーが残す
export const logView = (what: string, target: string): void => { void addDoc(col("accessLogs"), { what, target, by: S.uid, at: Date.now() }).catch(() => {}); };

// ---------- 外国人スタッフ ----------
const draft = { uid: "", a: [0, 0, 0, 0], talk: false };
export const condOpen = (): boolean => SERVER && S.role === "mm" && !S.conds.some((c) => c.month === monthOf(Date.now()));
export function mmCondCard(): HTMLElement {
  if (draft.uid !== S.uid) { draft.uid = S.uid; draft.a = [0, 0, 0, 0]; draft.talk = false; }
  const done = S.conds.find((c) => c.month === monthOf(Date.now())), faces = tl("moods");
  const name = h("input", { type: "checkbox", id: "condname", checked: !!S.priv?.condName, onchange: async (e: Event) => {
    const on = (e.target as HTMLInputElement).checked;
    try { await setDoc(ref(`private/${S.uid}`), { condName: on, at: Date.now() }, { merge: true }); toastBi(t("sent")); } catch (er) { toast("保存できませんでした"); }
  } });
  const send = btnBi(t("send"), { class: "btn wide", id: "condsend", onclick: async () => {
    if (draft.a.includes(0)) { toastBi(t("condNeedAll")); return; }
    busy(send as HTMLButtonElement, true);
    try { await call("glbCondition", { team: S.team, a: draft.a, talk: draft.talk }); draft.a = [0, 0, 0, 0]; draft.talk = false; toastBi(t("condThanks")); }
    catch (e) { toast("送れませんでした"); busy(send as HTMLButtonElement, false); }
  } });
  const form = () => [
    h("ol", { class: "condqs" }, tl("condQs").map((q, i) => h("li", { "data-cq": String(i) }, bi(q),
      h("div", { class: "moods small" }, faces.map((f, j) => { const v = 3 - j;
        return h("button", { class: `mood m${j + 1} ${draft.a[i] === v ? "on" : ""}`, "aria-pressed": draft.a[i] === v ? "true" : "false", "data-cv": String(v), onclick: () => { draft.a[i] = v; rerender(); } },
          h("span", { class: "face" }, ["😊", "😐", "😞"][j]), bi(f)); }))))),
    h("label", { class: "check" }, h("input", { type: "checkbox", id: "condtalk", checked: draft.talk, onchange: (e: Event) => { draft.talk = (e.target as HTMLInputElement).checked; } }), bi(t("condTalk"))),
    send];
  return fold("cond", h("span", null, bi(t("condTitle")), done ? null : h("i", { class: "dot", "aria-label": "まだ" })), false,
    done ? [h("p", { class: "ok", id: "conddone" }, bi(t("condDone"))), done.low || done.talk || done.worse ? h("p", { class: "warnbox" }, bi(t("condLow"))) : null] : form(),
    h("label", { class: "check" }, name, bi(t("condName"))),
    tip(bi(t("condPrivacy"))));
}
export function mmStageCard(): HTMLElement | null {
  const sd = S.me?.startDate, d = today(), next = nextInterview(S.interviews, d), notes = S.interviews.filter((v) => v.done && v.note);
  if (!sd && !next && !notes.length) return null;
  const k = sd ? stepIndex(sd, d) : -2;
  return h("section", { class: "card", id: "stage" },
    sd ? h("h2", null, bi(k < 0 ? t("stageBefore") : subst(t("stageTitle"), dayNo(sd, d)))) : h("h2", null, bi(t("ivTitle"))),
    k >= 0 ? h("p", null, bi(tl("stageMsgs")[k])) : null,
    next ? h("p", { class: "next" }, bi(t("ivNext")), " ", h("b", null, next.date)) : null,
    next && daysUntil(next.date, d) <= rem.ivSoonDays ? h("p", { class: "warnbox", id: "ivsoon" }, bi(daysUntil(next.date, d) <= 0 ? t("ivToday") : subst(t("ivSoon"), daysUntil(next.date, d)))) : null,
    notes.length ? h("details", null, h("summary", null, textBi(t("ivNote"))),
      h("ol", { class: "plain" }, notes.map((v) => h("li", null, h("span", { class: "sub" }, v.date), " ", h("span", { lang: "ja" }, v.note))))) : null);
}

// ---------- 担当者：今日やること ----------
const goTab = (k: string) => () => { S.tab = k; rerender(); };
export function staffDue(): { m: Member; due: ReturnType<typeof dueInterviews> }[] {
  const d = today();
  return mmMembers().filter((m) => isDate(m.startDate)).map((m) => ({ m, due: dueInterviews(m.startDate!, d, S.interviews.filter((v) => v.uid === m.id)) })).filter((x) => x.due.length);
}
export function adminTodo(): HTMLElement {
  const d = today(), items: HTMLElement[] = [];
  // 1行目に何をするか、2行目にくわしいこと。押すと、その人の画面やタブを開く
  const li = (text: string, onclick: (() => void) | null, cls = "", sub = "") => { const body = [h("span", { class: "t" }, text), sub ? h("span", { class: "s" }, sub) : null];
    return h("li", { class: cls }, onclick ? h("button", { class: "row-btn", onclick }, ...body, h("span", { class: "go", "aria-hidden": "true" }, "›")) : h("div", { class: "row-btn" }, ...body)); };
  const md = (ymd: string) => /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? `${Number(ymd.slice(5, 7))}月${Number(ymd.slice(8))}日` : ymd;
  const nc = S.consults.filter((c) => c.status === "new").length, nq = S.questions.filter((q) => !q.answerJa).length;
  const ncr = S.consults.filter((c) => c.status === "new" && c.crisis).length;
  if (ncr) items.push(li(`安全に関わる言葉がある相談が ${ncr}件 あります。今日中に、本人の安全を確かめてください（名前なしのときは、だれかは分かりません）。`, goTab("consults"), "hot"));
  if (nc) items.push(li(`新しい相談が ${nc}件 あります。`, goTab("consults"), "hot"));
  const cur = S.condStats.find((s) => s.month === monthOf(Date.now()));
  if (cur?.follow) items.push(li(`今月のコンディションで、支えが要りそうな人が ${cur.follow}人 います。だれかは分かりません。下の声かけ例を使ってください。`, () => document.getElementById("condadmin")?.scrollIntoView(), "hot"));
  // 面談は1人1行。いちばん新しい時期だけ出し、前の時期は数だけ（長い一覧にしない）
  for (const { m, due } of staffDue()) { const x = due[due.length - 1], more = due.length - 1;
    items.push(li(`${who(m)}：${x.title}の面談`, () => staffSheet(m), due.some((y) => y.overdue) ? "hot" : "",
      `${md(x.date)}ごろ${x.planned ? `・予定 ${md(x.planned)}` : x.overdue ? "・予定がまだです" : ""}${more ? `・前の時期の面談も ${more}つ` : ""}`)); }
  for (const v of S.interviews.filter((v) => !v.done && v.step < 0 && v.date >= d && v.date <= addDays(d, 7))) items.push(li(`${who(member(v.uid))}：面談の予定`, () => { const m = member(v.uid); if (m) staffSheet(m); }, "", md(v.date)));
  // 住民税が給料から引かれ始める見込みの人（4月〜7月）。金額は出さない
  for (const m of mmMembers().filter((m) => taxNoticeOn(m.startDate, d))) items.push(li(`${who(m)}：${taxStartYear(m.startDate!)}年6月ごろから住民税が引かれ始める見込みです。手取りが減ることを、前もって伝えてください（金額は役所の通知で確かめる）。`, () => staffSheet(m)));
  // 在留期限（本人が「担当者にも知らせる」にした人だけ）。番号は持たない
  for (const v of S.visas) { const m = mmMembers().find((x) => x.id === v.id), n = daysUntil(v.exp, d); if (!m || n > rem.visaSoonDays) continue;
    items.push(li(n < 0 ? `${who(m)}：在留期限（${v.exp}）が過ぎています。すぐ本人と話し、登録支援機関か出入国在留管理局に確かめてください。` : `${who(m)}：在留期限 ${v.exp}（あと${n}日）。更新の準備を、本人と登録支援機関と確かめてください（申請はふつう3か月前ごろから）。`, () => staffSheet(m), n <= rem.visaHotDays ? "hot" : "")); }
  if (mmMembers().length && inYearly(d, rem.teiki.from, rem.teiki.to)) items.push(li(rem.teiki.text, () => window.open(rem.teiki.url, "_blank", "noopener")));
  if (nq) items.push(li(`答えを待つ質問が ${nq}件 あります。`, goTab("rules")));
  const nos = mmMembers().filter((m) => !isDate(m.startDate)).length;
  if (nos) items.push(li(`入社日が入っていない外国人スタッフが ${nos}人 います。入れると、面談の時期が出ます。`, () => document.getElementById("staff")?.scrollIntoView()));
  const unread = unreadInstrs(null).length;
  if (unread) items.push(li(`まだ読まれていない指示が ${unread}件 あります（送って1日たったもの）。`, goTab("instr")));
  return h("section", { class: "card", id: "todo" }, h("h2", null, "今日やること"),
    items.length ? h("ol", { class: "plain todo" }, items) : h("p", { class: "empty" }, "今日やることは、ありません。"));
}
// 送って1日たっても、あて先のだれかが読んでいない指示（by を指定すると、その人が送ったものだけ）
function unreadInstrs(by: string | null) {
  const old = Date.now() - 86400000;
  return S.instrs.filter((i) => (!by || i.by === by) && i.at < old).map((i) => ({ i, n: recipientsOf(i).filter((u) => mmMembers().some((m) => m.id === u) && !readOf(i.id, u)?.seenAt).length })).filter((x) => x.n > 0);
}

// ---------- 担当者：コンディション（人数だけ） ----------
let named: { owner?: string; month: string; list: { uid: string; nick: string; talk: boolean; a?: number[]; low?: boolean; worse?: boolean }[] } | null = null;
// 担当者の画面での、4問の短い呼び名（問いの文は lang/ja.json の condQs）
const QJ = ["仕事", "体とねむり", "職場の人との関係", "生活（食事、住む所、お金）"], LV = ["", "よくない", "ふつう", "よい"];
export function adminCond(): HTMLElement {
  if (!SERVER) return h("div", null); // 無料の形：月1回のコンディションはサーバーが要るので出さない
  const month = monthOf(Date.now()), last = S.condStats.slice(-3).reverse(), cur = S.condStats.find((s) => s.month === month);
  const btn = h("button", { class: "btn ghost", id: "condnamed", onclick: async () => {
    if (!confirm("本人が「名前つきで見せていい」を選んだ人と、「話したい」を選んだ人だけが出ます。見た記録が残ります。開きますか？")) return;
    busy(btn, true);
    try { named = { ...(await call<unknown, NonNullable<typeof named>>("glbCondNamed", { team: S.team, month })), owner: S.uid }; rerender(); } catch (e) { toast("読めませんでした"); busy(btn, false); }
  } }, "名前を見る（同意した人だけ）");
  return h("section", { class: "card", id: "condadmin" }, h("h2", null, "月1回のコンディション（人数だけ）"),
    tip(`「よくない」は、4問のどれかに「よくない」がある人。「下がった」は、先月より合計が2以上下がった人。${NOT_EVAL}`),
    h("p", { class: "sub" }, `今月答えた人 ${cur?.answered || 0}人（外国人スタッフ ${mmMembers().length}人のうち）`),
    last.length ? h("table", { class: "moodtable" }, h("tr", null, h("th", null, "月"), h("th", null, "答えた"), h("th", null, "よくない"), h("th", null, "下がった"), h("th", null, "話したい")),
      last.map((s) => h("tr", null, h("td", null, s.month.slice(5) + "月"), h("td", null, String(s.answered)), h("td", { class: s.low ? "low" : "" }, String(s.low)), h("td", { class: s.worse ? "low" : "" }, String(s.worse)), h("td", { class: s.talk ? "low" : "" }, String(s.talk)))))
      : h("p", { class: "empty" }, "まだありません。"),
    cur ? h("h3", null, "今月、問いごとの「よくない」の人数") : null,
    cur ? h("ol", { class: "bars" }, QJ.map((q, i) => { const n = ((cur as unknown as Record<string, number[]>)[`q${i + 1}`] || [0, 0, 0])[0];
      return h("li", null, h("span", { class: "lbl" }, q), h("span", { class: "bar" }, h("i", { style: `width:${cur.answered ? (n / cur.answered) * 100 : 0}%` })), h("span", { class: "num" }, `${n}/${cur.answered}`)); })) : null,
    h("details", null, h("summary", null, "声かけの例"), h("ol", { class: "plain" }, program.talkTips.map((x) => h("li", null, x)))),
    named && named.month === month && named.owner === S.uid ? h("div", { id: "namedlist" }, named.list.length ? h("ul", { class: "cards" }, named.list.map((x) => h("li", { class: "card small" },
      h("div", { class: "row wrap" }, h("b", null, x.nick || who(member(x.uid))), x.talk ? h("span", { class: "tag danger" }, "話したい") : null, x.worse ? h("span", { class: "tag warn" }, "先月より下がった") : null),
      x.a ? h("ol", { class: "plain small" }, x.a.map((v, i) => h("li", { class: v === 1 ? "low" : "" }, `${QJ[i]}：${LV[v]}`))) : h("p", { class: "sub" }, "答えは見せない設定です。話したいことがあるようです。"))))
      : h("p", { class: "empty" }, "名前を見せていい人はいません。")) : btn);
}

// ---------- 担当者：スタッフ（入社日、時期、面談） ----------
export function adminStaff(): HTMLElement {
  const d = today(), mm = mmMembers();
  return h("section", { class: "card", id: "staff" }, h("h2", null, "スタッフ（理解度、入社90日・1年目）"),
    tip("入社日を入れると、時期ごとにすることと、面談の時期が出ます。"),
    mm.length ? h("ul", { class: "cards" }, mm.map((m) => { const sd = isDate(m.startDate) ? m.startDate : "", k = sd ? stepIndex(sd, d) : -1, nx = nextInterview(S.interviews.filter((v) => v.uid === m.id), d);
      return h("li", { class: "card small staffrow", "data-staff": m.id, onclick: () => staffSheet(m) },
        h("b", null, who(m)), staffLine(m.id), h("span", { class: "sub" }, sd ? `入社 ${sd}　${dayNo(sd, d)}日目${k >= 0 ? `（${STEPS[k].title}）` : ""}` : "入社日なし"),
        nx ? h("span", { class: "sub" }, `面談の予定 ${nx.date}`) : null); }))
      : h("p", { class: "empty" }, "まだ外国人スタッフがいません。"));
}
export function staffSheet(m: Member, log = true): void {
  if (log) logView("interview", m.id);
  const d = today(), ivs = S.interviews.filter((v) => v.uid === m.id).sort((a, b) => a.date.localeCompare(b.date));
  const sd = isDate(m.startDate) ? m.startDate! : "", k = sd ? stepIndex(sd, d) : -1;
  sheet((close) => {
    const reopen = () => { close(); const now = S.members.find((x) => x.id === m.id) || m; staffSheet(now, false); };
    const start = h("input", { type: "date", id: "startdate", value: sd });
    const step = h("select", { id: "ivstep" }, STEPS.filter((s) => s.interview).map((s) => h("option", { value: String(s.day) }, `${s.title}の面談`)), h("option", { value: "-1" }, "そのほかの面談"));
    const date = h("input", { type: "date", id: "ivdate", value: d });
    const rec = (v: Interview) => { const note = h("textarea", { rows: "3", "data-ivnote": v.id, placeholder: "話したこと、次にすること（本人も読めます。名前や病名は書かない）" }, v.note);
      return h("li", { class: "card small" }, h("div", { class: "row wrap" }, h("b", null, `${stepTitle(v.step)}の面談`), h("span", { class: "sub" }, v.date), v.done ? h("span", { class: "tag ok" }, "終わった") : null),
        v.done ? (v.note ? h("p", null, v.note) : null) : [note, h("button", { class: "btn", "data-ivdone": v.id, onclick: async () => {
          try { await updateDoc(ref(`interviews/${v.id}`), { done: true, note: note.value.trim().slice(0, 2000), by: S.uid, at: Date.now() }); toast("記録しました"); reopen(); } catch (e) { toast("保存できませんでした"); } } }, "終わった（記録する）")]); };
    return h("div", { id: "staffsheet" }, h("h2", null, who(m)), h("p", null, staffLine(m.id)), h("p", { class: "sub" }, "指示書は直近7日。1人でできたは教材のOJTの記録です。"),
      h("label", { class: "field" }, h("span", null, "入社日"), start),
      h("button", { class: "btn ghost", id: "savestart", onclick: async () => {
        if (!isDate(start.value)) { toast("日付を入れてください"); return; }
        try { await updateDoc(ref(`members/${m.id}`), { startDate: start.value }); toast("保存しました"); reopen(); } catch (e) { toast("保存できませんでした"); } } }, "入社日を保存"),
      k >= 0 ? h("div", null, h("h3", null, `今の時期：${STEPS[k].title}（${dayNo(sd, d)}日目）`), h("ol", { class: "plain" }, STEPS[k].staff.map((x) => h("li", null, x))),
        STEPS[k + 1] ? h("p", { class: "sub" }, `次は「${STEPS[k + 1].title}」（${addDays(sd, STEPS[k + 1].day)}）`) : null) : null,
      h("p", { class: "sub", id: "sheetvisa" }, (() => { const v = S.visas.find((x) => x.id === m.id); return v ? `在留期限：${v.exp}（本人が知らせています。本人がやめると見えなくなります）` : "在留期限：本人が知らせていません（本人が「担当者にも知らせる」にしたときだけ見えます）。"; })()),
      h("h3", null, "面談"), ivs.length ? h("ul", { class: "cards" }, ivs.map(rec)) : h("p", { class: "empty" }, "まだありません。"),
      h("div", { class: "row wrap" }, step, date),
      h("button", { class: "btn", id: "ivadd", onclick: async () => {
        if (!isDate(date.value)) { toast("日付を入れてください"); return; }
        try { await addDoc(col("interviews"), { uid: m.id, step: Number(step.value), date: date.value, done: false, note: "", by: S.uid, at: Date.now() }); toast("予定に入れました"); reopen(); } catch (e) { toast("保存できませんでした"); } } }, "面談の予定に入れる"),
      tip(`面談の記録は、本人も読めます。現場リーダーと日本人スタッフは読めません。${NOT_EVAL}`),
      SERVER ? h("button", { class: "btn ghost wide", id: "retire", onclick: () => { close(); retireSheet(m); } }, "退職にする") : null,
      h("button", { class: "btn ghost wide", onclick: close }, "閉じる"));
  });
}

// ---------- 担当者：退職（CLAUDE.md 外国人スタッフ版の9）。名前を外して残す ----------
function retireSheet(m: Member): void {
  sheet((close) => {
    const date = h("input", { type: "date", id: "leftat", value: today() }) as HTMLInputElement;
    const rs = h("select", { id: "leftreason" }, h("option", { value: "" }, "理由を選ぶ"), REASONS.map((r) => h("option", { value: r }, REASON_JA[r]))) as HTMLSelectElement;
    const go = h("button", { class: "btn wide", id: "retirego", onclick: async () => {
      if (!isDate(date.value) || !rs.value) { toast("退職日と理由を選んでください"); return; }
      if (!confirm(`${who(m)}を退職にしますか？もとに戻せません。`)) return;
      busy(go as HTMLButtonElement, true);
      try { const r = await call<unknown, { label: string }>("glbRetire", { team: S.team, uid: m.id, leftAt: date.value, reason: rs.value }); toast(`退職にしました（${r.label}）`); close(); rerender(); }
      catch (e) { toast("できませんでした"); busy(go as HTMLButtonElement, false); }
    } }, "退職にする");
    return h("div", { id: "retiresheet" }, h("h2", null, `${who(m)}を退職にする`),
      h("ol", { class: "plain small" },
        h("li", null, "本人は、このチームに入れなくなります。在職者の一覧、今日やること、人数から外れます。"),
        h("li", null, "名前を外して残すもの：入社何か月目に何があったか（教材、面談の記録、相談の種類、コンディションの動き）と、退職の時期と理由。面談の記録と相談の文は、名前と数字（電話や部屋番号など）を外します。"),
        h("li", null, "消すもの：在留期限、目的ごとの同意、本人ひとりの答えと名前のつながり、報連相。"),
        h("li", null, "決まり、会話帳、すれちがいの記録は、そのまま残ります。"),
        h("li", null, "もとに戻せません。")),
      h("label", { class: "field" }, h("span", null, "退職日"), date),
      h("label", { class: "field" }, h("span", null, "退職の理由（いちばん近いもの）"), rs),
      tip("理由は、次の受け入れをよくするために使います。評価には使いません。"),
      go, h("button", { class: "btn ghost wide", onclick: close }, "やめる"));
  });
}
const CATJ: Record<string, string> = { work: "仕事", people: "職場の人", life: "生活", money: "お金、税金", visa: "ビザ、在留", body: "体、こころ", other: "そのほか" };
const HRJ = ["終わった", "手伝って", "わからない", "遅れる", "問題があった", "物が足りない", "壊れている", "忘れ物"];
const lessonTitle = (id: string) => ALL_LESSONS.find((l) => l.id === id)?.title || id;
const mo = (m: number | null) => (m === null ? "入社日なし" : `${m + 1}か月目`);
export function adminRetired(): HTMLElement | null {
  const list = [...S.retired].sort((a, b) => b.at - a.at);
  if (!list.length) return null; // まだいないときは出さない（「今日」の画面を短くするため）
  return h("section", { class: "card", id: "retired" }, h("h2", null, `退職者（${list.length}人）`),
    tip("名前を外して残しています。辞めた時期や、つまずいたところを、次の受け入れに役立ててください。評価には使いません。"),
    list.length ? h("ul", { class: "cards" }, list.map((r) => h("li", null, h("button", { class: "card small rcard", "data-retired": r.id, onclick: () => retiredSheet(r) },
      h("b", null, r.label), h("span", { class: "sub" }, `${r.startMonth || "入社日なし"} 〜 ${r.leftMonth}${r.months !== null ? `（${r.months}か月）` : ""}`), h("span", { class: "sub" }, REASON_JA[r.reason] || "")))))
      : h("p", { class: "empty" }, "まだいません。"));
}
function retiredSheet(r: Retired): void {
  logView("retired", r.id);
  const ol = (items: string[]) => (items.length ? h("ol", { class: "plain small" }, items.map((x) => h("li", null, x))) : h("p", { class: "empty" }, "ありません。"));
  sheet((close) => h("div", { id: "retiredsheet" }, h("h2", null, r.label),
    h("p", null, `在籍 ${r.startMonth || "?"} 〜 ${r.leftMonth}${r.months !== null ? `（${r.months}か月）` : ""}。理由：${REASON_JA[r.reason] || ""}`),
    h("h3", null, "一人でできた教材"), ol(r.ojt.map((o) => `${mo(o.m)}：${lessonTitle(o.lesson)}`)),
    h("h3", null, "今月の調子（1よくない、2ふつう、3よい）"), ol(r.conds.map((c) => `${mo(c.m)}：${c.a.join("・")}${c.talk ? "（話したい）" : ""}`)),
    h("h3", null, "相談の種類（名前を出して送った相談だけ）"), ol(r.consults.map((c) => `${mo(c.m)}：${CATJ[c.cat] || "種類なし"}${c.crisis ? "（急ぎ）" : ""}`)),
    h("h3", null, "面談の記録（名前と数字は外してあります）"), ol(r.interviews.map((v) => `${mo(v.m)}：${v.note || (v.done ? "記録なし" : "予定のまま")}`)),
    h("h3", null, "報連相の数"), h("p", { class: "small" }, r.reports.map((n, i) => `${HRJ[i]} ${n}`).join("、")),
    tip("機械で名前と数字を外しています。残っている言葉があれば、担当者が気をつけて扱ってください。"),
    h("button", { class: "btn ghost wide", onclick: close }, "閉じる")));
}

// ---------- 担当者：見た記録 ----------
const WHAT: Record<string, string> = { condition: "名前つきのコンディション", interview: "スタッフの面談の記録", consults: "相談", retired: "退職者の記録" };
export function adminAccess(cls = "card"): HTMLElement {
  return h("section", { class: cls, id: "access" }, h("h2", null, "見た記録（新しい順）"),
    tip("相談、名前つきのコンディション、面談の記録、退職者の記録を、だれがいつ開いたか（退職にしたことも）の記録です。消せません。"),
    S.accessLogs.length ? h("ol", { class: "plain small" }, S.accessLogs.map((l) => h("li", null, `${fmtDate(l.at)} ${new Date(l.at).toTimeString().slice(0, 5)}　${S.members.find((x) => x.id === l.by)?.nick || "担当者"}が${l.what === "retire" ? `外国人スタッフを退職にしました（${l.target}）` : `「${WHAT[l.what] || l.what}」${l.what === "interview" ? `（${who(member(l.target))}）` : l.what === "condition" ? `（${l.target}）` : l.what === "retired" ? `（${S.retired.find((r) => r.id === l.target)?.label || ""}）` : ""}を開きました`}`)))
      : h("p", { class: "empty" }, "まだありません。"));
}

// ---------- 現場リーダー：今日やること ----------
export function leaderToday(): HTMLElement {
  const unread = unreadInstrs(S.uid);
  const ojt = mmMembers().map((m) => ({ m, n: S.ojt.filter((o) => o.uid === m.id && o.level === 3).length })).sort((a, b) => a.n - b.n);
  const short = (s: string) => { const p = plain(s).replace(/\s+/g, " "); return p.length > 30 ? p.slice(0, 30) + "…" : p; };
  return h("div", { class: "view", id: "ltoday" }, h("h1", null, "今日やること"), briefAlerts(), briefToday(goTab("instr")), fixInbox(), staffReports(),
    // 読まれていない指示があるときだけ出す（ないときは空のカードを出さない）
    !unread.length ? null : h("section", { class: "card", id: "ltodo" }, h("h2", null, "まだ読まれていない指示"),
      h("ol", { class: "plain todo" },
        unread.map((x) => h("li", null, h("button", { class: "row-btn", onclick: goTab("instr") }, h("span", { class: "t" }, `「${short(x.i.easy || x.i.ja)}」`), h("span", { class: "s" }, `まだ読んでいない人が ${x.n}人。直接、声をかけてください。`), h("span", { class: "go", "aria-hidden": "true" }, "›")))))
    ),
    h("section", { class: "card" }, h("h2", null, "スタッフの理解度（指示書は直近7日）"), tip(`${NOT_EVAL}コンディション、相談、面談は、担当者だけが見ます。`),
      ojt.length ? h("ol", { class: "plain" }, ojt.map((x) => h("li", null, h("button", { class: "link", onclick: goTab("learn") }, who(x.m)), " ", staffLine(x.m.id)))) : h("p", { class: "empty" }, "まだ外国人スタッフがいません。")));
}
