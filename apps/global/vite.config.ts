import { defineConfig } from "vitest/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
// 外国人スタッフ版。公開先は Firebase Hosting の /global/（firebase/public/global に出す）。
// Firebase の設定は、GLOBAL_CONFIG で指定したファイルから読む（指定がなければ、練習用の環境の設定）。
const cfgPath = process.env.GLOBAL_CONFIG ? resolve(process.env.GLOBAL_CONFIG) : resolve(__dirname, "../../firebase/config.emulator.json");
const cfg = JSON.parse(readFileSync(cfgPath, "utf-8"));
// 宿ごとの差（src/innPack.ts）。INN_PACK=<ファイル> を渡したときだけ入る。中身はリポジトリに置かない
const innPack = process.env.INN_PACK ? JSON.parse(readFileSync(resolve(process.env.INN_PACK), "utf-8")) : null;
export default defineConfig({
  base: "/global/",
  define: { __FB__: JSON.stringify({ config: cfg.config, emulator: cfg.emulator || null }), __DEMO__: "false", __INN_PACK__: JSON.stringify(innPack) },
  build: { outDir: "../../firebase/public/global", emptyOutDir: true, target: "es2022" },
  test: { include: ["tests/**/*.test.ts"] },
});
