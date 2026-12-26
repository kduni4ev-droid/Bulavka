import fs from 'node:fs/promises';
import path from 'node:path';

function decodeHtml(str = '') {
  return str
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/&#8217;|&#039;/g, "'")
    .replace(/&laquo;/g, '«')
    .replace(/&raquo;/g, '»')
    .replace(/&#\d+;/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyPattern(title, text, defaultAudience = 'women') {
  const hay = `${title} ${text}`.toLowerCase();

  let audience = defaultAudience;
  if (/детск|ребенк|малыш|девочк|мальчик|kids|toddler|baby|girl|boy|child|infant/.test(hay)) {
    audience = 'kids';
  } else if (/мужск|унисекс|unisex|men\b|mens/.test(hay)) {
    audience = 'unisex';
  }

  let category = 'top';
  if (/платье|сарафан|dress|gown|sundress|slip dress|pinafore/.test(hay)) {
    category = 'dress';
  } else if (/юбк|skirt/.test(hay)) {
    category = 'skirt';
  } else if (/брюк|шорт|штаны|джинс|комбинезон|pants|trouser|shorts|legging|jumpsuit|romper|jogger|overalls/.test(hay)) {
    category = 'pants';
  } else if (/жакет|пальто|куртк|жилет|кардиган|пиджак|бомбер|jacket|coat|blazer|vest|cardigan|trench|kimono|cape/.test(hay)) {
    category = 'outerwear';
  } else if (/худи|свитшот|толстовк|лонгслив|футболк|водолазк|пижам|hoodie|sweatshirt|tee|t-shirt|pullover|sweater|pajama|raglan/.test(hay)) {
    category = 'knitwear';
  } else if (/сумк|рюкзак|косметичк|шапк|шарф|фартук|подушк|игрушк|кошел|bag|tote|pouch|hat|beanie|apron|scrunchie|pillow|wallet|clutch|backpack|quilt|bib|plush|basket/.test(hay)) {
    category = 'accessories';
  } else if (/блуз|рубашк|топ|майк|туник|blouse|shirt|top|camisole|tank|tunic|peplum|bodysuit/.test(hay)) {
    category = 'top';
  }

  let fabricGroup = 'woven';
  if (/трикотаж|футер|кулирк|интерлок|кашкорсе|джерси|knit|jersey|fleece|french terry|stretch|rib|spandex|minky/.test(hay)) {
    fabricGroup = 'knit';
  } else if (/шёлк|шелк|вискоз|шифон|атлас|штапель|silk|viscose|rayon|chiffon|satin|crepe|challis/.test(hay)) {
    fabricGroup = 'delicate';
  } else if (/джинс|деним|драп|пальтов|кожа|экокожа|замш|твид|denim|wool|canvas|leather|twill|heavy|corduroy/.test(hay)) {
    fabricGroup = 'heavy';
  }

  let difficulty = 'intermediate';
  if (/новичк|прост|легк|базов|beginner|easy|simple|quick|basic/.test(hay)) {
    difficulty = 'beginner';
  } else if (/подклад|воротник|шлиц|пиджак|пальто|корсет|tailored|lined|corset|blazer|coat|advanced/.test(hay)) {
    difficulty = 'advanced';
  } else if (category === 'accessories' || category === 'skirt') {
    difficulty = 'beginner';
  }

  const consumptionMap = {
    dress: 2.0,
    top: 1.3,
    skirt: 1.2,
    pants: 1.6,
    outerwear: 2.2,
    knitwear: 1.5,
    accessories: 0.6,
  };

  return {
    category,
    audience,
    fabricGroup,
    difficulty,
    recommendedMeters: consumptionMap[category] || 1.5,
  };
}

const PATTERN_FILTER_RE =
  /pattern|выкройк|dress|skirt|blouse|shirt|top|pants|shorts|jacket|coat|hoodie|sweatshirt|tee|t-shirt|tunic|romper|jumpsuit|legging|cardigan|bag|tote|pouch|apron|hat|beanie|quilt|wallet|backpack|pajama|vest|kimono/i;
const EXCLUDE_RE =
  /^как\s|купить|распечатать|плоттер|вопрос-ответ|оплата|доставка|бонусн|спецпредложен|осноровка|roundup|gift guide|review|giveaway|sale|coupon|how to|guide|tutorial|sewing machine|iron|scissors|needle|podcast|sewjo|tips:|organization|print.*pattern|best\s+\d+|list of|ideas for|hacks/i;

async function fetchWpSource({
  name,
  prefix,
  baseApiUrl,
  maxPages,
  perPage = 100,
  defaultAudience = 'women',
  sizeRange = 'XS – 3XL (RU 40–56)',
  baseHeightCm = 168,
  strictTitleFilter = true,
}) {
  const collected = [];
  for (let page = 1; page <= maxPages; page++) {
    const sep = baseApiUrl.includes('?') ? '&' : '?';
    // Use _fields + _embed=wp:featuredmedia for fast, light responses
    const url = `${baseApiUrl}${sep}per_page=${perPage}&page=${page}&_embed=wp:featuredmedia`;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'BulavkaPatternParser/2.0' } });
      if (!res.ok) break;
      const posts = await res.json();
      if (!Array.isArray(posts) || posts.length === 0) break;

      for (const p of posts) {
        const rawTitle = decodeHtml(p.title?.rendered || '');
        const title = rawTitle
          .replace(/\s*[–-]\s*(free\s+)?pdf\s+sewing\s+pattern.*$/i, '')
          .trim();
        if (title.length < 5) continue;
        if (EXCLUDE_RE.test(title)) continue;
        if (strictTitleFilter && !PATTERN_FILTER_RE.test(title)) continue;

        const excerpt = decodeHtml(p.excerpt?.rendered || '').slice(0, 150);
        const contentHtml = p.content?.rendered || '';
        const pdfMatch = contentHtml.match(/https?:\/\/[^"'\s<>]+\.pdf/i);
        const imageUrl =
          p._embedded?.['wp:featuredmedia']?.[0]?.media_details?.sizes?.medium?.source_url ||
          p._embedded?.['wp:featuredmedia']?.[0]?.source_url ||
          '';

        const meta = classifyPattern(title, excerpt, defaultAudience);
        collected.push({
          id: `${prefix}-${p.id}`,
          title,
          excerpt,
          sourceName: name,
          sourceUrl: p.link,
          pdfUrl: pdfMatch ? pdfMatch[0] : undefined,
          imageUrl,
          language: 'en',
          sizeRange,
          baseHeightCm,
          ...meta,
          audience: defaultAudience === 'kids' ? 'kids' : meta.audience,
        });
      }

      const totalPages = parseInt(res.headers.get('x-wp-totalpages') || '1', 10);
      if (page >= totalPages || posts.length < perPage) break;
    } catch {
      break;
    }
  }
  return collected;
}

