// 教材（P0-2）。どの宿でも使える基本の10本（config/lessons.json）、確かめるクイズ、OJT（見た → いっしょにやった → 1人でできた）、スキルマップ。
// 外国人スタッフは本人の言葉の訳（はじめて開いたときにサーバーが作る）と、やさしい日本語で読む。
// クイズとOJTは、教えるためのもの。人の評価や処分には使わない（画面にも出す）。
import { lessonShort } from "../lib/lessonShort";
import { staffLine } from "./staffLine";
import { deleteDoc, setDoc } from "firebase/firestore";
import { call } from "../fb";
import { S, mmMembers, ref, rerender, type LessonResult, type Ojt } from "../state";
import { h, sheet, toast, tip } from "../ui";
import { notChecked, showSheet, speakJa, toastBi } from "../common";
import { SERVER } from "../plan";
import { bundledLessonTr } from "../lessonTr";
import { bi, btnBi, curLang, plain, rb, t, textBi, type Key } from "../i18n";
import { runCheck } from "../quiz";
import { CAT_JA, CAT_MARK, CAT_NEXT, catOf, tally, type Cat } from "../lib/understand";
import type { LessonSrc, LessonText } from "../lib/ai";
import cfg from "../../config/lessons.json";
import { ALL_LESSONS, PACK, innAdd, innAddTr, isInnLesson } from "../innPack";
import { staffLangBar } from "./start";
import { jaGuide } from "./ja";
import { fixButton, lessonChanged, waysSection } from "./fixes";
import { stepVideo, videoTools } from "./video";

const OJT_JA = ["", "見た", "いっしょにやった", "1人でできた"];
const OJT_KEY: Key[] = ["notYet", "ojt1", "ojt2", "ojt3"];
const NOT_EVAL = "クイズとOJTは、教えるためのものです。人の評価や処分には使いません。";
const CAT_KEY: Record<Cat, Key> = { ok: "catOk", lang: "catLang", work: "catWork", again: "catAgain" };
const state = { uid: "", open: "" };
const asked = new Set<string>();

const resOf = (lesson: string, uid = S.uid): LessonResult | undefined => S.lessonRes.filter((r) => r.lesson === lesson && r.uid === uid).sort((a, b) => b.at - a.at)[0];
const ojtOf = (lesson: string, uid = S.uid): Ojt | undefined => S.ojt.find((o) => o.lesson === lesson && o.uid === uid);
// 本人の見立て（23章8の1）。ずれは2つだけ見る：本人◎でOJTがまだ（いっしょに確かめる）、本人△でOJTは1人でできた（できていると伝える）
const SELF_KEY: Key[] = ["notYet", "self1", "self2", "self3"];
const SELF_JA = ["", "△ まだ不安", "○ だいたいできる", "◎ 1人でできる"];
const selfOf = (lesson: string, uid = S.uid) => S.selfs.find((x) => x.lesson === lesson && x.uid === uid);
const gapOf = (lesson: string, uid = S.uid): "check" | "good" | "" => {
  const me = selfOf(lesson, uid)?.level || 0, o = ojtOf(lesson, uid)?.level || 0;
  return me === 3 && o < 3 ? "check" : me === 1 && o === 3 ? "good" : "";
};
const who = (uid: string): string => { const ms = mmMembers(), i = ms.findIndex((m) => m.id === uid); return i < 0 ? "" : ms[i].nick || `外国人スタッフ ${i + 1}`; };
const viewLang = (): string => (S.role === "mm" ? curLang() : "ja");
// 本人の言葉の訳。教材を直して ver が上がったら、古い訳は使わない
function trOfLesson(l: LessonSrc): LessonText | null {
  const lang = viewLang(); if (lang === "ja") return null;
  const d = S.lessonTr[`${l.id}_${lang}`] as (LessonText & { ver?: number }) | undefined;
  return d && d.ver === l.ver ? d : bundledLessonTr(l.id, lang, l.ver);
}
function ensureTr(l: LessonSrc): void {
  const lang = viewLang(), key = `${l.id}_${lang}`;
  if (lang === "ja" || trOfLesson(l) || asked.has(key) || !SERVER) return; // 無料の形では、前もって作った訳だけ
  asked.add(key);
  void call("glbLessonTr", { team: S.team, lesson: l.id, lang }).catch(() => { asked.delete(key); toastBi(t("aiFail")); });
}

