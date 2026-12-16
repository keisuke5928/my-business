// 指示（P0-1）。日本の側が書いた指示を、やさしい日本語と訳にして送る。外国人スタッフは読んで「わかった」を押す。
// 答え合わせ（クイズ）はしない（2026年12月12日、吉田さん。23章1の7の17）。印は「届いたか」を見るためで、人の評価には使わない（画面にも出す）。
import { cleanBrief, isOk } from "../lib/brief";
import { deleteDoc, doc, setDoc, addDoc } from "firebase/firestore";
import { db } from "../fb";
import { instr as convert } from "../ai";
import { LEVELS, type Instr } from "../lib/ai";
import { S, col, mmMembers, recipientsOf, ref, readOf, rerender, teamLangs, type Instruction } from "../state";
import { toFields, type ToSel } from "../lib/to";
import { toLabelOf, toPicker, whoOf } from "./toPicker";
import { fmtDate, h, toast, tip } from "../ui";
import { busy, speakJa } from "../common";
import { bi, btnBi, curLang, plain, rb, rbPairs, t, textBi } from "../i18n";
import { backBox, langsLabel } from "./ja";
import { SERVER } from "../plan";
import { briefAlerts, briefForm, briefSent, briefSettings, justSent, localDay, mmBriefCard } from "./brief";

const RISK: Record<string, string> = { allergy: "アレルギー", body: "けが・体調", money: "お金", guest: "お客様とのトラブル", harass: "ハラスメント", disaster: "災害" };
const NOT_EVAL = "「わかった」の印は、指示が届いたかを見るためのものです。人の評価や処分には使いません。";
const who = whoOf;
const recipients = (x: Instruction) => recipientsOf(x);

