// 本番のチームに、宿ごとの教材（宿パック）を入れる・入れかえる・外す。運営者（吉田）が Cloud Shell か自分のパソコンで動かす（27章の5）。
// 宿パックの中身はリポジトリに入れない。ファイルは Cloud Shell にアップロードして使い、終わったら消す。
// 使い方（functions-global のフォルダで、team-create.mjs と同じ準備のあと）:
//   入れる・入れかえる： node scripts/team-pack.mjs <チームのID> <宿パックのJSONファイル>
//   外す：               node scripts/team-pack.mjs <チームのID> --remove
// 入る場所は teams/<チーム>/settings/pack。読めるのはそのチームの人だけ。アプリからは書けない（決まり firestore.rules）。
// お金：Firestore に1回書くだけ。無料枠の中で動く。
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { readPack } from "./packCheck.mjs";

const [team, file] = process.argv.slice(2);
if (!team || !/^[0-9a-f]{16}$/.test(team) || !file) { console.error("使い方：node scripts/team-pack.mjs <チームのID（16けた）> <宿パックのJSONファイル | --remove>"); process.exit(1); }
initializeApp({ credential: applicationDefault() });
const db = getFirestore();
const t = await db.doc(`teams/${team}`).get();
if (!t.exists) { console.error(`チーム ${team} が見つかりません`); process.exit(1); }
const ref = db.doc(`teams/${team}/settings/pack`);
if (file === "--remove") { await ref.delete(); console.log(`「${t.get("name")}」の宿パックを外しました（汎用の教材だけに戻ります）`); process.exit(0); }
let p;
try { p = readPack(file); } catch (e) { console.error(e.message); process.exit(1); }
await ref.set({ ...p.pack, at: Date.now() });
console.log(`「${t.get("name")}」に宿パック「${p.pack.inn}」を入れました（教材 ${p.lessons} 本、${Math.round(p.size / 1024)}KB）。アプリを開き直すと出ます`);
