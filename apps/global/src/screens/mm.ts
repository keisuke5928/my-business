// 外国人スタッフの画面：決まり、会話、今日。本人が選んだ言葉で出す（やさしい日本語を選んだ人には日本語だけ）。
import { addDoc, setDoc } from "firebase/firestore";
import { call } from "../fb";
import { fill, x2ja } from "../ai";
import { SERVER } from "../plan";
import { S, col, mine, ref, rerender, type Phrase, type Rule } from "../state";
import { h, sheet, toast } from "../ui";
import { busy, flagUnclear, notChecked, showSheet, speakJa, toastBi } from "../common";
import { bi, btnBi, curLang, t, textBi, tl, trOf } from "../i18n";
import { staffLangBar } from "./start";
import { mmInstrBanner, mmInstrs } from "./instr";
import { mmCondCard, mmStageCard } from "./cond";
import { taxCard, visaAlert, windowCards } from "./life";
import { CATS, crisisKind, type CrisisKind } from "../lib/crisis";
import consultCfg from "../../config/consult.json";
import { mmReports } from "./report";
import { fixButton } from "./fixes";
import { ruleChanged } from "../lib/fixes";

const open = new Set<string>();
// 本人の言葉の訳がない決まりと言い方があれば、サーバーに足してもらう（言葉ごとに1回）
const filling = new Set<string>();
function ensureFilled(): void {
  const lang = curLang(); if (lang === "ja" || filling.has(lang)) return;
  const missing = S.rules.some((r) => !r.tr[lang]) || S.phrases.some((p) => !p.tr[lang] && p.srcLang !== lang);
  if (!missing) return;
  filling.add(lang); void fill(lang).catch(() => filling.delete(lang));
}
const isJa = () => curLang() === "ja";
const l1 = (text: string) => h("p", { class: "l1 big", lang: curLang() }, text);
const checkedHere = (c: Record<string, boolean>) => isJa() || !!c[curLang()];

// ---------- 決まり ----------
export function mmRules(): HTMLElement {
  ensureFilled();
  const my = mine(), list = [...S.rules].reverse();
  // 直された決まり（chAt が「わかった」より後）は、もう一度読んでもらう
  const ok = (r: Rule) => !!my[r.id] && !ruleChanged(r.chAt, my[r.id]);
  const fresh = list.filter((r) => !ok(r)).length;
  return h("div", { class: "view" }, staffLangBar(), mmInstrBanner(() => { S.tab = "today"; rerender(); }),
    h("section", { class: "hero" }, bi(t("welcome"), "lead"), fresh ? h("p", { class: "count" }, `${textBi(t("newMark"))} ${fresh}`) : null),
    list.length ? h("ul", { class: "cards" }, list.map((r) => ruleItem(r, ok(r), ruleChanged(r.chAt, my[r.id])))) : h("p", { class: "empty" }, bi(t("noRules"))));
}
function ruleItem(r: Rule, done: boolean, changed = false): HTMLElement {
  const qs = S.questions.filter((q) => q.ruleId === r.id), text = trOf(r), why = trOf(r, "why");
  return h("li", { class: `card rule ${done ? "done" : "fresh"}`, "data-rule": r.id },
    !done ? h("span", { class: "tag new" }, textBi(t(changed ? "changed" : "newMark"))) : null,
    isJa() ? h("p", { class: "jbig" }, r.ja) : [text ? l1(text) : h("p", { class: "sub" }, textBi(t(SERVER ? "translating" : "wayJa"))), h("p", { class: text ? "ja sub" : "jbig" }, r.ja)],
    !checkedHere(r.checked) ? notChecked() : null,
    open.has(r.id) && r.why ? h("div", { class: "why" }, !isJa() && why ? h("p", { class: "l1", lang: curLang() }, why) : null, h("p", { class: "ja sub" }, r.why)) : null,
    qs.length ? h("ul", { class: "qa" }, qs.map((q) => { const a = q.answerTr?.[curLang()]?.text || (isJa() ? q.answerJa : "") || "";
      return h("li", null, h("p", { lang: q.lang }, "Q. ", q.text), q.answerJa ? [h("p", { class: "ans", lang: curLang() }, "A. ", a || q.answerJa), a && !isJa() ? h("p", { class: "sub" }, q.answerJa) : null] : h("p", { class: "sub" }, textBi(t("waiting")))); })) : null,
    h("div", { class: "row wrap" },
      done ? h("span", { class: "tag ok" }, textBi(t("understoodDone")))
        : btnBi(t("understood"), { class: "btn", "data-ok": r.id, onclick: () => setDoc(ref(`understood/${S.uid}`), { [r.id]: Date.now() }, { merge: true }) }),
      r.why ? btnBi(t("why"), { class: "btn ghost", onclick: () => { open.has(r.id) ? open.delete(r.id) : open.add(r.id); rerender(); } }) : null,
      btnBi(t("ask"), { class: "btn ghost", "data-ask": r.id, onclick: () => askSheet(r) }),
      btnBi(t("show"), { class: "btn ghost", onclick: () => showSheet(r.ja, "ja", text, curLang()) })),
    h("div", { class: "row wrap" }, fixButton(`rule:${r.id}`, null),
      h("button", { class: "link small", onclick: () => flagUnclear("rule", r.id) }, textBi(t("unclear")))));
}
function askSheet(r: Rule): void {
  sheet((close) => {
    const ta = h("textarea", { id: "qtext", rows: "4", lang: curLang(), placeholder: textBi(t("askPlaceholder")) });
    const send = btnBi(t("send"), { class: "btn wide", id: "qsend", onclick: async () => {
      const text = ta.value.trim(); if (!text) return; busy(send as HTMLButtonElement, true);
      let ja = isJa() ? text : "";
      if (!ja && SERVER) { toastBi(t("translating")); try { ja = (await x2ja(text)).ja; } catch (e) { toastBi(t("aiFail")); } }
      try { await addDoc(col("questions"), { ruleId: r.id, text, lang: curLang(), ja, by: S.uid, at: Date.now() }); toastBi(t("sent")); close(); }
      catch (e) { toast("送れませんでした"); busy(send as HTMLButtonElement, false); }
    } });
    return h("div", null, isJa() ? h("p", { class: "jbig" }, r.ja) : [h("p", { lang: curLang() }, trOf(r)), h("p", { class: "sub" }, r.ja)], ta, send);
  });
}

