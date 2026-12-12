// 無料の形（Spark プラン、サーバーの関数なし）で、チームを作る。運営者（吉田）が自分のパソコンで動かす。
// 使い方（functions-global のフォルダで）:
//   1. npm ci
//   2. Firebase のコンソールで、サービスアカウントの鍵（JSON）を作り、リポジトリの外に置く（鍵はコミットしない）
//   3. GOOGLE_APPLICATION_CREDENTIALS=/どこか/鍵.json node scripts/team-create.mjs "〇〇旅館 客室係"
//      開発で画面を確かめるためのチームは --test を付ける（役割を切り替える帯が出る。team-test.mjs と同じ印）
// 出るもの：チームのID と、役割ごとのコード（担当者のコードを宿の担当者に渡す。ほかのコードは担当者の画面で見られる）
// お金：Firestore に5回書くだけ。無料枠の中で動く。
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { randomBytes } from "node:crypto";

const args = process.argv.slice(2), test = args.includes("--test");
const name = (args.find((a) => a !== "--test") || "").trim().slice(0, 40);
if (name.length < 2) { console.error("チームの名前を入れてください（2文字以上）"); process.exit(1); }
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
b.set(db.doc(`teams/${team}`), { name, createdAt: now, trialUntil: now + 30 * 86400000, ...(test ? { test: true } : {}) });
for (const r of ROLES) b.set(db.doc(`glbInvites/${codes[r]}`), { team, role: r, at: now });
b.set(db.doc(`glbCodes/${team}`), codes);
await b.commit();
console.log(`「${name}」を作りました（チーム ${team}${test ? "、テスト用" : ""}）。お試しは ${new Date(now + 30 * 86400000).toLocaleDateString("ja-JP")} まで`);
console.log(`  担当者：${codes.admin}\n  現場リーダー：${codes.leader}\n  日本人スタッフ：${codes.ja}\n  外国人スタッフ：${codes.mm}`);
