// テスト用チームの外国人スタッフの枠を空ける（2026年12月13日、仕様23章1の7の24）。運営者（吉田）が Cloud Shell で動かす。
// お試し中は外国人スタッフが3人まで（26章）。テスト用チーム（teams/<チーム> の test: true）だけで、外国人スタッフを外して、その人の記録も消す。
// 本番のチーム（test がない）では何もしない。退職の記録（retired）は作らない（テストのデータなので）。
// 使い方（functions-global のフォルダで。op-add.mjs と同じ準備）:
//   見るだけ：GOOGLE_CLOUD_PROJECT=ippo-demo node scripts/team-free-mm.mjs <チームのID>
//   1人外す：GOOGLE_CLOUD_PROJECT=ippo-demo node scripts/team-free-mm.mjs <チームのID> <番号>   （番号は「見るだけ」で出る 1, 2, 3）
//   全員外す：GOOGLE_CLOUD_PROJECT=ippo-demo node scripts/team-free-mm.mjs <チームのID> --all
// 外した人の端末は、次に開くとコードを入れる画面に戻る。役割の切り替え（?as=mm）なら、覚えたコードでまた入る。
// お金：Firestore の読み書きだけ。数十件なので無料枠の中で動く。
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

const [team = "", pick = ""] = process.argv.slice(2);
if (!/^[A-Za-z0-9_-]{6,40}$/.test(team)) { console.error("チームのID（team-create.mjs で出た英数字）を入れてください"); process.exit(1); }
initializeApp({ credential: applicationDefault() });
const db = getFirestore(), base = `teams/${team}`, info = await db.doc(base).get();
if (!info.exists) { console.error(`チーム ${team} が見つかりません`); process.exit(1); }
if (info.get("test") !== true) { console.error(`「${info.get("name")}」はテスト用チームではありません。本番のチームでは外せません（担当者の「退職にする」を使ってください）`); process.exit(1); }

const mms = (await db.collection(`${base}/members`).where("role", "==", "mm").get()).docs
  .map((d) => ({ id: d.id, nick: String(d.get("nick") || "（名前なし）"), joinedAt: Number(d.get("joinedAt") || 0) }))
  .sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));
const when = (ms) => (ms ? new Date(ms).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" }) : "－");
console.log(`「${info.get("name")}」の外国人スタッフ ${mms.length}人（お試し中は3人まで）`);
mms.forEach((m, i) => console.log(`  ${i + 1}. ${m.nick}　入った日時 ${when(m.joinedAt)}`));
if (!pick) { console.log("外すときは、番号か --all をつけてもう一度動かしてください。"); process.exit(0); }
const targets = pick === "--all" ? mms : mms.filter((_, i) => String(i + 1) === pick);
if (!targets.length) { console.error("その番号の人はいません"); process.exit(1); }

for (const m of targets) {
  const q = (c, f) => db.collection(`${base}/${c}`).where(f, "==", m.id).get();
  const snaps = await Promise.all([q("ojt", "uid"), q("lessonResults", "uid"), q("interviews", "uid"), q("conditions", "uid"), q("instrReads", "uid"), q("consults", "by"), q("reports", "by")]);
  const w = db.bulkWriter();
  let n = 0;
  for (const s of snaps) for (const d of s.docs) { void w.delete(d.ref); n++; }
  for (const p of ["private", "visas", "streaks", "understood", "joins"]) void w.delete(db.doc(`${base}/${p}/${m.id}`));
  void w.delete(db.doc(`${base}/members/${m.id}`));
  // 無料の形：この人がどのチームにいるかの印。サーバーの形：ログインの印（gteam、grole）
  const u = await db.doc(`glbUsers/${m.id}`).get();
  if (u.exists && u.get("team") === team) void w.delete(u.ref);
  await w.close();
  try { const au = await getAuth().getUser(m.id), c = { ...(au.customClaims || {}) }; if (c.gteam === team) { delete c.gteam; delete c.grole; await getAuth().setCustomUserClaims(m.id, c); } } catch (e) { /* 名前のないログインが消えていても進める */ }
  console.log(`外しました：${m.nick}（記録 ${n}件も消しました）`);
}
console.log(`空いた枠：${targets.length}人分`);
