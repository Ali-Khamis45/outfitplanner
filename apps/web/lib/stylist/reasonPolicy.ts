import type { WardrobeItem } from "../wardrobe/schema.ts";

const colours: Record<string, string> = { navy: "كحلي", moss: "زيتي", chalk: "أوف وايت", sand: "بيج", ink: "كحلي غامق", slate: "رمادي" };
export function arabicItemLabels(item: WardrobeItem) {
  const type = item.type.trim().toLowerCase();
  const kind = /^(?:t-?shirt|tee)$/.test(type) || (type === "top" && item.template?.startsWith("tshirt")) ? "تيشيرت"
    : /^(?:trousers|pants|casual trousers)$/.test(type) ? "بنطلون"
    : /^(?:shirt)$/.test(type) ? "قميص" : null;
  return { type_ar: kind, colours_ar: item.colors.map(c => colours[c.name.trim().toLowerCase()]).filter((value): value is string => !!value) };
}
export function templateReason(items: WardrobeItem[], occasion: { ar: string; en: string }, language: "arz" | "en", weatherNote: string | null) {
  const englishColours: Record<string, string> = { navy: "navy", moss: "moss", chalk: "chalk", sand: "sand", ink: "ink", slate: "slate" };
  const names = items.map(item => {
    const labels = arabicItemLabels(item);
    if (language === "arz") return [labels.type_ar ?? (item.category === "top" ? "قطعة فوق" : item.category === "bottom" ? "قطعة تحت" : "طبقة"), labels.colours_ar.join(" و")].filter(Boolean).join(" ");
    const type = labels.type_ar === "تيشيرت" ? "t-shirt" : labels.type_ar === "بنطلون" ? "trousers" : labels.type_ar === "قميص" ? "shirt" : item.category === "top" ? "top" : item.category === "bottom" ? "bottom" : "layer";
    return [item.colors.map(c => englishColours[c.name.trim().toLowerCase()]).filter(Boolean).join(" and "), type].filter(Boolean).join(" ");
  });
  const clothes = language === "arz" ? names.join(" و") : names.join(", ").replace(/, ([^,]+)$/, " and $1");
  const weatherText = weatherNote ? ` ${weatherNote}` : "";
  return language === "arz" ? `${clothes}، لبس مريح لـ${occasion.ar}.${weatherText}` : `${clothes}, a comfortable look for ${occasion.en}.${weatherText}`;
}

