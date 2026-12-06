// 外国人スタッフ（ミャンマー語）の画面：決まり、会話、今日。
import { addDoc, setDoc } from "firebase/firestore";
import { call } from "../fb";
import { ai } from "../ai";
import { S, col, mine, ref, rerender, type Rule } from "../state";
import { h, sheet, toast } from "../ui";
import { M, bi, btnBi, busy, flagUnclear, notChecked, showSheet, speakJa, toastBi } from "../common";

const open = new Set<string>();
// ---------- 決まり ----------
export function mmRules(): HTMLElement {
  const my = mine(), list = [...S.rules].reverse();
  const fresh = list.filter((r) => !my[r.id]).length;
  return h("div", { class: "view" },
    h("section", { class: "hero" }, bi(M.welcome, "lead"), fresh ? h("p", { class: "count" }, h("span", { class: "my", lang: "my" }, `${M.newMark.my} ${fresh}`), h("span", { class: "ja" }, ` ${M.newMark.ja} ${fresh}`)) : null),
    list.length ? h("ul", { class: "cards" }, list.map((r) => ruleItem(r, !!my[r.id]))) : h("p", { class: "empty" }, bi(M.noRules)));
}
function ruleItem(r: Rule, done: boolean): HTMLElement {
  const qs = S.questions.filter((q) => q.ruleId === r.id);
  return h("li", { class: `card rule ${done ? "done" : "fresh"}`, "data-rule": r.id },
    !done ? h("span", { class: "tag new" }, h("span", { lang: "my", class: "my" }, M.newMark.my), " ", M.newMark.ja) : null,
    h("p", { class: "my big", lang: "my" }, r.my || "…"), h("p", { class: "ja sub" }, r.ja),
    !r.checked ? notChecked() : null,
    open.has(r.id) && r.whyMy ? h("div", { class: "why" }, h("p", { class: "my", lang: "my" }, r.whyMy), h("p", { class: "ja sub" }, r.why)) : null,
    qs.length ? h("ul", { class: "qa" }, qs.map((q) => h("li", null, h("p", { class: "my", lang: "my" }, "Q. ", q.my),
      q.answerMy ? h("p", { class: "my ans", lang: "my" }, "A. ", q.answerMy) : h("p", { class: "sub" }, h("span", { lang: "my", class: "my" }, M.waiting.my), " ", M.waiting.ja)))) : null,
    h("div", { class: "row wrap" },
      done ? h("span", { class: "tag ok" }, h("span", { lang: "my", class: "my" }, M.understoodDone.my), " ", M.understoodDone.ja)
        : btnBi(M.understood, { class: "btn", "data-ok": r.id, onclick: () => setDoc(ref(`understood/${S.uid}`), { [r.id]: Date.now() }, { merge: true }) }),
      r.whyMy ? btnBi(M.why, { class: "btn ghost", onclick: () => { open.has(r.id) ? open.delete(r.id) : open.add(r.id); rerender(); } }) : null,
      btnBi(M.ask, { class: "btn ghost", "data-ask": r.id, onclick: () => askSheet(r) }),
      btnBi(M.show, { class: "btn ghost", onclick: () => showSheet(r.ja, "ja", r.my) })),
    h("button", { class: "link small", onclick: () => flagUnclear("rule", r.id) }, h("span", { lang: "my", class: "my" }, M.unclear.my), " ", M.unclear.ja));
}
function askSheet(r: Rule): void {
  sheet((close) => {
    const t = h("textarea", { id: "qtext", rows: "4", lang: "my", placeholder: `${M.askPlaceholder.my}（${M.askPlaceholder.ja}）` });
    const send = btnBi(M.send, { class: "btn wide", id: "qsend", onclick: async () => {
      const my = t.value.trim(); if (!my) return; busy(send as HTMLButtonElement, true); toastBi(M.translating);
      let ja = ""; try { ja = (await ai("my2ja", my)).ja; } catch (e) { toastBi(M.aiFail); }
      try { await addDoc(col("questions"), { ruleId: r.id, my, ja, by: S.uid, at: Date.now() }); toastBi(M.sent); close(); }
      catch (e) { toast("送れませんでした"); busy(send as HTMLButtonElement, false); }
    } });
    return h("div", null, h("p", { class: "my", lang: "my" }, r.my), h("p", { class: "sub" }, r.ja), t, send);
  });
}

