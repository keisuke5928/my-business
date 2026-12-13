// 無料の形（サーバーの関数を使わない）で、チームに入る、自分のチームと役割を読む、コードを作る（2026年12月12日）。
// 役割は teams/{t}/members/{uid} の role。決まり（firestore.rules）で、コードの役割と同じ役割でしか入れないようにしている。
import { collection, deleteDoc, doc, getDoc, getDocs, writeBatch } from "firebase/firestore";
import { db } from "./fb";
import { makeCode, ROLES } from "./lib/team";
import { inTrial, overTrialLimit, type TeamInfo } from "./lib/trial";
import type { Role } from "./state";

const d = (p: string) => doc(db, ...(p.split("/") as [string]));
const isRole = (r: unknown): r is Role => typeof r === "string" && (ROLES as readonly string[]).includes(r);

export async function readTeamFree(uid: string): Promise<{ team: string; role: Role | null }> {
  const u = await getDoc(d(`glbUsers/${uid}`)).catch(() => null);
  const team = String(u?.get("team") || ""); if (!team) return { team: "", role: null };
  const m = await getDoc(d(`teams/${team}/members/${uid}`)).catch(() => null);
  const role = m?.exists() ? m.get("role") : null;
  return isRole(role) ? { team, role } : { team: "", role: null };
}

export async function joinFree(uid: string, code: string): Promise<void> {
  const inv = await getDoc(d(`glbInvites/${code}`));
  if (!inv.exists()) throw new Error("not-found");
  const team = String(inv.get("team")), role = inv.get("role");
  if (!team || !isRole(role)) throw new Error("not-found");
  // 前のチームを抜ける（1人1チーム）
  const cur = await readTeamFree(uid);
  if (cur.team && cur.team !== team) await deleteDoc(d(`teams/${cur.team}/members/${uid}`)).catch(() => {});
  const me = await getDoc(d(`teams/${team}/members/${uid}`)).catch(() => null);
  const b = writeBatch(db), now = Date.now();
  b.set(d(`teams/${team}/joins/${uid}`), { code, at: now });
  if (!me?.exists()) b.set(d(`teams/${team}/members/${uid}`), { role, nick: "", joinedAt: now });
  else if (me.get("role") !== role) b.update(d(`teams/${team}/members/${uid}`), { role, joinedAt: now });
  b.set(d(`glbUsers/${uid}`), { team });
  await b.commit();
  // お試し中は、外国人スタッフは3人まで（26章）。入る前はチームの人数を読めないので、入ってから数え、4人目より後なら抜ける。
  // 決まり（firestore.rules）では人数を数えられないので、止めるのはアプリの中だけ（サーバーの形では glbJoin でも止める）
  if (role === "mm") {
    const info = (await getDoc(d(`teams/${team}`)).catch(() => null))?.data() as TeamInfo | undefined;
    if (inTrial(info)) {
      const ms = (await getDocs(collection(db, "teams", team, "members"))).docs.map((x) => ({ ...(x.data() as { role: string; joinedAt?: number }), id: x.id }));
      if (overTrialLimit(ms, uid)) {
        await deleteDoc(d(`teams/${team}/members/${uid}`)).catch(() => {});
        await deleteDoc(d(`glbUsers/${uid}`)).catch(() => {});
        throw new Error("trial-full");
      }
    }
  }
}

// 担当者が、役割ごとのコードを読む。renew のとき（または、まだないとき）は作り直す。前のコードは使えなくなる
export async function codesFree(team: string, renew: boolean): Promise<Record<string, string>> {
  const cur = await getDoc(d(`glbCodes/${team}`));
  if (!renew && cur.exists() && cur.get("leader")) return cur.data() as Record<string, string>;
  const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));
  const codes = Object.fromEntries(ROLES.map((r) => [r, makeCode(rand)])) as Record<string, string>;
  const b = writeBatch(db), now = Date.now();
  if (cur.exists()) for (const r of ROLES) { const c = cur.get(r); if (typeof c === "string") b.delete(d(`glbInvites/${c}`)); }
  for (const r of ROLES) b.set(d(`glbInvites/${codes[r]}`), { team, role: r, at: now });
  b.set(d(`glbCodes/${team}`), codes);
  await b.commit();
  return codes;
}

// 無料の形の運営者の印（24章）：glbOps/{uid} があるか。書くのは運営者のパソコンの小さなプログラム（scripts/op-add.mjs）だけ。
// アプリからは書けない（決まりで止める）。読めるのは本人だけ
export async function isOpFree(uid: string): Promise<boolean> {
  const s = await getDoc(d(`glbOps/${uid}`)).catch(() => null);
  return !!s?.exists();
}