export function learnScreen(): HTMLElement {
  if (state.uid !== S.uid) { state.uid = S.uid; state.open = ""; }
  const l = ALL_LESSONS.find((x) => x.id === state.open);
  return l ? lessonView(l) : listView();
}

// ---------- 一覧 ----------
function listView(): HTMLElement {
  const mm = S.role === "mm", lead = S.role === "leader" || S.role === "admin";
  const done3 = ALL_LESSONS.filter((l) => ojtOf(l.id)?.level === 3).length, quizOk = ALL_LESSONS.filter((l) => { const r = resOf(l.id); return r && r.correct === r.total; }).length;
  return h("div", { class: "view" }, mm ? staffLangBar() : null,
    h("section", { class: "hero" }, mm ? h("h1", null, bi(t("learnTitle"))) : h("h1", null, "教材"),
      tip(mm ? bi(t("lessonBasic")) : rb(cfg.note)),
      !mm && !cfg.checked ? h("p", { class: "tag warn" }, "中身は確認中です。宿のやり方に合わせて使ってください。") : null),
    mm ? h("section", { class: "card", id: "myskills" }, h("h2", null, bi(t("mySkills"))),
      h("ol", { class: "bars prog" }, ([[t("ojt3"), done3], [t("check"), quizOk]] as const).map(([k, n]) => h("li", null, h("span", { class: "lbl" }, bi(k)), h("span", { class: "bar" }, h("i", { style: `width:${(n / ALL_LESSONS.length) * 100}%` })), h("span", { class: "num" }, `${n}/${ALL_LESSONS.length}`)))),
      mySelf()) : null,
    lead ? toTeach() : null,
    lead ? skillMap() : null,
    S.role === "admin" ? selfGaps() : null,
    h("ul", { class: "cards lessons" }, ALL_LESSONS.map((x) => {
      const r = resOf(x.id), o = ojtOf(x.id), tr = trOfLesson(x);
      return h("li", null, h("button", { class: "card lesson", "data-lesson": x.id, onclick: () => { state.open = x.id; rerender(); window.scrollTo(0, 0); } },
        h("span", { class: "licon", "aria-hidden": "true" }, x.icon),
        h("span", { class: "ltext" }, tr ? h("span", { class: "l1", lang: viewLang() }, tr.title) : null, h("span", { class: tr ? "ja sub" : "ltitle" }, rb(x.title)),
          h("span", { class: "row wrap" }, lessonChanged(x.id) ? h("span", { class: "tag new" }, textBi(t("changed"))) : null, isInnLesson(x.id) ? h("span", { class: "tag", "data-inn": "1" }, `🏨 ${PACK.inn}`) : null, r ? catTag(r) : null,
            o ? h("span", { class: `tag lv lv${o.level}` }, mm ? textBi(t(OJT_KEY[o.level])) : OJT_JA[o.level]) : null))));
    })),
    !mm ? jaGuide() : null,
    mm ? null : tip(NOT_EVAL));
}