// ---------- 会話 ----------
export function mmTalk(): HTMLElement {
  ensureFilled();
  const mineP = S.phrases.filter((p) => p.from === "mm"), theirs = S.phrases.filter((p) => p.from === "ja");
  const ta = h("textarea", { id: "ptext", rows: "2", lang: curLang(), placeholder: textBi(t("phrasePlaceholder")) });
  const add = btnBi(t("send"), { class: "btn", id: "padd", onclick: async () => {
    const text = ta.value.trim(); if (!text) return; busy(add as HTMLButtonElement, true); toastBi(t("translating"));
    try {
      const ja = isJa() ? text : (await x2ja(text)).ja;
      await addDoc(col("phrases"), { from: "mm", src: text, srcLang: curLang(), ja, tr: isJa() ? {} : { [curLang()]: { text, back: "" } }, checked: {}, by: S.uid, at: Date.now() }); ta.value = "";
    } catch (e) { toastBi(t("aiFail")); }
    busy(add as HTMLButtonElement, false);
  } });
  const mineText = (p: Phrase) => (p.srcLang === curLang() ? p.src || "" : trOf(p));
  const item = (p: Phrase, bigJa: boolean) => { const own = mineText(p);
    return h("li", { class: "card phrase", onclick: () => (bigJa ? showSheet(p.ja, "ja", own, curLang()) : speakJa(p.ja)) },
      !isJa() && own ? h("p", { lang: curLang() }, own) : null, h("p", { class: "jbig" }, p.ja),
      h("div", { class: "row" }, h("button", { class: "icon", "aria-label": "音", onclick: (e: Event) => { e.stopPropagation(); speakJa(p.ja); } }, "🔊"), !checkedHere(p.checked) && p.srcLang !== curLang() ? notChecked() : null,
        h("button", { class: "link small", onclick: (e: Event) => { e.stopPropagation(); void flagUnclear("phrase", p.id); } }, textBi(t("unclear"))))); };
  return h("div", { class: "view" }, staffLangBar(),
    h("h2", null, bi(t("myAsk"))), h("p", { class: "sub" }, textBi(t("tapShow"))),
    h("ul", { class: "cards" }, mineP.map((p) => item(p, true))),
    SERVER || isJa() ? h("div", { class: "card add" }, bi(t("addPhrase")), ta, add) : null,
    h("h2", null, bi(t("theyAsk"))), h("ul", { class: "cards" }, theirs.map((p) => item(p, false))));
}

