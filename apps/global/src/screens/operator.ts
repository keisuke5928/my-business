// 運営者の入口（/global/#op）。見本版では出さない。
// サーバーの形：メールのリンクでログインし、運営者の印は whoami（旅館向けアプリの関数）がつける。チームもここで作る。
// 無料の形（関数なし）：Google でログインし、運営者の印は glbOps/{uid}（運営者のパソコンの scripts/op-add.mjs だけが書く）。
// 運営者が見るのは、施設ごとの名前なしのまとめ（glbStats）だけ。チームの中身（名前、指示書、結果）は読めない（25章）。
import { GoogleAuthProvider, isSignInWithEmailLink, sendSignInLinkToEmail, signInWithEmailLink, signInWithPopup, signOut } from "firebase/auth";
import { collection, getDocs } from "firebase/firestore";
import { auth, call, db } from "../fb";
import { opOrder, type OpStats } from "../lib/opstats";
import { DAY } from "../lib/trial";
import { fmtDate } from "../ui";
import { h, tip, toast } from "../ui";
import { S, rerender } from "../state";
import { busy } from "../common";
import { SERVER } from "../plan";

const MAIL = "glb-op-mail";
export const wantsOperator = (): boolean => !__DEMO__ && location.hash === "#op";
const back = () => { history.replaceState(null, "", location.origin + location.pathname + "#op"); };

// メールのリンクで開いたとき。ログインして、運営者の印を確かめる。リンクで開いたときだけ true
export const isEmailLink = (): boolean => !__DEMO__ && isSignInWithEmailLink(auth, location.href);
export async function finishEmailLink(): Promise<void> {
  let mail = ""; try { mail = localStorage.getItem(MAIL) || ""; } catch (e) { /* なし */ }
  if (!mail) mail = (prompt("運営者のメールアドレスを、もう一度入れてください") || "").trim();
  try { await signInWithEmailLink(auth, mail, location.href); if (SERVER) { await call("whoami", {}); await auth.currentUser?.getIdToken(true); } }
  catch (e) { toast("ログインのリンクが古いか、使えませんでした"); }
  back();
}

// 無料の形：Google でログイン（メールの送信の上限を気にしなくてよいため）
function googleForm(): HTMLElement {
  const go = h("button", { class: "btn wide", id: "opgoogle", onclick: async () => {
    busy(go as HTMLButtonElement, true);
    try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (e) { toast("ログインできませんでした"); }
    busy(go as HTMLButtonElement, false);
  } }, "Google でログイン");
  return h("section", { class: "card stack" }, h("p", null, "運営者の Google アカウントでログインします。"), go,
    h("p", { class: "sub" }, "この端末でスタッフとして入っているときは、別のブラウザ（またはシークレットウィンドウ）で開いてください。同じブラウザでログインすると、スタッフのほうは入り直しになります。"));
}

function loginForm(): HTMLElement {
  if (!SERVER) return googleForm();
  const mail = h("input", { type: "email", id: "opmail", autocomplete: "email", placeholder: "運営者のメールアドレス" }) as HTMLInputElement;
  const msg = h("p", { class: "note", id: "opmsg", hidden: true }, "メールを送りました。届いたリンクを、この端末のブラウザで開いてください。");
  const go = h("button", { class: "btn wide", id: "opsend", onclick: async () => {
    const m = mail.value.trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) { mail.focus(); return; }
    busy(go as HTMLButtonElement, true);
    try { await sendSignInLinkToEmail(auth, m, { url: location.origin + location.pathname + "#op", handleCodeInApp: true }); try { localStorage.setItem(MAIL, m); } catch (e) { /* なし */ } msg.hidden = false; }
    catch (e) { toast("送れませんでした"); }
    busy(go as HTMLButtonElement, false);
  } }, "ログインのリンクを送る");
  return h("section", { class: "card stack" }, h("p", null, "運営者のメールアドレスに、ログインのリンクを送ります。"), mail, go, msg);
}

function createForm(): HTMLElement {
  // 無料の形：チームはサーバーの関数でなく、運営者のパソコンの小さなプログラムで作る
  if (!SERVER) return h("section", { class: "card stack" }, h("h2", null, "チームを作る"),
    h("p", null, "今の形（無料）では、ここでは作れません。運営者のパソコンで、次のプログラムを動かします。"),
    h("p", null, h("code", null, "firebase/functions-global/scripts/team-create.mjs")), h("p", { class: "sub" }, "使い方は、ファイルのはじめに書いてあります。"));
  const name = h("input", { id: "tname", maxlength: "40", placeholder: "チームの名前（例：〇〇旅館 客室係）" }) as HTMLInputElement;
  const out = h("div", { id: "tcodes" });
  const go = h("button", { class: "btn wide", id: "tmake", onclick: async () => {
    if (name.value.trim().length < 2) { name.focus(); return; }
    busy(go as HTMLButtonElement, true);
    try {
      const r = await call<unknown, { team: string; codes: Record<string, string> }>("glbTeamCreate", { name: name.value.trim() });
      out.textContent = "";
      out.append(h("h3", null, `「${name.value.trim()}」を作りました`),
        h("ol", { class: "plain" }, h("li", null, "担当者：", h("code", null, r.codes.admin)), h("li", null, "現場リーダー：", h("code", null, r.codes.leader)), h("li", null, "日本人スタッフ：", h("code", null, r.codes.ja)), h("li", null, "外国人スタッフ：", h("code", null, r.codes.mm))),
        h("p", { class: "note" }, "担当者のコードを、宿の担当者に渡してください。ほかのコードは、担当者の画面でも見られます。作り直すこともできます。"));
      name.value = "";
    } catch (e) { toast("作れませんでした"); }
    busy(go as HTMLButtonElement, false);
  } }, "チームを作る");
  return h("section", { class: "card stack" }, h("h2", null, "チームを作る"), h("p", null, "宿の部署ごとに、1つ作ります。"), name, go, out);
}

