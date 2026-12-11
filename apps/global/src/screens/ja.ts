// 日本人スタッフ、現場リーダー、担当者の画面：決まり（足す、質問に答える、すれちがい）、会話（言い方、やさしい日本語）、コツ。
// 訳す先は、チームの外国人スタッフが選んでいる言葉（teamLangs）。
import { addDoc, updateDoc, writeBatch, doc } from "firebase/firestore";
import { staffReports } from "./report";
import { manualButton } from "./manual";
import { db } from "../fb";
import { easy, ja2x } from "../ai";
import { dangerKind } from "../lib/danger";
import { langName, type Easy, type Tr } from "../lib/ai";
import { S, col, mmMembers, ref, rerender, teamLangs, understoodCount, type Phrase, type Question, type Rule, type TrMap } from "../state";
import { h, sheet, toast } from "../ui";
import { J, busy, showSheet, speakJa } from "../common";
import { rb, rbPairs } from "../i18n";
import examples from "../../config/examples.json";
import guide from "../../config/guide.json";
import { SERVER } from "../plan";
import { fixButton, ruleHistList, ruleNeedsAdmin } from "./fixes";

// 言葉ごとの訳と、戻した日本語
export const backBox = (tr: Record<string, Tr | { text: string; back?: string }>) => h("div", { class: "trans" },
  Object.entries(tr).map(([c, x]) => h("div", { class: "tr1" }, h("span", { class: "lname" }, langName(c)), h("p", { lang: c }, x.text), h("p", { class: "back" }, h("b", null, "戻した日本語："), x.back || "（なし）"))));
export const langsLabel = (ls: string[]) => ls.map(langName).join("、");
const uncheckedLangs = (tr: TrMap, checked: Record<string, boolean>) => Object.keys(tr).filter((c) => !checked[c]);

