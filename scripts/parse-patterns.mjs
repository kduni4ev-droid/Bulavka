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
  if (/детск|ребенк|малыш|девочк|мальчик|kids|toddler|baby|girl|boy|child/.test(hay)) {
    audience = 'kids';
  } else if (/мужск|унисекс|unisex|men\b/.test(hay)) {
    audience = 'unisex';
  }

  let category = 'top';
  if (/платье|сарафан|dress|gown|sundress|slip dress/.test(hay)) {
    category = 'dress';
  } else if (/юбк|skirt/.test(hay)) {
    category = 'skirt';
  } else if (/брюк|шорт|штаны|джинс|комбинезон|pants|trouser|shorts|legging|jumpsuit|romper|jogger/.test(hay)) {
    category = 'pants';
  } else if (/жакет|пальто|куртк|жилет|кардиган|пиджак|бомбер|jacket|coat|blazer|vest|cardigan|trench/.test(hay)) {
    category = 'outerwear';
  } else if (/худи|свитшот|толстовк|лонгслив|футболк|водолазк|hoodie|sweatshirt|tee|t-shirt|pullover|sweater/.test(hay)) {
    category = 'knitwear';
  } else if (/сумк|рюкзак|косметичк|шапк|шарф|фартук|подушк|игрушк|bag|tote|pouch|hat|beanie|apron|scrunchie|pillow/.test(hay)) {
    category = 'accessories';
  } else if (/блуз|рубашк|топ|майк|туник|blouse|shirt|top|camisole|tank|tunic/.test(hay)) {
    category = 'top';
  }

  let fabricGroup = 'woven';
  if (/трикотаж|футер|кулирк|интерлок|кашкорсе|джерси|knit|jersey|fleece|french terry|stretch|rib|spandex/.test(hay)) {
    fabricGroup = 'knit';
  } else if (/шёлк|шелк|вискоз|шифон|атлас|штапель|silk|viscose|rayon|chiffon|satin|crepe|challis/.test(hay)) {
    fabricGroup = 'delicate';
  } else if (/джинс|деним|драп|пальтов|кожа|экокожа|замш|твид|denim|wool|canvas|leather|twill|heavy/.test(hay)) {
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

async function fetchWpPages(baseApiUrl, maxPages, perPage, mapper) {
  const collected = [];
  for (let page = 1; page <= maxPages; page++) {
    const sep = baseApiUrl.includes('?') ? '&' : '?';
    const url = `${baseApiUrl}${sep}per_page=${perPage}&page=${page}&_embed`;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'BulavkaPatternParser/1.0' } });
      if (!res.ok) break;
      const posts = await res.json();
      if (!Array.isArray(posts) || posts.length === 0) break;
      for (const p of posts) {
        const item = mapper(p);
        if (item) collected.push(item);
      }
      if (posts.length < perPage) break;
    } catch {
      break;
    }
  }
  return collected;
}

async function parseTianasCloset() {
  return fetchWpPages(
    'https://tianascloset.com/index.php/wp-json/wp/v2/posts',
    3,
    80,
    (p) => {
      const title = decodeHtml(p.title?.rendered || '')
        .replace(/\s*[–-]\s*(free\s+)?pdf\s+sewing\s+pattern.*$/i, '')
        .trim();
      if (title.length < 4) return null;
      const excerpt = decodeHtml(p.excerpt?.rendered || '').slice(0, 180);
      const imageUrl =
        p._embedded?.['wp:featuredmedia']?.[0]?.media_details?.sizes?.medium?.source_url ||
        p._embedded?.['wp:featuredmedia']?.[0]?.source_url ||
        '';
      const meta = classifyPattern(title, excerpt, 'women');
      return {
        id: `tiana-${p.id}`,
        title,
        excerpt,
        sourceName: "Tiana's Closet",
        sourceUrl: p.link,
        imageUrl,
        language: 'en',
        sizeRange: 'XXS – 5XL (RU 40–58)',
        baseHeightCm: 168,
        ...meta,
      };
    }
  );
}

async function parseSoSewEasy() {
  return fetchWpPages(
    'https://so-sew-easy.com/wp-json/wp/v2/posts?search=free+pattern',
    2,
    50,
    (p) => {
      const title = decodeHtml(p.title?.rendered || '');
      if (!/pattern|dress|skirt|bag|top|pants|tote|apron|shirt|shorts|tunic|jacket/i.test(title)) {
        return null;
      }
      const excerpt = decodeHtml(p.excerpt?.rendered || '').slice(0, 180);
      const imageUrl =
        p._embedded?.['wp:featuredmedia']?.[0]?.media_details?.sizes?.medium?.source_url ||
        p._embedded?.['wp:featuredmedia']?.[0]?.source_url ||
        '';
      const meta = classifyPattern(title, excerpt, 'women');
      return {
        id: `sse-${p.id}`,
        title,
        excerpt,
        sourceName: 'So Sew Easy',
        sourceUrl: p.link,
        imageUrl,
        language: 'en',
        sizeRange: 'XS – 3XL (RU 40–56)',
        baseHeightCm: 168,
        ...meta,
      };
    }
  );
}