// ---------- 施設ごとのまとめ（名前なし） ----------
const ops: { rows: (OpStats & { id: string })[] | null; loading: boolean; err: boolean; at: number } = { rows: null, loading: false, err: false, at: 0 };
async function loadStats(): Promise<void> {
  if (ops.loading) return; ops.loading = true; ops.err = false;
  try { const s = await getDocs(collection(db, "glbStats")); ops.rows = s.docs.map((d) => ({ ...(d.data() as OpStats), id: d.id })).sort(opOrder); ops.at = Date.now(); }
  catch (e) { ops.err = true; }
  ops.loading = false; rerender();
}
const ago = (ms: number, now: number) => { if (!ms) return "－"; const d = Math.floor((now - ms) / DAY); return d <= 0 ? "今日" : d === 1 ? "昨日" : `${d}日前`; };
function trialText(x: OpStats, now: number): string {
  if (x.monitor) return "モニター（期限なし・無料）";
  if (x.paid) return "続けている（有料）";
  if (!x.trialUntil) return "お試しの期限なし";
  const left = Math.ceil((x.trialUntil - now) / DAY);
  return left > 0 ? `お試し あと${left}日（外国人スタッフ ${x.mm}/3人）` : `お試し終わり（${fmtDate(x.trialUntil)}）`;
}
function statCard(x: OpStats & { id: string }, now: number): HTMLElement {
  const stale = now - x.at > DAY;
  return h("li", { class: x.unsure ? "card opstat hot" : "card opstat", "data-team": x.id },
    h("h3", null, x.name || "（名前なし）"),
    h("p", { class: "sub" }, `外国人スタッフ ${x.mm}人・日本人スタッフ ${x.ja}人・現場リーダー ${x.leader}人・担当者 ${x.admin}人`),
    h("p", { class: "sub" }, trialText(x, now)),
    h("div", { class: "kpis" },
      h("div", { class: "kpi" }, h("b", null, `${x.lessonPct}%`), h("span", null, "教材の「伝わった」")),
      h("div", { class: "kpi" }, h("b", null, x.okTotal ? `${x.okN}/${x.okTotal}` : "－"), h("span", null, "指示書の了解")),
      h("div", { class: x.unsure ? "kpi hot" : "kpi" }, h("b", null, String(x.unsure)), h("span", null, "「分からない」"))),
    h("p", { class: "sub" }, `最後に使った日：${ago(x.lastAt, now)}　数字は ${fmtDate(x.at)} 時点${stale ? "（担当者がしばらく開いていません）" : ""}`));
}
function statsView(): HTMLElement {
  if (!ops.rows && !ops.loading && !ops.err) void loadStats();
  const now = Date.now();
  return h("section", { id: "opstats" },
    h("div", { class: "row wrap" }, h("h2", null, "施設ごとの様子"), h("button", { class: "btn ghost", id: "opreload", onclick: () => void loadStats() }, "読み直す")),
    tip("名前は出しません。人数と割合だけです。指示書の了解と「分からない」は、その日の数です。担当者がアプリを開いたときに新しくなります。この数字は教え方を良くするためのもので、人の評価や契約には使いません。"),
    ops.err ? h("p", { class: "warnbox" }, "読めませんでした。運営者として登録されているか、確かめてください。")
      : !ops.rows ? h("p", { class: "empty" }, "読んでいます…")
      : ops.rows.length ? h("ul", { class: "cards", id: "oplist" }, ops.rows.map((x) => statCard(x, now)))
      : h("p", { class: "empty" }, "まだ施設のまとめがありません。担当者がアプリを開くと出ます。"));
}
function deniedView(): HTMLElement {
  const uid = auth.currentUser?.uid || "";
  return h("section", { class: "card stack" }, h("h2", { id: "opdenied" }, "運営者だけが使えます"),
    SERVER ? h("p", null, "このメールアドレスは、運営者として登録されていません。")
      : [h("p", null, "このアカウントは、まだ運営者として登録されていません。運営者のパソコンで、次の番号を登録してください。"),
        h("p", null, h("code", { id: "opuid" }, uid), " ", h("button", { class: "link small", onclick: () => { void navigator.clipboard?.writeText(uid).then(() => toast("写しました")); } }, "写す")),
        h("button", { class: "btn ghost", id: "opretry", onclick: () => location.reload() }, "登録したので読み直す")]);
}

export function operatorView(): HTMLElement {
  const u = auth.currentUser, named = !!u && !u.isAnonymous;
  const out = h("button", { class: "btn ghost", id: "oplogout", onclick: async () => { await signOut(auth); back(); } }, "ログアウト");
  const toStaff = h("button", { class: "btn ghost", id: "opleave", onclick: () => { history.replaceState(null, "", location.origin + location.pathname); dispatchEvent(new HashChangeEvent("hashchange")); } }, "スタッフの画面へ");
  return h("div", { class: "view narrow", id: "opview" },
    h("section", { class: "hero" }, h("h1", null, "IPPO", h("small", null, "旅館・ホテルのスタッフ教育・運営者")),
      h("p", { class: "lead" }, "運営者だけが使います。")),
    !named ? loginForm() : S.operator ? [statsView(), createForm()] : deniedView(),
    named ? out : null, toStaff);
}