// ---------- 決まり ----------
export function jaRules(): HTMLElement {
  const n = mmMembers().length, open = S.questions.filter((q) => !q.answerJa);
  return h("div", { class: "view" },
    h("section", { class: "hero" }, h("h1", null, "決まり"), h("p", { class: "sub" }, `外国人スタッフ ${n}人（${langsLabel(teamLangs())}）。決まり ${S.rules.length}つ。答えを待っている質問 ${open.length}つ。`)),
    staffReports(),
    h("button", { class: "btn wide", id: "addrule", onclick: () => ruleSheet() }, "＋ 決まりを足す"),
    manualButton(),
    open.length ? h("section", null, h("h2", null, "答えを待っている質問"), h("ul", { class: "cards" }, open.map(questionItem))) : null,
    S.rules.length ? h("ul", { class: "cards" }, [...S.rules].reverse().map((r) => ruleItem(r, n)))
      : h("div", { class: "card empty" }, h("p", null, J.noRules), h("p", { class: "sub" }, J.examplesNote), h("button", { class: "btn ghost", id: "examples", onclick: insertExamples }, "例を入れる")));
}
function ruleItem(r: Rule, n: number): HTMLElement {
  const u = understoodCount(r.id), flags = S.flags.filter((f) => f.target === r.id).length, un = uncheckedLangs(r.tr, r.checked), first = Object.keys(r.tr)[0];
  return h("li", { class: "card rule", "data-rule": r.id },
    h("p", { class: "jbig" }, r.ja), r.why ? h("p", { class: "sub" }, "なぜ：", r.why) : null,
    h("details", null, h("summary", null, `訳（${langsLabel(Object.keys(r.tr)) || "まだ"}）`), backBox(r.tr)),
    h("div", { class: "row wrap" },
      h("span", { class: `tag ${n && u === n ? "ok" : ""}` }, `わかった ${u}/${n}人`),
      un.length ? h("span", { class: "tag warn" }, `訳は未確認（${langsLabel(un)}）`) : Object.keys(r.tr).length ? h("span", { class: "tag ok" }, "訳は確認済み") : null,
      flags ? h("span", { class: "tag warn" }, `わかりにくい ${flags}`) : null,
      r.src ? h("span", { class: "tag", title: r.src }, `マニュアル${r.page ? ` p.${r.page}` : ""}`) : null),
    h("div", { class: "row wrap" },
      first ? h("button", { class: "btn ghost", onclick: () => showSheet(r.tr[first].text, first, r.ja, "ja") }, "訳を見せる") : null,
      // みんなで育てるマニュアル（23章2）：日本人スタッフは直しを出し、リーダーか担当者が入れる
      S.role === "ja" ? fixButton(`rule:${r.id}`, null) : h("button", { class: "btn ghost", "data-edit": r.id, onclick: () => ruleSheet(r) }, "直す"),
      h("button", { class: "btn ghost", "data-trouble": r.id, onclick: () => troubleSheet(r) }, "すれちがいを残す")));
}
function questionItem(q: Question): HTMLElement {
  const r = S.rules.find((x) => x.id === q.ruleId);
  const ta = h("textarea", { rows: "2", placeholder: "答え（やさしい日本語で、短く）", "data-answer": q.id });
  const go = h("button", { class: "btn", onclick: async () => {
    const ja = ta.value.trim(); if (!ja) return; busy(go, true);
    try {
      const tr = q.lang && q.lang !== "ja" ? (await ja2x(ja, [q.lang])).tr : {};
      await updateDoc(ref(`questions/${q.id}`), { answerJa: ja, answerTr: tr, answeredAt: Date.now() }); toast("答えを送りました");
    } catch (e) { toast("訳せませんでした。もう一度、押してください"); busy(go, false); }
  } }, "訳して答える") as HTMLButtonElement;
  const danger = dangerKind(q.ja || "");
  return h("li", { class: "card q" }, r ? h("p", { class: "sub" }, "決まり：", r.ja) : null,
    h("p", { class: "jbig" }, q.ja || "（訳せませんでした）"), h("p", { class: "sub", lang: q.lang }, q.text, q.lang ? `（${langName(q.lang)}）` : ""),
    danger ? h("p", { class: "warnbox" }, "この質問は、担当者が答えてください。AIは答えを作りません。") : null, ta, go);
}
// hint：スタッフが出した直し（入れるときに上に出す）。onSaved：保存できたら呼ぶ
export function ruleSheet(edit?: Rule, opt: { hint?: string; onSaved?: () => void } = {}): void {
  sheet((close) => {
    const langs = teamLangs();
    const ja = h("textarea", { id: "rja", rows: "3", placeholder: "例：仕事が終わったら、終わったことを先輩に言う。", value: edit?.ja || "" });
    const why = h("textarea", { id: "rwhy", rows: "2", placeholder: "なぜ（例：次の仕事を頼めるか、先輩が決めるため）", value: edit?.why || "" });
    const out = h("div", { id: "rout" });
    let res: TrMap | null = null;
    const save = h("button", { class: "btn wide", id: "rsave", disabled: true, onclick: async () => {
      if (!res && SERVER) return; busy(save, true);
      if (!ja.value.trim()) { ja.focus(); busy(save, false); return; }
      if (ruleNeedsAdmin(edit, ja.value)) { toast("アレルギーの決まりは、担当者が直してください"); busy(save, false); return; }
      const now = Date.now(), changed = !!edit && (edit.ja !== ja.value.trim() || edit.why !== why.value.trim());
      // 直したら chAt をつける（外国人スタッフに「変わりました」と出す）。前の形は ruleHist に残す
      const d: Record<string, any> = { ja: ja.value.trim(), why: why.value.trim(), tr: res || (SERVER ? {} : changed ? {} : edit?.tr || {}), checked: {}, at: edit?.at || now, by: S.uid };
      if (changed) d.chAt = now;
      try {
        if (edit && changed) await addDoc(col("ruleHist"), { rule: edit.id, ja: edit.ja, why: edit.why, by: S.uid, at: now });
        edit ? await updateDoc(ref(`rules/${edit.id}`), d) : await addDoc(col("rules"), d); toast("保存しました"); opt.onSaved?.(); close();
      }
      catch (e) { toast("保存できませんでした"); busy(save, false); }
    } }, "保存する") as HTMLButtonElement;
    if (!SERVER) save.disabled = false;
    const tr = h("button", { class: "btn", id: "rtrans", onclick: async () => {
      if (!ja.value.trim()) { ja.focus(); return; } busy(tr, true); out.textContent = "訳しています…";
      try {
        const [a, b] = await Promise.all([ja2x(ja.value.trim(), langs), why.value.trim() ? ja2x(why.value.trim(), langs) : Promise.resolve({ tr: {} as Record<string, Tr> })]);
        res = {}; for (const c of Object.keys(a.tr)) res[c] = { text: a.tr[c].text, back: a.tr[c].back, why: b.tr[c]?.text || "" };
        out.textContent = "";
        out.append(backBox(a.tr), Object.keys(b.tr).length ? h("p", { class: "sub" }, "なぜ：") : "", Object.keys(b.tr).length ? backBox(b.tr) : "", h("p", { class: "sub" }, J.backNote), dangerKind(ja.value) ? h("p", { class: "warnbox" }, J.dangerNote) : "");
        save.disabled = !Object.keys(res).length;
      } catch (e) { out.textContent = "訳せませんでした。もう一度、押してください。"; }
      busy(tr, false);
    } }, `訳す（${langsLabel(langs)}）`) as HTMLButtonElement;
    // 無料の形：アプリの中では訳さない。日本語で保存し、訳は前もって作ったものを入れる（docs/global-app.md 22章）
    const hist = edit ? ruleHistList(edit, (a, b) => { ja.value = a; why.value = b; }) : null;
    return h("div", null, h("h2", null, edit ? "決まりを直す" : "決まりを足す"),
      opt.hint ? h("p", { class: "warnbox", id: "rhint" }, "スタッフの直し：", opt.hint) : null,
      edit && ruleNeedsAdmin(edit, edit.ja) ? h("p", { class: "warnbox" }, "アレルギーの決まりです。担当者だけが直せます。") : null,
      h("p", { class: "sub" }, "1つの決まりに、1つのことだけ書きます。"), ja, why,
      edit ? h("p", { class: "sub" }, "直すと、外国人スタッフに「変わりました」と出て、もう一度「わかった」を押してもらいます。前の形は残ります。") : null, hist,
      SERVER ? tr : h("p", { class: "sub", id: "rnotr" }, "今の形では、アプリの中で訳しません。やさしい日本語で書いてください。"), out, save);
  });
}
function troubleSheet(r: Rule): void {
  sheet((close) => {
    const ta = h("textarea", { id: "ttext", rows: "3", placeholder: "何が伝わっていなかったか" });
    return h("div", null, h("h2", null, "すれちがいを残す"), h("p", { class: "sub" }, "決まり：", r.ja), h("p", { class: "sub" }, J.troubleNote), ta,
      h("button", { class: "btn wide", id: "tsave", onclick: async () => {
        const what = ta.value.trim(); if (!what) return;
        try { await addDoc(col("troubles"), { ruleId: r.id, what: what.slice(0, 400), by: S.uid, at: Date.now() }); toast("残しました。決まりを直すときに使ってください"); close(); } catch (e) { toast("保存できませんでした"); }
      } }, "残す"));
  });
}
// 例はミャンマー語の訳つき。ほかの言葉の訳は、その言葉の人が開いたときにサーバーが足す
async function insertExamples(): Promise<void> {
  const b = writeBatch(db), now = Date.now();
  examples.rules.forEach((r, i) => b.set(doc(col("rules")), { ja: r.ja, why: r.why, tr: { my: { text: r.my, why: r.whyMy, back: "" } }, checked: {}, by: S.uid, at: now + i }));
  examples.phrases.forEach((p, i) => b.set(doc(col("phrases")), { from: p.from, ja: p.ja, tr: { my: { text: p.my, back: "" } }, checked: {}, by: S.uid, at: now + i }));
  try { await b.commit(); toast("例を入れました"); } catch (e) { toast("入れられませんでした"); }
}

