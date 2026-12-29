import { useEffect, useState } from 'react';
import {
  BookOpen,
  Video,
  Plus,
  X,
  Star,
  ExternalLink,
  Camera,
  Search,
  RefreshCw,
} from 'lucide-react';
import { useLocalStorage } from '../hooks/useLocalStorage';
import {
  loadCloudCommunityReviews,
  publishCloudCommunityReview,
} from '../services/firebase';
import { fetchCommunityReviews } from '../services/patternCatalog';
import { saveImageToStore } from '../services/pdfStore';
import { StoredImage } from './StoredImage';
import type { CommunityReview, UserMeasurements } from '../types';

interface JournalViewProps {
  measurements: UserMeasurements;
}

interface BlogPost extends CommunityReview {
  videoUrl?: string;
  photoStorageId?: string;
  photoDataUrl?: string;
}

interface FoundArticle {
  id: string;
  title: string;
  snippet: string;
  source: string;
  url: string;
  imageUrl?: string;
  lang: 'ru' | 'en';
}

const QUICK_TOPICS = [
  'оверлок',
  'потайная молния',
  'декатировка',
  'вытачка',
  'трикотаж',
  'косая бейка',
  'воротник',
  'french seam',
  'zipper',
  'hemming',
];

function stripHtml(str = ''): string {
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

async function searchOpenSewingArticles(queryText: string): Promise<FoundArticle[]> {
  const q = queryText.trim();
  if (!q) return [];
  const results: FoundArticle[] = [];

  const isCyrillic = /[а-яё]/i.test(q);

  const tasks: Promise<void>[] = [];

  // 1. Russian Wikipedia open API (CORS-friendly with origin=*)
  tasks.push(
    (async () => {
      try {
        const wikiQuery = isCyrillic ? `${q} шитьё OR ткань OR швейный` : `${q} sewing`;
        const wikiLang = isCyrillic ? 'ru' : 'en';
        const url = `https://${wikiLang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          wikiQuery
        )}&srlimit=6&format=json&origin=*`;
        const res = await fetch(url);
        if (!res.ok) return;
        const data = (await res.json()) as {
          query?: { search?: Array<{ pageid: number; title: string; snippet: string }> };
        };
        for (const item of data.query?.search || []) {
          results.push({
            id: `wiki-${wikiLang}-${item.pageid}`,
            title: item.title,
            snippet: stripHtml(item.snippet),
            source: wikiLang === 'ru' ? 'Википедия (RU)' : 'Wikipedia (EN)',
            url: `https://${wikiLang}.wikipedia.org/?curid=${item.pageid}`,
            lang: wikiLang,
          });
        }
      } catch {
        // ignore source error
      }
    })()
  );

  // 2. Open sewing blogs via WordPress REST API
  const wpBlogs = [
    { name: 'So Sew Easy', base: 'https://so-sew-easy.com/wp-json/wp/v2/posts' },
    { name: 'Melly Sews', base: 'https://mellysews.com/wp-json/wp/v2/posts' },
    { name: 'SewCanShe', base: 'https://sewcanshe.com/wp-json/wp/v2/posts' },
  ];

  for (const blog of wpBlogs) {
    tasks.push(
      (async () => {
        try {
          const url = `${blog.base}?search=${encodeURIComponent(q)}&per_page=4&_embed=wp:featuredmedia`;
          const res = await fetch(url);
          if (!res.ok) return;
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
            const title = stripHtml(p.title?.rendered || '');
            if (!title) continue;
            const imageUrl =
              p._embedded?.['wp:featuredmedia']?.[0]?.media_details?.sizes?.medium?.source_url ||
              p._embedded?.['wp:featuredmedia']?.[0]?.source_url ||
              undefined;
            results.push({
              id: `${blog.name}-${p.id}`,
              title,
              snippet: stripHtml(p.excerpt?.rendered || '').slice(0, 170),
              source: blog.name,
              url: p.link,
              imageUrl,
              lang: 'en',
            });
          }
        } catch {
          // ignore source error
        }
      })()
    );
  }

  await Promise.all(tasks);
  return results;
}

function compressPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 560;
        const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * ratio);
        canvas.height = Math.round(img.height * ratio);
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject('Canvas error');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = reject;
      img.src = reader.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function JournalView({ measurements }: JournalViewProps) {
  const [tab, setTab] = useState<'articles' | 'blog'>('articles');

  // Live article search state (NO hardcoded articles!)
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [articles, setArticles] = useState<FoundArticle[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  // Blog / Vlog posts (local + Firestore cloud)
  const [cloudPosts, setCloudPosts] = useLocalStorage<BlogPost[]>('bulavka_cloud_blog_v1', []);
  const [localPosts, setLocalPosts] = useLocalStorage<BlogPost[]>('bulavka_local_blog_v1', []);
  const [showNewPost, setShowNewPost] = useState(false);

  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [fabric, setFabric] = useState('');
  const [text, setText] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [rating, setRating] = useState(5);

  useEffect(() => {
    Promise.all([
      loadCloudCommunityReviews().catch(() => []),
      fetchCommunityReviews().catch(() => []),
    ]).then(([cloud, gh]) => {
      const merged = [...cloud, ...gh] as BlogPost[];
      if (merged.length > 0) setCloudPosts(merged);
    });
  }, [setCloudPosts]);

  const runArticleSearch = async (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setQuery(clean);
    setSearching(true);
    setHasSearched(true);
    try {
      const found = await searchOpenSewingArticles(clean);
      setArticles(found);
    } finally {
      setSearching(false);
    }
  };

  const allPosts = (() => {
    const map = new Map<string, BlogPost>();
    for (const p of [...localPosts, ...cloudPosts]) {
      map.set(p.id, p);
    }
    return Array.from(map.values());
  })();

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressPhoto(file);
      setPhotoDataUrl(dataUrl);
    } catch {
      // ignore
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !text.trim()) return;
    const approxRu = Math.round(measurements.bustCm / 2);
    let photoStorageId: string | undefined;
    if (photoDataUrl) {
      const imgId = `blog-img-${Date.now()}`;
      try {
        await saveImageToStore(imgId, photoDataUrl);
        photoStorageId = imgId;
      } catch {
        // fallback to dataUrl if binary store fails
      }
    }
    const localPayload: Omit<BlogPost, 'id'> = {
      patternId: 'blog',
      patternTitle: title.trim(),
      author: author.trim() || 'Мой швейный дневник',
      heightCm: measurements.heightCm,
      sizeRu: approxRu,
      fabric: fabric.trim() || 'Свой проект',
      rating,
      adjustments: text.trim(),
      videoUrl: videoUrl.trim() || undefined,
      photoStorageId,
      photoDataUrl: photoStorageId ? undefined : photoDataUrl,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    const localItem: BlogPost = { ...localPayload, id: `blog-${Date.now()}` };
    setLocalPosts((prev) => [localItem, ...prev]);

    try {
      await publishCloudCommunityReview({
        patternId: localPayload.patternId,
        patternTitle: localPayload.patternTitle,
        author: localPayload.author,
        heightCm: localPayload.heightCm,
        sizeRu: localPayload.sizeRu,
        fabric: localPayload.fabric,
        rating: localPayload.rating,
        adjustments: localPayload.adjustments,
        createdAt: localPayload.createdAt,
      });
    } catch {
      // Saved locally if offline or not logged in
    }

    setTitle('');
    setFabric('');
    setText('');
    setVideoUrl('');
    setPhotoDataUrl(undefined);
    setShowNewPost(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5 bg-[#EFEAE2] p-1 rounded-xl w-full sm:w-fit">
          <button
            onClick={() => setTab('articles')}
            className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition ${
              tab === 'articles' ? 'bg-white text-[#1F1D1B] shadow-xs' : 'text-[#6E675F]'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Поиск статей
          </button>
          <button
            onClick={() => setTab('blog')}
            className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition ${
              tab === 'blog' ? 'bg-white text-[#1F1D1B] shadow-xs' : 'text-[#6E675F]'
            }`}
          >
            <Video className="w-4 h-4" />
            Мой блог / Влог ({allPosts.length})
          </button>
        </div>

        {tab === 'blog' && (
          <button
            onClick={() => setShowNewPost((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C85A3F] text-white text-xs sm:text-sm font-medium hover:bg-[#B24D34] transition"
          >
            {showNewPost ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            Новая запись / Влог
          </button>
        )}
      </div>

      {/* LIVE ARTICLE SEARCH FROM OPEN SOURCES */}
      {tab === 'articles' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runArticleSearch(query);
            }}
            className="bg-white border border-[#EAE4DC] rounded-2xl p-4 space-y-3"
          >
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#8B8379] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Что ищем? (напр.: оверлок, вытачка, молния, zipper…)"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#DDD5C9] text-sm focus:outline-none focus:border-[#C85A3F]"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !query.trim()}
                className="px-4 py-2.5 rounded-xl bg-[#C85A3F] text-white text-sm font-medium hover:bg-[#B24D34] disabled:opacity-60 transition shrink-0 inline-flex items-center gap-1.5"
              >
                {searching && <RefreshCw className="w-4 h-4 animate-spin" />}
                Найти
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_TOPICS.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => runArticleSearch(topic)}
                  className="text-xs px-2.5 py-1 rounded-full bg-[#FAF8F5] border border-[#EAE4DC] text-[#4A453F] hover:border-[#C85A3F] hover:text-[#C85A3F] transition"
                >
                  {topic}
                </button>
              ))}
            </div>
          </form>

          {!hasSearched && (
            <div className="bg-white border border-dashed border-[#DDD5C9] rounded-2xl p-8 text-center text-sm text-[#6E675F]">
              Введите тему или нажмите на любой тег выше — приложение найдёт актуальные статьи и мастер-классы из открытых источников (Википедия, So Sew Easy, Melly Sews, SewCanShe).
            </div>
          )}

          {hasSearched && !searching && articles.length === 0 && (
            <div className="bg-white border border-dashed border-[#DDD5C9] rounded-2xl p-8 text-center text-sm text-[#6E675F]">
              По запросу «{query}» ничего не найдено. Попробуйте более короткое слово или запрос на английском.
            </div>
          )}

          {articles.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {articles.map((art) => (
                <a
                  key={art.id}
                  href={art.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-white border border-[#EAE4DC] rounded-2xl overflow-hidden hover:border-[#C85A3F] transition flex flex-col justify-between"
                >
                  <div>
                    {art.imageUrl && (
                      <img
                        src={art.imageUrl}
                        alt={art.title}
                        loading="lazy"
                        className="w-full h-36 object-cover border-b border-[#F0EAE2]"
                      />
                    )}
                    <div className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[#C85A3F]">{art.source}</span>
                        <ExternalLink className="w-3.5 h-3.5 text-[#9A9288]" />
                      </div>
                      <h3 className="font-bold text-sm text-[#1F1D1B] leading-snug">{art.title}</h3>
                      {art.snippet && (
                        <p className="text-xs text-[#6E675F] line-clamp-3">{art.snippet}</p>
                      )}
                    </div>
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PERSONAL BLOG / VLOG */}
      {tab === 'blog' && (
        <div className="space-y-4">
          {showNewPost && (
            <form
              onSubmit={handlePublish}
              className="bg-white border border-[#C85A3F]/30 rounded-2xl p-4 space-y-3"
            >
              <div className="text-sm font-bold text-[#1F1D1B]">
                Поделиться опытом, фото отшива или видео-влогом
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Заголовок (напр. Сшила платье из льна) *"
                  className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
                />
                <input
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Ваше имя / ник"
                  className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
                />
                <input
                  value={fabric}
                  onChange={(e) => setFabric(e.target.value)}
                  placeholder="Ткань и выкройка"
                  className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
                />
              </div>

              <textarea
                required
                rows={3}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Расскажите о процессе, настройках машинки, корректировках и впечатлениях… *"
                className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="url"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="Ссылка на видео / влог (YouTube, VK, Rutube, Telegram)"
                  className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-xs focus:outline-none focus:border-[#C85A3F]"
                />
                <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-[#C85A3F]/50 bg-[#FAF8F5] text-xs font-medium text-[#C85A3F] cursor-pointer">
                  <Camera className="w-4 h-4" />
                  {photoDataUrl ? 'Фото прикреплено ✓' : 'Прикрепить фото отшива'}
                  <input type="file" accept="image/*" onChange={handlePhoto} className="hidden" />
                </label>
              </div>

              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" onClick={() => setRating(n)}>
                      <Star
                        className={`w-5 h-5 ${
                          n <= rating ? 'fill-amber-400 text-amber-400' : 'text-[#DDD5C9]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#1F1D1B] text-white text-xs font-medium hover:bg-[#36322F] transition"
                >
                  Опубликовать запись
                </button>
              </div>
            </form>
          )}

          {allPosts.length === 0 ? (
            <div className="bg-white border border-dashed border-[#DDD5C9] rounded-2xl p-8 text-center text-sm text-[#6E675F]">
              В блоге пока нет записей. Нажмите «Новая запись / Влог», чтобы поделиться своим первым опытом пошива!
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {allPosts.map((post) => (
                <div
                  key={post.id}
                  className="bg-white border border-[#EAE4DC] rounded-2xl overflow-hidden flex flex-col"
                >
                  {(post.photoStorageId || post.photoDataUrl) && (
                    <StoredImage
                      photoStorageId={post.photoStorageId}
                      fallbackDataUrl={post.photoDataUrl}
                      alt={post.patternTitle}
                      className="w-full h-48 object-cover border-b border-[#F0EAE2]"
                    />
                  )}
                  <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-sm text-[#1F1D1B]">{post.patternTitle}</h3>
                          <div className="text-xs text-[#6E675F]">
                            {post.author} · {post.createdAt}
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-0.5 text-xs font-bold text-amber-500">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          {post.rating}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        <span className="px-2 py-0.5 rounded-full bg-[#FAF8F5] border border-[#EAE4DC]">
                          Рост {post.heightCm} см
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#C85A3F]/10 text-[#C85A3F] font-semibold">
                          RU {post.sizeRu}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#FAF8F5] border border-[#EAE4DC]">
                          {post.fabric}
                        </span>
                      </div>

                      <p className="text-xs text-[#3F3A35] leading-relaxed whitespace-pre-line bg-[#FAF8F5] rounded-xl p-3 border border-[#F0EAE2]">
                        {post.adjustments}
                      </p>
                    </div>

                    {post.videoUrl && (
                      <a
                        href={post.videoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#4B6B58] text-white text-xs font-medium hover:bg-[#3C5848] transition"
                      >
                        <Video className="w-3.5 h-3.5" />
                        Смотреть видео / влог
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
