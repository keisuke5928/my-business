// 指示（P0-1）。日本の側が書いた指示を、やさしい日本語と訳とクイズにして送る。外国人スタッフは読んで、クイズで確かめる。
// クイズは「伝わったか」を確かめるためのもの。人の評価には使わない（画面にも出す）。
import { deleteDoc, doc, setDoc, addDoc } from "firebase/firestore";
import { db } from "../fb";
import { instr as convert } from "../ai";
import { LEVELS, type Instr, type QuizItem } from "../lib/ai";
import { S, col, mmMembers, ref, readOf, rerender, teamLangs, type Instruction } from "../state";
import { fmtDate, h, sheet, toast } from "../ui";
import { busy, speakJa, toastBi } from "../common";
import { bi, btnBi, curLang, plain, rb, rbPairs, t, textBi } from "../i18n";
import { backBox, langsLabel } from "./ja";

const RISK: Record<string, string> = { allergy: "アレルギー", body: "けが・体調", money: "お金", guest: "お客様とのトラブル", harass: "ハラスメント", disaster: "災害" };
const NOT_EVAL = "クイズは、指示が伝わったかを確かめるためのものです。人の評価や処分には使いません。";
const who = (uid: string): string => { const ms = mmMembers(), i = ms.findIndex((m) => m.id === uid); return i < 0 ? "（チームにいない人）" : ms[i].nick || `外国人スタッフ ${i + 1}`; };
const toLabel = (to: string) => (to === "all" ? "外国人スタッフ全員" : who(to));
const recipients = (x: Instruction) => (x.to === "all" ? mmMembers().map((m) => m.id) : [x.to]);