// ---------- 会話 ----------
const talkDraft: { uid: string; text: string; result: Easy | null; busy: boolean } = { uid: "", text: "", result: null, busy: false };
export function jaTalk(): HTMLElement {
  if (talkDraft.uid !== S.uid) Object.assign(talkDraft, { uid: S.uid, text: "", result: null, busy: false });
  const langs = teamLangs();
  const theirs = S.phrases.filter((p) => p.from === "mm"), mine = S.phrases.filter((p) => p.from === "ja");
  // 書きかけの文と、直した結果は、画面が描き直されても残す（ほかの人が言い方を足したときなど）
  const ta = h("textarea", { id: "etext", rows: "3", placeholder: "例：手が空いたら、適当に3階のリネンをまとめといて", oninput: () => { talkDraft.text = ta.value; } }) as HTMLTextAreaElement;
  ta.value = talkDraft.text;
  const out = h("div", { id: "eout" });
  const showEasy = (r: Easy) => { const first = Object.keys(r.tr)[0]; out.textContent = "";
    out.append(h("p", { class: "jbig", id: "easy" }, rb(rbPairs(r.easy, r.ruby))), backBox(r.tr),
      h("div", { class: "row wrap" }, h("button", { class: "btn ghost", onclick: () => speakJa(r.easy) }, "🔊 音"),
        first ? h("button", { class: "btn ghost", onclick: () => showSheet(r.tr[first].text, first, r.easy, "ja") }, "訳を見せる") : null,
        h("button", { class: "btn ghost", id: "esave", onclick: async () => { await addDoc(col("phrases"), { from: "ja", ja: r.easy, tr: r.tr, checked: {}, by: S.uid, at: Date.now() }); talkDraft.result = null; talkDraft.text = ""; toast("会話帳に入れました"); } }, "会話帳に入れる"))); };
  if (talkDraft.busy) out.textContent = "直しています…"; else if (talkDraft.result) showEasy(talkDraft.result);
  const go = h("button", { class: "btn", id: "ego", onclick: async () => {
    const s = ta.value.trim(); if (!s || talkDraft.busy) return;
    // 無料の形：アプリの中では直さない・訳さない。書いた日本語のまま会話帳に入れる
    if (!SERVER) { try { await addDoc(col("phrases"), { from: "ja", ja: s, tr: {}, checked: {}, by: S.uid, at: Date.now() }); talkDraft.text = ""; toast("会話帳に入れました"); rerender(); } catch (e) { toast("保存できませんでした"); } return; }
    talkDraft.busy = true; busy(go, true); out.textContent = "直しています…";
    try { talkDraft.result = await easy(s, langs); }
    catch (e) { talkDraft.result = null; toast("直せませんでした。もう一度、押してください。"); }
    talkDraft.busy = false; rerender();
  } }, SERVER ? "やさしい日本語にする" : "会話帳に入れる") as HTMLButtonElement;
  if (talkDraft.busy) busy(go, true);
  const item = (p: Phrase) => { const first = p.srcLang || Object.keys(p.tr)[0]; const text = p.src && p.srcLang === first ? p.src : p.tr[first]?.text || "";
    return h("li", { class: "card phrase" }, h("p", { class: "jbig" }, p.ja), text ? h("p", { lang: first }, text) : null,
      h("div", { class: "row wrap" }, h("button", { class: "btn ghost", onclick: () => speakJa(p.ja) }, "🔊"), text ? h("button", { class: "btn ghost", onclick: () => showSheet(text, first, p.ja, "ja") }, "見せる") : null,
        uncheckedLangs(p.tr, p.checked).filter((c) => c !== p.srcLang).length ? h("span", { class: "tag warn" }, "訳は未確認") : null)); };
  return h("div", { class: "view" },
    h("section", { class: "card" }, h("h2", null, "やさしい日本語にする"), h("p", { class: "sub" }, `いつもの言い方を書くと、伝わりやすい言い方と、訳（${langsLabel(langs)}）を出します。`), ta, go, out),
    h("h2", null, "自分が言うこと"), mine.length ? h("ul", { class: "cards" }, mine.map(item)) : h("p", { class: "empty" }, "まだありません。"),
    h("h2", null, "外国人スタッフが言うこと"), theirs.length ? h("ul", { class: "cards" }, theirs.map(item)) : h("p", { class: "empty" }, "まだありません。"));
}

// ---------- コツ ----------
export function jaGuide(): HTMLElement {
  return h("section", { class: "guide", id: "guide" }, h("h2", null, "伝え方のコツ"),
    h("ol", { class: "tips" }, guide.tips.map((x) => h("li", { class: "card" }, h("h3", null, x.t), h("p", null, x.d)))),
    h("p", { class: "sub" }, "国ごとの習慣については、その言葉が分かる人に確かめてから足します。個人差があり、国籍で決めつけないようにします。"));
}
