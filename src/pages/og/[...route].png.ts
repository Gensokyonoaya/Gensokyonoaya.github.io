import { OGImageRoute } from 'astro-og-canvas';
import { SITE } from '../../consts';

// 站点级 OG 预览图。文字只用拉丁字符，因此不依赖中文字体文件，
// 在 CI（ubuntu）上也不会出现缺字。
const pages = {
  site: { title: SITE.title, description: 'gensokyonoaya.github.io' },
};

export const { getStaticPaths, GET } = await OGImageRoute({
  pages,
  // 默认会在 slug 后再补一个 .png，导致生成 /og/site.png.png
  getSlug: (path) => path,
  getImageOptions: () => ({
    title: SITE.title,
    description: 'gensokyonoaya.github.io',
    bgGradient: [[247, 243, 234], [247, 243, 234]],
    padding: 96,
    font: {
      title: { color: [28, 26, 23], size: 96, weight: 'Bold' },
      description: { color: [95, 88, 78], size: 36, weight: 'Normal' },
    },
    fonts: [
      './node_modules/katex/dist/fonts/KaTeX_Main-Regular.ttf',
      './node_modules/katex/dist/fonts/KaTeX_Main-Bold.ttf',
    ],
  }),
});
