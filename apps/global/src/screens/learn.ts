// 教材（P0-2）。どの宿でも使える基本の10本（config/lessons.json）、確かめるクイズ、OJT（見た → いっしょにやった → 1人でできた）、スキルマップ。
// 外国人スタッフは本人の言葉の訳（はじめて開いたときにサーバーが作る）と、やさしい日本語で読む。
// クイズとOJTは、教えるためのもの。人の評価や処分には使わない（画面にも出す）。
import { deleteDoc, setDoc } from "firebase/firestore";
import { call } from "../fb";
import { S, mmMembers, ref, rerender, type LessonResult, type Ojt } from "../state";
import { h, sheet, toast } from "../ui";
import { notChecked, showSheet, speakJa, toastBi } from "../common";
import { bi, btnBi, curLang, plain, rb, t, textBi, type Key } from "../i18n";
import { runQuiz } from "../quiz";
import type { LessonSrc, LessonText } from "../lib/ai";
import cfg from "../../config/lessons.json";
import { staffLangBar } from "./start";
import { jaGuide } from "./ja";

const LESSONS = cfg.lessons as LessonSrc[];
const OJT_JA = ["", "見た", "いっしょにやった", "1人でできた"];
const OJT_KEY: Key[] = ["notYet", "ojt1", "ojt2", "ojt3"];
const NOT_EVAL = "クイズとOJTは、教えるためのものです。人の評価や処分には使いません。";
const state = { uid: "", open: "" };
const asked = new Set<string>();

const resOf = (lesson: string, uid = S.uid): LessonResult | undefined => S.lessonRes.filter((r) => r.lesson === lesson && r.uid === uid).sort((a, b) => b.at - a.at)[0];
const ojtOf = (lesson: string, uid = S.uid): Ojt | undefined => S.ojt.find((o) => o.lesson === lesson && o.uid === uid);
const who = (uid: string): string => { const ms = mmMembers(), i = ms.findIndex((m) => m.id === uid); return i < 0 ? "" : ms[i].nick || `外国人スタッフ ${i + 1}`; };
const viewLang = (): string => (S.role === "mm" ? curLang() : "ja");
// 本人の言葉の訳。教材を直して ver が上がったら、古い訳は使わない
function trOfLesson(l: LessonSrc): LessonText | null {
  const lang = viewLang(); if (lang === "ja") return null;
  const d = S.lessonTr[`${l.id}_${lang}`] as (LessonText & { ver?: number }) | undefined;
  return d && d.ver === l.ver ? d : null;
}
function ensureTr(l: LessonSrc): void {
  const lang = viewLang(), key = `${l.id}_${lang}`;
  if (lang === "ja" || trOfLesson(l) || asked.has(key)) return;
  asked.add(key);
  void call("glbLessonTr", { team: S.team, lesson: l.id, lang }).catch(() => { asked.delete(key); toastBi(t("aiFail")); });
}

export function learnScreen(): HTMLElement {
  if (state.uid !== S.uid) { state.uid = S.uid; state.open = ""; }
  const l = LESSONS.find((x) => x.id === state.open);
  return l ? lessonView(l) : listView();
}

// ---------- 一覧 ----------
function listView(): HTMLElement {
  const mm = S.role === "mm", lead = S.role === "leader" || S.role === "admin";
  const done3 = LESSONS.filter((l) => ojtOf(l.id)?.level === 3).length, quizOk = LESSONS.filter((l) => { const r = resOf(l.id); return r && r.correct === r.total; }).length;
  return h("div", { class: "view" }, mm ? staffLangBar() : null,
    h("section", { class: "hero" }, mm ? h("h1", null, bi(t("learnTitle"))) : h("h1", null, "教材"),
      mm ? bi(t("lessonBasic"), "sub") : h("p", { class: "sub" }, rb(cfg.note)),
      !mm && !cfg.checked ? h("p", { class: "tag warn" }, "中身は確認中です。宿のやり方に合わせて使ってください。") : null),
    mm ? h("section", { class: "card", id: "myskills" }, h("h2", null, bi(t("mySkills"))),
      h("p", { class: "stat" }, `${textBi(t("ojt3"))}：${done3} / ${LESSONS.length}`), h("p", { class: "stat" }, `${textBi(t("check"))} ✓：${quizOk} / ${LESSONS.length}`)) : null,
    lead ? skillMap() : null,
    h("ul", { class: "cards lessons" }, LESSONS.map((x) => {
      const r = resOf(x.id), o = ojtOf(x.id), tr = trOfLesson(x);
      return h("li", null, h("button", { class: "card lesson", "data-lesson": x.id, onclick: () => { state.open = x.id; rerender(); window.scrollTo(0, 0); } },
        h("span", { class: "licon", "aria-hidden": "true" }, x.icon),
        h("span", { class: "ltext" }, tr ? h("span", { class: "l1", lang: viewLang() }, tr.title) : null, h("span", { class: tr ? "ja sub" : "ltitle" }, rb(x.title)),
          h("span", { class: "row wrap" }, r ? h("span", { class: `tag ${r.correct === r.total ? "ok" : "warn"}` }, `✓ ${r.correct}/${r.total}`) : null,
            o ? h("span", { class: `tag lv lv${o.level}` }, mm ? textBi(t(OJT_KEY[o.level])) : OJT_JA[o.level]) : null))));
    })),
    !mm ? jaGuide() : null,
    h("p", { class: "sub" }, mm ? "" : NOT_EVAL));
}

