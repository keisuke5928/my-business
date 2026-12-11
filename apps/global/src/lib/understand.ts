// 教材の「伝わったか」の確かめ（谷地温泉の例から。2026年12月12日）。
// 同じ問いを、1回目は日本語だけ、2回目は本人の言葉でたずねる。
// こうすると「日本語の課題」と「仕事のやり方の課題」を分けて見られる。
// 主語は人ではなく教材（決まり）。結果は教えるためだけに使い、評価や処分には使わない。
export const DONT_KNOW = -1; // 「わかりません」を押した
export type Cat = "ok" | "lang" | "work" | "again";
export const CATS: Cat[] = ["ok", "lang", "work", "again"];
export const CAT_JA: Record<Cat | "none", string> = { ok: "伝わった", lang: "日本語が課題", work: "やり方が課題", again: "もう一度", none: "まだ" };
export const CAT_MARK: Record<Cat, string> = { ok: "✓", lang: "日", work: "仕", again: "？" };
// 次にすること（日本の側）。番号リストで出す
export const CAT_NEXT: Record<Exclude<Cat, "ok">, string> = {
  lang: "日本語が課題：やり方はわかっています。やさしい日本語、写真、見本で、言い方をもう一度伝えます。",
  work: "やり方が課題：本人の言葉でも伝わっていません。いっしょにやって見せます（OJT）。",
  again: "もう一度：日本語だけで確かめたので、分けられません。本人の言葉の訳ができてから、もう一度たずねます。",
};

// answers：各問いの正しい番号。ja：1回目（日本語だけ）の答え。own：2回目（本人の言葉）の答え。日本語だけで確かめたときは null
export function classify(answers: number[], ja: number[], own: number[] | null): Cat {
  const right = (xs: number[]) => answers.every((a, i) => xs[i] === a);
  if (!own) return right(ja) ? "ok" : "again";
  if (!right(own)) return "work";
  return right(ja) ? "ok" : "lang";
}
export const countRight = (answers: number[], xs: number[]): number => answers.filter((a, i) => xs[i] === a).length;
export const countDontKnow = (xs: number[]): number => xs.filter((x) => x === DONT_KNOW).length;

// 前の形の結果（正解の数だけ）は、全部正解なら「伝わった」、ほかは「もう一度」
export interface ResLike { correct: number; total: number; cat?: string }
export const catOf = (r: ResLike): Cat => (CATS as string[]).includes(r.cat || "") ? (r.cat as Cat) : r.correct === r.total ? "ok" : "again";

// 教材ごとの数（外国人スタッフの人数で数える。1人1件、いちばん新しい結果）
export function tally(results: (ResLike & { uid: string; lesson: string; at: number })[], lesson: string, uids: string[]): Record<Cat | "none", number> {
  const n: Record<Cat | "none", number> = { ok: 0, lang: 0, work: 0, again: 0, none: 0 };
  for (const u of uids) {
    const r = results.filter((x) => x.lesson === lesson && x.uid === u).sort((a, b) => b.at - a.at)[0];
    n[r ? catOf(r) : "none"]++;
  }
  return n;
}
