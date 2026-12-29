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
  } else if (/сумк|рюкзак|косметичк|шапк|шарф|фартук|подушк|игрушк|кошел|bag|tote|pouch|hat|beanie|apron|scrunchie|pillow|wallet|clutch|backpack|quilt|bib|plush|basket|blanket|mitt|coaster/.test(hay)) {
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

function extractDirectPdfUrl(html = '') {
  const direct = html.match(/https?:\/\/[^"'\s<>]+\.pdf(?:\?[^"'\s<>]*)?/i);
  if (direct) return direct[0];
  const gdrive = html.match(/https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (gdrive) return `https://drive.google.com/uc?export=download&id=${gdrive[1]}`;
  return undefined;
}

function extractGalleryImages(html = '', featuredUrl = '', maxCount = 6) {
  const seen = new Set();
  const list = [];
  const pushIfValid = (u) => {
    if (!u || seen.has(u)) return;
    if (/gravatar|emoji|icon|logo|badge|avatar|pixel|1x1|pinterest|facebook|twitter|svg$/i.test(u)) return;
    if (!/^https?:\/\//i.test(u)) return;
    seen.add(u);
    list.push(u);
  };
  pushIfValid(featuredUrl);

  const imgRe = /<img[^>]+(?:data-lazy-src|data-src|src)="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/gi;
  let m;
  while ((m = imgRe.exec(html)) !== null && list.length < maxCount) {
    pushIfValid(m[1]);
  }
  return list;
}

const PATTERN_FILTER_RE =
  /pattern|dress|skirt|blouse|shirt|top|pants|shorts|jacket|coat|hoodie|sweatshirt|tee|t-shirt|tunic|romper|jumpsuit|legging|cardigan|bag|tote|pouch|apron|hat|beanie|quilt|wallet|backpack|pajama|vest|kimono|blanket|pillow/i;
const EXCLUDE_RE =
  /^как\s|купить|распечатать|плоттер|roundup|gift guide|review|giveaway|sale|coupon|how to|guide|tutorial only|sewing machine|iron|scissors|needle|podcast|sewjo|tips:|organization|print.*pattern|best\s+\d+|list of|ideas for|hacks|\d+\s+free\s+.*patterns|\d+\s+easy\s+/i;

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
    const url = `${baseApiUrl}${sep}per_page=${perPage}&page=${page}&_embed=wp:featuredmedia`;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'BulavkaPatternParser/3.0' } });
      if (!res.ok) break;
      const posts = await res.json();
      if (!Array.isArray(posts) || posts.length === 0) break;

      for (const p of posts) {
        const rawTitle = decodeHtml(p.title?.rendered || '');
        const title = rawTitle
          .replace(/\s*[–|-]\s*(free\s+)?pdf\s+sewing\s+pattern.*$/i, '')
          .replace(/\s*\(free\s+pattern\)/i, '')
          .trim();
        if (title.length < 5 || title.length > 130) continue;
        if (EXCLUDE_RE.test(title)) continue;
        if (strictTitleFilter && !PATTERN_FILTER_RE.test(title)) continue;

        const excerpt = decodeHtml(p.excerpt?.rendered || '').slice(0, 140);
        const contentHtml = p.content?.rendered || '';
        const pdfUrl = extractDirectPdfUrl(contentHtml);
        const imageUrl =
          p._embedded?.['wp:featuredmedia']?.[0]?.media_details?.sizes?.large?.source_url ||
          p._embedded?.['wp:featuredmedia']?.[0]?.source_url ||
          p._embedded?.['wp:featuredmedia']?.[0]?.media_details?.sizes?.medium?.source_url ||
          '';
        const images = extractGalleryImages(contentHtml, imageUrl, 6);

        const meta = classifyPattern(title, excerpt, defaultAudience);
        collected.push({
          id: `${prefix}-${p.id}`,
          title,
          originalTitle: title,
          excerpt,
          sourceName: name,
          sourceUrl: p.link,
          pdfUrl,
          imageUrl: images[0] || imageUrl,
          images,
          language: 'ru',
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

async function translateTitlesToRussian(items) {
  // Translate in batches of 35 titles (newline-separated) using free Google Translate endpoint
  const BATCH_SIZE = 35;
  const CONCURRENCY = 5;

  const batches = [];
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    batches.push(items.slice(i, i + BATCH_SIZE));
  }

  let translatedCount = 0;

  async function processBatch(batch) {
    const joined = batch.map((it) => it.originalTitle.replace(/\n/g, ' ')).join('\n');
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ru&dt=t&q=${encodeURIComponent(joined)}`;
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!res.ok) return;
      const data = await res.json();
      const fullText = (data[0] || []).map((seg) => seg[0] || '').join('');
      const lines = fullText.split('\n').map((s) => s.trim());
      if (lines.length === batch.length) {
        for (let idx = 0; idx < batch.length; idx++) {
          const ru = lines[idx];
          if (ru && ru.length > 2) {
            batch[idx].title = ru.charAt(0).toUpperCase() + ru.slice(1);
            translatedCount++;
          }
        }
      }
    } catch {
      // keep original title on transient error
    }
  }

  for (let i = 0; i < batches.length; i += CONCURRENCY) {
    await Promise.all(batches.slice(i, i + CONCURRENCY).map(processBatch));
  }
  console.log(`✓ Translated ${translatedCount}/${items.length} titles to Russian`);
}

async function main() {
  const jobs = [
    [
      'Happiest Camper',
      () =>
        fetchWpSource({
          name: 'Happiest Camper',
          prefix: 'hcamp',
          baseApiUrl: 'https://happiestcamper.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 3,
          perPage: 100,
        }),
    ],
    [
      'Coral + Co',
      () =>
        fetchWpSource({
          name: 'Coral + Co',
          prefix: 'coral',
          baseApiUrl: 'https://www.coralandco.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 2,
          perPage: 100,
        }),
    ],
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
          perPage: 100,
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
      'Polka Dot Chair',
      () =>
        fetchWpSource({
          name: 'Polka Dot Chair',
          prefix: 'pdc',
          baseApiUrl: 'https://www.polkadotchair.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 3,
          perPage: 100,
        }),
    ],
    [
      'Hello Sewing',
      () =>
        fetchWpSource({
          name: 'Hello Sewing',
          prefix: 'hsew',
          baseApiUrl: 'https://hellosewing.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 3,
          perPage: 100,
        }),
    ],
    [
      'Treasurie',
      () =>
        fetchWpSource({
          name: 'Treasurie',
          prefix: 'trs',
          baseApiUrl: 'https://blog.treasurie.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 3,
          perPage: 100,
        }),
    ],
    [
      'See Kate Sew',
      () =>
        fetchWpSource({
          name: 'See Kate Sew',
          prefix: 'sks',
          baseApiUrl: 'https://seekatesew.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 3,
          perPage: 100,
        }),
    ],
    [
      'Scattered Thoughts',
      () =>
        fetchWpSource({
          name: 'Scattered Thoughts',
          prefix: 'stcm',
          baseApiUrl: 'https://scatteredthoughtsofacraftymom.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 3,
          perPage: 100,
        }),
    ],
    [
      'Flamingo Toes',
      () =>
        fetchWpSource({
          name: 'Flamingo Toes',
          prefix: 'flam',
          baseApiUrl: 'https://flamingotoes.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 2,
          perPage: 100,
        }),
    ],
    [
      'Sew Much Ado',
      () =>
        fetchWpSource({
          name: 'Sew Much Ado',
          prefix: 'sma',
          baseApiUrl: 'https://www.sewmuchado.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 2,
          perPage: 100,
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
          perPage: 100,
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
          perPage: 100,
        }),
    ],
    [
      'Melly Sews',
      () =>
        fetchWpSource({
          name: 'Melly Sews',
          prefix: 'melly',
          baseApiUrl: 'https://mellysews.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 2,
          perPage: 100,
        }),
    ],
    [
      'AppleGreen Cottage',
      () =>
        fetchWpSource({
          name: 'AppleGreen Cottage',
          prefix: 'agc',
          baseApiUrl: 'https://www.applegreencottage.com/wp-json/wp/v2/posts?search=free+pattern',
          maxPages: 2,
          perPage: 100,
        }),
    ],
    [
      'SewCraftyMe',
      () =>
        fetchWpSource({
          name: 'SewCraftyMe',
          prefix: 'scm',
          baseApiUrl: 'https://sewcraftyme.com/wp-json/wp/v2/posts?search=pattern',
          maxPages: 2,
          perPage: 100,
        }),
    ],
  ];

  const settled = await Promise.all(
    jobs.map(async ([name, fn]) => {
      try {
        const list = await fn();
        const pdfs = list.filter((x) => x.pdfUrl).length;
        console.log(`✓ ${name}: ${list.length} (direct PDFs: ${pdfs})`);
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

  // Put direct-PDF patterns first so 1-tap automated downloads are front and center!
  uniqueList.sort((a, b) => (b.pdfUrl ? 1 : 0) - (a.pdfUrl ? 1 : 0));

  // Reuse existing Russian translations so we only translate brand-new items!
  const existingRu = new Map();
  try {
    const prevRaw = await fs.readFile(path.resolve('public/data/patterns.json'), 'utf-8');
    const prevJson = JSON.parse(prevRaw);
    for (const p of prevJson.patterns || []) {
      if (p.id && p.title && /[а-яё]/i.test(p.title)) {
        existingRu.set(p.id, p.title);
      }
    }
  } catch {
    // ignore
  }

  const toTranslate = [];
  for (const item of uniqueList) {
    const cached = existingRu.get(item.id);
    if (cached) {
      item.title = cached;
    } else {
      toTranslate.push(item);
    }
  }

  if (toTranslate.length > 0) {
    console.log(`Translating ${toTranslate.length} new patterns to Russian (${existingRu.size} reused from cache)...`);
    await translateTitlesToRussian(toTranslate);
  } else {
    console.log(`✓ Reused all ${uniqueList.length} Russian translations from cache`);
  }

  const directCount = uniqueList.filter((p) => p.pdfUrl).length;
  const payload = {
    updatedAt: new Date().toISOString(),
    total: uniqueList.length,
    directPdfCount: directCount,
    patterns: uniqueList,
  };

  const compactJson = JSON.stringify(payload);
  await fs.mkdir(path.resolve('public/data'), { recursive: true });
  await fs.writeFile(path.resolve('public/data/patterns.json'), compactJson, 'utf-8');
  await fs.mkdir(path.resolve('releases'), { recursive: true });
  await fs.writeFile(path.resolve('releases/patterns.json'), compactJson, 'utf-8');
  console.log(
    `TOTAL SAVED: ${uniqueList.length} patterns (${directCount} direct PDFs, ${Math.round(compactJson.length / 1024)} KB)`
  );
}

main();
