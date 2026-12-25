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

  // Audience
  let audience = defaultAudience;
  if (/детск|ребенк|малыш|девочк|мальчик|kids|toddler|baby|girl|boy|child/.test(hay)) {
    audience = 'kids';
  } else if (/мужск|унисекс|unisex|men/.test(hay)) {
    audience = 'unisex';
  }

  // Category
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

  // Fabric group
  let fabricGroup = 'woven';
  if (/трикотаж|футер|кулирк|интерлок|кашкорсе|джерси|knit|jersey|fleece|french terry|stretch|rib|spandex/.test(hay)) {
    fabricGroup = 'knit';
  } else if (/шёлк|шелк|вискоз|шифон|атлас|штапель|silk|viscose|rayon|chiffon|satin|crepe|challis/.test(hay)) {
    fabricGroup = 'delicate';
  } else if (/джинс|деним|драп|пальтов|кожа|экокожа|замш|твид|denim|wool|canvas|leather|twill|heavy/.test(hay)) {
    fabricGroup = 'heavy';
  }

  // Difficulty
  let difficulty = 'intermediate';
  if (/новичк|прост|легк|базов|beginner|easy|simple|quick|basic/.test(hay)) {
    difficulty = 'beginner';
  } else if (/подклад|воротник|шлиц|пиджак|пальто|корсет|tailored|lined|corset|blazer|coat|advanced/.test(hay)) {
    difficulty = 'advanced';
  } else if (category === 'accessories' || category === 'skirt') {
    difficulty = 'beginner';
  }

  // Estimated fabric consumption (m)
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

async function parseTianasCloset(limit = 40) {
  const url = `https://tianascloset.com/index.php/wp-json/wp/v2/posts?per_page=${limit}&_embed`;
  const res = await fetch(url, { headers: { 'User-Agent': 'BulavkaPatternParser/1.0' } });
  if (!res.ok) throw new Error(`TianasCloset HTTP ${res.status}`);
  const posts = await res.json();

  return posts
    .map((p) => {
      const title = decodeHtml(p.title?.rendered || '').replace(/\s*[–-]\s*(free\s+)?pdf\s+sewing\s+pattern.*$/i, '').trim();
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
    })
    .filter((p) => p.title.length > 3);
}

async function parseSewModernKids(limit = 25) {
  const url = `https://sewmodernkids.com/wp-json/wp/v2/posts?per_page=${limit}&_embed`;
  const res = await fetch(url, { headers: { 'User-Agent': 'BulavkaPatternParser/1.0' } });
  if (!res.ok) throw new Error(`SewModernKids HTTP ${res.status}`);
  const posts = await res.json();

  return posts
    .map((p) => {
      const title = decodeHtml(p.title?.rendered || '');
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
    })
    .filter((p) => /pattern|выкройк/i.test(p.title) && p.title.length > 5);
}

async function parseShkatulka() {
  const baseUrl = 'https://materials.tell4all.ru';
  const url = `${baseUrl}/category/vykrojki/besplatnye-vykrojki/`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } });
  if (!res.ok) throw new Error(`Shkatulka HTTP ${res.status}`);
  const html = await res.text();

  const items = [];
  const seen = new Set();

  // Match absolute or relative pattern links
  const linkRegex = /<a[^>]+href="(?:https?:\/\/materials\.tell4all\.ru)?(\/[^"#?]*vykro[^"#?]*\/)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match;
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
          existing.imageUrl = imgInLink[1].startsWith('http') ? imgInLink[1] : `${baseUrl}${imgInLink[1]}`;
        }
      }
      continue;
    }

    const windowHtml = html.slice(Math.max(0, match.index - 400), match.index + 500);
    const nearImg = imgInLink || windowHtml.match(/<img[^>]+(?:data-src|src)="([^"]+\/uploads\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);
    const rawImg = nearImg ? nearImg[1] : '';
    const imageUrl = rawImg ? (rawImg.startsWith('http') ? rawImg : `${baseUrl}${rawImg}`) : '';

    const title = textTitle.length >= 6 && textTitle.length <= 120 ? textTitle : '';
    if (!title || !/[а-яё]/i.test(title)) continue;

    seen.add(sourceUrl);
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
  return items;
}

async function parseSoSewEasy(limit = 35) {
  const url = `https://so-sew-easy.com/wp-json/wp/v2/posts?per_page=${limit}&search=free+pattern&_embed`;
  const res = await fetch(url, { headers: { 'User-Agent': 'BulavkaPatternParser/1.0' } });
  if (!res.ok) throw new Error(`SoSewEasy HTTP ${res.status}`);
  const posts = await res.json();

  return posts
    .map((p) => {
      const title = decodeHtml(p.title?.rendered || '');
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
    })
    .filter((p) => /pattern|dress|skirt|bag|top|pants|tote|apron|shirt|shorts/i.test(p.title));
}

async function main() {
  const results = [];
  const sources = [
    ['Шкатулка (RU)', parseShkatulka],
    ["Tiana's Closet", () => parseTianasCloset(45)],
    ['So Sew Easy', () => parseSoSewEasy(35)],
    ['SewModernKids', () => parseSewModernKids(25)],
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

  const outPath = path.resolve('src/data/parsedPatterns.json');
  const payload = {
    updatedAt: new Date().toISOString(),
    total: results.length,
    patterns: results,
  };
  await fs.writeFile(outPath, JSON.stringify(payload, null, 2), 'utf-8');
  console.log(`Saved ${results.length} patterns to ${outPath}`);
}

main();
