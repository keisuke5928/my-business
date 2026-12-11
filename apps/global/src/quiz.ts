// 確かめるクイズ（指示と教材で同じものを使う）。1問ずつ答え合わせをする。まちがえても先に進める（試験ではない）。
// 日本語の問題と選択肢は、ふりがなの印（漢字{よみ}）があってもよい。tr は本人の言葉の訳（なければ日本語だけ）。
import { h, sheet } from "./ui";
import { bi, btnBi, curLang, plain, rb, t } from "./i18n";
import { DONT_KNOW, classify, countDontKnow, countRight, type Cat } from "./lib/understand";

export interface QuizQ { q: string; choices: string[]; answer: number; tr?: { q: string; choices: string[] } }
export function runQuiz(items: QuizQ[], onDone: (picks: number[], correct: number) => void): void {
  const lang = curLang(), picks: number[] = [];
  sheet((close) => {
    const box = h("div", { id: "quizbox" });
    const step = (i: number): void => {
      box.textContent = "";
      if (i >= items.length) { close(); onDone(picks, picks.filter((p, k) => p === items[k].answer).length); return; }
      const q = items[i], qt = lang !== "ja" ? q.tr : undefined;
      box.append(h("div", null, h("p", { class: "sub" }, `${i + 1} / ${items.length}`),
        qt ? h("p", { class: "l1 big", lang }, qt.q) : null, h("p", { class: qt ? "ja" : "jbig" }, rb(q.q))),
        h("div", { class: "choices" }, q.choices.map((c, k) => h("button", { class: "btn ghost choice", "data-choice": String(k), onclick: () => answer(i, k) },
          qt ? h("span", { class: "l1", lang }, qt.choices[k]) : null, h("span", { class: "ja" }, rb(c))))));
    };
    const answer = (i: number, k: number): void => {
      if (picks[i] !== undefined) return;
      picks[i] = k; const q = items[i], qt = lang !== "ja" ? q.tr : undefined, ok = k === q.answer;
      box.querySelectorAll<HTMLButtonElement>(".choice").forEach((b, j) => { b.disabled = true; if (j === q.answer) b.classList.add("right"); else if (j === k) b.classList.add("wrong"); });
      const right = plain(q.choices[q.answer]);
      box.append(h("p", { class: ok ? "ok" : "warnbox", id: "quizfb" }, ok ? bi(t("quizRight")) : [bi(t("quizWrong")), " ", qt ? `${qt.choices[q.answer]}（${right}）` : right]),
        btnBi(t("next"), { class: "btn wide", id: "quiznext", onclick: () => step(i + 1) }));
    };
    step(0);
    return h("div", null, h("h2", null, bi(t("quizTitle"))), box);
  });
}

