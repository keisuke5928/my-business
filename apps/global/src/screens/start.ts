// はじめの画面：コードを入れてチームに入る → はじめる前の同意。
import { updateDoc } from "firebase/firestore";
import { auth, call } from "../fb";
import { S, ref } from "../state";
import { h, toast } from "../ui";
import { J, M, bi, btnBi, busy } from "../common";

// コードはチームごと、役割ごと（外国人スタッフ用、日本人スタッフ用、担当者用）。担当者がチームの画面で見られる。
export function joinScreen(onJoined: () => void): HTMLElement {
  const code = h("input", { id: "code", inputmode: "latin", autocapitalize: "characters", autocomplete: "off", placeholder: "ABCD-1234", maxlength: "12" });
  const go = h("button", { class: "btn wide", id: "join", onclick: async () => {
    const c = code.value.trim().toUpperCase(); if (c.length < 6) { code.focus(); return; }
    busy(go, true);
    try { await call("glbJoin", { code: c }); await auth.currentUser?.getIdToken(true); onJoined(); }
    catch (e) { toast("コードが合いません。もう一度、確かめてください。"); busy(go, false); }
  } }, h("span", { class: "my", lang: "my" }, M.join.my), h("span", { class: "ja" }, M.join.ja)) as HTMLButtonElement;
  return h("div", { class: "view narrow" },
    h("section", { class: "hero" }, h("h1", null, "宿のはじめて帳", h("small", null, "外国人スタッフ版")), bi(M.welcome, "lead")),
    h("label", { class: "field" }, bi(M.joinTitle), code), go,
    h("ol", { class: "plain small" }, h("li", null, "コードは、職場の担当者からもらってください。"), h("li", null, "外国人スタッフ、日本人スタッフ、担当者で、コードがちがいます。")));
}

export function consentScreen(): HTMLElement {
  const role = S.role!;
  const nick = h("input", { id: "nick", maxlength: "20", autocomplete: "off" });
  const ok = h("input", { type: "checkbox", id: "agree" });
  const start = h("button", { class: "btn wide", id: "start", onclick: async () => {
    if (!ok.checked) { toast(role === "mm" ? `${M.agree.my}（${M.agree.ja}）` : "「読みました」に印をつけてください"); return; }
    busy(start, true);
    try { await updateDoc(ref(`members/${S.uid}`), { nick: nick.value.trim().slice(0, 20), consentAt: Date.now() }); }
    catch (e) { toast("保存できませんでした"); busy(start, false); }
  } }, role === "mm" ? [h("span", { class: "my", lang: "my" }, M.start.my), h("span", { class: "ja" }, M.start.ja)] : "はじめる") as HTMLButtonElement;
  if (role === "mm") return h("div", { class: "view narrow" },
    h("h2", null, bi(M.consentTitle)),
    h("ol", { class: "consent" }, M.consent.map((c) => h("li", null, bi(c)))),
    h("label", { class: "check" }, ok, bi(M.agree)),
    h("label", { class: "field" }, bi(M.nick), nick), start);
  return h("div", { class: "view narrow" },
    h("h2", null, J.consentTitle),
    h("ol", { class: "consent" }, J.consent.map((c) => h("li", null, c))),
    h("label", { class: "check" }, ok, h("span", null, "読みました")),
    h("label", { class: "field" }, h("span", null, "呼んでほしい名前（入れなくてもよい）"), nick), start);
}
export { btnBi };
