// 見本版：firebase/auth の代わり。3人（外国人スタッフ、日本人スタッフ、担当者）を切りかえて試せる。
// 役割（本番ではカスタムクレーム）は、この端末の中の _claims/<uid> に置く。
import { store } from "../../note/demo/store";
import { seed } from "./seed";
seed();
interface User { uid: string; isAnonymous: boolean; getIdToken: (f?: boolean) => Promise<string>; getIdTokenResult: (f?: boolean) => Promise<{ claims: Record<string, unknown> }> }
const KEY = "note-demo-glb-uid";
const mk = (uid: string): User => ({ uid, isAnonymous: true, getIdToken: async () => "demo", getIdTokenResult: async () => ({ claims: store.get(`_claims/${uid}`) || {} }) });
const auth: { currentUser: User | null } = { currentUser: null };
const subs = new Set<(u: User | null) => void>();
try { const u = localStorage.getItem(KEY); if (u) auth.currentUser = mk(u); } catch (e) { /* なし */ }
export const getAuth = (..._a: unknown[]) => auth;
export const connectAuthEmulator = (..._a: unknown[]) => {};
export function onAuthStateChanged(_a: unknown, cb: (u: User | null) => void): () => void { subs.add(cb); queueMicrotask(() => cb(auth.currentUser)); return () => subs.delete(cb); }
export async function signInAnonymously(_a: unknown) { return demoSwitch("demo-ja"); }
export function demoSwitch(uid: string) {
  try { localStorage.setItem(KEY, uid); } catch (e) { /* なし */ }
  auth.currentUser = mk(uid); subs.forEach((f) => f(auth.currentUser)); return { user: auth.currentUser };
}