// ---------- 日本の側：指示を送る ----------
// 書きかけは、画面が描き直されても残す。人が変わったら（同じ端末で別の人が入ったら）消す
const draft: { uid: string; text: string; to: ToSel; level: string; out: Instr | null; busy: boolean } = { uid: "", text: "", to: { all: true, ids: [] }, level: "N4", out: null, busy: false };
export function staffInstr(): HTMLElement {
  if (draft.uid !== S.uid) Object.assign(draft, { uid: S.uid, text: "", to: { all: true, ids: [] }, out: null, busy: false });
  const langs = teamLangs();
  const ta = h("textarea", { id: "itext", rows: "4", maxlength: "1000", placeholder: "例：手が空いたら、適当に3階のリネンをまとめといて", oninput: () => { draft.text = ta.value; } }) as HTMLTextAreaElement;
  ta.value = draft.text;
  const lv = h("select", { id: "ilevel", onchange: () => { draft.level = lv.value; } }, LEVELS.map((l) => h("option", { value: l }, l === "N5" ? "N5（ひらがな中心）" : l === "N4" ? "N4（ふつう）" : "N3（漢字が少し多い）"))) as HTMLSelectElement;
  lv.value = draft.level;
  const go = h("button", { class: "btn wide", id: "iconv", onclick: async () => {
    const s = ta.value.trim(); if (!s || draft.busy) return;
    draft.busy = true; busy(go, true);
    try { draft.out = await convert(s, langs, draft.level); } catch (e) { draft.out = null; toast("変換できませんでした。もう一度、押してください。"); }
    draft.busy = false; rerender();
  } }, draft.busy ? "変換しています…" : SERVER ? "やさしい日本語と訳にする" : "送る前に確かめる") as HTMLButtonElement;
  if (draft.busy) busy(go, true);
  return h("div", { class: "view" },
    h("section", { class: "hero" }, h("h1", null, "指示を送る"), tip("ふだんの指示は、指示書のひな形で送ってください。ひな形にない指示は、下の「自由に書いて送る」から送れます。")),
    briefAlerts(), briefForm(), briefSettings(),
    h("details", { class: "card", id: "freeinstr", open: draft.text || draft.out ? true : null }, h("summary", null, "自由に書いて送る（ひな形にない指示）"),
      h("p", { class: "sub" }, SERVER ? `やさしい日本語と訳（${langsLabel(langs)}）を作ります。送る前に、中身を確かめてください。` : "今の形では、アプリの中で訳しません。短い、やさしい日本語で書いてください。数と時間を入れると伝わります。"),
      toPicker("ito", draft.to, (v) => { draft.to = v; rerender(); }),
      h("label", { class: "field" }, h("span", null, "日本語のレベル"), lv),
      h("label", { class: "field" }, h("span", null, "指示（いつもの言い方で）"), ta), go),
    draft.out ? preview(draft.out) : null,
    sentList(),
    tip(NOT_EVAL));
}
function preview(o: Instr): HTMLElement {
  const toF = toFields(draft.to, mmMembers().map((m) => m.id));
  const send = h("button", { class: "btn wide", id: "isend", disabled: toF ? null : true, onclick: async () => {
    if (!toF) return;
    busy(send, true);
    const d = { ja: draft.text.trim(), easy: rbPairs(o.easy, o.ruby), level: draft.level, tr: o.tr, quiz: [], danger: o.flags[0] || "", ...toF, by: S.uid, at: Date.now() };
    // 送る前に書きかけを空にする（送っている間に次の指示を書き始めても、消さないため）。送れなかったら戻す
    const keep = { text: draft.text, out: draft.out }; draft.text = ""; draft.out = null;
    try { await addDoc(col("instructions"), d); toast("送りました"); rerender(); }
    catch (e) { Object.assign(draft, keep); toast("送れませんでした"); rerender(); }
  } }, "この内容で送る") as HTMLButtonElement;
  return h("section", { class: "card", id: "ipreview" },
    h("h2", null, "送る前に確かめる"),
    o.flags.length ? h("div", { class: "warnbox", id: "idanger" }, h("b", null, `${o.flags.map((f) => RISK[f] || f).join("、")}の話です。`), "大事なことなので、担当者が直接伝えてください。") : null,
    o.ambiguous.length ? h("div", { class: "hint", id: "iamb" }, h("b", null, "あいまいな言葉があります"),
      h("ol", null, o.ambiguous.map((a) => h("li", null, `「${a.word}」→ ${a.suggestion}`))), tip("数や時間を書き足して、もう一度変換すると伝わりやすくなります。")) : null,
    o.tone.length ? h("div", { class: "hint", id: "itone" }, h("b", null, "やわらかい言い方の例"), h("ol", null, o.tone.map((x) => h("li", null, `「${x.from}」→「${x.to}」`)))) : null,
    h("p", { class: "jbig", id: "ieasy" }, rb(rbPairs(o.easy, o.ruby))),
    h("button", { class: "btn ghost", onclick: () => speakJa(o.easy) }, "🔊 音"),
    backBox(o.tr),
    h("div", { class: "row wrap" }, send, h("button", { class: "btn ghost", onclick: () => { draft.out = null; rerender(); } }, "やめる")));
}
// 送った側の一覧で、たたむもの：日が過ぎていて（指示書は前の日まで、ほかは送って1日たった）、結果が見える人には全員が了解ずみのもの
function sentDone(x: Instruction, canSee: boolean): boolean {
  const b = x.brief ? cleanBrief(x.brief) : null;
  const old = b ? b.day < localDay() : Date.now() - x.at >= 86400000;
  if (!old || x.id === justSent()) return false;
  if (!canSee) return true;
  const rs = recipients(x);
  return rs.length > 0 && rs.every((u) => isOk(readOf(x.id, u)));
}
function sentList(): HTMLElement | null {
  const list = [...S.instrs].reverse(); if (!list.length) return null;
  const canSee = S.role === "admin" || S.role === "leader";
  const now = list.filter((x) => !sentDone(x, canSee)), past = list.filter((x) => sentDone(x, canSee));
  const item = (x: Instruction) => {
      const rs = recipients(x), reads = rs.map((u) => readOf(x.id, u)), seen = reads.filter((r) => r?.seenAt).length, ok = reads.filter((r) => r?.okAt).length;
      if (x.brief) return h("li", { class: x.id === justSent() ? "card instr justsent" : "card instr", "data-instr": x.id }, h("p", { class: "sub" }, `${fmtDate(x.at)}　${toLabelOf(x)}`), ...briefSent(x, canSee),
        h("button", { class: "link small", onclick: async () => { if (!confirm("この指示書を取り消しますか？")) return; try { await deleteDoc(doc(db, "teams", S.team, "instructions", x.id)); } catch (e) { toast("取り消せませんでした"); } } }, "取り消す"));
      return h("li", { class: "card instr", "data-instr": x.id },
        h("p", { class: "sub" }, `${fmtDate(x.at)}　${toLabelOf(x)}　${x.level}`),
        h("p", null, rb(x.easy)),
        x.danger ? h("span", { class: "tag warn" }, `${RISK[x.danger] || x.danger}：直接伝える`) : null,
        canSee ? h("p", { class: "stat" }, `読んだ ${seen}/${rs.length}　わかった ${ok}/${rs.length}`) : h("p", { class: "sub" }, "送りました。結果は現場リーダーと担当者が見ます。"),
        canSee && rs.length ? h("details", null, h("summary", null, "1人ずつ"), h("ol", { class: "plain" }, rs.map((u) => { const r = readOf(x.id, u);
          return h("li", null, `${who(u)}：`, r?.okAt ? "わかった" : r?.seenAt ? "読んだ" : "まだ"); }))) : null,
        h("button", { class: "link small", onclick: async () => { if (!confirm("この指示を取り消しますか？")) return; try { await deleteDoc(doc(db, "teams", S.team, "instructions", x.id)); } catch (e) { toast("取り消せませんでした"); } } }, "取り消す"));
  };
  return h("section", null, h("h2", null, S.role === "admin" ? "送った指示（チーム全部）" : "送った指示"),
    now.length ? h("ul", { class: "cards" }, now.map(item)) : h("p", { class: "empty" }, canSee ? "今日の分と、まだ了解がそろっていない指示はありません。" : "今日の分はありません。"),
    past.length ? h("details", { class: "past", id: "pastsent" }, h("summary", null, `${canSee ? "了解がそろった、" : ""}前の日までの指示（${past.length}）`), h("ul", { class: "cards" }, past.map(item))) : null);
}