// ---------- 1本 ----------
function lessonView(l: LessonSrc): HTMLElement {
  ensureTr(l);
  const lang = viewLang(), tr = trOfLesson(l), mm = S.role === "mm";
  const two = (key: Key, own: string | undefined, ja: string) => h("section", { class: "lsec" }, h("h3", null, mm ? bi(t(key)) : plain(t(key).ja)),
    own ? h("p", { class: "l1", lang }, own) : null, h("p", { class: own ? "ja sub" : "" }, rb(ja)));
  // 手順には、貼ってあれば「手本の動画」を出す。リーダーと担当者には、動画を貼るボタン
  const list = (key: Key, own: string[] | undefined, ja: string[], cls: string) => h("section", { class: `lsec ${cls}` }, h("h3", null, mm ? bi(t(key)) : plain(t(key).ja)),
    h(cls === "steps" ? "ol" : "ul", { class: cls }, ja.map((x, i) => h("li", null, own ? h("span", { class: "l1", lang }, own[i]) : null, h("span", { class: own ? "ja sub" : "" }, rb(x)), cls === "steps" ? stepVideo(l.id, i) : null))),
    cls === "steps" ? videoTools(l) : null);
  const r = resOf(l.id), o = ojtOf(l.id);
  const back = mm ? btnBi(t("back"), { class: "btn ghost", id: "lback", onclick: () => { state.open = ""; rerender(); } }) : h("button", { class: "btn ghost", id: "lback", onclick: () => { state.open = ""; rerender(); } }, "← 一覧にもどる");
  return h("div", { class: "view", "data-open": l.id }, mm ? staffLangBar() : null, back,
    h("section", { class: "hero" }, h("p", { class: "licon big" }, l.icon),
      tr ? h("h1", { class: "l1", lang }, tr.title) : null, h(tr ? "p" : "h1", { class: tr ? "ja" : "" }, rb(l.title)),
      lang !== "ja" && !tr ? h("p", { class: "sub" }, textBi(t("translating"))) : null,
      tr ? h("p", { class: "tag warn" }, textBi(t("aiTr"))) : null, tr ? notChecked() : null),
    two("goal", tr?.goal, l.goal),
    list("stepsT", tr?.steps, l.steps, "steps"),
    list("okT", tr?.ok, l.ok, "oks"),
    list("ngT", tr?.ng, l.ng, "ngs"),
    two("whyT", tr?.why, l.why),
    h("section", { class: "lsec phrase" }, h("h3", null, mm ? bi(t("phraseT")) : "使う言葉"),
      h("p", { class: "jbig" }, rb(l.phrase)), tr ? h("p", { class: "l1", lang }, tr.phrase) : null,
      h("div", { class: "row" }, h("button", { class: "btn ghost", "aria-label": "音", onclick: () => speakJa(plain(l.phrase)) }, "🔊"),
        btnBi(t("show"), { class: "btn ghost", onclick: () => showSheet(plain(l.phrase), "ja", tr?.phrase || "", lang) }))),
    innAdd(l.id) ? h("section", { class: "lsec inn", id: "innadd" }, h("h3", null, `🏨 ${PACK.inn}`),
      innAddTr(l.id, lang) && lang !== "ja" ? h("p", { class: "l1", lang }, innAddTr(l.id, lang)) : null, h("p", { class: innAddTr(l.id, lang) && lang !== "ja" ? "ja sub" : "" }, rb(innAdd(l.id)))) : null,
    waysSection(l),
    l.note ? h("p", { class: "warnbox" }, tr?.note ? [h("span", { class: "l1", lang }, tr.note), h("br"), ] : null, rb(l.note)) : null,
    tip(mm ? bi(t("lessonBasic")) : rb(cfg.note)),
    r && mm ? h("p", { class: catOf(r) === "ok" ? "ok" : "warnbox", id: "mycat" }, bi(t(CAT_KEY[catOf(r)]))) : null,
    h("div", { class: "row wrap" },
      r ? catTag(r) : null,
      o ? h("span", { class: `tag lv lv${o.level}` }, mm ? textBi(t(OJT_KEY[o.level])) : OJT_JA[o.level]) : null,
      S.role === "leader" || S.role === "admin" ? null : fixButton(`lesson:${l.id}`, l.steps)),
    mm ? selfPick(l) : null,
    btnBi(t("check"), { class: "btn wide", id: "lquiz", onclick: () => runCheck(l.quiz.map((q, i) => ({ ...q, tr: tr?.quiz[i] })), (x) => {
      // 1回目（日本語だけ）と2回目（本人の言葉）の答えを両方残す。日本の側は「どこだけ教えればいいか」を見る
      const d: Record<string, unknown> = { uid: S.uid, lesson: l.id, correct: x.correct, total: l.quiz.length, at: Date.now(), ja: x.ja, lang: x.own ? viewLang() : "ja", cat: x.cat };
      if (x.own) d.own = x.own;
      void setDoc(ref(`lessonResults/${l.id}_${S.uid}`), d).then(() => rerender()).catch(() => toast("送れませんでした"));
    }, speakJa) }));
}
// 結果の印。前の形（正解の数だけ）は、全部正解なら ✓
function catTag(r: LessonResult): HTMLElement {
  const c = catOf(r), mm = S.role === "mm";
  return h("span", { class: `tag ${c === "ok" ? "ok" : "warn"}`, "data-cat": c }, mm ? `${r.correct === r.total ? "✓" : "…"} ${r.correct}/${r.total}` : `${CAT_MARK[c]} ${CAT_JA[c]}`);
}