// ---------- 1本 ----------
function lessonView(l: LessonSrc): HTMLElement {
  ensureTr(l);
  const lang = viewLang(), tr = trOfLesson(l), mm = S.role === "mm";
  const two = (key: Key, own: string | undefined, ja: string) => h("section", { class: "lsec" }, h("h3", null, mm ? bi(t(key)) : plain(t(key).ja)),
    own ? h("p", { class: "l1", lang }, own) : null, h("p", { class: own ? "ja sub" : "" }, rb(ja)));
  const list = (key: Key, own: string[] | undefined, ja: string[], cls: string) => h("section", { class: `lsec ${cls}` }, h("h3", null, mm ? bi(t(key)) : plain(t(key).ja)),
    h(cls === "steps" ? "ol" : "ul", { class: cls }, ja.map((x, i) => h("li", null, own ? h("span", { class: "l1", lang }, own[i]) : null, h("span", { class: own ? "ja sub" : "" }, rb(x))))));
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
    l.note ? h("p", { class: "warnbox" }, tr?.note ? [h("span", { class: "l1", lang }, tr.note), h("br"), ] : null, rb(l.note)) : null,
    mm ? bi(t("lessonBasic"), "sub") : h("p", { class: "sub" }, rb(cfg.note)),
    h("div", { class: "row wrap" },
      r ? h("span", { class: `tag ${r.correct === r.total ? "ok" : "warn"}` }, `✓ ${r.correct}/${r.total}`) : null,
      o ? h("span", { class: `tag lv lv${o.level}` }, mm ? textBi(t(OJT_KEY[o.level])) : OJT_JA[o.level]) : null),
    btnBi(t("check"), { class: "btn wide", id: "lquiz", onclick: () => runQuiz(l.quiz.map((q, i) => ({ ...q, tr: tr?.quiz[i] })), (_picks, correct) => {
      void setDoc(ref(`lessonResults/${l.id}_${S.uid}`), { uid: S.uid, lesson: l.id, correct, total: l.quiz.length, at: Date.now() })
        .then(() => toastBi(t("quizDone"))).catch(() => toast("送れませんでした"));
    }) }));
}

// ---------- スキルマップ（現場リーダー、担当者） ----------
function skillMap(): HTMLElement {
  const ms = mmMembers();
  return h("section", { class: "card", id: "skillmap" }, h("h2", null, "スキルマップ"),
    h("p", { class: "sub" }, "マスを押すと、OJTを記録できます（見た → いっしょにやった → 1人でできた）。✓ は本人のクイズの結果です。"),
    ms.length ? ms.map((m) => h("div", { class: "skill" }, h("p", { class: "sname" }, who(m.id),
      h("span", { class: "sub" }, `　1人でできた ${LESSONS.filter((l) => ojtOf(l.id, m.id)?.level === 3).length}/${LESSONS.length}`)),
      h("div", { class: "cells" }, LESSONS.map((l, i) => { const o = ojtOf(l.id, m.id), r = resOf(l.id, m.id);
        return h("button", { class: `cell lv${o?.level || 0}`, "data-cell": `${m.id}:${l.id}`, title: plain(l.title), "aria-label": `${who(m.id)} ${plain(l.title)} ${o ? OJT_JA[o.level] : "まだ"}`, onclick: () => ojtSheet(m.id, l) },
          h("span", null, String(i + 1)), r && r.correct === r.total ? h("i", null, "✓") : null); })))) : h("p", { class: "empty" }, "外国人スタッフは、まだいません。"),
    h("ol", { class: "legend" }, LESSONS.map((l, i) => h("li", null, `${i + 1}. ${plain(l.title)}`))),
    h("p", { class: "sub" }, NOT_EVAL));
}
function ojtSheet(uid: string, l: LessonSrc): void {
  sheet((close) => {
    const save = async (level: 0 | 1 | 2 | 3) => {
      try { if (level) await setDoc(ref(`ojt/${l.id}_${uid}`), { uid, lesson: l.id, level, by: S.uid, at: Date.now() }); else await deleteDoc(ref(`ojt/${l.id}_${uid}`)); toast("記録しました"); close(); }
      catch (e) { toast("記録できませんでした"); }
    };
    const cur = ojtOf(l.id, uid)?.level || 0, r = resOf(l.id, uid);
    return h("div", { id: "ojtsheet" }, h("h2", null, `${who(uid)}：${plain(l.title)}`),
      h("p", { class: "sub" }, r ? `クイズ ${r.correct}/${r.total}` : "クイズはまだです"),
      h("div", { class: "choices" }, ([1, 2, 3] as const).map((lv) => h("button", { class: `btn ${cur === lv ? "" : "ghost"}`, "data-lv": String(lv), onclick: () => save(lv) }, OJT_JA[lv])),
        cur ? h("button", { class: "btn ghost", onclick: () => save(0) }, "記録を消す") : null));
  });
}