// ---------- 外国人スタッフ：指示を読む ----------
const seenSent = new Set<string>();
const readRef = (id: string) => ref(`instrReads/${id}_${S.uid}`);
const saveRead = (x: Instruction, d: Record<string, unknown>) => setDoc(readRef(x.id), { instr: x.id, uid: S.uid, sender: x.by, ...d }, { merge: true });
export const openInstrs = (): Instruction[] => S.instrs.filter((x) => !isOk(readOf(x.id)));
export function mmInstrBanner(goToday: () => void): HTMLElement | null {
  const n = openInstrs().length; if (!n) return null;
  return h("button", { class: "card banner", id: "instrbanner", onclick: goToday }, h("span", { class: "count" }, String(n)), bi(t("instrNew")));
}
// 今見るもの：まだ了解していないもの、今日と明日の指示書、送って1日たっていない指示。ほかの了解ずみは「これまで」にたたむ
const isCurrent = (x: Instruction): boolean => {
  if (!isOk(readOf(x.id))) return true;
  const b = x.brief ? cleanBrief(x.brief) : null;
  return b ? b.day >= localDay() : Date.now() - x.at < 86400000;
};
export function mmInstrs(): HTMLElement {
  const list = [...S.instrs].reverse(), lang = curLang();
  for (const x of list) if (!readOf(x.id)?.seenAt && !seenSent.has(x.id)) { seenSent.add(x.id); void saveRead(x, { seenAt: Date.now() }).catch(() => seenSent.delete(x.id)); }
  const now = list.filter(isCurrent), past = list.filter((x) => !isCurrent(x));
  const card = (x: Instruction) => {
      if (x.brief) return mmBriefCard(x);
      const r = readOf(x.id), tr = x.tr[lang]?.text || "";
      return h("li", { class: `card instr ${r?.okAt ? "done" : "fresh"}`, "data-instr": x.id },
        h("p", { class: "sub" }, fmtDate(x.at)),
        lang !== "ja" && tr ? h("p", { class: "l1 big", lang }, tr) : null,
        h("p", { class: lang === "ja" ? "jbig" : "ja" }, rb(x.easy)),
        lang !== "ja" ? h("p", { class: "tag warn" }, textBi(t("aiTr"))) : null,
        x.danger ? h("p", { class: "warnbox" }, bi(t("instrDanger"))) : null,
        h("div", { class: "row wrap" },
          h("button", { class: "btn ghost", "aria-label": "音", onclick: () => speakJa(plain(x.easy)) }, "🔊"),
          r?.okAt ? h("span", { class: "tag ok" }, textBi(t("understoodDone")))
            : btnBi(t("understood"), { class: "btn", "data-iok": x.id, onclick: () => void saveRead(x, { okAt: Date.now() }).catch(() => toast("送れませんでした")) })));
  };
  return h("section", { class: "card", id: "instrs" }, h("h2", null, bi(t("instrTitle"))),
    now.length ? h("ul", { class: "cards" }, now.map(card)) : h("p", { class: "empty" }, bi(t(list.length ? "instrAllDone" : "instrNone"))),
    past.length ? h("details", { class: "past", id: "pastinstrs" }, h("summary", null, bi(t("instrPast")), ` (${past.length})`), h("ul", { class: "cards" }, past.map(card))) : null);
}
