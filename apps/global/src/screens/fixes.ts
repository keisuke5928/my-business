// みんなで育てるマニュアル（23章2）の画面。決まりは lib/fixes.ts。
// 1. だれでも、教材の手順や決まりに「ちがう／足りない／わかりにくい」と直しを出せる（声はスマホのキーボードのマイクで入れる。アプリは録音しない）。
// 2. リーダーか担当者が「入れる」と、教材なら「この宿のやり方」として教材の下に出る。決まりなら決まりの文を直す。
// 3. 外国人スタッフには「変わりました」と出て、もう一度「わかった」を押してもらう。だれがいつ入れたかを残し、元に戻せる。
// 無料の形：訳はつけない（直しは日本語かやさしい日本語で書いてもらう）。写真の取り込みは作らない（有料のプランのとき）。
import { addDoc, setDoc, updateDoc } from "firebase/firestore";
import { S, col, ref, rerender, type Rule } from "../state";
import { h, sheet, toast, fmtDate } from "../ui";
import { busy, speakJa, toastBi } from "../common";
import { bi, btnBi, plain, rb, t, textBi, type Key } from "../i18n";
import { ALL_LESSONS } from "../innPack";
import type { LessonSrc } from "../lib/ai";
import { FIX_JA, FIX_KINDS, FIX_MAX, canApply, cleanFix, isAllergy, openFixes, targetOf, unseenWays, wayKey, waysOf, type Fix, type FixKind, type Way } from "../lib/fixes";
import { ruleSheet } from "./ja";

const KIND_KEY: Record<FixKind, Key> = { wrong: "fixWrong", missing: "fixMissing", unclear: "fixUnclear" };
const ROLE_JA: Record<string, string> = { mm: "外国人スタッフ", ja: "日本人スタッフ", leader: "リーダー", admin: "担当者" };
const isMm = () => S.role === "mm";
const lab = (k: Key) => (isMm() ? bi(t(k)) : plain(t(k).ja));
export const nameOf = (uid: string): string => { const m = S.members.find((x) => x.id === uid); return m?.nick || (m ? ROLE_JA[m.role] : "（いない人）"); };
const lessonOf = (id: string): LessonSrc | undefined => ALL_LESSONS.find((l) => l.id === id);
// 直しの先の名前と、手順の文（日本の側が読む）
function targetLabel(f: Pick<Fix, "target" | "step">): { title: string; part: string } {
  const tg = targetOf(f.target);
  if (tg.kind === "rule") return { title: `決まり：${S.rules.find((r) => r.id === tg.id)?.ja || "（消された決まり）"}`, part: "" };
  const l = lessonOf(tg.id);
  return { title: l ? `教材：${l.icon} ${plain(l.title)}` : "教材", part: l && f.step >= 0 && l.steps[f.step] ? `手順${f.step + 1}：${plain(l.steps[f.step])}` : "全体" };
}

// ---------- 直しを出す ----------
export function fixButton(target: string, steps: string[] | null): HTMLElement {
  const props = { class: "btn ghost", "data-fix": target, onclick: () => fixSheet(target, steps) };
  return isMm() ? btnBi(t("fixBtn"), props) : h("button", props, plain(t("fixBtn").ja));
}
function fixSheet(target: string, steps: string[] | null): void {
  sheet((close) => {
    let kind: FixKind | "" = "";
    const kinds = h("div", { class: "choices", id: "fixkinds" }, FIX_KINDS.map((k) => h("button", { class: "btn ghost", "data-kind": k, onclick: (e: Event) => {
      kind = k; kinds.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === e.currentTarget)); } }, lab(KIND_KEY[k]))));
    const where = steps ? h("select", { id: "fixstep" }, h("option", { value: "-1" }, plain(t("fixWhole").ja)),
      steps.map((s, i) => h("option", { value: String(i) }, `${plain(t("fixStep").ja)}${i + 1}：${plain(s).slice(0, 30)}`))) as HTMLSelectElement : null;
    const ta = h("textarea", { id: "fixtext", rows: "4", maxlength: String(FIX_MAX), lang: "ja", placeholder: plain(t("fixHint").ja) }) as HTMLTextAreaElement;
    const send = h("button", { class: "btn wide", id: "fixsend", onclick: async () => {
      if (!kind) { toast(isMm() ? textBi(t("fixWhere")) : "「ちがう」「足りない」「わかりにくい」から選んでください"); return; }
      const d = cleanFix(target, Number(where?.value ?? -1), kind, ta.value);
      if (!d) { ta.focus(); return; }
      busy(send, true);
      try { await addDoc(col("fixes"), { ...d, by: S.uid, at: Date.now(), status: "new" }); toastBi(t("fixSent")); close(); }
      catch (e) { toast("送れませんでした"); busy(send, false); }
    } }, lab("send")) as HTMLButtonElement;
    return h("div", { id: "fixsheet" }, h("h2", null, lab("fixBtn")), kinds,
      where ? [h("p", { class: "sub" }, lab("fixWhere")), where] : null,
      ta, h("p", { class: "sub" }, lab("fixHint")), send);
  });
}