async function parseSewModernKids() {
  return fetchWpPages(
    'https://sewmodernkids.com/wp-json/wp/v2/posts',
    2,
    50,
    (p) => {
      const title = decodeHtml(p.title?.rendered || '');
      if (!/pattern|выкройк/i.test(title) || title.length < 5) return null;
      const excerpt = decodeHtml(p.excerpt?.rendered || '').slice(0, 180);
      const imageUrl =
        p._embedded?.['wp:featuredmedia']?.[0]?.media_details?.sizes?.medium?.source_url ||
        p._embedded?.['wp:featuredmedia']?.[0]?.source_url ||
        '';
      const meta = classifyPattern(title, excerpt, 'kids');
      return {
        id: `smk-${p.id}`,
        title,
        excerpt,
        sourceName: 'SewModernKids',
        sourceUrl: p.link,
        imageUrl,
        language: 'en',
        sizeRange: 'Рост 80–152 (1–12 лет)',
        baseHeightCm: 122,
        ...meta,
        audience: 'kids',
      };
    }
  );
}

async function parseShkatulka(maxPages = 8) {
  const baseUrl = 'https://materials.tell4all.ru';
  const items = [];
  const seen = new Set();

  for (let page = 1; page <= maxPages; page++) {
    const url =
      page === 1
        ? `${baseUrl}/category/vykrojki/besplatnye-vykrojki/`
        : `${baseUrl}/category/vykrojki/besplatnye-vykrojki/page/${page}/`;
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
      });
      if (!res.ok) break;
      const html = await res.text();

      const linkRegex =
        /<a[^>]+href="(?:https?:\/\/materials\.tell4all\.ru)?(\/[^"#?]*vykro[^"#?]*\/)"[^>]*>([\s\S]*?)<\/a>/gi;
      let match;
      let addedOnPage = 0;

      while ((match = linkRegex.exec(html)) !== null) {
        const relPath = match[1];
        if (relPath.startsWith('/category/') || relPath.startsWith('/tag/')) continue;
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
          windowHtml.match(/<img[^>]+(?:data-src|src)="([^"]+\/uploads\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);
        const rawImg = nearImg ? nearImg[1] : '';
        const imageUrl = rawImg ? (rawImg.startsWith('http') ? rawImg : `${baseUrl}${rawImg}`) : '';

        const title = textTitle.length >= 6 && textTitle.length <= 120 ? textTitle : '';
        if (!title || !/[а-яё]/i.test(title)) continue;

        seen.add(sourceUrl);
        addedOnPage++;
        const meta = classifyPattern(title, windowHtml.slice(0, 300), 'women');
        items.push({
          id: `shkatulka-${items.length + 1}`,
          title,
          excerpt: 'Бесплатная выкройка в PDF из открытого каталога «Шкатулка» (с припусками и инструкцией).',
          sourceName: 'Шкатулка (RU)',
          sourceUrl,
          imageUrl,
          language: 'ru',
          sizeRange: meta.audience === 'kids' ? 'Рост 86–146' : 'RU 40–56 (рост 164–170)',
          baseHeightCm: meta.audience === 'kids' ? 116 : 168,
          ...meta,
        });
      }

      if (addedOnPage === 0) break;
    } catch {
      break;
    }
  }
  return items;
}

async function main() {
  const results = [];
  const sources = [
    ['Шкатулка (RU)', () => parseShkatulka(8)],
    ["Tiana's Closet", parseTianasCloset],
    ['So Sew Easy', parseSoSewEasy],
    ['SewModernKids', parseSewModernKids],
  ];

  for (const [name, fn] of sources) {
    try {
      const parsed = await fn();
      console.log(`✓ ${name}: parsed ${parsed.length} patterns`);
      results.push(...parsed);
    } catch (err) {
      console.error(`✗ ${name} failed:`, err.message);
    }
  }

  // Deduplicate by id
  const uniqueMap = new Map();
  for (const r of results) {
    if (!uniqueMap.has(r.id)) uniqueMap.set(r.id, r);
  }
  const uniqueList = Array.from(uniqueMap.values());

  const payload = {
    updatedAt: new Date().toISOString(),
    total: uniqueList.length,
    patterns: uniqueList,
  };

  const jsonStr = JSON.stringify(payload, null, 2);
  await fs.writeFile(path.resolve('src/data/parsedPatterns.json'), jsonStr, 'utf-8');
  await fs.mkdir(path.resolve('releases'), { recursive: true });
  await fs.writeFile(path.resolve('releases/patterns.json'), jsonStr, 'utf-8');
  console.log(`Saved ${uniqueList.length} patterns to src/data/parsedPatterns.json and releases/patterns.json`);
}

main();
