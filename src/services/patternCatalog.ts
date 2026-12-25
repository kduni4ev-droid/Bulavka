import type {
  CommunityReview,
  FabricGroup,
  ParsedPattern,
  PatternAudience,
  PatternCategory,
  PatternDifficulty,
  UserMeasurements,
} from '../types';
import { GITHUB_OWNER, GITHUB_REPO } from './updater';

const GITHUB_RAW_BASE = `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/main/releases`;

export interface SizeMatch {
  ru: number;
  eu: number;
  us: number;
  intl: string;
}

export interface FitRecommendation {
  bustSize: SizeMatch;
  waistSize: SizeMatch;
  hipsSize: SizeMatch;
  needsGrading: boolean;
  gradingSummary: string;
  heightDiffCm: number;
  heightAdjustments: string[];
  recommendedAllowanceMm: number;
  projectorScaleHint: number;
}

const SIZE_TABLE: { bust: number; waist: number; hips: number; ru: number; eu: number; us: number; intl: string }[] = [
  { bust: 80, waist: 62, hips: 88, ru: 40, eu: 34, us: 2, intl: 'XXS' },
  { bust: 84, waist: 66, hips: 92, ru: 42, eu: 36, us: 4, intl: 'XS' },
  { bust: 88, waist: 70, hips: 96, ru: 44, eu: 38, us: 6, intl: 'S' },
  { bust: 92, waist: 74, hips: 100, ru: 46, eu: 40, us: 8, intl: 'M' },
  { bust: 96, waist: 78, hips: 104, ru: 48, eu: 42, us: 10, intl: 'L' },
  { bust: 100, waist: 82, hips: 108, ru: 50, eu: 44, us: 12, intl: 'XL' },
  { bust: 104, waist: 86, hips: 112, ru: 52, eu: 46, us: 14, intl: '2XL' },
  { bust: 108, waist: 90, hips: 116, ru: 54, eu: 48, us: 16, intl: '3XL' },
  { bust: 112, waist: 94, hips: 120, ru: 56, eu: 50, us: 18, intl: '4XL' },
  { bust: 116, waist: 98, hips: 124, ru: 58, eu: 52, us: 20, intl: '5XL' },
];

function matchByMetric(value: number, key: 'bust' | 'waist' | 'hips'): SizeMatch {
  let closest = SIZE_TABLE[0];
  let minDiff = Infinity;
  for (const row of SIZE_TABLE) {
    const diff = Math.abs(row[key] - value);
    if (diff < minDiff) {
      minDiff = diff;
      closest = row;
    }
  }
  return { ru: closest.ru, eu: closest.eu, us: closest.us, intl: closest.intl };
}