export type OccasionKey = "coffee" | "presentation" | "interview" | "client" | "work" | "dinner" | "wedding" | "ceremony" | "gym" | "walk" | "travel" | "family" | "games" | "errands" | "casual" | "formal" | "sport" | "outing" | "everyday";
const rules: [OccasionKey, RegExp, string, string, RegExp][] = [
  ["presentation", /presentation|بريزنتيشن/i, "بريزنتيشن", "presentation", /بريزنتيشن|presentation/i],
  ["interview", /interview|انترفيو/i, "انترفيو", "interview", /انترفيو|interview/i],
  ["client", /client|عميل/i, "مقابلة العميل", "client meeting", /عميل|client/i],
  ["coffee", /coffee|قهو[ةه]/i, "القهوة", "coffee", /قهو[ةه]|coffee/i],
  ["dinner", /dinner|عشا/i, "العشا", "dinner", /عشا|dinner/i],
  ["wedding", /wedding|فرح/i, "الفرح", "wedding", /فرح|wedding/i],
  ["ceremony", /ceremony|مناسب[ةه] رسمي/i, "المناسبة", "ceremony", /مناسب[ةه]|ceremony/i],
  ["family", /family|عائل[ية]/i, "الغدا العائلي", "family lunch", /غدا|عائل|family|lunch/i],
  ["games", /board.game|العب|ألعب/i, "اللعب", "games", /لعب|game/i],
  ["gym", /gym|جيم/i, "الجيم", "gym", /جيم|gym/i],
  ["walk", /walk|مشي|هتمش/i, "المشي", "walk", /مش[ىي]|walk/i],
  ["travel", /travell?ing|travel|مسافر/i, "السفر", "travel", /سفر|travel/i],
  ["errands", /errands|مشاوير/i, "المشاوير", "errands", /مشاوير|مَشاوير|errands/i],
  ["work", /office|work|شغل|مكتب/i, "الشغل", "work", /شغل|مكتب|work|office/i],
  ["sport", /\bsports?\b|رياض/i, "الرياضة", "sport", /رياض|\bsports?\b/i],
  ["formal", /formal|رسمي/i, "المناسبة", "occasion", /مناسب[ةه]|occasion/i],
  ["outing", /outing|خروج/i, "الخروجة", "outing", /خروج|outing/i],
  ["casual", /casual|كاجوال/i, "كاجوال", "casual", /كاجوال|casual/i],
];
export function occasionForReason(message: string, category: string) {
  const match = rules.find(([, pattern]) => pattern.test(message)) ?? rules.find(([key]) => key === category);
  return match ? { key: match[0], ar: match[2], en: match[3] } : { key: "everyday" as const, ar: "اليوم", en: "today" };
}
export function reasonOccasionChecks(reason: unknown, expected: OccasionKey) {
  if (typeof reason !== "string" || !reason.trim()) return { mentions: false, other: false };
  // "Sport" can describe a garment rather than a separate occasion.
  const matched = rules.filter(([key, , , , pattern]) => key !== "casual" && key !== "outing" && key !== "formal" && key !== "sport" && pattern.test(reason)).map(([key]) => key);
  const expectedRule = rules.find(([key]) => key === expected);
  const mentions = expected === "everyday" ? /اليوم|النهارده|today/i.test(reason) : !!expectedRule?.[4].test(reason);
  return { mentions, other: matched.some(key => key !== expected && !(key === "work" && (expected === "interview" || expected === "client"))) };
}
export function formalClaimAllowed(reason: unknown, items: WardrobeItem[]) {
  return typeof reason === "string" && (!items.some(item => item.formality < 3 || arabicItemLabels(item).type_ar === "تيشيرت") || !/رسم[ىي]|فورمال|شيك|\b(?:formal|smart|dressy)\b/i.test(reason));
}
export function gapReasonAllowed(reason: unknown, gapNote: unknown) {
  return typeof reason === "string" && (!gapNote || !/مناسب(?:ة|ين)?\s*(?:جدا|جدًا|تماما|تمامًا|لل|للانترفيو)|مثال[ىي]|\b(?:perfect|ideal|fully suitable|meets? (?:all|the) requirements)\b/i.test(reason));
}
// Explicitly flag known mistranslations and glossary words that contradict the
// selected items. This bounded check cannot recognise every possible synonym.
export function arabicGlossaryMatches(reason: unknown, items: WardrobeItem[]) {
  if (typeof reason !== "string") return false;
  if (/العشب|الموزي|موزي|طحلب|أزرق|ازرق|أخضر|اخضر|أبيض|ابيض|بني|اوف وايت|يناسبون|يتناسبون|يلائمون/i.test(reason)) return false;
  const allowed = items.map(arabicItemLabels);
  if (/قميص/.test(reason) && !allowed.some(item => item.type_ar === "قميص")) return false;
  if (/تيشيرت/.test(reason) && !allowed.some(item => item.type_ar === "تيشيرت")) return false;
  if (/بنطلون/.test(reason) && !allowed.some(item => item.type_ar === "بنطلون")) return false;
  for (const word of ["زيتي", "بيج", "رمادي", "أوف وايت", "كحلي غامق"]) if (reason.includes(word) && !allowed.some(item => item.colours_ar.includes(word))) return false;
  if (reason.includes("كحلي") && !allowed.some(item => item.colours_ar.includes("كحلي")) && !(reason.includes("كحلي غامق") && allowed.some(item => item.colours_ar.includes("كحلي غامق")))) return false;
  return true;
}
