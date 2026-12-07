import { defineConfig } from "vite";
import { resolve } from "node:path";
// 見本版（Claudeのアプリで開く版）。Firebase の代わりに、新人向けの demo の部品と demo/ を使う。データはこの端末の中。
// 作り方: npx vite build --config vite.demo.config.ts → dist-demo/
const n = (f: string) => resolve(__dirname, "../note/demo", f), g = (f: string) => resolve(__dirname, "demo", f);
export default defineConfig({
  base: "./",
  define: { __FB__: JSON.stringify({ config: {}, emulator: null }), __DEMO__: "true" },
  resolve: { alias: { "firebase/app": n("app.ts"), "firebase/auth": g("auth.ts"), "firebase/firestore": n("firestore.ts"), "firebase/functions": g("functions.ts"), "firebase/storage": n("storage.ts") } },
  build: { outDir: "dist-demo", emptyOutDir: true, target: "es2022" },
});
