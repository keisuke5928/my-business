// 運営者の入口（/global/#op）。メールのリンクでログインし、運営者の印は whoami（旅館向けアプリの関数。運営者のメールアドレスなら印をつける）がつける。
// 運営者は、チームを作って、担当者・日本人スタッフ・外国人スタッフのコードを受け取る。見本版では出さない。
import { isSignInWithEmailLink, sendSignInLinkToEmail, signInWithEmailLink, signOut } from "firebase/auth";
import { auth, call } from "../fb";
import { S } from "../state";
import { h, toast } from "../ui";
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
  try { await signInWithEmailLink(auth, mail, location.href); await call("whoami", {}); await auth.currentUser?.getIdToken(true); }
  catch (e) { toast("ログインのリンクが古いか、使えませんでした"); }
  back();
}

function loginForm(): HTMLElement {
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

export function operatorView(): HTMLElement {
  const u = auth.currentUser, named = !!u && !u.isAnonymous;
  const out = h("button", { class: "btn ghost", id: "oplogout", onclick: async () => { await signOut(auth); back(); } }, "ログアウト");
  const toStaff = h("button", { class: "btn ghost", id: "opleave", onclick: () => { history.replaceState(null, "", location.origin + location.pathname); dispatchEvent(new HashChangeEvent("hashchange")); } }, "スタッフの画面へ");
  return h("div", { class: "view narrow", id: "opview" },
    h("section", { class: "hero" }, h("h1", null, "IPPO", h("small", null, "旅館・ホテルのスタッフ教育・運営者")),
      h("p", { class: "lead" }, "運営者だけが使います。")),
    !named ? loginForm() : S.operator ? createForm() : h("section", { class: "card" }, h("h2", { id: "opdenied" }, "運営者だけが使えます"), h("p", null, "このメールアドレスは、運営者として登録されていません。")),
    named ? out : null, toStaff);
}
