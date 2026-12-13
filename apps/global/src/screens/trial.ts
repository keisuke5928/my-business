// お試しの結果のまとめ（23章1の7の20、26章）。お試しが終わる7日前から、担当者（支配人）の「今日」に出す。
// 今あるデータだけで作る（お金のかかる仕組みは使わない）。名前は出さず、人数と件数だけ。続けるかどうかは宿が決める。
import { isOk, isUnsure } from "../lib/brief";
import { S, mmMembers, readOf, recipientsOf, understoodCount } from "../state";
import { h, tip } from "../ui";
import { daysLeft, pct, summaryOpen, trialStart, weekRows, inTrial, TRIAL_MM } from "../lib/trial";

const md = (ms: number) => { const d = new Date(ms); return `${d.getMonth() + 1}月${d.getDate()}日`; };

export function trialSummary(now = Date.now()): HTMLElement | null {
  const ti = S.teamInfo; if (!summaryOpen(ti, now) || !inTrial(ti)) return null;
  const start = trialStart(ti), mm = new Set(mmMembers().map((m) => m.id));
  // 今日の指示書：あて先（今いる外国人スタッフ）ごとに、了解したか、「分からない」を押したか
  const stats = S.instrs.filter((x) => x.brief && x.at >= start).map((x) => {
    const rs = recipientsOf(x).filter((u) => mm.has(u)), reads = rs.map((u) => readOf(x.id, u));
    return { at: x.at, n: rs.length, ok: reads.filter(isOk).length, unsure: reads.filter(isUnsure).length };
  });
  const rows = weekRows(start, stats);
  // 教材：1人1教材の一番新しい確かめ。OJT：「1人でできた」
  const latest = new Map<string, string>();
  for (const r of [...S.lessonRes].sort((a, b) => a.at - b.at)) if (mm.has(r.uid) && r.at >= start) latest.set(`${r.uid}_${r.lesson}`, r.cat || "");
  const okLessons = [...latest.values()].filter((c) => c === "ok").length;
  const alone = new Set(S.ojt.filter((o) => mm.has(o.uid) && o.level === 3 && o.at >= start).map((o) => `${o.uid}_${o.lesson}`)).size;
  const n = mm.size, ruleRate = S.rules.length && n ? pct(S.rules.reduce((a, r) => a + understoodCount(r.id), 0), S.rules.length * n) : -1;
  const left = daysLeft(ti, now);
  return h("section", { class: "card", id: "trialsum" },
    h("h2", null, "お試しの結果のまとめ"),
    tip("お試しのあいだの記録から作りました。名前は出していません。この数字は、教え方を良くするためのものです。人の評価や契約には使いません。"),
    h("p", { class: "sub" }, left ? `お試しは ${md(ti.trialUntil)} まで（あと${left}日）。外国人スタッフ ${n}人（お試しは${TRIAL_MM}人まで）` : `お試しは ${md(ti.trialUntil)} で終わりました。外国人スタッフ ${n}人`),
    rows.length ? h("table", { class: "moodtable", id: "trialweeks" },
      h("tr", null, h("th", null, "週"), h("th", null, "指示書"), h("th", null, "了解"), h("th", null, "「分からない」")),
      rows.map((r) => h("tr", null, h("td", null, `${r.week + 1}週目`), h("td", null, `${r.sent}枚`), h("td", null, `${pct(r.ok, r.n)}%`), h("td", { class: r.unsure ? "low" : "" }, `${r.unsure}回`))))
      : h("p", { class: "empty" }, "お試しのあいだに送った指示書は、まだありません。"),
    h("ul", { class: "plain", id: "trialnums" },
      h("li", null, "教材の確かめで「伝わった」：", h("b", null, `${okLessons}件`), `（確かめ ${latest.size}件）`),
      h("li", null, "現場で「1人でできた」：", h("b", null, `${alone}件`)),
      ruleRate >= 0 ? h("li", null, "決まりの「わかった」：", h("b", null, `${ruleRate}%`)) : null),
    h("p", null, "続けるかどうかは、宿で決めてください。自動で有料にはなりません。続けるときは、運営者に伝えてください。"));
}
