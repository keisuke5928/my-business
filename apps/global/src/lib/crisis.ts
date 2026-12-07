// P1-10：相談の種類と、すぐに窓口を出すべき言葉（暴力、閉じ込め、パスポートなどを取られる、死にたい気持ち）。
//   AIを使わずに、本人の言葉（6つ）と日本語の訳の両方で見つける。見つけたら、送る前でも窓口を出す。
//   アプリは窓口の案内を出すだけ。相談の中身は外に送らない（本人が自分で連絡する）。
//   サーバー側でも同じものを使う（firebase/functions-global/scripts/sync.mjs が写す）。
export const CATS = ["work", "people", "life", "money", "visa", "body", "other"] as const;
export type Cat = (typeof CATS)[number];
export const cleanCat = (v: unknown): Cat | "" => (CATS as readonly string[]).includes(String(v)) ? (v as Cat) : "";

export type CrisisKind = "self" | "violence" | "confine" | "papers";
// 1つ目の文だけで見つかるもの
const ONE: [CrisisKind, RegExp][] = [
  ["self", /死にたい|自殺|消えたい|生きていたくない|生きるのがつら|kill myself|suicid|want to die|end my life|muốn chết|tự tử|tự sát|ingin mati|mau mati|bunuh diri|သေချင်|ကိုယ့်ကိုယ်ကို\s*သတ်|မိမိကိုယ်ကို\s*သတ်|मर्न\s*मन|आत्महत्या/i],
  ["violence", /殴ら|殴る|叩か|蹴ら|暴力|脅さ|脅し|beat me|beaten|punched|kicked me|hit me|violence|threaten|bị đánh|đánh tôi|đánh đập|bạo lực|đe dọa|dipukul|memukul saya|kekerasan|ditendang|diancam|ရိုက်နှက်|ထိုးကြိတ်|အကြမ်းဖက်|ခြိမ်းခြောက်|कुट्यो|कुटे|हिंसा|धम्की/i],
  ["confine", /閉じ込め|外に出られな|外出させてもらえな|外出禁止|帰らせてもらえな|逃げられな|locked (me )?(in|up)|not allowed to (go out|leave)|can'?t (go out|leave)|bị nhốt|nhốt tôi|không (được|cho) ra ngoài|không cho về|dikurung|dikunci|tidak boleh keluar|ပိတ်ထား|အပြင်\s*မထွက်ရ|ထွက်ခွင့်\s*မပေး|थुनि|बाहिर\s*जान\s*(दिँदैन|पाइन|दिएन)/i],
];
// 2つがそろったら（パスポートや在留カード ＋ 取られる、返してくれない）
const PAPER = /パスポート|旅券|在留カード|passport|residence card|hộ chiếu|thẻ (cư trú|ngoại kiều)|paspor|kartu izin tinggal|ပတ်စ်ပို့|နိုင်ငံကူးလက်မှတ်|ပတ်စပို့|राहदानी|पासपोर्ट/i;
const TAKEN = /取られ|取り上げ|預け|預か|返して|返さ|返してくれ|渡さ|没収|took|taken|take my|keep(s|ing)? my|kept|hold(s|ing)? my|give (it )?back|return|giữ|lấy|không trả|trả lại|diambil|ditahan|disimpan|dikembalikan|tidak dikembalikan|ယူထား|သိမ်းထား|ပြန်\s*မပေး|लियो|राख्यो|फिर्ता/i;

export function crisisKind(...texts: string[]): CrisisKind | null {
  for (const t of texts) {
    const s = t || "";
    for (const [k, re] of ONE) if (re.test(s)) return k;
    if (PAPER.test(s) && TAKEN.test(s)) return "papers";
  }
  return null;
}
