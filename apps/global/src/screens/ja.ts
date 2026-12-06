// 日本人スタッフと担当者の画面：決まり（足す、質問に答える、すれちがい）、会話（言い方、やさしい日本語）、コツ。
import { addDoc, updateDoc, writeBatch, doc } from "firebase/firestore";
import { db } from "../fb";
import { ai } from "../ai";
import { dangerKind } from "../lib/danger";
import { S, T, col, mmMembers, ref, understoodCount, type Question, type Rule } from "../state";
import { fmtDate, h, sheet, toast } from "../ui";
import { J, busy, showSheet, speakJa } from "../common";
import examples from "../../config/examples.json";
import guide from "../../config/guide.json";

const backBox = (my: string, back: string) => h("div", { class: "trans" },
  h("p", { class: "my", lang: "my" }, my), h("p", { class: "back" }, h("b", null, "戻した日本語："), back || "（なし）"));

// ---------- 決まり ----------
export function jaRules(): HTMLElement {
  const n = mmMembers().length, open = S.questions.filter((q) => !q.answerJa);
  return h("div", { class: "view" },
    h("section", { class: "hero" }, h("h1", null, "決まり"), h("p", { class: "sub" }, `外国人スタッフ ${n}人。決まり ${S.rules.length}つ。答えを待っている質問 ${open.length}つ。`)),
    h("button", { class: "btn wide", id: "addrule", onclick: () => ruleSheet() }, "＋ 決まりを足す"),
    open.length ? h("section", null, h("h2", null, "答えを待っている質問"), h("ul", { class: "cards" }, open.map(questionItem))) : null,
    S.rules.length ? h("ul", { class: "cards" }, [...S.rules].reverse().map((r) => ruleItem(r, n)))
      : h("div", { class: "card empty" }, h("p", null, J.noRules), h("p", { class: "sub" }, J.examplesNote), h("button", { class: "btn ghost", id: "examples", onclick: insertExamples }, "例を入れる")));
}
function ruleItem(r: Rule, n: number): HTMLElement {
  const u = understoodCount(r.id), flags = S.flags.filter((f) => f.target === r.id).length;
  return h("li", { class: "card rule", "data-rule": r.id },
    h("p", { class: "jbig" }, r.ja), r.why ? h("p", { class: "sub" }, "なぜ：", r.why) : null,
    h("details", null, h("summary", null, "ミャンマー語の訳"), backBox(r.my, r.back)),
    h("div", { class: "row wrap" },
      h("span", { class: `tag ${n && u === n ? "ok" : ""}` }, `わかった ${u}/${n}人`),
      !r.checked ? h("span", { class: "tag warn" }, "訳は未確認") : h("span", { class: "tag ok" }, "訳は確認済み"),
      flags ? h("span", { class: "tag warn" }, `わかりにくい ${flags}`) : null),
    h("div", { class: "row wrap" },
      h("button", { class: "btn ghost", onclick: () => showSheet(r.my, "my", r.ja) }, "ミャンマー語を見せる"),
      h("button", { class: "btn ghost", onclick: () => ruleSheet(r) }, "直す"),
      h("button", { class: "btn ghost", "data-trouble": r.id, onclick: () => troubleSheet(r) }, "すれちがいを残す")));
}
function questionItem(q: Question): HTMLElement {
  const r = S.rules.find((x) => x.id === q.ruleId);
  const t = h("textarea", { rows: "2", placeholder: "答え（やさしい日本語で、短く）", "data-answer": q.id });
  const go = h("button", { class: "btn", onclick: async () => {
    const ja = t.value.trim(); if (!ja) return; busy(go, true);
    try { const m = await ai("ja2my", ja); await updateDoc(ref(`questions/${q.id}`), { answerJa: ja, answerMy: m.my, answerBack: m.back, answeredAt: Date.now() }); toast("答えを送りました"); }
    catch (e) { toast("訳せませんでした。もう一度、押してください"); busy(go, false); }
  } }, "訳して答える") as HTMLButtonElement;
  const danger = dangerKind(q.ja || "");
  return h("li", { class: "card q" }, r ? h("p", { class: "sub" }, "決まり：", r.ja) : null,
    h("p", { class: "jbig" }, q.ja || "（訳せませんでした）"), h("p", { class: "my sub", lang: "my" }, q.my),
    danger ? h("p", { class: "warnbox" }, "この質問は、担当者が答えてください。AIは答えを作りません。") : null, t, go);
}
function ruleSheet(edit?: Rule): void {
  sheet((close) => {
    const ja = h("textarea", { id: "rja", rows: "3", placeholder: "例：仕事が終わったら、終わったことを先輩に言う。", value: edit?.ja || "" });
    const why = h("textarea", { id: "rwhy", rows: "2", placeholder: "なぜ（例：次の仕事を頼めるか、先輩が決めるため）", value: edit?.why || "" });
    const out = h("div", { id: "rout" });
    let res: { my: string; back: string; whyMy: string } | null = null;
    const save = h("button", { class: "btn wide", id: "rsave", disabled: true, onclick: async () => {
      if (!res) return; busy(save, true);
      const d = { ja: ja.value.trim(), why: why.value.trim(), my: res.my, back: res.back, whyMy: res.whyMy, checked: false, at: edit?.at || Date.now(), by: S.uid };
      try { edit ? await updateDoc(ref(`rules/${edit.id}`), d) : await addDoc(col("rules"), d); toast("保存しました"); close(); }
      catch (e) { toast("保存できませんでした"); busy(save, false); }
    } }, "保存する") as HTMLButtonElement;
    const tr = h("button", { class: "btn", id: "rtrans", onclick: async () => {
      if (!ja.value.trim()) { ja.focus(); return; } busy(tr, true); out.textContent = "訳しています…";
      try {
        const [a, b] = await Promise.all([ai("ja2my", ja.value.trim()), why.value.trim() ? ai("ja2my", why.value.trim()) : Promise.resolve({ my: "", back: "" })]);
        res = { my: a.my, back: a.back, whyMy: b.my }; out.textContent = "";
        out.append(backBox(a.my, a.back), b.my ? backBox(b.my, b.back) : "", h("p", { class: "sub" }, J.backNote), dangerKind(ja.value) ? h("p", { class: "warnbox" }, J.dangerNote) : "");
        save.disabled = false;
      } catch (e) { out.textContent = "訳せませんでした。もう一度、押してください。"; }
      busy(tr, false);
    } }, "ミャンマー語に訳す") as HTMLButtonElement;
    return h("div", null, h("h2", null, edit ? "決まりを直す" : "決まりを足す"), h("p", { class: "sub" }, "1つの決まりに、1つのことだけ書きます。"), ja, why, tr, out, save);
  });
}
function troubleSheet(r: Rule): void {
  sheet((close) => {
    const t = h("textarea", { id: "ttext", rows: "3", placeholder: "何が伝わっていなかったか" });
    return h("div", null, h("h2", null, "すれちがいを残す"), h("p", { class: "sub" }, "決まり：", r.ja), h("p", { class: "sub" }, J.troubleNote), t,
      h("button", { class: "btn wide", id: "tsave", onclick: async () => {
        const what = t.value.trim(); if (!what) return;
        try { await addDoc(col("troubles"), { ruleId: r.id, what: what.slice(0, 400), by: S.uid, at: Date.now() }); toast("残しました。決まりを直すときに使ってください"); close(); } catch (e) { toast("保存できませんでした"); }
      } }, "残す"));
  });
}
async function insertExamples(): Promise<void> {
  const b = writeBatch(db), now = Date.now();
  examples.rules.forEach((r, i) => b.set(doc(col("rules")), { ...r, back: "", checked: false, by: S.uid, at: now + i }));
  examples.phrases.forEach((p, i) => b.set(doc(col("phrases")), { ...p, back: "", checked: false, by: S.uid, at: now + i }));
  try { await b.commit(); toast("例を入れました"); } catch (e) { toast("入れられませんでした"); }
}