// ---------- 届いた直し（リーダー、担当者） ----------
export const fixCount = (): number => (S.role === "leader" || S.role === "admin" ? openFixes(S.fixes).length : 0);
export function fixInbox(): HTMLElement | null {
  if (S.role !== "leader" && S.role !== "admin") return null;
  const list = openFixes(S.fixes);
  if (!list.length) return null;
  return h("section", { class: "card", id: "fixinbox" }, h("h2", null, `マニュアルへの直し ${list.length}件`),
    h("p", { class: "sub" }, "スタッフが出した直しです。「入れる」と、すぐ全員のアプリに出ます。出した人の評価には使いません。"),
    h("ol", { class: "plain" }, list.map((f) => fixItem(f))));
}
function fixItem(f: Fix): HTMLElement {
  const lb = targetLabel(f), tg = targetOf(f.target);
  const base = tg.kind === "rule" ? S.rules.find((r) => r.id === tg.id)?.ja || "" : lb.part;
  const ok = canApply(S.role, f.target, [f.text, base]);
  const done = (status: "in" | "no") => updateDoc(ref(`fixes/${f.id}`), { status, doneBy: S.uid, doneAt: Date.now() });
  const no = h("button", { class: "btn ghost", "data-fixno": f.id, onclick: async () => {
    if (!confirm("この直しを見送りますか？（出した人には見送ったことが残ります）")) return;
    try { await done("no"); toast("見送りました"); } catch (e) { toast("保存できませんでした"); } } }, "見送る");
  const apply = h("button", { class: "btn", "data-fixin": f.id, onclick: () => {
    if (tg.kind === "lesson") wayAddSheet(tg.id, f);
    else { const r = S.rules.find((x) => x.id === tg.id); if (!r) { void done("no"); return; } ruleSheet(r, { hint: `${FIX_JA[f.kind]}：${f.text}`, onSaved: () => void done("in") }); }
  } }, "入れる");
  return h("li", { "data-fixitem": f.id }, h("p", null, h("b", null, lb.title)), lb.part ? h("p", { class: "sub" }, lb.part) : null,
    h("p", null, h("span", { class: "tag warn" }, FIX_JA[f.kind]), " ", f.text),
    h("p", { class: "sub" }, `${nameOf(f.by)}　${fmtDate(f.at)}`),
    ok ? h("div", { class: "row wrap" }, apply, no)
      : h("p", { class: "warnbox" }, "アレルギーなど大事な話題か、配膳の教材です。担当者が入れてください。"));
}

// ---------- この宿のやり方（教材の下） ----------
// 入れる前に、やさしい日本語に直せる。手順を選べる
export function wayAddSheet(lesson: string, f?: Fix): void {
  const l = lessonOf(lesson); if (!l) return;
  sheet((close) => {
    const where = h("select", { id: "waystep" }, h("option", { value: "-1" }, "全体"),
      l.steps.map((s, i) => h("option", { value: String(i), selected: f?.step === i }, `手順${i + 1}：${plain(s).slice(0, 30)}`))) as HTMLSelectElement;
    const ta = h("textarea", { id: "waytext", rows: "4", maxlength: String(FIX_MAX), value: f?.text || "", placeholder: "例：この宿では、枕は窓のほうに置く。" }) as HTMLTextAreaElement;
    const warn = h("p", { class: "warnbox", hidden: true }, "アレルギーの話題は、担当者だけが入れられます。");
    const save = h("button", { class: "btn wide", id: "waysave", onclick: async () => {
      const text = ta.value.trim().slice(0, FIX_MAX); if (!text) { ta.focus(); return; }
      if (!canApply(S.role, `lesson:${lesson}`, [text])) { warn.hidden = false; return; }
      busy(save, true);
      try {
        const d: Record<string, unknown> = { lesson, step: Number(where.value), text, by: S.uid, at: Date.now() };
        if (f) { d.fix = f.id; d.from = f.by; }
        await addDoc(col("ways"), d);
        if (f) await updateDoc(ref(`fixes/${f.id}`), { status: "in", doneBy: S.uid, doneAt: Date.now() });
        toast("入れました。外国人スタッフに「変わりました」と出ます"); close();
      } catch (e) { toast("保存できませんでした"); busy(save, false); }
    } }, "入れる") as HTMLButtonElement;
    return h("div", { id: "waysheet" }, h("h2", null, `この宿のやり方を足す：${plain(l.title)}`),
      f ? h("p", { class: "sub" }, `${nameOf(f.by)}さんの直し（${FIX_JA[f.kind]}）。やさしい日本語に直してから入れてください。`) : h("p", { class: "sub" }, "教材の本文は変えずに、教材の下に「この宿のやり方」として出ます。"),
      where, ta, h("p", { class: "sub" }, "今の形では、アプリの中で訳しません。短い文の、やさしい日本語で書いてください。お客様の名前や部屋番号は書きません。"), warn, save);
  });
}
// 外国人スタッフが、まだ「わかった」を押していないものがある教材
export const lessonChanged = (lesson: string): boolean => isMm() && unseenWays(S.ways, lesson, S.understood[S.uid]).length > 0;
export const changedLessonCount = (): number => (isMm() ? ALL_LESSONS.filter((l) => lessonChanged(l.id)).length : 0);

