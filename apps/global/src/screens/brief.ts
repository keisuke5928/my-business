// 今日の指示書（23章1）。女将や担当者が、時間・場所・仕事をひな形から選んで送る。足りないときだけ日本語を書き足す。
// 外国人スタッフは「何時・どこで・何を」を答えてから「了解」を押す（決まりは lib/brief.ts）。
// 知らせ（「分からない」と、30分前に了解がない人）は、アプリを開いているあいだ画面の上に出す（無料）。
// 閉じたスマホに通知を送るにはサーバーと支払いの登録が要るので、まだ作らない（23章1の6の6）。
import { addDoc, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "../fb";
import { ja2x } from "../ai";
import { SERVER } from "../plan";
import cfg from "../../config/brief.json";
import { S, col, ref, mmMembers, readOf, recipientsOf, rerender, teamLangs, type Instruction, type InstrRead } from "../state";
import { toFields, type ToSel } from "../lib/to";
import { toPicker, whoOf } from "./toPicker";
import { h, toast, tip } from "../ui";
import { busy, notChecked, speakJa, toastBi } from "../common";
import { bi, btnBi, curLang, plain, rb, t } from "../i18n";
import { activeItems, cleanBrief, isOk, isUnsure, itemNameOk, ITEM_MAX, lateWarn, nextSlot, placeAndTask, tasksForPlace, tasksWithItems, type Brief, type BriefItem } from "../lib/brief";
import { dangerKind } from "../lib/danger";

const TASKS = new Map(cfg.tasks.map((x) => [x.id, x]));
const TASK_IDS = cfg.tasks.map((x) => x.id);
const trOfMap = (m: Record<string, string> | undefined, lang: string) => (m as Record<string, string> | undefined)?.[lang] || "";
// 宿が足した仕事と場所（23章1の7の21）。消したもの（off）も、前に送った指示書の名前のために引く
const itemOf = (id: string): BriefItem | undefined => S.briefItems.find((x) => x.kind === "task" && x.id === id);
const placeItem = (ja: string): BriefItem | undefined => S.briefItems.find((x) => x.kind === "place" && x.ja === ja && !x.off) || S.briefItems.find((x) => x.kind === "place" && x.ja === ja);
export const taskJa = (id: string): string => TASKS.get(id)?.ja || itemOf(id)?.ja || id;
const taskTr = (id: string, lang: string) => trOfMap(TASKS.get(id)?.tr, lang) || trOfMap(itemOf(id)?.tr, lang);
const placeTr = (ja: string, lang: string) => trOfMap(cfg.places.find((p) => p.ja === ja)?.tr, lang) || trOfMap(placeItem(ja)?.tr, lang);
// 前の形の「宿の場所」（settings/brief の places）と、宿が足した場所（briefItems）
export const teamPlaces = (): string[] => [...activeItems(S.briefItems, "place").map((x) => x.ja), ...(S.briefSet?.places || [])];
// 宿が足した場所を先に、そのあとにどの宿にもある場所
export const allPlaces = (): string[] => [...new Set([...teamPlaces(), ...cfg.places.map((p) => p.ja)])];
const pad = (n: number) => String(n).padStart(2, "0");
export const localDay = (offset = 0): string => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const hm = (s: string): string => s.replace(/^0(\d)/, "$1");
const dayJa = (day: string): string => (day === localDay() ? "今日" : day === localDay(1) ? "明日" : `${Number(day.slice(5, 7))}月${Number(day.slice(8))}日`);
export const briefLine = (b: Brief): string => `${dayJa(b.day)} ${hm(b.time)}　${plain(placeAndTask(b.place, taskJa(b.task)))}`;
// 仕事ごとの印（宿が足した仕事は ✅）
const ICON: Record<string, string> = { room: "🛏️", futonOn: "🛏️", futonOff: "🛏️", bfPrep: "🍳", dinner: "🍱", clear: "🍽️", wash: "🧽", bath: "♨️", linen: "🧺", towel: "🧺", common: "🧹", greet: "🙇" };
export const taskIcon = (id: string): string => ICON[id] || "✅";
const TIMES = Array.from({ length: 38 }, (_, i) => `${pad(5 + Math.floor(i / 2))}:${i % 2 ? "30" : "00"}`);
const who = whoOf;
const recipients = (x: Instruction) => recipientsOf(x);
export const tasksAt = (place: string): string[] => tasksWithItems(place, tasksForPlace(place, cfg.places, TASK_IDS), S.briefItems);
const SIDE: Record<string, string> = { admin: "担当者", leader: "現場リーダー", ja: "日本人スタッフ" };
const senderOf = (uid: string): string => { const m = S.members.find((x) => x.id === uid); return m ? m.nick || SIDE[m.role] || "ほかの人" : "ほかの人"; };
const atJa = (ms: number) => { const d = new Date(ms); return `${d.getHours()}:${pad(d.getMinutes())}`; };

// ---------- 日本の側：ひな形で送る ----------
// sent：送れた指示書（送ったあと、入力を初めに戻して、何を送ったかをはっきり出す。どれかを選び直したら消す）
type Draft = { uid: string; day: number; time: string; place: string; task: string; extra: string; to: ToSel; busy: boolean; sent: { id: string; line: string; to: string } | null };
const fresh = (uid: string): Draft => ({ uid, day: 0, time: nextSlot(new Date()), place: "", task: "", extra: "", to: { all: true, ids: [] }, busy: false, sent: null });
const draft: Draft = fresh("");
export const justSent = (): string => draft.sent?.id || "";
export function briefForm(): HTMLElement {
  if (draft.uid !== S.uid) Object.assign(draft, fresh(S.uid));
  const places = allPlaces(), ms = mmMembers();
  if (!places.includes(draft.place)) draft.place = places[0] || "";
  // 場所に合う仕事だけ出す（23章1の7の16）。場所を変えて今の仕事が合わなくなったら、合う仕事に選び直す
  const tasks = tasksAt(draft.place);
  if (!tasks.includes(draft.task)) draft.task = tasks[0] || "";
  const toF = toFields(draft.to, ms.map((m) => m.id));
  const sel = (id: string, opts: [string, string][], val: string, set: (v: string) => void) => {
    const s = h("select", { id, onchange: () => { set(s.value); draft.sent = null; rerender(); } }, opts.map(([v, l]) => h("option", { value: v }, l))) as HTMLSelectElement; s.value = val; return s;
  };
  const extra = h("textarea", { id: "bextra", rows: "2", maxlength: "300", placeholder: "ひな形で足りないときだけ。例：お客様が早く着くので、先にお風呂からお願いします", oninput: () => { draft.extra = extra.value; if (draft.sent) { draft.sent = null; document.getElementById("bsentbox")?.remove(); } } }) as HTMLTextAreaElement;
  extra.value = draft.extra;
  const risk = dangerKind(draft.extra);
  const b: Brief = { day: localDay(draft.day), time: draft.time, place: draft.place, task: draft.task };
  const send = h("button", { class: "btn wide", id: "bsend", onclick: async () => {
    if (draft.busy || !draft.place || !draft.task || !toF) return;
    draft.busy = true; busy(send, true);
    const ex = draft.extra.trim(), langs = teamLangs().filter((l) => l !== "ja"), tr: Record<string, { text: string; back: string }> = {};
    for (const l of langs) { const p = placeTr(b.place, l) || plain(b.place), w = taskTr(b.task, l); if (w) tr[l] = { text: `${hm(b.time)} · ${p} · ${w}`, back: "" }; }
    const d: Record<string, unknown> = { ja: `${briefLine(b)}${ex ? `\n${ex}` : ""}`, easy: `${hm(b.time)}　${placeAndTask(b.place, taskJa(b.task))}`, level: "N4", tr, quiz: [], danger: dangerKind(ex) || "", ...toF, by: S.uid, at: Date.now(), brief: b };
    if (ex) d.extra = ex;
    const toLabel = toF.to === "all" ? "外国人スタッフ全員" : `${(toF.toList || [toF.to]).length}人`;
    // 送れたら、入力を初めの形に戻して、送った中身を出す。送れなかったら、入力はそのまま残す
    try {
      const r = await addDoc(col("instructions"), d);
      Object.assign(draft, fresh(S.uid), { sent: { id: r.id, line: briefLine(b) + (ex ? `（書き足しあり）` : ""), to: toLabel } });
      toast("送りました");
    } catch (e) { draft.busy = false; toast("送れませんでした。入力はそのままです。もう一度押してください。"); }
    draft.busy = false; rerender();
    // 「✓ 送りました」が画面の外にならないように、見える所まで動かす
    if (draft.sent) requestAnimationFrame(() => document.getElementById("bsentbox")?.scrollIntoView({ behavior: "smooth", block: "center" }));
  } }, "この指示書を送る") as HTMLButtonElement;
  if (draft.busy) busy(send, true);
  if (!toF || !draft.task) send.disabled = true;
  const sent = draft.sent, canAdd = S.role === "admin" || S.role === "leader";
  const sentBox = sent ? h("div", { class: "okbox", id: "bsentbox", role: "status" },
    h("b", null, "✓ 送りました"), h("br"), `${sent.line}　あて先：${sent.to}`, h("br"),
    h("span", { class: "sub" }, "下の「送った指示」のいちばん上に出ています。入力は初めに戻しました。"), " ",
    h("button", { class: "link small", onclick: () => document.querySelector(`[data-instr="${sent.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }) }, "送った指示書を見る")) : null;
  return h("section", { class: "card", id: "briefform" },
    h("h2", null, "今日の指示書"),
    sentBox,
    tip("時間、場所、仕事を選ぶだけで、外国人スタッフの言葉で届きます。スタッフは「何時・どこで・何を」に答えてから「了解」を押します。"),
    toPicker("bto", draft.to, (v) => { draft.to = v; rerender(); }),
    h("div", { class: "row wrap" },
      h("label", { class: "field" }, h("span", null, "日"), sel("bday", [["0", "今日"], ["1", "明日"]], String(draft.day), (v) => { draft.day = Number(v); })),
      h("label", { class: "field" }, h("span", null, "時間"), sel("btime", TIMES.map((x) => [x, hm(x)]), draft.time, (v) => { draft.time = v; }))),
    h("label", { class: "field" }, h("span", null, "場所"), sel("bplace", places.map((p) => [p, plain(p)]), draft.place, (v) => { draft.place = v; })),
    canAdd ? h("button", { class: "link small", id: "baddplacego", onclick: () => openItems("place") }, "＋ 場所を足す") : null,
    tasks.length ? h("label", { class: "field" }, h("span", null, "仕事"), sel("btask", tasks.map((id) => [id, plain(taskJa(id))]), draft.task, (v) => { draft.task = v; })) : null,
    canAdd ? h("button", { class: "link small", id: "baddtaskgo", onclick: () => openItems("task") }, "＋ 仕事を足す") : null,
    h("p", { class: "sub", id: "btaskhint" }, tasks.length ? (canAdd ? "この場所に合う仕事だけ出ます。ない仕事は「＋ 仕事を足す」で足せます。" : "この場所に合う仕事だけ出ます。ない仕事は、下の「自由に書いて送る」から送れます。") : canAdd ? "この場所に合う仕事が、まだありません。「＋ 仕事を足す」で足せます。" : "この場所に合う仕事が、ひな形にありません。下の「自由に書いて送る」から送ってください。"),
    h("label", { class: "field" }, h("span", null, "書き足し（日本語。なくてよい）"), extra),
    tip("書き足しは訳さずに日本語のまま届き、スタッフは音で聞けます（訳は有料のプランで使えるようにする予定）。書き足しがあると、確かめ問題は毎回出ます。"),
    risk ? h("div", { class: "warnbox" }, "アレルギーなど大事な話は、担当者が直接伝えてください。") : null,
    h("p", { class: "jbig", id: "bpreview" }, rb(`${dayJa(b.day)} ${hm(b.time)}　${placeAndTask(b.place, taskJa(b.task))}`)),
    send);
}

// プルダウンに出す場所と仕事を、宿が足す（23章1の7の21）。足すのは担当者と現場リーダー、直す・消すは担当者だけ。
// アレルギーにかかわる言葉の項目は担当者だけ（決まりの allergy() と同じ）。訳：サーバーの形ではAIの訳を作り「訳の確認」に出す。
// 無料の形では訳を作らないので、外国人スタッフには日本語（ふりがな）と音で出す。
const ed: { id: string; ja: string; places: string[]; newPlaces: string[]; newPlace: string; newTask: string; busy: boolean } = { id: "", ja: "", places: [], newPlaces: [], newPlace: "", newTask: "", busy: false };
const isAdmin = () => S.role === "admin";
const isAllergy = (s: string) => dangerKind(plain(s)) === "allergy";
const placesPicker = (id: string, sel: string[], set: (v: string[]) => void): HTMLElement => {
  const all = h("input", { type: "checkbox", checked: sel.length ? null : true, onchange: () => { set([]); rerender(); } });
  return h("fieldset", { class: "field", id }, h("legend", null, "どの場所で出すか"),
    h("div", { class: "chkgrid" },
      h("label", null, all, "全部の場所"),
      ...allPlaces().map((p) => h("label", null, h("input", { type: "checkbox", value: p, checked: sel.includes(p) ? true : null,
        onchange: (e: Event) => { const on = (e.target as HTMLInputElement).checked; set(on ? [...sel, p] : sel.filter((x) => x !== p)); rerender(); } }), plain(p)))));
};
async function makeTr(ja: string): Promise<Record<string, string>> {
  if (!SERVER) return {};
  try { const r = await ja2x(plain(ja), teamLangs().filter((l) => l !== "ja")); return Object.fromEntries(Object.entries(r.tr || {}).map(([l, x]) => [l, String((x as { text?: string }).text || "")]).filter(([, v]) => v)); }
  catch (e) { return {}; }
}
async function addItem(kind: BriefItem["kind"], raw: string, places: string[]): Promise<boolean> {
  const ja = raw.trim().slice(0, ITEM_MAX);
  if (!itemNameOk(ja)) return false;
  const dup = kind === "place" ? allPlaces().includes(ja) : TASK_IDS.some((id) => plain(taskJa(id)) === plain(ja)) || activeItems(S.briefItems, "task").some((x) => plain(x.ja) === plain(ja));
  if (dup) { toast("同じ名前が、もうあります"); return false; }
  if (!isAdmin() && isAllergy(ja)) { toast("アレルギーにかかわる項目は、担当者が足してください"); return false; }
  try { await addDoc(col("briefItems"), { kind, ja, places: kind === "task" ? places : [], tr: await makeTr(ja), checked: {}, by: S.uid, at: Date.now() }); toast("足しました。プルダウンに出ます"); return true; }
  catch (e) { toast("足せませんでした"); return false; }
}
async function saveEdit(x: BriefItem): Promise<void> {
  const ja = ed.ja.trim().slice(0, ITEM_MAX); if (!itemNameOk(ja)) return;
  ed.busy = true; rerender();
  try {
    const bt = writeBatch(db), same = ja === x.ja;
    bt.update(ref(`briefItems/${x.id}`), { ja, places: x.kind === "task" ? ed.places : [], tr: same ? x.tr : await makeTr(ja), checked: same ? {} : {}, by: S.uid, at: Date.now() });
    // 場所の名前を直したら、その場所に出している仕事も直す
    if (x.kind === "place" && !same) for (const y of activeItems(S.briefItems, "task")) if (y.places.includes(x.ja)) bt.update(ref(`briefItems/${y.id}`), { places: y.places.map((p) => (p === x.ja ? ja : p)), by: S.uid, at: Date.now() });
    await bt.commit(); ed.id = ""; toast("直しました");
  } catch (e) { toast("直せませんでした"); }
  ed.busy = false; rerender();
}
const offItem = (x: BriefItem) => { if (!confirm(`「${plain(x.ja)}」をプルダウンから消しますか？前に送った指示書は、そのまま残ります。`)) return; void updateDoc(ref(`briefItems/${x.id}`), { off: true, by: S.uid, at: Date.now() }).catch(() => toast("消せませんでした")); };
const trTag = (x: BriefItem) => { const n = teamLangs().filter((l) => l !== "ja").length, has = Object.keys(x.tr).length;
  return !n ? null : has ? (Object.values(x.checked).some(Boolean) ? null : h("span", { class: "tag warn" }, "訳は確認待ち")) : h("span", { class: "tag" }, "日本語だけ"); };
const placesText = (x: BriefItem) => (x.places.length ? x.places.map(plain).join("、") : "全部の場所");
function itemRow(x: BriefItem): HTMLElement {
  if (ed.id === x.id) {
    const inp = h("input", { maxlength: String(ITEM_MAX), value: ed.ja, oninput: () => { ed.ja = inp.value; } }) as HTMLInputElement; inp.value = ed.ja;
    return h("li", { class: "stack", "data-item": x.id }, inp, x.kind === "task" ? placesPicker(`bedplaces-${x.id}`, ed.places, (v) => { ed.places = v; }) : null,
      h("div", { class: "row" }, h("button", { class: "btn", disabled: ed.busy ? true : null, onclick: () => void saveEdit(x) }, "保存"), h("button", { class: "btn ghost", onclick: () => { ed.id = ""; rerender(); } }, "やめる")));
  }
  return h("li", { "data-item": x.id }, rb(x.ja), x.kind === "task" ? h("span", { class: "sub" }, `（${placesText(x)}）`) : null, trTag(x),
    isAdmin() ? h("button", { class: "link small", onclick: () => { Object.assign(ed, { id: x.id, ja: x.ja, places: [...x.places] }); rerender(); } }, "直す") : null,
    isAdmin() ? h("button", { class: "link small", onclick: () => offItem(x) }, "消す") : null);
}
export const openItems = (kind: "place" | "task") => {
  const d = document.getElementById("briefset") as HTMLDetailsElement | null; if (!d) return;
  d.open = true; const i = document.getElementById(kind === "place" ? "bnewplace" : "bnewtask") as HTMLInputElement | null;
  i?.scrollIntoView({ behavior: "smooth", block: "center" }); i?.focus();
};
let setOpen = false;
export function briefSettings(): HTMLElement | null {
  if (S.role !== "admin" && S.role !== "leader") return null;
  const legacy = S.briefSet?.places || [];
  // 前の形の「宿の場所」を消す（担当者だけ。決まりでも、現場リーダーは減らせない）
  const dropLegacy = (p: string) => { if (!confirm(`「${plain(p)}」をプルダウンから消しますか？`)) return;
    void setDoc(ref("settings/brief"), { places: legacy.filter((x) => x !== p), always: S.briefSet?.always || [], by: S.uid, at: Date.now() }).catch(() => toast("消せませんでした")); };
  const pin = h("input", { id: "bnewplace", maxlength: String(ITEM_MAX), placeholder: "例：2階の休憩室", oninput: () => { ed.newPlace = pin.value; } }) as HTMLInputElement;
  const tin = h("input", { id: "bnewtask", maxlength: String(ITEM_MAX), placeholder: "例：浴衣を たたむ", oninput: () => { ed.newTask = tin.value; } }) as HTMLInputElement;
  pin.value = ed.newPlace; tin.value = ed.newTask;
  const warnOf = (v: string) => (!isAdmin() && isAllergy(v) ? "アレルギーにかかわる項目は、担当者が足してください。" : "");
  const pwarn = h("p", { class: "warnbox", hidden: true }), twarn = h("p", { class: "warnbox", hidden: true });
  const watch = (i: HTMLInputElement, w: HTMLElement) => { const f = () => { const m = warnOf(i.value); w.textContent = m; w.hidden = !m; }; i.addEventListener("input", f); f(); };
  watch(pin, pwarn); watch(tin, twarn);
  const addBtn = (id: string, kind: BriefItem["kind"], inp: HTMLInputElement) => h("button", { class: "btn", id, onclick: async (e: Event) => {
    const b = e.currentTarget as HTMLButtonElement; if (b.disabled) return; busy(b, true);
    if (await addItem(kind, inp.value, kind === "task" ? ed.newPlaces : [])) { inp.value = ""; if (kind === "task") { ed.newPlaces = []; ed.newTask = ""; } else ed.newPlace = ""; }
    busy(b, false); rerender();
  } }, "足す");
  const places = activeItems(S.briefItems, "place"), tasks = activeItems(S.briefItems, "task");
  const d = h("details", { class: "card", id: "briefset", open: setOpen || ed.id ? true : null, ontoggle: () => { setOpen = (d as HTMLDetailsElement).open; } },
    h("summary", null, "プルダウンに場所と仕事を足す"),
    tip(`宿にある場所と、いつもの仕事を足せます。足したものは、この宿のプルダウンだけに出ます。お客様の名前や部屋番号は書かないでください。読みをつけるときは「浴衣{ゆかた}」のように書きます。${isAdmin() ? "" : "直す・消すは担当者がします。"}`),
    h("h3", null, "宿の場所"),
    places.length || legacy.length ? h("ul", { class: "plain itemlist", id: "bplacelist" }, ...places.map(itemRow),
      ...legacy.map((p) => h("li", null, plain(p), isAdmin() ? h("button", { class: "link small", onclick: () => dropLegacy(p) }, "消す") : null))) : null,
    h("div", { class: "row" }, pin, addBtn("baddplace", "place", pin)), pwarn,
    h("h3", null, "宿の仕事"),
    tasks.length ? h("ul", { class: "plain itemlist", id: "btasklist" }, tasks.map(itemRow)) : null,
    h("label", { class: "field" }, h("span", null, "仕事の名前（短く。例：〇〇を △△する）"), tin), twarn,
    placesPicker("bnewplaces", ed.newPlaces, (v) => { ed.newPlaces = v; }),
    addBtn("baddtask", "task", tin),
    SERVER ? null : h("p", { class: "sub" }, "今の形（無料）では訳を作らないので、外国人スタッフには日本語（ふりがな）と音で出ます。"));
  return d;
}

// 送った指示書の、1人ずつの「了解」と時刻、「分からない」、まだ（開いただけでは印をつけない。答え合わせはしない。23章1の7の17）
export function briefSent(x: Instruction, canSee: boolean): HTMLElement[] {
  const b = cleanBrief(x.brief); if (!b) return [];
  const rs = recipients(x), reads = rs.map((u) => ({ u, r: readOf(x.id, u) }));
  const ok = reads.filter((y) => isOk(y.r)).length, unsure = reads.filter((y) => isUnsure(y.r)).length;
  return [
    h("p", null, h("span", { class: "tag" }, "指示書"), " ", rb(`${dayJa(b.day)} ${hm(b.time)}　${placeAndTask(b.place, taskJa(b.task))}`)),
    x.extra ? h("p", { class: "sub" }, `書き足し：${x.extra}`) : null,
    canSee ? [h("p", { class: "stat" }, `了解 ${ok}/${rs.length}`, unsure ? `　分からない ${unsure}` : ""), h("span", { class: "bar okbar" }, h("i", { style: `width:${rs.length ? (ok / rs.length) * 100 : 0}%` }))] : h("p", { class: "sub" }, "送りました。結果は現場リーダーと担当者が見ます。"),
    canSee && rs.length ? h("ol", { class: "plain brief-res" }, reads.map((y) => h("li", null, `${who(y.u)}：`, ...markOf(y.r)))) : null,
  ].filter(Boolean) as HTMLElement[];
}

// 1人の印：了解の時刻、「分からない」、まだ
const markOf = (r: InstrRead | undefined): (HTMLElement | string)[] =>
  isUnsure(r) ? [h("span", { class: "tag danger" }, "分からない")] : isOk(r) ? [h("span", { class: "tag ok" }, `✓ ${atJa(r!.okAt!)}`)] : ["まだ"];

// 担当者の「今日」と現場リーダーの「今日やること」に出す、今日の指示書のまとめ（開いてすぐ理解度が見えるように）。
// 担当者と現場リーダーは、だれが送った指示書でも見る（25章：名前つきの結果は本人、担当者、現場リーダーだけ）
// 今日の指示書の了解と、片づいていない「分からない」の合計（運営者に送る名前なしの数にも使う）
export function briefStatsToday(): { ok: number; total: number; unsure: number } {
  let ok = 0, total = 0, unsure = 0;
  for (const x of S.instrs) { const b = cleanBrief(x.brief); if (!b || b.day !== localDay()) continue;
    for (const u of recipients(x)) { const r = readOf(x.id, u); total++; if (isOk(r)) ok++; if (isUnsure(r)) unsure++; } }
  return { ok, total, unsure };
}
// 担当者の「今日」の「分からない」の数：下の知らせと同じ数え方（まだ「見た」にしていないもの。日にちを問わない）
export const briefUnsureOpen = (): number => briefAlertList().filter((a) => a.key.startsWith("u:")).length;
// 1人ぶんのまとめ（直近7日の指示書）：了解の数、届いた数、片づいていない「分からない」の数
export function briefOfPerson(uid: string): { ok: number; total: number; unsure: number } {
  const from = localDay(-6); let ok = 0, total = 0, unsure = 0;
  for (const x of S.instrs) { const b = cleanBrief(x.brief); if (!b || b.day < from || b.day > localDay(1) || !recipients(x).includes(uid)) continue;
    const r = readOf(x.id, uid); total++; if (isOk(r)) ok++; if (isUnsure(r)) unsure++; }
  return { ok, total, unsure };
}
export function briefToday(go: () => void): HTMLElement | null {
  if (S.role !== "admin" && S.role !== "leader") return null;
  const today = S.instrs.map((x) => ({ x, b: cleanBrief(x.brief) })).filter((y): y is { x: Instruction; b: Brief } => !!y.b && y.b.day === localDay())
    .sort((a, z) => a.b.time.localeCompare(z.b.time));
  const line = ({ x, b }: { x: Instruction; b: Brief }) => {
    const rs = recipients(x), outs = rs.map((u) => readOf(x.id, u)), ok = outs.filter(isOk).length, unsure = outs.filter(isUnsure).length;
    return h("li", { "data-btoday": x.id }, h("b", null, `${hm(b.time)}　`), taskIcon(b.task), " ", rb(placeAndTask(b.place, taskJa(b.task))),
      x.by !== S.uid ? h("span", { class: "sub" }, `（${senderOf(x.by)}が送った）`) : null, h("br"),
      h("span", { class: ok === outs.length ? "tag ok" : "tag" }, `了解 ${ok}/${outs.length}`),
      unsure ? h("span", { class: "tag danger" }, `分からない ${unsure}`) : null,
      h("span", { class: "bar okbar" }, h("i", { style: `width:${outs.length ? (ok / outs.length) * 100 : 0}%` })),
      // 1人ずつ、了解した時刻（だれが、いつ）
      rs.length ? h("ul", { class: "plain brief-res brief-who" }, rs.map((u, i) => h("li", null, `${who(u)} `, ...markOf(outs[i])))) : null);
  };
  return h("section", { class: "card", id: "brieftoday" }, h("h2", null, "今日の指示書"),
    today.length ? h("ul", { class: "plain" }, today.map(line)) : h("p", { class: "empty" }, "今日の指示書は、まだ送っていません。"),
    h("button", { class: "btn ghost", id: "brieftodaygo", onclick: go }, today.length ? "くわしく見る・送る" : "今日の指示書を送る"));
}

// ---------- 知らせ（アプリを開いているあいだ。担当者と現場リーダー） ----------
const SEEN = "glb-brief-seen", TOLD = "glb-brief-told";
const loadSet = (k: string): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(k) || "[]")); } catch (e) { return new Set(); } };
const keepSet = (k: string, s: Set<string>) => { try { localStorage.setItem(k, JSON.stringify([...s].slice(-300))); } catch (e) { /* なし */ } };
interface Alert { key: string; text: string; }
export function briefAlertList(now = Date.now()): Alert[] {
  if (S.role !== "admin" && S.role !== "leader") return [];
  const seen = loadSet(SEEN), out: Alert[] = [];
  for (const x of S.instrs) {
    const b = cleanBrief(x.brief); if (!b) continue;
    const rs = recipients(x);
    for (const u of rs) { const r = readOf(x.id, u); if (isUnsure(r)) out.push({ key: `u:${x.id}:${u}:${r!.unsureAt}`, text: `${who(u)}が「分からない」を押しました（${briefLine(b)}）` }); }
    const notOk = rs.filter((u) => !isOk(readOf(x.id, u)));
    if (lateWarn(b, now, notOk.length)) out.push({ key: `l:${x.id}`, text: `${hm(b.time)}の指示書に、まだ「了解」がありません：${notOk.map(who).join("、")}（${plain(taskJa(b.task))}）` });
  }
  return out.filter((a) => !seen.has(a.key));
}
export const briefAlertCount = (): number => briefAlertList().length;
function tellDevice(list: Alert[]): void {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const told = loadSet(TOLD); let n = 0;
  for (const a of list) if (!told.has(a.key)) { told.add(a.key); n++; try { new Notification("今日の指示書", { body: a.text, tag: a.key }); } catch (e) { /* なし */ } }
  if (n) keepSet(TOLD, told);
}
export function briefAlerts(): HTMLElement | null {
  const list = briefAlertList(); if (!list.length) return null;
  tellDevice(list);
  const ask = typeof Notification !== "undefined" && Notification.permission === "default";
  return h("section", { class: "card", id: "briefalerts" }, h("h2", null, "指示書の知らせ"),
    h("ul", { class: "plain" }, list.map((a) => h("li", { class: "warnbox" }, a.text, " ",
      h("button", { class: "link small", onclick: () => { const s = loadSet(SEEN); s.add(a.key); keepSet(SEEN, s); rerender(); } }, "見た")))),
    ask ? h("button", { class: "btn ghost", id: "bnotify", onclick: () => { void Notification.requestPermission().then(() => rerender()); } }, "アプリを開いている間、スマホの知らせも出す") : null);
}
// 30分前の知らせのために、時刻が近い指示書があるときは1分ごとに描き直す
if (typeof window !== "undefined") setInterval(() => {
  if (S.role !== "admin" && S.role !== "leader") return;
  const now = Date.now();
  if (S.instrs.some((x) => { const b = cleanBrief(x.brief); return !!b && lateWarn(b, now, 1) !== lateWarn(b, now - 60000, 1); })) rerender();
}, 60000);

// ---------- 外国人スタッフ：指示書を見て「了解」を押す（答え合わせはしない。23章1の7の17） ----------
const readRef = (id: string) => ref(`instrReads/${id}_${S.uid}`);
const saveRead = (x: Instruction, d: Record<string, unknown>) => setDoc(readRef(x.id), { instr: x.id, uid: S.uid, sender: x.by, ...d }, { merge: true });
const label = (f: "place" | "task", v: string): HTMLElement => {
  const lang = curLang();
  return bi({ l: f === "place" ? placeTr(v, lang) : taskTr(v, lang), ja: f === "place" ? v : taskJa(v) });
};
const sending = new Set<string>();
export function mmBriefCard(x: Instruction): HTMLElement | null {
  const b = cleanBrief(x.brief); if (!b) return null;
  const r = readOf(x.id), lang = curLang(), day = b.day === localDay() ? t("briefToday") : b.day === localDay(1) ? t("briefTomorrow") : null;
  const head = h("div", { class: "brief-head" },
    h("p", { class: "brief-when" }, day ? bi(day) : `${Number(b.day.slice(5, 7))}/${Number(b.day.slice(8))}`, " ", h("b", null, hm(b.time))),
    h("p", null, "📍 ", label("place", b.place)), h("p", null, `${taskIcon(b.task)} `, label("task", b.task)),
    // 宿が足した項目で訳がないときは、日本語を音でも聞けるように
    lang !== "ja" && (!placeTr(b.place, lang) || !taskTr(b.task, lang)) ? h("button", { class: "btn ghost", "aria-label": "音", "data-bspeak": x.id, onclick: () => speakJa(`${plain(b.place)}、${plain(taskJa(b.task))}`) }, "🔊") : null,
    lang !== "ja" ? notChecked() : null);
  const unsureBtn = (txt: ReturnType<typeof t>, cls: string) => btnBi(txt, { class: cls, "data-bunsure": x.id, onclick: () => void saveRead(x, { unsureAt: Date.now() }).then(() => toastBi(t("briefUnsureSent"))).catch(() => toast("送れませんでした")) });
  const extra = x.extra ? h("div", { class: "hint" }, h("p", { lang: "ja" }, x.extra), h("button", { class: "btn ghost", "aria-label": "音", onclick: () => speakJa(x.extra!) }, "🔊"), bi(t("briefExtraJa"))) : null;
  const danger = x.danger ? h("p", { class: "warnbox" }, bi(t("instrDanger"))) : null;
  // 了解のあとも、小さく「やっぱり分からない」を出す（押すと担当者と現場リーダーに知らせが出る。もう一度「了解」を押せる）
  if (isOk(r)) return h("li", { class: "card instr brief done", "data-instr": x.id }, head, extra, danger, h("span", { class: "tag ok" }, bi(t("briefOkDone"))),
    h("div", { class: "row end" }, unsureBtn(t("briefUnsureLater"), "link small")));
  const ok = btnBi(t("briefOk"), { class: "btn wide bigok", "data-bok": x.id, onclick: async () => {
    if (sending.has(x.id)) return; sending.add(x.id); busy(ok, true);
    try { await saveRead(x, { okAt: Date.now() }); } catch (e) { toast("送れませんでした"); busy(ok, false); }
    sending.delete(x.id);
  } }) as HTMLButtonElement;
  const unsure = isUnsure(r) ? h("span", { class: "tag warn" }, bi(t("briefUnsureSent"))) : unsureBtn(t("briefUnsure"), "btn ghost");
  return h("li", { class: "card instr brief fresh", "data-instr": x.id }, head, extra, danger, ok, h("div", { class: "row end" }, unsure));
}
export type { InstrRead };
