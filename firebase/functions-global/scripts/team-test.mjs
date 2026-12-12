// テスト用チームの印をつける・外す（2026年12月12日、仕様23章1の7の23）。運営者（吉田）が Cloud Shell で動かす。
// 印（teams/<チーム> の test: true）があるチームだけ、画面の上に「テスト用：役割を切り替える」が出て、
// 1つの端末で担当者、現場リーダー、日本人スタッフ、外国人スタッフの画面を行き来できる。本番のチームには印をつけない。
// 使い方（functions-global のフォルダで。op-add.mjs と同じ準備）:
//   GOOGLE_CLOUD_PROJECT=ippo-demo node scripts/team-test.mjs <チームのID>
//   外すとき：GOOGLE_CLOUD_PROJECT=ippo-demo node scripts/team-test.mjs --off <チームのID>
// お金：Firestore に1回書くだけ。無料枠の中で動く。
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const args = process.argv.slice(2), off = args[0] === "--off", team = (off ? args[1] : args[0]) || "";
if (!/^[A-Za-z0-9_-]{6,40}$/.test(team)) { console.error("チームのID（team-create.mjs で出た英数字）を入れてください"); process.exit(1); }
initializeApp({ credential: applicationDefault() });
const ref = getFirestore().doc(`teams/${team}`), snap = await ref.get();
if (!snap.exists) { console.error(`チーム ${team} が見つかりません`); process.exit(1); }
await ref.update({ test: off ? FieldValue.delete() : true });
console.log(off ? `「${snap.get("name")}」のテスト用の印を外しました` : `「${snap.get("name")}」をテスト用にしました。担当者の画面を開き直すと、上に「役割を切り替える」が出ます`);
