import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
// 見本版（Claudeのアプリで開く版）。Firebase の代わりに、新人向けの demo の部品と demo/ を使う。データはこの端末の中。
// 作り方: npx vite build --config vite.demo.config.ts → dist-demo/
// 宿ごとの見本版: INN_PACK=<リポジトリの外のファイル> を付けて作る → dist-demo-inn/（中身はリポジトリに置かない）
const innPack = process.env.INN_PACK ? JSON.parse(readFileSync(resolve(process.env.INN_PACK), "utf-8")) : null;
const n = (f: string) => resolve(__dirname, "../note/demo", f), g = (f: string) => resolve(__dirname, "demo", f);
export default defineConfig({
  base: "./",
  define: { __FB__: JSON.stringify({ config: {}, emulator: null }), __DEMO__: "true", __INN_PACK__: JSON.stringify(innPack) },
  resolve: { alias: { "firebase/app": n("app.ts"), "firebase/auth": g("auth.ts"), "firebase/firestore": n("firestore.ts"), "firebase/functions": g("functions.ts"), "firebase/storage": n("storage.ts") } },
  build: { outDir: innPack ? "dist-demo-inn" : "dist-demo", emptyOutDir: true, target: "es2022" },
});