// ---------- 会話 ----------
export function mmTalk(): HTMLElement {
  const mineP = S.phrases.filter((p) => p.from === "mm"), theirs = S.phrases.filter((p) => p.from === "ja");
  const t = h("textarea", { id: "ptext", rows: "2", lang: "my", placeholder: `${M.phrasePlaceholder.my}` });
  const add = btnBi(M.send, { class: "btn", id: "padd", onclick: async () => {
    const my = t.value.trim(); if (!my) return; busy(add as HTMLButtonElement, true); toastBi(M.translating);
    try { const r = await ai("my2ja", my); await addDoc(col("phrases"), { from: "mm", my, ja: r.ja, back: "", checked: false, by: S.uid, at: Date.now() }); t.value = ""; }
    catch (e) { toastBi(M.aiFail); }
    busy(add as HTMLButtonElement, false);
  } });
  const item = (p: (typeof S.phrases)[number], bigJa: boolean) => h("li", { class: "card phrase", onclick: () => bigJa ? showSheet(p.ja, "ja", p.my) : speakJa(p.ja) },
    h("p", { class: "my", lang: "my" }, p.my), h("p", { class: "ja jbig" }, p.ja),
    h("div", { class: "row" }, h("button", { class: "icon", "aria-label": "音", onclick: (e: Event) => { e.stopPropagation(); speakJa(p.ja); } }, "🔊"), !p.checked ? notChecked() : null,
      h("button", { class: "link small", onclick: (e: Event) => { e.stopPropagation(); void flagUnclear("phrase", p.id); } }, h("span", { lang: "my", class: "my" }, M.unclear.my))));
  return h("div", { class: "view" },
    h("h2", null, bi(M.myAsk)), h("p", { class: "sub" }, h("span", { lang: "my", class: "my" }, M.show.my), " ", "タップすると、日本語を大きく見せます。"),
    h("ul", { class: "cards" }, mineP.map((p) => item(p, true))),
    h("div", { class: "card add" }, bi(M.addPhrase), t, add),
    h("h2", null, bi(M.theyAsk)), h("ul", { class: "cards" }, theirs.map((p) => item(p, false))));
}

// ---------- 今日 ----------
export function mmToday(): HTMLElement {
  const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const doneToday = S.streak?.last === day;
  const mood = h("section", { class: "card" }, h("h2", null, bi(M.mood)),
    doneToday ? h("p", { class: "ok" }, bi(M.moodDone)) :
      h("div", { class: "moods" }, M.moods.map((m, i) => h("button", { class: `mood m${i + 1}`, "data-mood": String(3 - i), onclick: async () => {
        try { await call("glbCheckin", { team: S.team, level: 3 - i }); toastBi(M.moodThanks); } catch (e) { toast("送れませんでした"); }
      } }, h("span", { class: "face" }, ["😊", "😐", "😞"][i]), h("span", { class: "my", lang: "my" }, m.my), h("span", { class: "ja" }, m.ja)))),
    h("p", { class: "sub" }, h("span", { lang: "my", class: "my" }, M.moodPrivacy.my), " ", M.moodPrivacy.ja));
  const t = h("textarea", { id: "ctext", rows: "5", lang: "my", placeholder: M.askPlaceholder.my });
  const anon = h("input", { type: "checkbox", id: "anon" });
  const send = btnBi(M.send, { class: "btn wide", id: "csend", onclick: async () => {
    const my = t.value.trim(); if (!my) return; busy(send as HTMLButtonElement, true); toastBi(M.translating);
    try { await call("glbConsult", { team: S.team, text: my, anon: anon.checked }); t.value = ""; toastBi(M.sent); }
    catch (e) { toast("送れませんでした"); }
    busy(send as HTMLButtonElement, false);
  } });
  return h("div", { class: "view" }, mood,
    h("section", { class: "card" }, h("h2", null, bi(M.consultTitle)), bi(M.consultNote, "sub"), t, h("label", { class: "check" }, anon, bi(M.anon)), send),
    h("p", { class: "urgent" }, bi(M.urgent)));
}
