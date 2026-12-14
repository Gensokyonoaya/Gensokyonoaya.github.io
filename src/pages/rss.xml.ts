import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';
import { CATEGORY_MAP } from '../config/taxonomy';
import { SITE } from '../consts';

export async function GET(context: { site?: URL }) {
  const posts = (await getCollection('blog', ({ data }) => !data.draft)).sort(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf(),
  );

  const site = context.site ?? new URL(SITE.url);
  const self = new URL('/rss.xml', site).toString();

  return rss({
    title: SITE.title,
    description: SITE.description,
    site,
    xmlns: { atom: 'http://www.w3.org/2005/Atom' },
    customData: `<language>${SITE.lang}</language><atom:link href="${self}" rel="self" type="application/rss+xml" />`,
    items: posts.map((post) => ({
      title: post.data.title,
      pubDate: post.data.pubDate,
      description: post.data.description,
      link: '/posts/' + post.id + '/',
      categories: post.data.category ? [CATEGORY_MAP[post.data.category].label] : [],
    })),
  });
}
