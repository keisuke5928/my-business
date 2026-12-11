// 宿の今のマニュアル（PDF）から、決まりと言い方を作る（担当者だけ）。
//   1. PDFを送る → サーバー（glbImport）がAIで候補を作り、PDFはすぐ消す。
//   2. 担当者が候補を確かめ、直し、選んだものだけを保存する。保存したら、チームの言葉に訳す（glbFill）。
//   3. 危ない話題と個人のことは、AIは書きかえない。ページだけを出し、担当者が自分で書く。
import { getDocs, deleteDoc, writeBatch, doc, query, orderBy } from "firebase/firestore";
import { ref as sref, uploadBytes } from "firebase/storage";
import { call, db, storage } from "../fb";
import { S, col, ref, teamLangs } from "../state";
import { h, sheet, toast } from "../ui";
import { busy } from "../common";
import { langName } from "../lib/ai";
import { IMPORT, TOPIC_JA, type ImportItem, type ImportNote } from "../lib/manual";
import { SERVER } from "../plan";

interface Imp { id: string; name: string; title: string; items: ImportItem[]; notes: ImportNote[]; at: number }
const pg = (p: number | null) => (p ? `p.${p}` : "ページ不明");

export function manualButton(): HTMLElement | null {
  if (S.role !== "admin") return null;
  // 無料の形：PDFの置き場所（Cloud Storage）とサーバーの関数が要るので出さない。決まりは手で足す
  if (!SERVER) return null;
  return h("button", { class: "btn ghost wide", id: "manual", onclick: () => pickSheet() }, "今のマニュアル（PDF）から作る");
}

async function pending(): Promise<Imp[]> {
  try { return (await getDocs(query(col("imports"), orderBy("at", "desc")))).docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Imp, "id">) })); }
  catch (e) { return []; }
}

function pickSheet(): void {
  sheet((close) => {
    const file = h("input", { type: "file", id: "mfile", accept: "application/pdf,.pdf" }) as HTMLInputElement;
    const msg = h("p", { class: "sub", id: "mmsg" });
    const rest = h("div", { id: "mpending" });
    const go = h("button", { class: "btn wide", id: "mread", onclick: async () => {
      const f = file.files?.[0];
      if (!f) { file.focus(); return; }
      if (f.type !== "application/pdf" && !/\.pdf$/i.test(f.name)) { toast("PDFを選んでください"); return; }
      if (f.size > IMPORT.maxMB * 1024 * 1024) { toast(`${IMPORT.maxMB}MBまでです。分けてください`); return; }
      busy(go as HTMLButtonElement, true); msg.textContent = "読みとっています。1〜2分かかります…";
      try {
        let path = "demo.pdf";
        if (!__DEMO__) { path = `glbImports/${S.team}/${S.uid}/${Date.now()}.pdf`; await uploadBytes(sref(storage, path), f, { contentType: "application/pdf" }); }
        const r = await call<unknown, Imp>("glbImport", { team: S.team, path, name: f.name.slice(0, 120) });
        close(); reviewSheet(r);
      } catch (e) {
        const m = (e as { message?: string }).message || "";
        msg.textContent = /上限|分けて|見つかりません|MB/.test(m) ? m : "読みとれませんでした。もう一度ためすか、ページを分けてください。";
        busy(go as HTMLButtonElement, false);
      }
    } }, "読みとる");
    void pending().then((list) => {
      if (!list.length) return;
      rest.append(h("h3", null, "まだ保存していない候補"), h("ul", { class: "cards" }, list.map((x) => h("li", { class: "card small row wrap" },
        h("span", null, `${x.title || x.name}（${x.items.length}こ）`),
        h("button", { class: "btn ghost", "data-imp": x.id, onclick: () => { close(); reviewSheet(x); } }, "つづける")))));
    });
    return h("div", null, h("h2", null, "今のマニュアルから作る"),
      h("ol", { class: "plain small" },
        h("li", null, "宿のマニュアルのPDFを選びます。AIが、決まりと言い方の候補を書き出します。"),
        h("li", null, `${IMPORT.maxMB}MBまで。長いときは、50ページくらいずつに分けてください。`),
        h("li", null, "PDFは、読みとったらすぐ消します。候補は、このチームの中だけに置きます。"),
        h("li", null, "候補はそのまま出しません。確かめて、選んだものだけを保存します。"),
        h("li", null, "アレルギー、けが、体調、お金、お客様とのトラブル、ハラスメント、災害は、AIは書きかえません。ページだけを出します。"),
        h("li", null, "お客様の名前や部屋番号、暗証番号が書いてあるページは、外してから送ってください。"),
        __DEMO__ ? h("li", null, "見本版では、PDFの中は読まず、見本の候補を出します。") : null),
      file, go, msg, rest);
  });
}

