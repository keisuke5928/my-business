// 外国人スタッフ版（apps/global）と同じ処理と設定を、サーバー側でも使うために写す。
// 直すのは apps/global のほう。ここに写したもの（src/shared、src/config）は手で直さない。
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), app = join(here, "../../../apps/global");
for (const d of ["shared", "config"]) { rmSync(join(here, "../src", d), { recursive: true, force: true }); mkdirSync(join(here, "../src", d), { recursive: true }); }
for (const f of ["ai.ts", "crisis.ts", "danger.ts", "manual.ts", "retire.ts", "team.ts"]) cpSync(join(app, "src/lib", f), join(here, "../src/shared", f));
for (const f of ["ai.json", "langs.json", "lessons.json"]) cpSync(join(app, "config", f), join(here, "../src/config", f));
// 画面側の置き場所（src/lib → ../../config）を、サーバー側（src/shared → ../config）に合わせる
const ai = join(here, "../src/shared/ai.ts");
writeFileSync(ai, readFileSync(ai, "utf-8").replace("../../config/langs.json", "../config/langs.json"));
