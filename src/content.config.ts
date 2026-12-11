import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const blog = defineCollection({
  // 同时接受 .md 和 .mdx；slug 就是文件名（不含扩展名）
  loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx}' }),
  schema: ({ image }) => z.object({
    title: z.string(),
    description: z.string().optional(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    category: z.string().optional(),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
    // 双语留空：以后加英文版时用这个字段区分
    lang: z.string().default('zh'),
    // 视觉阶段可能要用封面，先占位
    cover: image().optional(),
    coverAlt: z.string().optional(),
    toc: z.boolean().default(true),
  }),
});

export const collections = { blog };