// ---------- 日本の側：指示を送る ----------
// 書きかけは、画面が描き直されても残す。人が変わったら（同じ端末で別の人が入ったら）消す
const draft: { uid: string; text: string; to: string; level: string; out: Instr | null; busy: boolean } = { uid: "", text: "", to: "all", level: "N4", out: null, busy: false };
export function staffInstr(): HTMLElement {
  if (draft.uid !== S.uid) Object.assign(draft, { uid: S.uid, text: "", to: "all", out: null, busy: false });
  const langs = teamLangs(), ms = mmMembers();
  const ta = h("textarea", { id: "itext", rows: "4", maxlength: "1000", placeholder: "例：手が空いたら、適当に3階のリネンをまとめといて", oninput: () => { draft.text = ta.value; } }) as HTMLTextAreaElement;
  ta.value = draft.text;
  const to = h("select", { id: "ito", onchange: () => { draft.to = to.value; } }, h("option", { value: "all" }, "外国人スタッフ全員"), ms.map((m) => h("option", { value: m.id }, who(m.id)))) as HTMLSelectElement;
  to.value = ms.some((m) => m.id === draft.to) ? draft.to : "all";
  const lv = h("select", { id: "ilevel", onchange: () => { draft.level = lv.value; } }, LEVELS.map((l) => h("option", { value: l }, l === "N5" ? "N5（ひらがな中心）" : l === "N4" ? "N4（ふつう）" : "N3（漢字が少し多い）"))) as HTMLSelectElement;
  lv.value = draft.level;
  const go = h("button", { class: "btn wide", id: "iconv", onclick: async () => {
    const s = ta.value.trim(); if (!s || draft.busy) return;
    draft.busy = true; busy(go, true);
    try { draft.out = await convert(s, langs, draft.level); } catch (e) { draft.out = null; toast("変換できませんでした。もう一度、押してください。"); }
    draft.busy = false; rerender();
  } }, draft.busy ? "変換しています…" : "やさしい日本語と訳にする") as HTMLButtonElement;
  if (draft.busy) busy(go, true);
  return h("div", { class: "view" },
    h("section", { class: "hero" }, h("h1", null, "指示を送る"), h("p", { class: "sub" }, `やさしい日本語、訳（${langsLabel(langs)}）、確かめるクイズを作ります。送る前に、中身を確かめてください。`)),
    h("section", { class: "card" },
      h("label", { class: "field" }, h("span", null, "あて先"), to),
      h("label", { class: "field" }, h("span", null, "日本語のレベル"), lv),
      h("label", { class: "field" }, h("span", null, "指示（いつもの言い方で）"), ta), go),
    draft.out ? preview(draft.out) : null,
    sentList(),
    h("p", { class: "sub" }, NOT_EVAL));
}
function preview(o: Instr): HTMLElement {
  const send = h("button", { class: "btn wide", id: "isend", onclick: async () => {
    busy(send, true);
    const d = { ja: draft.text.trim(), easy: rbPairs(o.easy, o.ruby), level: draft.level, tr: o.tr, quiz: o.quiz, danger: o.flags[0] || "", to: draft.to, by: S.uid, at: Date.now() };
    // 送る前に書きかけを空にする（送っている間に次の指示を書き始めても、消さないため）。送れなかったら戻す
    const keep = { text: draft.text, out: draft.out }; draft.text = ""; draft.out = null;
    try { await addDoc(col("instructions"), d); toast("送りました"); rerender(); }
    catch (e) { Object.assign(draft, keep); toast("送れませんでした"); rerender(); }
  } }, "この内容で送る") as HTMLButtonElement;
  return h("section", { class: "card", id: "ipreview" },
    h("h2", null, "送る前に確かめる"),
    o.flags.length ? h("div", { class: "warnbox", id: "idanger" }, h("b", null, `${o.flags.map((f) => RISK[f] || f).join("、")}の話です。`), "大事なことなので、担当者が直接伝えてください。クイズは作りません。") : null,
    o.ambiguous.length ? h("div", { class: "hint", id: "iamb" }, h("b", null, "あいまいな言葉があります"),
      h("ol", null, o.ambiguous.map((a) => h("li", null, `「${a.word}」→ ${a.suggestion}`))), h("p", { class: "sub" }, "数や時間を書き足して、もう一度変換すると伝わりやすくなります。")) : null,
    o.tone.length ? h("div", { class: "hint", id: "itone" }, h("b", null, "やわらかい言い方の例"), h("ol", null, o.tone.map((x) => h("li", null, `「${x.from}」→「${x.to}」`)))) : null,
    h("p", { class: "jbig", id: "ieasy" }, rb(rbPairs(o.easy, o.ruby))),
    h("button", { class: "btn ghost", onclick: () => speakJa(o.easy) }, "🔊 音"),
    backBox(o.tr),
    o.quiz.length ? h("div", { id: "iquiz" }, h("h3", null, "クイズ"), h("ol", null, o.quiz.map((q) => h("li", null, q.q, h("ol", { class: "choices" }, q.choices.map((c, i) => h("li", { class: i === q.answer ? "right" : "" }, c, i === q.answer ? " ✓" : ""))))))) : null,
    h("div", { class: "row wrap" }, send, h("button", { class: "btn ghost", onclick: () => { draft.out = null; rerender(); } }, "やめる")));
}
function sentList(): HTMLElement | null {
  const list = [...S.instrs].reverse(); if (!list.length) return null;
  const canSee = S.role === "admin" || S.role === "leader";
  return h("section", null, h("h2", null, S.role === "admin" ? "送った指示（チーム全部）" : "送った指示"),
    h("ul", { class: "cards" }, list.map((x) => {
      const rs = recipients(x), reads = rs.map((u) => readOf(x.id, u)), seen = reads.filter((r) => r?.seenAt).length, ok = reads.filter((r) => r?.okAt).length;
      const qs = reads.filter((r) => r?.total), rate = qs.length ? Math.round((qs.reduce((a, r) => a + (r!.correct || 0), 0) / qs.reduce((a, r) => a + (r!.total || 0), 0)) * 100) : null;
      return h("li", { class: "card instr", "data-instr": x.id },
        h("p", { class: "sub" }, `${fmtDate(x.at)}　${toLabel(x.to)}　${x.level}`),
        h("p", null, rb(x.easy)),
        x.danger ? h("span", { class: "tag warn" }, `${RISK[x.danger] || x.danger}：直接伝える`) : null,
        canSee ? h("p", { class: "stat" }, `読んだ ${seen}/${rs.length}　わかった ${ok}/${rs.length}`, rate !== null ? `　クイズ ${rate}%` : "") : h("p", { class: "sub" }, "送りました。結果は現場リーダーと担当者が見ます。"),
        canSee && rs.length ? h("details", null, h("summary", null, "1人ずつ"), h("ol", { class: "plain" }, rs.map((u) => { const r = readOf(x.id, u);
          return h("li", null, `${who(u)}：`, r?.okAt ? `わかった${r.total ? `（${r.correct}/${r.total}）` : ""}` : r?.seenAt ? "読んだ" : "まだ"); }))) : null,
        h("button", { class: "link small", onclick: async () => { if (!confirm("この指示を取り消しますか？")) return; try { await deleteDoc(doc(db, "teams", S.team, "instructions", x.id)); } catch (e) { toast("取り消せませんでした"); } } }, "取り消す"));
    })));
}

