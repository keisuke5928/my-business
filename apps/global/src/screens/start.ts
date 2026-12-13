// はじめの画面：コードを入れてチームに入る → はじめる前の同意。外国人スタッフは、ここで言葉を選ぶ。
import { updateDoc } from "firebase/firestore";
import { auth, call } from "../fb";
import { SERVER } from "../plan";
import { joinFree } from "../freeteam";
import { S, ref, rerender } from "../state";
import { h, toast } from "../ui";
import { J, busy } from "../common";
import { bi, btnBi, curLang, langBar, rubyOn, setLang, t, textBi, tl } from "../i18n";

// 言葉の帯。チームに入っていれば、本人の設定にも残す
export function staffLangBar(): HTMLElement {
  const save = (d: Record<string, string | boolean>) => { if (S.team && S.me) void updateDoc(ref(`members/${S.uid}`), d).catch(() => {}); };
  return langBar((code) => { setLang(code); save({ lang: code }); rerender(); }, (on) => { setLang(curLang(), on); save({ ruby: on }); rerender(); });
}

// コードはチームごと、役割ごと（外国人スタッフ、日本人スタッフ、現場リーダー、担当者）。担当者がチームの画面で見られる。
export function joinScreen(onJoined: () => void): HTMLElement {
  const code = h("input", { id: "code", inputmode: "latin", autocapitalize: "characters", autocomplete: "off", placeholder: "ABCD-1234", maxlength: "12" });
  const go = btnBi(t("join"), { class: "btn wide", id: "join", onclick: async () => {
    const c = code.value.trim().toUpperCase(); if (c.length < 6) { code.focus(); return; }
    busy(go as HTMLButtonElement, true);
    try {
      if (SERVER) { await call("glbJoin", { code: c }); await auth.currentUser?.getIdToken(true); }
      else await joinFree(S.uid, c);
      onJoined();
    }
    catch (e) {
      // お試し中で外国人スタッフが3人いるとき（26章）。サーバーの形では glbJoin が failed-precondition で返す
      const full = String((e as Error)?.message || "").includes("trial-full") || (e as { code?: string })?.code === "functions/failed-precondition";
      toast(full ? textBi(t("trialFull")) : "コードが合いません。もう一度、確かめてください。"); busy(go as HTMLButtonElement, false);
    }
  } });
  return h("div", { class: "view narrow" }, staffLangBar(),
    h("section", { class: "hero" }, h("h1", null, "IPPO", h("small", null, "旅館・ホテルのスタッフ教育")), bi(t("welcome"), "lead")),
    h("label", { class: "field" }, bi(t("joinTitle")), code), go,
    h("ol", { class: "plain small" }, h("li", null, "コードは、職場の担当者からもらってください。"), h("li", null, "外国人スタッフ、日本人スタッフ、現場リーダー、担当者で、コードがちがいます。")));
}

export function consentScreen(): HTMLElement {
  const role = S.role!;
  const nick = h("input", { id: "nick", maxlength: "20", autocomplete: "off" });
  const ok = h("input", { type: "checkbox", id: "agree" });
  const go = async () => {
    if (!ok.checked) { toast(role === "mm" ? textBi(t("agree")) : "「読みました」に印をつけてください"); return; }
    busy(start as HTMLButtonElement, true);
    const d: Record<string, string | number | boolean> = { nick: nick.value.trim().slice(0, 20), consentAt: Date.now() };
    if (role === "mm") { d.lang = curLang(); d.ruby = rubyOn(); }
    try { await updateDoc(ref(`members/${S.uid}`), d); }
    catch (e) { toast("保存できませんでした"); busy(start as HTMLButtonElement, false); }
  };
  const start = role === "mm" ? btnBi(t("start"), { class: "btn wide", id: "start", onclick: go }) : h("button", { class: "btn wide", id: "start", onclick: go }, "はじめる");
  if (role === "mm") return h("div", { class: "view narrow" }, staffLangBar(),
    h("h2", null, bi(t("consentTitle"))),
    h("ol", { class: "consent" }, tl("consent").map((c) => h("li", null, bi(c)))),
    h("label", { class: "check" }, ok, bi(t("agree"))),
    h("label", { class: "field" }, bi(t("nick")), nick), start);
  return h("div", { class: "view narrow" },
    h("h2", null, J.consentTitle),
    h("ol", { class: "consent" }, J.consent.map((c) => h("li", null, c))),
    h("label", { class: "check" }, ok, h("span", null, "読みました")),
    h("label", { class: "field" }, h("span", null, "呼んでほしい名前（入れなくてもよい）"), nick), start);
}
