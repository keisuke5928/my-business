// 運営者の一覧に出す、施設ごとのまとめ（glbStats/{チーム}）を書く。名前は入れない（25章）。無料の形で動く（関数なし）。
// 担当者のアプリ：開いているあいだ、数が変わったら（変わらなくても1時間に1回）書く。
// ほかの人のアプリ：「最後に使った時刻」だけを、1時間に1回まで更新する（まとめがまだないときは何もしない）。
import { doc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "./fb";
import { S, mmMembers } from "./state";
import { ALL_LESSONS } from "./innPack";
import { briefStatsToday } from "./screens/brief";
import { HOUR, makeStats, needsPush, type OpStats } from "./lib/opstats";

let last: { team: string; s: OpStats } | null = null, pushing = false;
const KEY = "glb-op-last";
function latestOk(): number {
  const mm = new Set(mmMembers().map((m) => m.id)), latest = new Map<string, string>();
  for (const r of [...S.lessonRes].sort((a, b) => a.at - b.at)) if (mm.has(r.uid)) latest.set(`${r.uid}_${r.lesson}`, r.cat || "");
  return [...latest.values()].filter((c) => c === "ok").length;
}
export async function syncOpStats(now = Date.now()): Promise<void> {
  if (__DEMO__ || pushing || !S.team || !S.role || !S.loaded || !S.me) return;
  const team = S.team, ref = doc(db, "glbStats", team);
  pushing = true;
  try {
    if (S.role === "admin") {
      if (!S.teamInfo) return; // チームの文書（名前、お試し）を読んでから
      const s = makeStats({ name: S.teamInfo.name || "", trialUntil: S.teamInfo.trialUntil, paid: S.teamInfo.paid, monitor: S.teamInfo.monitor, members: S.members, lessons: ALL_LESSONS.length, latestOk: latestOk(), today: briefStatsToday() }, now);
      if (last?.team === team && !needsPush(last.s, s)) return;
      await setDoc(ref, s); last = { team, s };
    } else {
      let prev = 0; try { prev = Number(localStorage.getItem(`${KEY}-${team}`) || 0); } catch (e) { /* なし */ }
      if (now - prev < HOUR) return;
      await updateDoc(ref, { lastAt: now });
      try { localStorage.setItem(`${KEY}-${team}`, String(now)); } catch (e) { /* なし */ }
    }
  } catch (e) { /* まとめが書けなくても、アプリはそのまま使える */ }
  finally { pushing = false; }
}
export function startOpSync(): void {
  if (__DEMO__ || typeof window === "undefined") return;
  setTimeout(() => void syncOpStats(), 8000);
  setInterval(() => void syncOpStats(), 60000);
}
