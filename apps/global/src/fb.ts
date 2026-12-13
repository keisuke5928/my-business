// Firebase へのつなぎ（見本版では apps/note/demo の代わりの部品になる）
import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions, httpsCallable } from "firebase/functions";
import { connectStorageEmulator, getStorage } from "firebase/storage";
import { asHere } from "./lib/testRole";

declare const __FB__: { config: Record<string, string>; emulator: { host: string; auth: number; firestore: number; functions: number; storage?: number } | null };
// テスト用チームで役割を切り替えるときは、役割ごとに別のアプリの名前にして、名前のないログインを分けて覚える（testRole.ts）
const as = asHere();
export const app = as ? initializeApp(__FB__.config, `ippo-as-${as}`) : initializeApp(__FB__.config);
export const auth = getAuth(app);
export const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
export const fn = getFunctions(app, "asia-northeast1");
export const storage = getStorage(app);
if (__FB__.emulator) {
  const e = __FB__.emulator;
  connectAuthEmulator(auth, `http://${e.host}:${e.auth}`, { disableWarnings: true });
  connectFirestoreEmulator(db, e.host, e.firestore);
  connectFunctionsEmulator(fn, e.host, e.functions);
  connectStorageEmulator(storage, e.host, e.storage || 9199);
}
export function call<T, R>(name: string, data: T): Promise<R> { return httpsCallable<T, R>(fn, name, { timeout: 70000 })(data).then((r) => r.data); }