function reviewSheet(imp: Imp): void {
  sheet((close) => {
    const rows = imp.items.map((it, i) => {
      const on = h("input", { type: "checkbox", checked: true, "data-ion": String(i), "aria-label": "保存する" }) as HTMLInputElement;
      const ja = h("textarea", { rows: "2", "data-ija": String(i), value: it.ja }) as HTMLTextAreaElement;
      const why = it.kind === "rule" ? h("input", { "data-iwhy": String(i), placeholder: "なぜ（なくてもよい）", value: it.why }) as HTMLInputElement : null;
      const li = h("li", { class: "card small stack", "data-item": String(i) },
        h("label", { class: "check" }, on, h("span", { class: `tag ${it.kind === "phrase" ? "" : "ok"}` }, it.kind === "phrase" ? "言い方" : "決まり"), h("span", { class: "sub" }, pg(it.page))), ja, why);
      return { it, on, ja, why, li };
    });
    const count = () => rows.filter((r) => r.on.checked && r.ja.value.trim()).length;
    const save = h("button", { class: "btn wide", id: "msave" }, "") as HTMLButtonElement;
    const label = () => { save.textContent = `選んだものを保存する（${count()}こ）`; save.disabled = !count(); };
    rows.forEach((r) => r.on.addEventListener("change", label)); label();
    const msg = h("p", { class: "sub", id: "msavemsg" });
    save.onclick = async () => {
      const pick = rows.filter((r) => r.on.checked && r.ja.value.trim());
      if (!pick.length) return;
      busy(save, true); msg.textContent = "保存しています…";
      try {
        const b = writeBatch(db), now = Date.now(), src = (imp.title || imp.name).slice(0, 120);
        pick.forEach((r, i) => {
          const page = r.it.page ? { page: r.it.page } : {};
          if (r.it.kind === "rule") b.set(doc(col("rules")), { ja: r.ja.value.trim().slice(0, 400), why: (r.why?.value || "").trim().slice(0, 400), tr: {}, checked: {}, by: S.uid, at: now + i, src, ...page });
          else b.set(doc(col("phrases")), { from: "ja", ja: r.ja.value.trim().slice(0, 400), tr: {}, checked: {}, by: S.uid, at: now + i, ...page });
        });
        await b.commit();
        await deleteDoc(ref(`imports/${imp.id}`)).catch(() => undefined);
      } catch (e) { toast("保存できませんでした"); msg.textContent = ""; busy(save, false); return; }
      // チームの言葉に訳す（AIは訳すだけ。訳は「未確認」のまま）
      let ok = true;
      for (const c of teamLangs()) {
        for (let k = 0; k < 6; k++) {
          msg.textContent = `${langName(c)}に訳しています…`;
          try { const r = await call<unknown, { filled: number }>("glbFill", { team: S.team, lang: c }); if (!r.filled) break; }
          catch (e) { ok = false; break; }
        }
      }
      toast(ok ? `${pick.length}こ保存しました` : `${pick.length}こ保存しました。訳はあとで足します`);
      close();
    };
    const drop = h("button", { class: "btn ghost", id: "mdrop", onclick: async () => {
      if (!confirm("この候補を捨てますか")) return;
      try { await deleteDoc(ref(`imports/${imp.id}`)); close(); } catch (e) { toast("消せませんでした"); }
    } }, "候補を捨てる");
    const all = h("button", { class: "btn ghost", id: "mall", onclick: () => { const v = !rows.every((r) => r.on.checked); rows.forEach((r) => { r.on.checked = v; }); label(); } }, "すべて選ぶ・外す");
    return h("div", { id: "mreview" }, h("h2", null, "候補を確かめる"),
      h("p", { class: "sub" }, `${imp.title || imp.name}。決まり ${imp.items.filter((x) => x.kind === "rule").length}こ、言い方 ${imp.items.filter((x) => x.kind === "phrase").length}こ。`),
      h("ol", { class: "plain small" }, h("li", null, "マニュアルと同じ意味か、確かめてください。直せます。"), h("li", null, "いらないものは、印を外してください。"), h("li", null, "保存すると、外国人スタッフの言葉に訳します。訳は、確かめるまで「未確認」です。")),
      imp.notes.length ? h("div", { class: "warnbox", id: "mnotes" }, h("p", null, "次のページは、AIは書き出していません。必要なら、自分で決まりを足してください。"),
        h("ol", { class: "plain" }, imp.notes.map((n) => h("li", null, `${pg(n.page)}：${TOPIC_JA[n.topic] || n.topic}`)))) : null,
      h("div", { class: "row wrap" }, all, drop),
      h("ul", { class: "cards" }, rows.map((r) => r.li)), msg, save);
  });
}