// ---------- 外国人スタッフ：指示を読む ----------
const seenSent = new Set<string>();
const readRef = (id: string) => ref(`instrReads/${id}_${S.uid}`);
const saveRead = (x: Instruction, d: Record<string, unknown>) => setDoc(readRef(x.id), { instr: x.id, uid: S.uid, sender: x.by, ...d }, { merge: true });
export const openInstrs = (): Instruction[] => S.instrs.filter((x) => !readOf(x.id)?.okAt);
export function mmInstrBanner(goToday: () => void): HTMLElement | null {
  const n = openInstrs().length; if (!n) return null;
  return h("button", { class: "card banner", id: "instrbanner", onclick: goToday }, h("span", { class: "count" }, String(n)), bi(t("instrNew")));
}
export function mmInstrs(): HTMLElement {
  const list = [...S.instrs].reverse(), lang = curLang();
  for (const x of list) if (!readOf(x.id)?.seenAt && !seenSent.has(x.id)) { seenSent.add(x.id); void saveRead(x, { seenAt: Date.now() }).catch(() => seenSent.delete(x.id)); }
  return h("section", { class: "card", id: "instrs" }, h("h2", null, bi(t("instrTitle"))),
    list.length ? h("ul", { class: "cards" }, list.map((x) => {
      const r = readOf(x.id), tr = x.tr[lang]?.text || "";
      return h("li", { class: `card instr ${r?.okAt ? "done" : "fresh"}`, "data-instr": x.id },
        h("p", { class: "sub" }, fmtDate(x.at)),
        lang !== "ja" && tr ? h("p", { class: "l1 big", lang }, tr) : null,
        h("p", { class: lang === "ja" ? "jbig" : "ja" }, rb(x.easy)),
        lang !== "ja" ? h("p", { class: "tag warn" }, textBi(t("aiTr"))) : null,
        x.danger ? h("p", { class: "warnbox" }, bi(t("instrDanger"))) : null,
        h("div", { class: "row wrap" },
          h("button", { class: "btn ghost", "aria-label": "音", onclick: () => speakJa(plain(x.easy)) }, "🔊"),
          r?.okAt ? h("span", { class: "tag ok" }, textBi(r.total ? t("instrDone") : t("understoodDone")), r.total ? ` ${r.correct}/${r.total}` : "")
            : btnBi(t("understood"), { class: "btn", "data-iok": x.id, onclick: () => (x.quiz.length ? quizSheet(x) : void saveRead(x, { okAt: Date.now() }).catch(() => toast("送れませんでした"))) })));
    })) : h("p", { class: "empty" }, bi(t("instrNone"))));
}
function quizSheet(x: Instruction): void {
  const lang = curLang(), picks: number[] = [];
  sheet((close) => {
    const box = h("div", { id: "quizbox" });
    const step = (i: number): void => {
      box.textContent = "";
      if (i >= x.quiz.length) {
        const correct = picks.filter((p, k) => p === x.quiz[k].answer).length;
        void saveRead(x, { okAt: Date.now(), picks, correct, total: x.quiz.length }).then(() => toastBi(t("quizDone"))).catch(() => toast("送れませんでした"));
        close(); return;
      }
      const q: QuizItem = x.quiz[i], qt = q.tr[lang];
      box.append(h("div", null, h("p", { class: "sub" }, `${i + 1} / ${x.quiz.length}`),
        lang !== "ja" && qt ? h("p", { class: "l1 big", lang }, qt.q) : null, h("p", { class: lang === "ja" ? "jbig" : "ja" }, q.q)),
        h("div", { class: "choices" }, q.choices.map((c, k) => h("button", { class: "btn ghost choice", "data-choice": String(k), onclick: () => answer(i, k) },
          lang !== "ja" && qt ? h("span", { class: "l1", lang }, qt.choices[k]) : null, h("span", { class: "ja" }, c)))));
    };
    const answer = (i: number, k: number): void => {
      picks[i] = k; const q = x.quiz[i], qt = q.tr[lang], ok = k === q.answer;
      box.querySelectorAll<HTMLButtonElement>(".choice").forEach((b, j) => { b.disabled = true; if (j === q.answer) b.classList.add("right"); else if (j === k) b.classList.add("wrong"); });
      box.append(h("p", { class: ok ? "ok" : "warnbox", id: "quizfb" }, ok ? bi(t("quizRight")) : [bi(t("quizWrong")), " ", lang !== "ja" && qt ? `${qt.choices[q.answer]}（${q.choices[q.answer]}）` : q.choices[q.answer]]),
        btnBi(t("next"), { class: "btn wide", id: "quiznext", onclick: () => step(i + 1) }));
    };
    step(0);
    return h("div", null, h("h2", null, bi(t("quizTitle"))), box);
  });
}