export function waysSection(l: LessonSrc): HTMLElement | null {
  const list = waysOf(S.ways, l.id), lead = S.role === "leader" || S.role === "admin";
  const hist = S.ways.filter((w) => w.lesson === l.id).sort((a, b) => b.at - a.at);
  if (!list.length && !lead) return null;
  const seen = S.understood[S.uid] || {};
  return h("section", { class: "lsec inn", id: "ways" }, h("h3", null, "🏨 ", lab("innWays")),
    list.length && isMm() ? h("p", { class: "sub" }, lab("wayJa")) : null,
    list.length ? h("ul", { class: "plain ways" }, list.map((w) => wayItem(w, l, !!seen[wayKey(w.id)]))) : h("p", { class: "sub" }, "まだありません。現場で決めているやり方を、ここに足せます。"),
    lead ? h("div", { class: "row wrap" }, h("button", { class: "btn ghost", id: "wayadd", onclick: () => wayAddSheet(l.id) }, "この宿のやり方を足す")) : null,
    lead && hist.length ? h("details", { class: "small", id: "wayhist" }, h("summary", null, `直しの記録 ${hist.length}件`),
      h("ol", { class: "plain" }, hist.map((w) => h("li", null, `${fmtDate(w.at)} ${nameOf(w.by)}が入れた${w.from ? `（${nameOf(w.from)}さんの直し）` : ""}：${w.text}`,
        w.off ? h("span", { class: "sub" }, `　→ ${fmtDate(w.offAt || 0)} ${nameOf(w.offBy || "")}が元に戻した`) : null)))) : null);
}
function wayItem(w: Way, l: LessonSrc, seen: boolean): HTMLElement {
  const mm = isMm(), lead = S.role === "leader" || S.role === "admin";
  return h("li", { "data-way": w.id },
    mm && !seen ? h("span", { class: "tag new" }, textBi(t("changed"))) : null,
    h("p", { class: "sub" }, w.step >= 0 && l.steps[w.step] ? `${plain(t("fixStep").ja)}${w.step + 1}` : plain(t("fixWhole").ja)),
    h("p", { class: "jbig", lang: "ja" }, rb(w.text)),
    h("div", { class: "row wrap" },
      h("button", { class: "btn ghost", "aria-label": "音", onclick: () => speakJa(plain(w.text)) }, "🔊"),
      mm ? (seen ? h("span", { class: "tag ok" }, textBi(t("understoodDone")))
        : btnBi(t("understood"), { class: "btn", "data-wayok": w.id, onclick: () => setDoc(ref(`understood/${S.uid}`), { [wayKey(w.id)]: Date.now() }, { merge: true }).then(() => rerender()).catch(() => toast("送れませんでした")) })) : null,
      lead && canApply(S.role, `lesson:${l.id}`, [w.text]) ? h("button", { class: "btn ghost", "data-wayoff": w.id, onclick: async () => {
        if (!confirm("このやり方を、教材から外しますか？（記録は残ります）")) return;
        try { await updateDoc(ref(`ways/${w.id}`), { off: true, offBy: S.uid, offAt: Date.now() }); toast("元に戻しました"); } catch (e) { toast("保存できませんでした"); }
      } }, "元に戻す") : null));
}

// 決まりを、前の形に戻すための一覧（決まりを直す画面の中に出す）
export function ruleHistList(r: Rule, use: (ja: string, why: string) => void): HTMLElement | null {
  const hs = S.ruleHist.filter((x) => x.rule === r.id).sort((a, b) => b.at - a.at);
  if (!hs.length) return null;
  return h("details", { class: "small", id: "rulehist" }, h("summary", null, `前の形 ${hs.length}件`),
    h("ol", { class: "plain" }, hs.map((x) => h("li", null, h("p", null, x.ja), h("p", { class: "sub" }, `${fmtDate(x.at)}まで（${nameOf(x.by)}が直す前）`),
      h("button", { class: "btn ghost", onclick: () => use(x.ja, x.why) }, "この形に戻す")))));
}
export const ruleNeedsAdmin = (r: Rule | undefined, ja: string): boolean => S.role !== "admin" && (isAllergy(ja) || (!!r && isAllergy(r.ja)));
