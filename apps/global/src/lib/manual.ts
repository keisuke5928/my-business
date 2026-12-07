// 宿の今のマニュアル（PDF）から、決まりと言い方の候補を作る。サーバー側でも同じものを使う（sync.mjs が写す）。
//   AIは、マニュアルに書いてあることだけを書き出す。足さない、推しはからない。
//   危ない話題（アレルギー、けが・体調、お金、お客様とのトラブル、ハラスメント、災害）は、AIは書きかえない。ページだけを知らせ、担当者が自分で書く（CLAUDE.md 5章4）。
//   お客様や仲間の個人のこと、暗証番号などは書き出さない（5章5）。
//   候補はそのまま保存しない。担当者が確かめて、選んだものだけを決まりと言い方にする。PDFは読みとったらすぐ消す。
import { dangerKind, type DangerKind } from "./danger";

export const IMPORT = { maxMB: 20, maxItems: 80, perDay: 5, maxTokens: 8000 };
export type NoteTopic = DangerKind | "secret";
export interface ImportItem { kind: "rule" | "phrase"; ja: string; why: string; page: number | null }
export interface ImportNote { topic: NoteTopic; page: number | null }
export interface ImportResult { title: string; items: ImportItem[]; notes: ImportNote[] }

export const TOPIC_JA: Record<NoteTopic, string> = { allergy: "アレルギー・食べ物", body: "けが・体調", money: "お金", guest: "お客様とのトラブル", harass: "ハラスメント", disaster: "災害・避難", secret: "個人のことや番号" };
const TOPICS = Object.keys(TOPIC_JA) as NoteTopic[];

export function manualPrompt(): string {
  return [
    "あなたは、旅館・ホテルの業務マニュアル（添付のPDF）から、職場の決まりの候補を書き出す係です。",
    "1. マニュアルに書いてあることだけを書き出す。書いていないことを足さない。推しはからない。",
    "2. 決まり（kind: \"rule\"）：1つの文に1つの行動。「〜する。」の形の、やさしい日本語。80字まで。理由が書いてあれば why に短く書く。なければ空にする。",
    "3. 言い方（kind: \"phrase\"）：お客様や仲間に言う、決まった言葉（あいさつ、案内）。マニュアルのとおりに書く。",
    "4. page：その内容があるPDFのページ番号（1から）。",
    "5. 次の話題は書き出さない。notes に、話題とページだけを入れる：allergy（アレルギー、食べ物の材料）、body（けが、体調、救急）、money（お金、給料、会計、レジ）、guest（お客様とのトラブル、クレーム、なくし物）、harass（ハラスメント）、disaster（災害、火事、地震、避難）。",
    "6. 次は書かない：お客様の名前・部屋番号・連絡先、暗証番号、金庫やドアの番号、パスワード、スタッフの名前や個人のこと。そういう内容があるページは、notes に topic \"secret\" として入れる。",
    `7. 新しく入った人に大事なものから、${IMPORT.maxItems}個まで。同じことは1つにまとめる。`,
    "JSONだけを返す。説明の文はつけない。",
    '{"title":"マニュアルの題名","items":[{"kind":"rule","ja":"…","why":"…","page":1}],"notes":[{"topic":"allergy","page":3}]}',
  ].join("\n");
}

const SECRET = /暗証|パスワード|金庫の番号|[\w.+-]+@[\w-]+\.[\w.-]+|\d{2,4}-\d{2,4}-\d{3,4}|\d{3,}号室|様は/;
const page = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 && v < 10000 ? v : null);
const txt = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

// AIの答えを確かめて、形をそろえる。AIが見落としても、言葉の一覧で危ない話題と個人のことを見つけたら、文は消してページだけを知らせる
export function cleanImport(raw: unknown): ImportResult {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const items: ImportItem[] = [], notes: ImportNote[] = [], seen = new Set<string>();
  const note = (topic: NoteTopic, p: number | null) => { if (!notes.some((n) => n.topic === topic && n.page === p)) notes.push({ topic, page: p }); };
  for (const x of Array.isArray(r.notes) ? r.notes : []) {
    const o = (x || {}) as Record<string, unknown>, tp = String(o.topic) as NoteTopic;
    if (TOPICS.includes(tp)) note(tp, page(o.page));
  }
  for (const x of Array.isArray(r.items) ? r.items : []) {
    const o = (x || {}) as Record<string, unknown>;
    const kind = o.kind === "phrase" ? "phrase" : "rule", ja = txt(o.ja, kind === "rule" ? 200 : 120), why = kind === "rule" ? txt(o.why, 200) : "", p = page(o.page);
    if (ja.length < 2 || seen.has(ja)) continue;
    if (SECRET.test(ja + " " + why)) { note("secret", p); continue; }
    const d = dangerKind(ja + " " + why); if (d) { note(d, p); continue; }
    seen.add(ja); items.push({ kind, ja, why, page: p });
    if (items.length >= IMPORT.maxItems) break;
  }
  notes.sort((a, b) => (a.page ?? 0) - (b.page ?? 0));
  return { title: txt(r.title, 80), items, notes };
}

// エミュレーターと見本版の、にせものの読み取り結果
export function sampleImport(name: string): unknown {
  return {
    title: name.replace(/\.pdf$/i, "") || "マニュアル",
    items: [
      { kind: "rule", ja: "出勤したら、まず身だしなみを鏡で確かめる。", why: "お客様に、清潔な姿を見せるため。", page: 2 },
      { kind: "rule", ja: "客室に入る前に、ノックを3回して「失礼いたします」と言う。", why: "お客様が中にいるかもしれないため。", page: 4 },
      { kind: "rule", ja: "シーツは、角を三角に折って入れる。", why: "", page: 5 },
      { kind: "phrase", ja: "いらっしゃいませ。ようこそお越しくださいました。", why: "", page: 1 },
      { kind: "rule", ja: "卵アレルギーのお客様には、別の皿で出す。", why: "", page: 7 },
      { kind: "rule", ja: "金庫の暗証番号は1234にする。", why: "", page: 8 },
    ],
    notes: [{ topic: "disaster", page: 9 }],
  };
}
