import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const blog = defineCollection({
  // 同时接受 .md 和 .mdx；slug 就是文件名（不含扩展名）
  loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx}' }),
  schema: ({ image }) => z.object({
    title: z.string(),
    // 专供 SEO / RSS / 列表页 / OG 图
    description: z.string().max(180).optional(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    // 分类用 ASCII key，展示名与中图法编号见 src/config/taxonomy.ts
    category: z.enum(['philosophy', 'reading', 'tech', 'fiction']).optional(),
    tags: z.array(z.string().trim().min(1)).default([]),
    draft: z.boolean().default(false),
    // 双语：以后加英文版时用 translationKey 做互链
    lang: z.enum(['zh', 'en']).default('zh'),
    translationKey: z.string().optional(),
    cover: image().optional(),
    coverAlt: z.string().optional(),
    toc: z.boolean().default(true),
    // 报刊视觉字段，全部可选
    stickyNote: z.string().max(56).optional(), // 报头右上角贴纸；不填则不渲染
    edition: z.string().max(12).optional(), // 报头角标；默认从分类推导
    seal: z.string().max(2).optional(), // 右下角朱印；默认「文」，草稿显示「校」
  }),
});

export const collections = { blog };
