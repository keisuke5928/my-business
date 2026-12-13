// 無料の形（Spark プラン、サーバーの関数なし）で、運営者を登録する（24章）。運営者（吉田）が自分のパソコンか Cloud Shell で動かす。
// 運営者は、施設ごとの名前なしのまとめ（glbStats）だけを読める。チームの中身（名前、指示書、結果）は読めない（25章）。
// 使い方（functions-global のフォルダで。team-create.mjs と同じ準備）:
//   1. アプリの /global/#op を開き、Google でログインする。「運営者だけが使えます」の下に出る番号（UID）を写す
//   2. GOOGLE_CLOUD_PROJECT=ippo-demo node scripts/op-add.mjs <UID>
//      外すとき：GOOGLE_CLOUD_PROJECT=ippo-demo node scripts/op-add.mjs --remove <UID>
//   ログインは gcloud auth application-default login（サービスアカウントの鍵は使わない。鍵はコミットしない）
// お金：Firestore に1回書くだけ。無料枠の中で動く。
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const args = process.argv.slice(2), remove = args[0] === "--remove", uid = (remove ? args[1] : args[0]) || "";
if (!/^[A-Za-z0-9]{20,40}$/.test(uid)) { console.error("番号（UID）を入れてください。アプリの運営者の画面に出ている英数字です"); process.exit(1); }
initializeApp({ credential: applicationDefault() });
const db = getFirestore(), ref = db.doc(`glbOps/${uid}`);
if (remove) { await ref.delete(); console.log(`運営者から外しました（${uid}）`); }
else { await ref.set({ at: Date.now() }); console.log(`運営者として登録しました（${uid}）。アプリの運営者の画面を読み直してください`); }