// 教材の確かめ（2回）。1回目は日本語だけ（答え合わせはしない）、2回目は本人の言葉で同じ問い（1問ずつ答え合わせ）。
// 本人の言葉の訳がないとき、本人が「にほんご」を選んでいるときは、日本語の1回だけ。どちらも「わかりません」を選べる。
// 終わったら、本人の言葉で結果を出す。評価には使わないことも出す。
export interface CheckResult { ja: number[]; own: number[] | null; correct: number; cat: Cat }
export function runCheck(items: QuizQ[], onDone: (r: CheckResult) => void, speak?: (s: string) => void): void {
  const lang = curLang(), two = lang !== "ja" && items.every((q) => q.tr), ans = items.map((q) => q.answer);
  const ja: number[] = [], own: number[] = [];
  sheet((close) => {
    const box = h("div", { id: "quizbox" });
    const intro = (key: "chkIntro1" | "chkIntro2", go: () => void): void => {
      box.textContent = "";
      box.append(h("p", { class: "big" }, bi(t(key))), btnBi(t("next"), { class: "btn wide", id: "chknext", onclick: go }));
    };
    // 1回目（または日本語だけの1回）：日本語だけを出す。two のときは答え合わせをしない
    const jaStep = (i: number): void => {
      box.textContent = "";
      if (i >= items.length) { if (two) intro("chkIntro2", () => ownStep(0)); else finish(); return; }
      const q = items[i], pick = (k: number) => {
        if (ja[i] !== undefined) return; ja[i] = k;
        if (two) { jaStep(i + 1); return; }
        feedback(q, k, null, () => jaStep(i + 1));
      };
      box.append(h("div", null, h("p", { class: "sub" }, `${two ? textJa("chkJa") + "　" : ""}${i + 1} / ${items.length}`), h("p", { class: "jbig", lang: "ja" }, rb(q.q)),
        speak ? h("button", { class: "btn ghost", "aria-label": "音", onclick: () => speak(plain(q.q)) }, "🔊") : null),
        h("div", { class: "choices" }, q.choices.map((c, k) => h("button", { class: "btn ghost choice", "data-choice": String(k), lang: "ja", onclick: () => pick(k) }, h("span", { class: "ja" }, rb(c)))),
          btnBi(t("dontKnow"), { class: "btn ghost choice dk", "data-choice": "dk", onclick: () => pick(DONT_KNOW) })));
    };
    // 2回目：本人の言葉で（日本語も小さく）。1問ずつ答え合わせ
    const ownStep = (i: number): void => {
      box.textContent = "";
      if (i >= items.length) { finish(); return; }
      const q = items[i], qt = q.tr!, pick = (k: number) => { if (own[i] !== undefined) return; own[i] = k; feedback(q, k, qt, () => ownStep(i + 1)); };
      box.append(h("div", null, h("p", { class: "sub" }, `${textJa("chkOwn")}　${i + 1} / ${items.length}`), h("p", { class: "l1 big", lang }, qt.q), h("p", { class: "ja" }, rb(q.q))),
        h("div", { class: "choices" }, q.choices.map((c, k) => h("button", { class: "btn ghost choice", "data-choice": String(k), onclick: () => pick(k) },
          h("span", { class: "l1", lang }, qt.choices[k]), h("span", { class: "ja" }, rb(c)))),
          btnBi(t("dontKnow"), { class: "btn ghost choice dk", "data-choice": "dk", onclick: () => pick(DONT_KNOW) })));
    };
    const feedback = (q: QuizQ, k: number, qt: QuizQ["tr"] | null, next: () => void): void => {
      const ok = k === q.answer;
      box.querySelectorAll<HTMLButtonElement>(".choice").forEach((b) => { b.disabled = true; const j = Number(b.dataset.choice); if (j === q.answer) b.classList.add("right"); else if (j === k) b.classList.add("wrong"); });
      const right = plain(q.choices[q.answer]);
      box.append(h("p", { class: ok ? "ok" : "warnbox", id: "quizfb" }, ok ? bi(t("quizRight")) : [bi(t("quizWrong")), " ", qt ? `${qt.choices[q.answer]}（${right}）` : right]),
        btnBi(t("next"), { class: "btn wide", id: "quiznext", onclick: next }));
    };
    const finish = (): void => {
      const r: CheckResult = { ja, own: two ? own : null, correct: countRight(ans, two ? own : ja), cat: classify(ans, ja, two ? own : null) };
      const catKey = ({ ok: "catOk", lang: "catLang", work: "catWork", again: "catAgain" } as const)[r.cat], dk = countDontKnow(ja) + countDontKnow(own);
      onDone(r); // 保存は、結果を見せる前に（窓の外を押して閉じても残る）
      box.textContent = "";
      box.append(h("div", { id: "chkres", "data-cat": r.cat },
        h("p", { class: "stat" }, bi(t("chkJa")), `：${countRight(ans, ja)} / ${items.length}`),
        two ? h("p", { class: "stat" }, bi(t("chkOwn")), `：${countRight(ans, own)} / ${items.length}`) : null,
        h("p", { class: r.cat === "ok" ? "ok" : "warnbox" }, bi(t(catKey))),
        dk ? h("p", { class: "ok" }, bi(t("dkPraise"))) : null,
        h("p", { class: "sub" }, bi(t("chkNotEval"))),
        btnBi(t("close"), { class: "btn wide", id: "chkclose", onclick: close })));
    };
    jaStep(0);
    return h("div", null, h("h2", null, bi(t("quizTitle"))), box);
  });
}
const textJa = (k: "chkJa" | "chkOwn"): string => plain(t(k).l || t(k).ja);
