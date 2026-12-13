// 宿パック（宿ごとの教材の JSON）を、Firestore に入れる前に確かめる。team-create.mjs と team-pack.mjs で使う。
// 細かい形はアプリ（apps/global/src/innPack.ts の normPack）がもう一度確かめて、合わないところは捨てる。ここでは大きなまちがいだけ止める。
import { readFileSync } from "node:fs";

const MAX = 900 * 1024; // Firestore の1文書は1MBまで。余裕を見て900KB
const nestedArray = (x) => Array.isArray(x) ? x.some((y) => Array.isArray(y) || nestedArray(y)) : x && typeof x === "object" ? Object.values(x).some(nestedArray) : false;
export function readPack(file) {
  let raw;
  try { raw = JSON.parse(readFileSync(file, "utf-8")); } catch (e) { throw new Error(`宿パックのファイルが読めません：${file}（${e.message}）`); }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("宿パックの形がちがいます（{ inn, lessons, ... } の形）");
  // 「_説明」など _ で始まるところはメモなので入れない
  const pack = Object.fromEntries(Object.entries(raw).filter(([k]) => !k.startsWith("_")));
  if (typeof pack.inn !== "string" || !pack.inn.trim()) throw new Error("宿の名前（inn）がありません");
  if (!Array.isArray(pack.lessons) || !pack.lessons.length) throw new Error("宿の教材（lessons）がありません");
  const bad = pack.lessons.filter((l) => !l || typeof l.id !== "string" || !l.id.startsWith("inn-")).map((l) => l?.id);
  if (bad.length) throw new Error(`教材の id は inn- で始めてください：${bad.join(", ")}`);
  if (nestedArray(pack)) throw new Error("配列の中に配列があります（Firestore に入りません）");
  const size = Buffer.byteLength(JSON.stringify(pack), "utf-8");
  if (size > MAX) throw new Error(`宿パックが大きすぎます（${Math.round(size / 1024)}KB、900KBまで）`);
  return { pack, size, lessons: pack.lessons.length };
}
