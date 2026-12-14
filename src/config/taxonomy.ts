// 分类配置：路由参数用 ASCII key，页面展示用中文 label 与中图法编号 clc。
// content.config.ts 里的 category 枚举与这里的 key 一一对应。

export const CATEGORY_MAP = {
  philosophy: { label: '哲学', clc: 'B0', edition: '思辨别册' },
  reading: { label: '读书', clc: 'Z1', edition: '书札纪要' },
  tech: { label: '技术', clc: 'TP3', edition: '技术号外' },
  fiction: { label: '幻想', clc: 'I24', edition: '幻想异闻' },
} as const;

export type CategoryKey = keyof typeof CATEGORY_MAP;

export const CATEGORY_KEYS = Object.keys(CATEGORY_MAP) as CategoryKey[];

/** 未分类文章的兜底元数据 */
export const CATEGORY_FALLBACK = { clc: 'Z0', edition: '非卖品' } as const;

export function categoryMeta(key: string | undefined) {
  return key !== undefined && key in CATEGORY_MAP ? CATEGORY_MAP[key as CategoryKey] : null;
}