// ---------- 教えるところ（現場リーダー、担当者） ----------
// 先輩がアプリを渡すだけで基本は伝わり、伝わっていないところだけが見える。主語は人ではなく教材。
function toTeach(): HTMLElement {
  const ms = mmMembers(), uids = ms.map((m) => m.id);
  const rows = ALL_LESSONS.map((l, i) => ({ l, i, n: tally(S.lessonRes, l.id, uids) }));
  const okN = rows.reduce((a, r) => a + r.n.ok, 0), needN = rows.reduce((a, r) => a + r.n.lang + r.n.work + r.n.again, 0), noneN = rows.reduce((a, r) => a + r.n.none, 0);
  const min = okN * (cfg.teachMin || 0), hours = Math.round(min / 6) / 10;
  const names = (l: LessonSrc, c: Cat) => ms.filter((m) => { const r = resOf(l.id, m.id); return r && catOf(r) === c; }).map((m) => who(m.id)).join("、");
  const need = rows.filter((r) => r.n.lang + r.n.work + r.n.again > 0).sort((a, b) => (b.n.work * 2 + b.n.lang + b.n.again) - (a.n.work * 2 + a.n.lang + a.n.again));
  return h("section", { class: "card", id: "toteach" }, h("h2", null, "教えるところ"),
    tip(h("p", null, "同じ問いを、日本語だけと本人の言葉で2回たずねています。伝わった教材は、口で説明しなくて大丈夫です。下の教材だけ教えてください。"),
      h("ol", { class: "legend" }, (["work", "lang", "again"] as const).map((c) => h("li", null, `${CAT_MARK[c]} ${CAT_NEXT[c]}`))),
      h("p", null, `説明を省けた時間の目安は、伝わった件数 × 1本 ${cfg.teachMin}分（仮の値）です。`), h("p", null, NOT_EVAL)),
    ms.length ? [
      h("div", { class: "row wrap stats" }, h("p", { class: "stat", id: "tt-ok" }, `伝わった ${okN}件`), h("p", { class: "stat", id: "tt-need" }, `教えるところ ${needN}件`),
        h("p", { class: "stat", id: "tt-min" }, `説明を省けた時間（目安） ${hours}時間`)),
      need.length ? h("ol", { class: "plain", id: "tt-list" }, need.map(({ l, n }) => h("li", { "data-teach": l.id },
        h("b", null, `${l.icon} ${plain(l.title)}`),
        ([["work", n.work], ["lang", n.lang], ["again", n.again]] as [Cat, number][]).filter(([, k]) => k).map(([c, k]) => h("p", { class: "small" }, `${CAT_MARK[c]} ${CAT_JA[c]} ${k}人：${names(l, c)}`)))))
        : h("p", { class: "ok" }, okN ? "いま、教えるところはありません。" : "まだ結果がありません。"),
      noneN ? h("p", { class: "sub", id: "tt-none" }, `まだ確かめていない ${noneN}件`) : null,
    ] : h("p", { class: "empty" }, "外国人スタッフは、まだいません。"));
}