export function calculateFitAdjustment(
  pattern: ParsedPattern,
  m: UserMeasurements
): FitRecommendation {
  const bustSize = matchByMetric(m.bustCm, 'bust');
  const waistSize = matchByMetric(m.waistCm, 'waist');
  const hipsSize = matchByMetric(m.hipsCm, 'hips');

  const isLowerBody = pattern.category === 'skirt' || pattern.category === 'pants';
  const needsGrading = isLowerBody
    ? waistSize.ru !== hipsSize.ru
    : bustSize.ru !== waistSize.ru || bustSize.ru !== hipsSize.ru;

  let gradingSummary = '';
  if (!needsGrading) {
    gradingSummary = `Стандартная посадка: смело кроите размер RU ${bustSize.ru} (${bustSize.intl} / EU ${bustSize.eu} / US ${bustSize.us}) без совмещения линий.`;
  } else if (isLowerBody) {
    gradingSummary = `Совместите размеры: по талии берите RU ${waistSize.ru} (${waistSize.intl}), а к линии бёдер плавно выходите на RU ${hipsSize.ru} (${hipsSize.intl}).`;
  } else {
    gradingSummary = `Нужна градация: плечи и грудь — RU ${bustSize.ru} (${bustSize.intl}), талия — RU ${waistSize.ru} (${waistSize.intl}), бёдра — RU ${hipsSize.ru} (${hipsSize.intl}). Соедините боковые срезы плавной линией.`;
  }

  const baseHeight = pattern.baseHeightCm || 168;
  const heightDiffCm = m.heightCm - baseHeight;
  const heightAdjustments: string[] = [];

  if (Math.abs(heightDiffCm) < 3) {
    heightAdjustments.push(`Ваш рост (${m.heightCm} см) совпадает с базовым ростом выкройки (${baseHeight} см) — коррекция длины не требуется.`);
  } else {
    const sign = heightDiffCm > 0 ? 'Удлините' : 'Укоротите';
    const abs = Math.abs(heightDiffCm);
    const bodiceDelta = (abs * 0.22).toFixed(1);
    const sleeveDelta = (abs * 0.33).toFixed(1);
    const lowerDelta = (abs * 0.5).toFixed(1);

    if (!isLowerBody) {
      heightAdjustments.push(`${sign} полочку и спинку по линии талии на ${bodiceDelta} см.`);
      heightAdjustments.push(`${sign} рукав (выше и ниже локтя) суммарно на ${sleeveDelta} см.`);
    }
    if (pattern.category === 'dress' || isLowerBody || pattern.category === 'outerwear') {
      heightAdjustments.push(`${sign} длину низа / шагового шва на ${lowerDelta} см.`);
    }
  }

  // Allowance recommendation
  const recommendedAllowanceMm =
    pattern.fabricGroup === 'knit' ? 7 : pattern.fabricGroup === 'heavy' ? 15 : 10;

  // Approximate scale hint if someone wants quick uniform scaling
  const projectorScaleHint = Number((100 + (heightDiffCm / baseHeight) * 20).toFixed(1));

  return {
    bustSize,
    waistSize,
    hipsSize,
    needsGrading,
    gradingSummary,
    heightDiffCm,
    heightAdjustments,
    recommendedAllowanceMm,
    projectorScaleHint,
  };
}