// ---------- 今日（指示、今月の調子、時期と面談、今日の気分（任意）、相談） ----------
// ---------- 相談の種類と、危ない言葉のときの窓口（P1-10） ----------
let draft = "", ccat = "", crisis: CrisisKind | null = null;
function crisisCard(k: CrisisKind, close: () => void): HTMLElement {
  return h("section", { class: "card hot", id: "crisis", "data-kind": k }, h("h2", null, bi(t("crisisTitle"))),
    h("p", { class: "warnbox" }, bi(t("crisisNote"))), k === "self" ? h("p", null, bi(t("crisisSelf"))) : null,
    ...windowCards((consultCfg.crisis as Record<string, string[]>)[k] || ["emergency"]),
    btnBi(t("crisisClose"), { class: "btn ghost", id: "crisisclose", onclick: close }));
}

export function mmToday(): HTMLElement {
  const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const doneToday = S.streak?.last === day;
  const mood = h("section", { class: "card" }, h("h2", null, bi(t("mood"))),
    doneToday ? h("p", { class: "ok" }, bi(t("moodDone"))) :
      h("div", { class: "moods" }, tl("moods").map((m, i) => h("button", { class: `mood m${i + 1}`, "data-mood": String(3 - i), onclick: async () => {
        try { await call("glbCheckin", { team: S.team, level: 3 - i }); toastBi(t("moodThanks")); } catch (e) { toast("送れませんでした"); }
      } }, h("span", { class: "face" }, ["😊", "😐", "😞"][i]), bi(m)))),
    h("p", { class: "sub" }, textBi(t("moodPrivacy"))));
  const ta = h("textarea", { id: "ctext", rows: "5", lang: curLang(), placeholder: textBi(t("askPlaceholder")) }) as HTMLTextAreaElement;
  ta.value = draft;
  const anon = h("input", { type: "checkbox", id: "anon" }) as HTMLInputElement;
  // 危ない言葉（暴力、閉じ込め、パスポート、死にたい気持ち）は、送る前でも窓口を出す。AIは使わない
  const box = h("div", { id: "crisisbox" });
  const paint = () => box.replaceChildren(...(crisis ? [crisisCard(crisis, () => { crisis = null; paint(); })] : []));
  paint();
  ta.oninput = () => { draft = ta.value; const k = crisisKind(draft); if (k && k !== crisis) { crisis = k; paint(); } };
  const send = btnBi(t("send"), { class: "btn wide", id: "csend", onclick: async () => {
    const text = ta.value.trim(); if (!text) return; busy(send as HTMLButtonElement, true); toastBi(t("translating"));
    const k = crisisKind(text);
    try { const r = await call<unknown, { crisis?: string }>("glbConsult", { team: S.team, text, lang: curLang(), anon: anon.checked, cat: ccat }); draft = ""; ccat = ""; crisis = k || (r?.crisis as CrisisKind) || crisis; toastBi(t("sent")); rerender(); }
    catch (e) { if (k) { crisis = k; paint(); } toast("送れませんでした"); }
    busy(send as HTMLButtonElement, false);
  } });
  const cats = h("div", { class: "cats", id: "ccats" }, tl("ccats").map((x, i) => btnBi(x, { class: `btn ghost small${ccat === CATS[i] ? " on" : ""}`, "data-ccat": CATS[i], "aria-pressed": ccat === CATS[i] ? "true" : "false", onclick: () => { ccat = ccat === CATS[i] ? "" : CATS[i]; draft = ta.value; rerender(); } })));
  const ids = ccat ? (consultCfg.cats as Record<string, string[]>)[ccat] || [] : [];
  const catWins = ccat && (ids.length || S.support?.name) ? h("div", { id: "catwins" }, h("p", { class: "sub" }, textBi(t("catWins"))), ...windowCards(ids)) : null;
  // 無料の形：気分と相談の送信はサーバーが要るので出さない。相談の種類ごとの窓口と、危ない言葉の窓口は出す（AIは使わない）
  return h("div", { class: "view" }, staffLangBar(), mmInstrs(), visaAlert(), mmReports(), SERVER ? mmCondCard() : null, mmStageCard(), taxCard(), SERVER ? mood : null,
    h("section", { class: "card", id: "consult" }, h("h2", null, bi(t("consultTitle"))), SERVER ? bi(t("consultNote"), "sub") : null,
      h("p", { class: "small" }, bi(t("catTitle"))), cats, catWins, ...(SERVER ? [ta, box, h("label", { class: "check" }, anon, bi(t("anon"))), send] : [])),
    h("p", { class: "urgent" }, bi(t("urgent"))));
}