// ---------- スキルマップ（現場リーダー、担当者） ----------
function skillMap(): HTMLElement {
  const ms = mmMembers();
  return h("section", { class: "card", id: "skillmap" }, h("h2", null, "スキルマップ"),
    tip("マスを押すと、OJTを記録できます（見た → いっしょにやった → 1人でできた）。小さな印は確かめの結果です（✓ 伝わった、日 日本語が課題、仕 やり方が課題、？ もう一度）。", h("p", null, NOT_EVAL)),
    ms.length ? ms.map((m) => h("div", { class: "skill" }, h("p", { class: "sname" }, who(m.id),
      " ", staffLine(m.id)),
      h("div", { class: "cells" }, ALL_LESSONS.map((l, i) => { const o = ojtOf(l.id, m.id), r = resOf(l.id, m.id);
        return h("button", { class: `cell lv${o?.level || 0}`, "data-cell": `${m.id}:${l.id}`, title: plain(l.title), "aria-label": `${who(m.id)} ${plain(l.title)} ${o ? OJT_JA[o.level] : "まだ"}`, onclick: () => ojtSheet(m.id, l) },
          h("span", { class: "cno" }, String(i + 1)), h("span", { class: "cname" }, lessonShort(l.id, l.title)), r ? h("i", { "data-cat": catOf(r) }, CAT_MARK[catOf(r)]) : null); })))) : h("p", { class: "empty" }, "外国人スタッフは、まだいません。"),
    h("details", null, h("summary", null, "番号と教材"), h("ol", { class: "legend" }, ALL_LESSONS.map((l, i) => h("li", null, `${i + 1}. ${plain(l.title)}`)))));
}
// ---------- 本人の見立て（23章8の1） ----------
const lessonName = (l: LessonSrc): (HTMLElement | null)[] => { const tr = trOfLesson(l); return [tr ? h("span", { class: "l1", lang: viewLang() }, tr.title) : null, h("span", { class: tr ? "ja sub" : "" }, rb(l.title))]; };
function selfPick(l: LessonSrc): HTMLElement {
  const cur = selfOf(l.id)?.level || 0;
  const save = (level: 1 | 2 | 3) => { void setDoc(ref(`selfs/${l.id}_${S.uid}`), { uid: S.uid, lesson: l.id, level, at: Date.now() }).then(() => rerender()).catch(() => toast("保存できませんでした")); };
  return h("section", { class: "lsec", id: "myself" }, h("h3", null, bi(t("selfT"))),
    h("div", { class: "choices self" }, ([1, 2, 3] as const).map((lv) => btnBi(t(SELF_KEY[lv]), { class: `btn ${cur === lv ? "" : "ghost"}`, "data-self": String(lv), "aria-pressed": cur === lv ? "true" : "false", onclick: () => save(lv) }))),
    tip(bi(t("selfNote"))));
}
function mySelf(): HTMLElement | null {
  const done = ALL_LESSONS.filter((l) => ojtOf(l.id)?.level === 3 && gapOf(l.id) !== "good"), check = ALL_LESSONS.filter((l) => gapOf(l.id) === "check"), good = ALL_LESSONS.filter((l) => gapOf(l.id) === "good");
  if (!done.length && !check.length && !good.length) return null;
  const part = (id: string, key: Key, ls: LessonSrc[], cls: string) => ls.length ? h("div", { id, class: `selfpart ${cls}` }, h("h3", null, bi(t(key))), h("ol", { class: "plain small" }, ls.map((l) => h("li", { "data-lesson": l.id }, `${l.icon} `, ...lessonName(l))))) : null;
  return h("div", { id: "myselfsum" }, part("selfdone", "selfDone", done, "ok"), part("selfgood", "selfGood", good, "ok"), part("selfcheck", "selfCheck", check, ""));
}
// 担当者だけ：本人の見立てと先輩の記録のちがい。ずれのある教材だけ
function selfGaps(): HTMLElement {
  const ms = mmMembers(), rows = ms.map((m) => ({ m, g: ALL_LESSONS.filter((l) => gapOf(l.id, m.id)), n: S.selfs.filter((x) => x.uid === m.id).length }));
  const any = rows.some((r) => r.g.length);
  return h("section", { class: "card", id: "selfgaps" }, h("h2", null, "本人の見立てとのちがい"),
    tip(h("p", null, "外国人スタッフは、教材ごとに自分で ◎（1人でできる）○（だいたい）△（まだ不安）をつけます。OJTの記録とずれがある教材だけを出します。"),
      h("ol", { class: "legend" }, h("li", null, "1. 本人は◎、OJTはまだ：いっしょにやって確かめる。"), h("li", null, "2. 本人は△、OJTは1人でできた：できていると伝える。")),
      h("p", null, "本人の画面には、先に「できるようになったこと」を出します。現場リーダーには見せません。"), h("p", null, NOT_EVAL)),
    !ms.length ? h("p", { class: "empty" }, "外国人スタッフは、まだいません。")
      : !any ? h("p", { class: "ok" }, S.selfs.length ? "いま、ずれはありません。" : "まだ見立てがありません。")
      : h("ol", { class: "plain" }, rows.filter((r) => r.g.length).map(({ m, g, n }) => h("li", { "data-gapuid": m.id }, h("b", null, who(m.id)), h("span", { class: "sub" }, `（見立て ${n}本）`),
        g.map((l) => { const k = gapOf(l.id, m.id), o = ojtOf(l.id, m.id)?.level || 0;
          return h("p", { class: "small", "data-gap": `${m.id}:${l.id}` }, `${l.icon} ${plain(l.title)}：本人 ${SELF_JA[selfOf(l.id, m.id)?.level || 0]}／OJT ${o ? OJT_JA[o] : "まだ"} → ${k === "check" ? "いっしょにやって確かめる" : "できていると伝える"}`); })))));
}

