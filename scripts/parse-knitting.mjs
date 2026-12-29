/**
 * Open Knitting & Crochet Catalog Parser for Bulavka
 * Collects real free knitting & crochet patterns from open WordPress REST APIs,
 * detects craft (knitting/crochet), category, yarn weight, difficulty, up to 6 photos,
 * direct PDF links, and translates titles to Russian.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

function stripHtml(str = '') {
  return str
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/&#8217;|&#039;/g, "'")
    .replace(/&#\d+;/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isBadPost(title) {
  const t = title.toLowerCase();
  return (
    t.includes('roundup') ||
    t.includes('collection of') ||
    t.includes('best free') ||
    t.includes('10 free') ||
    t.includes('20 free') ||
    t.includes('25 free') ||
    t.includes('30 free') ||
    t.includes('50 free') ||
    t.includes('privacy policy') ||
    t.includes('about me') ||
    t.length < 5
  );
}

function detectCraft(title, excerpt, defaultCraft) {
  const t = `${title} ${excerpt}`.toLowerCase();
  const hasKnit = /\b(knit|knitting|knitted|спиц|вязание спицами)\b/.test(t);
  const hasCrochet = /\b(crochet|crocheted|amigurumi|крюч|амигуруми)\b/.test(t);
  if (hasKnit && !hasCrochet) return 'knitting';
  if (hasCrochet && !hasKnit) return 'crochet';
  return defaultCraft;
}

function detectCategory(title, excerpt) {
  const t = `${title} ${excerpt}`.toLowerCase();
  if (/amigurumi|toy|doll|bunny|bear|plush|cat|dog|игрушк|мишк|зайк/.test(t)) return 'toys';
  if (/baby|toddler|child|kid|newborn|booties|детск|малыш|пинетк/.test(t)) return 'kids';
  if (/sock|mitten|glove|slipper|leg warmer|носк|варежк|перчатк|тапочк/.test(t)) return 'socks_mittens';
  if (/blanket|afghan|throw|pillow|cushion|dishcloth|washcloth|coaster|rug|basket|плед|подушк|салфетк|корзин/.test(t))
    return 'blanket_home';
  if (/sweater|cardigan|pullover|vest|jumper|poncho|shrug|top|tee|tank|свитер|кардиган|жилет|джемпер|топ/.test(t))
    return 'sweater';
  if (/hat|beanie|scarf|cowl|shawl|wrap|headband|ear warmer|beret|шапк|шарф|снуд|шаль|берет|повязк/.test(t))
    return 'hat_scarf';
  return 'accessories';
}

function detectYarnWeight(title, excerpt) {
  const t = `${title} ${excerpt}`.toLowerCase();
  if (/super bulky|chunky|jumbo|thick|толст/.test(t)) return 'bulky';
  if (/worsted|aran|medium weight|category 4/.test(t)) return 'worsted';
  if (/dk|double knit|light worsted|sport|category 3/.test(t)) return 'dk';
  if (/fingering|sock yarn|lace|mohair|тонк|мохер/.test(t)) return 'fingering';
  return 'worsted';
}

function detectDifficulty(title, excerpt) {
  const t = `${title} ${excerpt}`.toLowerCase();
  if (/beginner|easy|simple|quick|basic|новичок|прост/.test(t)) return 'beginner';
  if (/cable|lace|fair isle|brioche|intarsia|advanced|сложн|жаккард|ажур/.test(t)) return 'advanced';
  return 'intermediate';
}

function extractImages(html, featured) {
  const set = new Set();
  if (featured) set.add(featured);
  const re = /<img[^>]+(?:data-lazy-src|data-src|src)=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/gi;
  let m;
  while ((m = re.exec(html)) !== null && set.size < 6) {
    const u = m[1];
    if (!/logo|icon|avatar|gravatar|pinterest|button|150x150|badge/i.test(u)) {
      set.add(u);
    }
  }
  return Array.from(set);
}

function extractPdfUrl(html) {
  const m = html.match(/href=["'](https?:\/\/[^"']+\.pdf(?:\?[^"']*)?)["']/i);
  return m ? m[1] : undefined;
}

async function fetchWpKnittingSource({ name, prefix, baseApiUrl, defaultCraft, maxPages = 3, perPage = 80 }) {
  const items = [];
  for (let page = 1; page <= maxPages; page++) {
    const sep = baseApiUrl.includes('?') ? '&' : '?';
    const url = `${baseApiUrl}${sep}per_page=${perPage}&page=${page}&_embed=wp:featuredmedia`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 BulavkaKnittingBot/1.0' },
      });
      clearTimeout(timer);
      if (!res.ok) break;
      const posts = await res.json();
      if (!Array.isArray(posts) || posts.length === 0) break;

      for (const p of posts) {
        const title = stripHtml(p.title?.rendered || '');
        if (!title || isBadPost(title)) continue;
        const html = p.content?.rendered || '';
        const excerpt = stripHtml(p.excerpt?.rendered || '').slice(0, 200);
        const featured =
          p._embedded?.['wp:featuredmedia']?.[0]?.media_details?.sizes?.medium_large?.source_url ||
          p._embedded?.['wp:featuredmedia']?.[0]?.media_details?.sizes?.medium?.source_url ||
          p._embedded?.['wp:featuredmedia']?.[0]?.source_url ||
          '';
        const images = extractImages(html, featured);
        if (images.length === 0) continue;

        items.push({
          id: `knit-${prefix}-${p.id}`,
          title,
          originalTitle: title,
          excerpt: excerpt || `Бесплатная схема вязания с сайта ${name}.`,
          sourceName: name,
          sourceUrl: p.link,
          pdfUrl: extractPdfUrl(html),
          imageUrl: images[0],
          images,
          craft: detectCraft(title, excerpt, defaultCraft),
          category: detectCategory(title, excerpt),
          yarnWeight: detectYarnWeight(title, excerpt),
          difficulty: detectDifficulty(title, excerpt),
          language: /[а-яё]/i.test(title) ? 'ru' : 'en',
        });
      }
      if (posts.length < perPage) break;
    } catch {
      clearTimeout(timer);
      break;
    }
  }
  return items;
}

async function translateTitlesToRussian(items) {
  const enItems = items.filter((it) => it.language === 'en' && !/[а-яё]/i.test(it.title));
  if (enItems.length === 0) return;
  const BATCH = 28;
  for (let i = 0; i < enItems.length; i += BATCH) {
    const slice = enItems.slice(i, i + BATCH);
    const joined = slice.map((s) => s.title.replace(/\n/g, ' ')).join('\n');
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ru&dt=t&q=${encodeURIComponent(
        joined
      )}`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();
      const translatedText = (data[0] || []).map((seg) => seg[0] || '').join('');
      const lines = translatedText.split('\n');
      if (lines.length === slice.length) {
        slice.forEach((item, idx) => {
          const ru = lines[idx].trim();
          if (ru) item.title = ru;
        });
      }
    } catch {
      // keep original English title if rate-limited
    }
    if ((i / BATCH) % 10 === 0) {
      console.log(`  translated ${Math.min(i + BATCH, enItems.length)}/${enItems.length}...`);
    }
  }
}

async function main() {
  const sources = [
    {
      name: 'Handy Little Me',
      prefix: 'hlm',
      baseApiUrl: 'https://www.handylittleme.com/wp-json/wp/v2/posts?search=free+knitting+pattern',
      defaultCraft: 'knitting',
      maxPages: 3,
    },
    {
      name: 'Sheep & Stitch',
      prefix: 'ss',
      baseApiUrl: 'https://sheepandstitch.com/wp-json/wp/v2/posts?search=pattern',
      defaultCraft: 'knitting',
      maxPages: 3,
    },
    {
      name: 'Mama In A Stitch',
      prefix: 'mias',
      baseApiUrl: 'https://www.mamainastitch.com/wp-json/wp/v2/posts?search=free+pattern',
      defaultCraft: 'knitting',
      maxPages: 3,
    },
    {
      name: 'Two of Wands',
      prefix: 'tow',
      baseApiUrl: 'https://www.twoofwands.com/wp-json/wp/v2/posts?search=pattern',
      defaultCraft: 'knitting',
      maxPages: 2,
    },
    {
      name: 'Make & Do Crew',
      prefix: 'mdc',
      baseApiUrl: 'https://makeanddocrew.com/wp-json/wp/v2/posts?search=free+pattern',
      defaultCraft: 'crochet',
      maxPages: 3,
    },
    {
      name: 'Daisy Farm Crafts',
      prefix: 'dfc',
      baseApiUrl: 'https://daisyfarmcrafts.com/wp-json/wp/v2/posts?search=pattern',
      defaultCraft: 'crochet',
      maxPages: 3,
    },
    {
      name: 'Sarah Maker',
      prefix: 'smk',
      baseApiUrl: 'https://sarahmaker.com/wp-json/wp/v2/posts?search=pattern',
      defaultCraft: 'crochet',
      maxPages: 2,
    },
    {
      name: 'Knitting Bee',
      prefix: 'kbee',
      baseApiUrl: 'https://www.knitting-bee.com/wp-json/wp/v2/posts?search=free+pattern',
      defaultCraft: 'knitting',
      maxPages: 3,
    },
    {
      name: 'B.Hooked',
      prefix: 'bhk',
      baseApiUrl: 'https://bhookedcrochet.com/wp-json/wp/v2/posts?search=pattern',
      defaultCraft: 'crochet',
      maxPages: 2,
    },
    {
      name: 'Easy Crochet',
      prefix: 'ec',
      baseApiUrl: 'https://easycrochet.com/wp-json/wp/v2/posts?search=free+pattern',
      defaultCraft: 'crochet',
      maxPages: 2,
    },
  ];

  const settled = await Promise.all(
    sources.map(async (src) => {
      const list = await fetchWpKnittingSource(src);
      console.log(`✓ ${src.name}: ${list.length} (PDFs: ${list.filter((x) => x.pdfUrl).length})`);
      return list;
    })
  );

  const uniqueMap = new Map();
  for (const list of settled) {
    for (const item of list) {
      if (!uniqueMap.has(item.id)) uniqueMap.set(item.id, item);
    }
  }
  const uniqueList = Array.from(uniqueMap.values());
  uniqueList.sort((a, b) => (b.pdfUrl ? 1 : 0) - (a.pdfUrl ? 1 : 0));

  console.log(`Translating ${uniqueList.length} knitting/crochet patterns to Russian...`);
  await translateTitlesToRussian(uniqueList);

  const payload = {
    updatedAt: new Date().toISOString(),
    total: uniqueList.length,
    directPdfCount: uniqueList.filter((x) => x.pdfUrl).length,
    patterns: uniqueList,
  };

  const json = JSON.stringify(payload);
  await fs.mkdir(path.resolve('public/data'), { recursive: true });
  await fs.mkdir(path.resolve('releases'), { recursive: true });
  await fs.writeFile(path.resolve('public/data/knittingPatterns.json'), json, 'utf-8');
  await fs.writeFile(path.resolve('releases/knitting-patterns.json'), json, 'utf-8');
  console.log(`SAVED KNITTING CATALOG: ${uniqueList.length} patterns (${Math.round(json.length / 1024)} KB)`);
}

main();
