import { useEffect, useState } from 'react';
import {
  BookOpen,
  Video,
  Plus,
  X,
  Star,
  ExternalLink,
  Camera,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { SEWING_ARTICLES } from '../data/articles';
import { useLocalStorage } from '../hooks/useLocalStorage';
import {
  loadCloudCommunityReviews,
  publishCloudCommunityReview,
} from '../services/firebase';
import { fetchCommunityReviews } from '../services/patternCatalog';
import type { CommunityReview, UserMeasurements } from '../types';

interface JournalViewProps {
  measurements: UserMeasurements;
}

interface BlogPost extends CommunityReview {
  videoUrl?: string;
  photoDataUrl?: string;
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
  const [openArticleId, setOpenArticleId] = useState<string | null>(SEWING_ARTICLES[0].id);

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
    const payload: Omit<BlogPost, 'id'> = {
      patternId: 'blog',
      patternTitle: title.trim(),
      author: author.trim() || 'Мой швейный дневник',
      heightCm: measurements.heightCm,
      sizeRu: approxRu,
      fabric: fabric.trim() || 'Свой проект',
      rating,
      adjustments: text.trim(),
      videoUrl: videoUrl.trim() || undefined,
      photoDataUrl,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    const localItem: BlogPost = { ...payload, id: `blog-${Date.now()}` };
    setLocalPosts((prev) => [localItem, ...prev]);

    try {
      await publishCloudCommunityReview(payload);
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
            Статьи ({SEWING_ARTICLES.length})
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

      {/* ARTICLES */}
      {tab === 'articles' && (
        <div className="space-y-3">
          {SEWING_ARTICLES.map((art) => {
            const isOpen = openArticleId === art.id;
            return (
              <div
                key={art.id}
                className="bg-white border border-[#EAE4DC] rounded-2xl overflow-hidden"
              >
                <button
                  onClick={() => setOpenArticleId(isOpen ? null : art.id)}
                  className="w-full text-left p-4 flex items-start justify-between gap-3 hover:bg-[#FAF8F5]/60"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[11px] text-[#C85A3F] font-semibold mb-1">
                      <span>{art.category}</span>
                      <span className="text-[#9A9288]">· {art.readTime}</span>
                    </div>
                    <h3 className="font-bold text-sm sm:text-base text-[#1F1D1B]">{art.title}</h3>
                    <p className="text-xs text-[#6E675F] mt-1">{art.summary}</p>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-5 h-5 text-[#6E675F] shrink-0 mt-1" />
                  ) : (
                    <ChevronDown className="w-5 h-5 text-[#6E675F] shrink-0 mt-1" />
                  )}
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 pt-2 border-t border-[#F0EAE2] space-y-3">
                    {art.sections.map((sec, i) => (
                      <div key={i} className="space-y-1">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#4B6B58]">
                          {sec.heading}
                        </h4>
                        <p className="text-sm text-[#3F3A35] whitespace-pre-line leading-relaxed">
                          {sec.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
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
                  {post.photoDataUrl && (
                    <img
                      src={post.photoDataUrl}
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