async function parseShkatulka() {
  const baseUrl = 'https://materials.tell4all.ru';
  const urls = [
    `${baseUrl}/category/vykrojki/besplatnye-vykrojki/`,
    `${baseUrl}/pattern/`,
    `${baseUrl}/pattern/?PAGEN_1=2`,
    `${baseUrl}/pattern/?PAGEN_1=3`,
  ];
  const items = [];
  const seen = new Set();

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
      });
      if (!res.ok) continue;
      const html = await res.text();

      // Strictly match ONLY real pattern pages: /pattern/vykroyka-.../
      const linkRegex =
        /<a[^>]+href="(?:https?:\/\/materials\.tell4all\.ru)?(\/pattern\/vykroyka-[^"#?]+\/)"[^>]*>([\s\S]*?)<\/a>/gi;
      let match;

      while ((match = linkRegex.exec(html)) !== null) {
        const relPath = match[1];
        const sourceUrl = `${baseUrl}${relPath}`;
        const inner = match[2];
        const textTitle = decodeHtml(inner);
        const imgInLink = inner.match(/<img[^>]+(?:data-src|src)="([^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);

        if (seen.has(sourceUrl)) {
          const existing = items.find((it) => it.sourceUrl === sourceUrl);
          if (existing) {
            if (textTitle.length > existing.title.length && textTitle.length <= 120) {
              existing.title = textTitle;
              Object.assign(existing, classifyPattern(textTitle, textTitle, 'women'));
            }
            if (!existing.imageUrl && imgInLink) {
              existing.imageUrl = imgInLink[1].startsWith('http')
                ? imgInLink[1]
                : `${baseUrl}${imgInLink[1]}`;
            }
          }
          continue;
        }

        const windowHtml = html.slice(Math.max(0, match.index - 400), match.index + 500);
        const nearImg =
          imgInLink ||
          windowHtml.match(/<img[^>]+(?:data-src|src)="([^"]+\/upload\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);
        const rawImg = nearImg ? nearImg[1] : '';
        const imageUrl = rawImg ? (rawImg.startsWith('http') ? rawImg : `${baseUrl}${rawImg}`) : '';

        const title = textTitle.length >= 6 && textTitle.length <= 120 ? textTitle : '';
        if (!title || !/[а-яё]/i.test(title) || EXCLUDE_RE.test(title)) continue;

        seen.add(sourceUrl);
        const meta = classifyPattern(title, windowHtml.slice(0, 300), 'women');
        items.push({
          id: `shkatulka-${items.length + 1}`,
          title,
          excerpt: 'Выкройка в PDF из каталога «Шкатулка» (с припусками и подробной инструкцией).',
          sourceName: 'Шкатулка (RU)',
          sourceUrl,
          imageUrl,
          language: 'ru',
          sizeRange: meta.audience === 'kids' ? 'Рост 86–146' : 'RU 40–56 (рост 164–170)',
          baseHeightCm: meta.audience === 'kids' ? 116 : 168,
          ...meta,
        });
      }
    } catch {
      continue;
    }
  }
  return items;
}

