import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import pagefind from 'astro-pagefind';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

// site: 用于生成绝对地址（sitemap / RSS / canonical）。用户站点，base 保持默认 '/'。
// trailingSlash + build.format: 全站统一带结尾斜杠，URL 风格一致。
export default defineConfig({
  site: 'https://gensokyonoaya.github.io',
  trailingSlash: 'always',
  build: { format: 'directory' },
  // 纹理已经是压缩过的 webp，内联成 base64 只会让样式表膨胀三分之一：
  // 全部输出为独立文件，按需加载、长期缓存
  vite: { build: { assetsInlineLimit: 0 } },
  integrations: [mdx(), sitemap(), pagefind()],
  markdown: {
    // Astro 7 的写法：处理器工厂挂在 markdown.processor 上，MDX 会继承同一套插件
    processor: unified({
      remarkPlugins: [remarkMath],
      rehypePlugins: [rehypeKatex],
    }),
    // 占位主题，视觉方案确定后再换
    shikiConfig: { theme: 'github-dark' },
  },
});
