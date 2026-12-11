// 站点级常量。标题和描述是占位，视觉阶段再定。
export const SITE = {
  title: 'Aya',
  description: '个人主页与博客（占位文案，视觉阶段再定）',
  url: 'https://gensokyonoaya.github.io',
  lang: 'zh-CN',
  author: 'GensokyonoAya',
  ogImage: '/og/site.png',
  // 文章页报纸零件
  paper: '幻想乡的文', // 报头报名
  dateline: '幻想乡', // 电头地点
  seal: '文', // 钤印印文
} as const;

// giscus：repo id 与分类 id 取自 GitHub（仓库 node id / Discussions 分类 id）。
export const GISCUS = {
  repo: 'Gensokyonoaya/Gensokyonoaya.github.io',
  repoId: 'R_kgDOH3kjnw',
  category: 'Announcements',
  categoryId: 'DIC_kwDOH3kjn84DMxyZ',
  mapping: 'pathname',
  lang: 'zh-CN',
} as const;

// 文章 URL 保留字：这些名字被 /blog/ 下的功能页占用，不能当文章 slug 用。
export const RESERVED_SLUGS = ['archives', 'tags', 'categories', 'search'] as const;