async function main() {
  const jobs = [
    ['Шкатулка (RU)', () => parseShkatulka()],
    [
      "Tiana's Closet",
      () =>
        fetchWpSource({
          name: "Tiana's Closet",
          prefix: 'tiana',
          baseApiUrl: 'https://tianascloset.com/index.php/wp-json/wp/v2/posts',
          maxPages: 5,
          perPage: 100,
          sizeRange: 'XXS – 5XL (RU 40–58)',
          strictTitleFilter: false,
        }),
    ],
    [
      'So Sew Easy',
      () =>
        fetchWpSource({
          name: 'So Sew Easy',
          prefix: 'sse',
          baseApiUrl: 'https://so-sew-easy.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 4,
          perPage: 80,
        }),
    ],
    [
      'SewModernKids',
      () =>
        fetchWpSource({
          name: 'SewModernKids',
          prefix: 'smk',
          baseApiUrl: 'https://sewmodernkids.com/wp-json/wp/v2/posts',
          maxPages: 4,
          perPage: 100,
          defaultAudience: 'kids',
          sizeRange: 'Рост 80–152 (1–12 лет)',
          baseHeightCm: 122,
        }),
    ],
    [
      'SewCanShe',
      () =>
        fetchWpSource({
          name: 'SewCanShe',
          prefix: 'scs',
          baseApiUrl: 'https://sewcanshe.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 3,
          perPage: 80,
        }),
    ],
    [
      'Heather Handmade',
      () =>
        fetchWpSource({
          name: 'Heather Handmade',
          prefix: 'hhm',
          baseApiUrl: 'https://www.heatherhandmade.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 3,
          perPage: 80,
        }),
    ],
    [
      'Melly Sews',
      () =>
        fetchWpSource({
          name: 'Melly Sews',
          prefix: 'melly',
          baseApiUrl: 'https://mellysews.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 3,
          perPage: 80,
        }),
    ],
    [
      'AppleGreen Cottage',
      () =>
        fetchWpSource({
          name: 'AppleGreen Cottage',
          prefix: 'agc',
          baseApiUrl: 'https://www.applegreencottage.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 3,
          perPage: 80,
        }),
    ],
    [
      'SewCraftyMe',
      () =>
        fetchWpSource({
          name: 'SewCraftyMe',
          prefix: 'scm',
          baseApiUrl: 'https://sewcraftyme.com/wp-json/wp/v2/posts?search=pattern',
          maxPages: 3,
          perPage: 80,
        }),
    ],
    [
      'Sweet Red Poppy',
      () =>
        fetchWpSource({
          name: 'Sweet Red Poppy',
          prefix: 'srp',
          baseApiUrl: 'https://sweetredpoppy.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 3,
          perPage: 80,
        }),
    ],
    [
      'Made Everyday',
      () =>
        fetchWpSource({
          name: 'Made Everyday',
          prefix: 'mev',
          baseApiUrl: 'https://www.madeeveryday.com/wp-json/wp/v2/posts?search=pattern',
          maxPages: 3,
          perPage: 80,
        }),
    ],
  ];

  const settled = await Promise.all(
    jobs.map(async ([name, fn]) => {
      try {
        const list = await fn();
        console.log(`✓ ${name}: ${list.length}`);
        return list;
      } catch (err) {
        console.error(`✗ ${name}: ${err.message}`);
        return [];
      }
    })
  );

  const uniqueMap = new Map();
  for (const list of settled) {
    for (const item of list) {
      if (!uniqueMap.has(item.id)) uniqueMap.set(item.id, item);
    }
  }
  const uniqueList = Array.from(uniqueMap.values());

  const payload = {
    updatedAt: new Date().toISOString(),
    total: uniqueList.length,
    patterns: uniqueList,
  };

  // Compact JSON to keep APK and network download fast
  const compactJson = JSON.stringify(payload);
  await fs.writeFile(path.resolve('src/data/parsedPatterns.json'), compactJson, 'utf-8');
  await fs.mkdir(path.resolve('releases'), { recursive: true });
  await fs.writeFile(path.resolve('releases/patterns.json'), compactJson, 'utf-8');
  console.log(`TOTAL SAVED: ${uniqueList.length} patterns (${Math.round(compactJson.length / 1024)} KB)`);
}

main();
