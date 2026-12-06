// 估算阅读时长：中日韩字符按 300 字/分钟，拉丁词按 200 词/分钟。
const CJK = /[一-鿿぀-ヿ가-힯]/g;
const LATIN_WORD = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;

export function readingTime(text: string): { minutes: number; words: number } {
  const cjk = (text.match(CJK) ?? []).length;
  const latin = (text.replace(CJK, ' ').match(LATIN_WORD) ?? []).length;
  const minutes = Math.max(1, Math.round(cjk / 300 + latin / 200));
  return { minutes, words: cjk + latin };
}