// ---------- 会話 ----------
export function jaTalk(): HTMLElement {
  const theirs = S.phrases.filter((p) => p.from === "mm"), mine = S.phrases.filter((p) => p.from === "ja");
  const t = h("textarea", { id: "etext", rows: "3", placeholder: "例：手が空いたら、適当に3階のリネンをまとめといて" });
  const out = h("div", { id: "eout" });
  const go = h("button", { class: "btn", id: "ego", onclick: async () => {
    const s = t.value.trim(); if (!s) return; busy(go, true); out.textContent = "直しています…";
    try {
      const r = await ai("easy", s); out.textContent = "";
      out.append(h("p", { class: "jbig", id: "easy" }, r.easy), backBox(r.my, r.back),
        h("div", { class: "row wrap" }, h("button", { class: "btn ghost", onclick: () => speakJa(r.easy) }, "🔊 音"), h("button", { class: "btn ghost", onclick: () => showSheet(r.my, "my", r.easy) }, "ミャンマー語を見せる"),
          h("button", { class: "btn ghost", id: "esave", onclick: async () => { await addDoc(col("phrases"), { from: "ja", ja: r.easy, my: r.my, back: r.back, checked: false, by: S.uid, at: Date.now() }); toast("会話帳に入れました"); } }, "会話帳に入れる")));
    } catch (e) { out.textContent = "直せませんでした。もう一度、押してください。"; }
    busy(go, false);
  } }, "やさしい日本語にする") as HTMLButtonElement;
  const item = (p: (typeof S.phrases)[number]) => h("li", { class: "card phrase" }, h("p", { class: "jbig" }, p.ja), h("p", { class: "my", lang: "my" }, p.my),
    h("div", { class: "row wrap" }, h("button", { class: "btn ghost", onclick: () => speakJa(p.ja) }, "🔊"), h("button", { class: "btn ghost", onclick: () => showSheet(p.my, "my", p.ja) }, "見せる"),
      !p.checked ? h("span", { class: "tag warn" }, "訳は未確認") : null));
  return h("div", { class: "view" },
    h("section", { class: "card" }, h("h2", null, "やさしい日本語にする"), h("p", { class: "sub" }, "いつもの言い方を書くと、伝わりやすい言い方と、ミャンマー語を出します。"), t, go, out),
    h("h2", null, "自分が言うこと"), mine.length ? h("ul", { class: "cards" }, mine.map(item)) : h("p", { class: "empty" }, "まだありません。"),
    h("h2", null, "外国人スタッフが言うこと"), theirs.length ? h("ul", { class: "cards" }, theirs.map(item)) : h("p", { class: "empty" }, "まだありません。"));
}

// ---------- コツ ----------
export function jaGuide(): HTMLElement {
  return h("div", { class: "view" }, h("h1", null, "伝え方のコツ"),
    h("ol", { class: "tips" }, guide.tips.map((t) => h("li", { class: "card" }, h("h3", null, t.t), h("p", null, t.d)))),
    h("p", { class: "sub" }, `${fmtDate(Date.now())}　ミャンマーの習慣については、ミャンマー語が分かる人に確かめてから足します。`));
}
export { T };
