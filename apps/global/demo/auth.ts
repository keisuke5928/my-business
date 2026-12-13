// 見本版：firebase/auth の代わり。5人（外国人A・B、日本人、リーダー、担当者）を切りかえて試せる。はじめは担当者（宿の支配人や女将が最初に触るため）。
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
export async function signInAnonymously(_a: unknown) { return demoSwitch("demo-admin"); }
// 運営者のログイン（メールのリンク）は見本版にない
export const isSignInWithEmailLink = (..._a: unknown[]) => false;
export async function sendSignInLinkToEmail(..._a: unknown[]): Promise<void> { throw new Error("demo"); }
export async function signInWithEmailLink(..._a: unknown[]): Promise<never> { throw new Error("demo"); }
export async function signOut(..._a: unknown[]): Promise<void> { /* なし */ }
export function demoSwitch(uid: string) {
  try { localStorage.setItem(KEY, uid); } catch (e) { /* なし */ }
  auth.currentUser = mk(uid); subs.forEach((f) => f(auth.currentUser)); return { user: auth.currentUser };
}
// 運営者のGoogleログイン（見本版では使わない）
export class GoogleAuthProvider {}
export async function signInWithPopup(..._a: unknown[]): Promise<never> { throw new Error("demo"); }