// Live client-side parser for refreshing open WordPress catalogs directly in the app
function decodeHtml(str = ''): string {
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

function classifyLive(
  title: string,
  text: string,
  defaultAudience: PatternAudience
): {
  category: PatternCategory;
  audience: PatternAudience;
  fabricGroup: FabricGroup;
  difficulty: PatternDifficulty;
  recommendedMeters: number;
} {
  const hay = `${title} ${text}`.toLowerCase();
  let audience: PatternAudience = defaultAudience;
  if (/детск|ребенк|kids|toddler|baby|girl|boy/.test(hay)) audience = 'kids';
  else if (/мужск|унисекс|unisex|men/.test(hay)) audience = 'unisex';

  let category: PatternCategory = 'top';
  if (/платье|сарафан|dress|gown|sundress/.test(hay)) category = 'dress';
  else if (/юбк|skirt/.test(hay)) category = 'skirt';
  else if (/брюк|шорт|штаны|комбинезон|pants|trouser|shorts|legging|jumpsuit|jogger/.test(hay)) category = 'pants';
  else if (/жакет|пальто|куртк|жилет|кардиган|jacket|coat|blazer|vest|cardigan/.test(hay)) category = 'outerwear';
  else if (/худи|свитшот|футболк|hoodie|sweatshirt|tee|t-shirt|pullover|sweater/.test(hay)) category = 'knitwear';
  else if (/сумк|рюкзак|косметичк|шапк|фартук|bag|tote|pouch|hat|apron/.test(hay)) category = 'accessories';

  let fabricGroup: FabricGroup = 'woven';
  if (/трикотаж|футер|кулирк|knit|jersey|fleece|stretch|rib/.test(hay)) fabricGroup = 'knit';
  else if (/шёлк|шелк|вискоз|шифон|silk|viscose|rayon|chiffon|satin/.test(hay)) fabricGroup = 'delicate';
  else if (/джинс|деним|пальтов|кожа|denim|wool|canvas|leather|twill/.test(hay)) fabricGroup = 'heavy';

  let difficulty: PatternDifficulty = 'intermediate';
  if (/новичк|прост|легк|beginner|easy|simple|quick/.test(hay)) difficulty = 'beginner';
  else if (/подклад|пиджак|пальто|корсет|tailored|lined|blazer|coat/.test(hay)) difficulty = 'advanced';

  const meters: Record<PatternCategory, number> = {
    dress: 2.0,
    top: 1.3,
    skirt: 1.2,
    pants: 1.6,
    outerwear: 2.2,
    knitwear: 1.5,
    accessories: 0.6,
  };

  return { category, audience, fabricGroup, difficulty, recommendedMeters: meters[category] };
}

export async function fetchLiveOpenPatterns(): Promise<ParsedPattern[]> {
  const endpoints: {
    url: string;
    sourceName: string;
    defaultAudience: PatternAudience;
    sizeRange: string;
    baseHeightCm: number;
    prefix: string;
  }[] = [
    {
      url: 'https://tianascloset.com/index.php/wp-json/wp/v2/posts?per_page=30&_embed',
      sourceName: "Tiana's Closet",
      defaultAudience: 'women',
      sizeRange: 'XXS – 5XL (RU 40–58)',
      baseHeightCm: 168,
      prefix: 'tiana',
    },
    {
      url: 'https://sewmodernkids.com/wp-json/wp/v2/posts?per_page=20&_embed',
      sourceName: 'SewModernKids',
      defaultAudience: 'kids',
      sizeRange: 'Рост 80–152 (1–12 лет)',
      baseHeightCm: 122,
      prefix: 'smk',
    },
  ];

  const collected: ParsedPattern[] = [];

  for (const ep of endpoints) {
    try {
      const res = await fetch(ep.url);
      if (!res.ok) continue;
      const posts = (await res.json()) as Array<{
        id: number;
        link: string;
        title?: { rendered?: string };
        excerpt?: { rendered?: string };
        _embedded?: {
          'wp:featuredmedia'?: Array<{
            source_url?: string;
            media_details?: { sizes?: { medium?: { source_url?: string } } };
          }>;
        };
      }>;

      for (const p of posts) {
        const title = decodeHtml(p.title?.rendered || '')
          .replace(/\s*[–-]\s*(free\s+)?pdf\s+sewing\s+pattern.*$/i, '')
          .trim();
        if (title.length < 4) continue;
        const excerpt = decodeHtml(p.excerpt?.rendered || '').slice(0, 180);
        const imageUrl =
          p._embedded?.['wp:featuredmedia']?.[0]?.media_details?.sizes?.medium?.source_url ||
          p._embedded?.['wp:featuredmedia']?.[0]?.source_url ||
          '';
        const meta = classifyLive(title, excerpt, ep.defaultAudience);
        collected.push({
          id: `${ep.prefix}-${p.id}`,
          title,
          excerpt,
          sourceName: ep.sourceName,
          sourceUrl: p.link,
          imageUrl,
          language: 'en',
          sizeRange: ep.sizeRange,
          baseHeightCm: ep.baseHeightCm,
          ...meta,
        });
      }
    } catch {
      // Ignore single source failure
    }
  }

  return collected;
}

export async function fetchGitHubPatterns(): Promise<ParsedPattern[]> {
  const res = await fetch(`${GITHUB_RAW_BASE}/patterns.json?t=${Date.now()}`, {
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`GitHub patterns HTTP ${res.status}`);
  const data = (await res.json()) as { patterns?: ParsedPattern[] };
  return Array.isArray(data.patterns) ? data.patterns : [];
}

export async function fetchCommunityReviews(): Promise<CommunityReview[]> {
  const res = await fetch(`${GITHUB_RAW_BASE}/community.json?t=${Date.now()}`, {
    cache: 'no-store',
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { reviews?: CommunityReview[] };
  return Array.isArray(data.reviews) ? data.reviews : [];
}

export function buildCommunitySubmitUrl(review: Omit<CommunityReview, 'id' | 'createdAt'>): string {
  const title = encodeURIComponent(`[Отшив] ${review.patternTitle} (RU ${review.sizeRu}, ${review.heightCm} см)`);
  const body = encodeURIComponent(
    [
      `**Выкройка:** ${review.patternTitle}`,
      `**Автор:** ${review.author}`,
      `**Параметры:** Рост ${review.heightCm} см, Размер RU ${review.sizeRu}`,
      `**Ткань:** ${review.fabric}`,
      `**Оценка:** ${'★'.repeat(review.rating)} (${review.rating}/5)`,
      `**Корректировки посадки:** ${review.adjustments}`,
    ].join('\n')
  );
  return `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/issues/new?title=${title}&body=${body}`;
}

