// 無料の形（Spark プラン、サーバーの関数なし）で、チームを作る。運営者（吉田）が自分のパソコンで動かす。
// 使い方（functions-global のフォルダで）:
//   1. npm ci
//   2. Firebase のコンソールで、サービスアカウントの鍵（JSON）を作り、リポジトリの外に置く（鍵はコミットしない）
//   3. GOOGLE_APPLICATION_CREDENTIALS=/どこか/鍵.json node scripts/team-create.mjs "〇〇旅館 客室係"
//      開発で画面を確かめるためのチームは --test を付ける（役割を切り替える帯が出る。team-test.mjs と同じ印）
//      モニター（お試しの期限なし、ずっと無料）のチームは --monitor（期限、終わる前のまとめ、外国人スタッフ3人の上限が出ない。運営者画面に「モニター」と出る。お金のやり取りはない。26章の11）
//      宿ごとの教材も一緒に入れるときは --pack <宿パックのJSONファイル>（あとから入れる・入れかえるのは team-pack.mjs。27章の5）
// 出るもの：チームのID と、役割ごとのコード（担当者のコードを宿の担当者に渡す。ほかのコードは担当者の画面で見られる）
// お金：Firestore に5〜6回書くだけ。無料枠の中で動く。
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { randomBytes } from "node:crypto";
import { readPack } from "./packCheck.mjs";

const args = process.argv.slice(2), test = args.includes("--test"), monitor = args.includes("--monitor");
const pi = args.indexOf("--pack"), packFile = pi >= 0 ? args[pi + 1] : "";
if (pi >= 0 && !packFile) { console.error("--pack のあとに宿パックのファイルを書いてください"); process.exit(1); }
const name = (args.find((a, i) => !a.startsWith("--") && !(pi >= 0 && i === pi + 1)) || "").trim().slice(0, 40);
if (name.length < 2) { console.error("チームの名前を入れてください（2文字以上）"); process.exit(1); }
// 宿パックは、チームを作る前に確かめる（まちがっていたら何も作らない）
let pk = null;
if (packFile) { try { pk = readPack(packFile); } catch (e) { console.error(e.message); process.exit(1); } }
initializeApp({ credential: applicationDefault() });
const db = getFirestore();
// apps/global/src/lib/team.ts の makeCode と同じ（見まちがえやすい 0/O、1/I/L は使わない）
const CH = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const code = () => { const b = randomBytes(8); let s = ""; for (let i = 0; i < 8; i++) s += CH[b[i] % CH.length]; return `${s.slice(0, 4)}-${s.slice(4)}`; };
const ROLES = ["mm", "ja", "leader", "admin"];
const team = randomBytes(8).toString("hex"), now = Date.now();
const codes = Object.fromEntries(ROLES.map((r) => [r, code()]));
const b = db.batch();
// お試し：最初の30日（26章）。この間、外国人スタッフは3人まで。終わる7日前から、担当者の画面に「お試しの結果のまとめ」が出る。
// 続けると決めたら、Firebase のコンソールで teams/<チーム> に paid: true（真偽値）を足す（自動で有料にはしない）
// --monitor のときは trialUntil を入れない（アプリはお試し中と見なさない）。monitor: true はモニター（ずっと無料）の印
b.set(db.doc(`teams/${team}`), { name, createdAt: now, ...(monitor ? { monitor: true } : { trialUntil: now + 30 * 86400000 }), ...(test ? { test: true } : {}) });
for (const r of ROLES) b.set(db.doc(`glbInvites/${codes[r]}`), { team, role: r, at: now });
b.set(db.doc(`glbCodes/${team}`), codes);
if (pk) b.set(db.doc(`teams/${team}/settings/pack`), { ...pk.pack, at: now });
await b.commit();
const day = (t) => new Date(t).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" });
console.log(`「${name}」を作りました（チーム ${team}${test ? "、テスト用" : ""}）。${monitor ? "モニター（お試しの期限なし、ずっと無料）" : `お試しは ${day(now)} から ${day(now + 30 * 86400000)} まで`}`);
if (pk) console.log(`  宿パック「${pk.pack.inn}」（教材 ${pk.lessons} 本）も入れました`);
console.log(`  担当者：${codes.admin}\n  現場リーダー：${codes.leader}\n  日本人スタッフ：${codes.ja}\n  外国人スタッフ：${codes.mm}`);