function ojtSheet(uid: string, l: LessonSrc): void {
  sheet((close) => {
    const save = async (level: 0 | 1 | 2 | 3) => {
      try { if (level) await setDoc(ref(`ojt/${l.id}_${uid}`), { uid, lesson: l.id, level, by: S.uid, at: Date.now() }); else await deleteDoc(ref(`ojt/${l.id}_${uid}`)); toast("記録しました"); close(); }
      catch (e) { toast("記録できませんでした"); }
    };
    const cur = ojtOf(l.id, uid)?.level || 0, r = resOf(l.id, uid);
    return h("div", { id: "ojtsheet" }, h("h2", null, `${who(uid)}：${plain(l.title)}`),
      h("p", { class: "sub" }, r ? `確かめ：${CAT_JA[catOf(r)]}${r.ja ? `（日本語だけ ${r.ja.filter((p, k) => p === l.quiz[k]?.answer).length}/${r.total}` + (r.own ? `、本人の言葉 ${r.correct}/${r.total}）` : "）") : ""}` : "確かめはまだです"),
      h("div", { class: "choices" }, ([1, 2, 3] as const).map((lv) => h("button", { class: `btn ${cur === lv ? "" : "ghost"}`, "data-lv": String(lv), onclick: () => save(lv) }, OJT_JA[lv])),
        cur ? h("button", { class: "btn ghost", onclick: () => save(0) }, "記録を消す") : null));
  });
}
