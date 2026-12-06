// 確かめるクイズ（指示と教材で同じものを使う）。1問ずつ答え合わせをする。まちがえても先に進める（試験ではない）。
// 日本語の問題と選択肢は、ふりがなの印（漢字{よみ}）があってもよい。tr は本人の言葉の訳（なければ日本語だけ）。
import { h, sheet } from "./ui";
import { bi, btnBi, curLang, plain, rb, t } from "./i18n";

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
