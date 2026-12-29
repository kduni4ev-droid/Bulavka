import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  RefreshCw,
  ExternalLink,
  X,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  SlidersHorizontal,
  Sparkles,
  Download,
} from 'lucide-react';
import { fetchWithMirror } from '../services/updater';
import type {
  KnittingCategory,
  KnittingCraft,
  KnittingDifficulty,
  KnittingPattern,
  YarnWeight,
} from '../types/knitting';

interface KnittingCatalogViewProps {
  onStartKnittingProject: (pattern: KnittingPattern) => void;
  registerBackHandler: (fn: (() => boolean) | null) => void;
}

const CRAFT_LABELS: Record<KnittingCraft | 'all', string> = {
  all: 'Спицы и Крючок',
  knitting: 'Спицы',
  crochet: 'Крючок',
};

const CAT_LABELS: Record<KnittingCategory | 'all', string> = {
  all: 'Все категории',
  sweater: 'Свитеры и кардиганы',
  hat_scarf: 'Шапки, шарфы и шали',
  socks_mittens: 'Носки и варежки',
  blanket_home: 'Пледы и дом',
  toys: 'Игрушки / Амигуруми',
  kids: 'Детское',
  accessories: 'Сумки и аксессуары',
};

const WEIGHT_LABELS: Record<YarnWeight | 'all', string> = {
  all: 'Любая толщина пряжи',
  fingering: 'Тонкая / Носочная',
  dk: 'Средне-тонкая (DK)',
  worsted: 'Средняя (Worsted)',
  bulky: 'Толстая (Bulky)',
};

const DIFF_LABELS: Record<KnittingDifficulty | 'all', string> = {
  all: 'Любая сложность',
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Опытный',
};

const PAGE_SIZE = 30;
let cachedKnittingPatterns: KnittingPattern[] | null = null;

export function KnittingCatalogView({
  onStartKnittingProject,
  registerBackHandler,
}: KnittingCatalogViewProps) {
  const [patterns, setPatterns] = useState<KnittingPattern[]>(() => cachedKnittingPatterns || []);
  const [loading, setLoading] = useState<boolean>(!cachedKnittingPatterns);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState('');

  const [search, setSearch] = useState('');
  const [craft, setCraft] = useState<KnittingCraft | 'all'>('all');
  const [category, setCategory] = useState<KnittingCategory | 'all'>('all');
  const [yarnWeight, setYarnWeight] = useState<YarnWeight | 'all'>('all');
  const [difficulty, setDifficulty] = useState<KnittingDifficulty | 'all'>('all');
  const [onlyPdf, setOnlyPdf] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const [selected, setSelected] = useState<KnittingPattern | null>(null);
  const [photoIdx, setPhotoIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  useEffect(() => {
    if (cachedKnittingPatterns) return;
    let cancelled = false;
    fetch('./data/knittingPatterns.json')
      .then((res) => (res.ok ? res.json() : { patterns: [] }))
      .then((data: { patterns?: KnittingPattern[] }) => {
        const list = Array.isArray(data?.patterns) ? data.patterns : [];
        cachedKnittingPatterns = list;
        if (!cancelled) setPatterns(list);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRefreshFromGitHub = async () => {
    setRefreshing(true);
    setRefreshMsg('');
    try {
      const res = await fetchWithMirror('knitting-patterns.json');
      if (res.ok) {
        const data = (await res.json()) as { patterns?: KnittingPattern[] };
        if (Array.isArray(data.patterns) && data.patterns.length > 0) {
          cachedKnittingPatterns = data.patterns;
          setPatterns(data.patterns);
          setRefreshMsg(`База вязания обновлена: ${data.patterns.length} схем`);
        }
      }
    } catch {
      setRefreshMsg('Нет сети — используется встроенная оффлайн-база');
    } finally {
      setRefreshing(false);
      setTimeout(() => setRefreshMsg(''), 3500);
    }
  };

  const selectedImages = useMemo(() => {
    if (!selected) return [];
    if (selected.images && selected.images.length > 0) return selected.images;
    return selected.imageUrl ? [selected.imageUrl] : [];
  }, [selected]);

  const openModal = (p: KnittingPattern) => {
    setSelected(p);
    setPhotoIdx(0);
    setLightboxOpen(false);
    registerBackHandler(() => {
      setLightboxOpen((isLb) => {
        if (isLb) return false;
        setSelected(null);
        registerBackHandler(null);
        return false;
      });
      return true;
    });
  };

  const closeModal = () => {
    setLightboxOpen(false);
    setSelected(null);
    registerBackHandler(null);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patterns.filter((p) => {
      if (craft !== 'all' && p.craft !== craft) return false;
      if (category !== 'all' && p.category !== category) return false;
      if (yarnWeight !== 'all' && p.yarnWeight !== yarnWeight) return false;
      if (difficulty !== 'all' && p.difficulty !== difficulty) return false;
      if (onlyPdf && !p.pdfUrl) return false;
      if (
        q &&
        !p.title.toLowerCase().includes(q) &&
        !(p.originalTitle || '').toLowerCase().includes(q) &&
        !p.excerpt.toLowerCase().includes(q) &&
        !p.sourceName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [patterns, search, craft, category, yarnWeight, difficulty, onlyPdf]);

  const displayed = filtered.slice(0, visibleCount);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1F1D1B]">
            Каталог схем вязания
          </h1>
          <p className="text-sm text-[#6E675F]">
            В базе <strong className="text-[#1F1D1B]">{patterns.length} схем</strong> для спиц и крючка (перевод RU)
          </p>
        </div>

        <button
          onClick={handleRefreshFromGitHub}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#EAE4DC] text-[#1F1D1B] text-xs sm:text-sm font-medium hover:border-[#4B6B58] disabled:opacity-60 transition"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Загрузка…' : 'Обновить базу'}
        </button>
      </div>

      {refreshMsg && (
        <div className="rounded-xl bg-[#4B6B58]/10 border border-[#4B6B58]/30 px-3.5 py-2 text-xs font-medium text-[#2E4839]">
          {refreshMsg}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white border border-[#EAE4DC] rounded-2xl p-3.5 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#8B8379] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            placeholder="Поиск схем: свитер, шапка, носки, плед, амигуруми, кардиган…"
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] text-sm focus:outline-none focus:border-[#4B6B58]"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          <select
            value={craft}
            onChange={(e) => {
              setCraft(e.target.value as KnittingCraft | 'all');
              setVisibleCount(PAGE_SIZE);
            }}
            className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] px-2.5 py-2 text-xs font-medium"
          >
            {Object.entries(CRAFT_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>

          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as KnittingCategory | 'all');
              setVisibleCount(PAGE_SIZE);
            }}
            className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] px-2.5 py-2 text-xs font-medium"
          >
            {Object.entries(CAT_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>

          <select
            value={yarnWeight}
            onChange={(e) => {
              setYarnWeight(e.target.value as YarnWeight | 'all');
              setVisibleCount(PAGE_SIZE);
            }}
            className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] px-2.5 py-2 text-xs font-medium"
          >
            {Object.entries(WEIGHT_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>

          <select
            value={difficulty}
            onChange={(e) => {
              setDifficulty(e.target.value as KnittingDifficulty | 'all');
              setVisibleCount(PAGE_SIZE);
            }}
            className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] px-2.5 py-2 text-xs font-medium"
          >
            {Object.entries(DIFF_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>

          <button
            onClick={() => {
              setOnlyPdf((v) => !v);
              setVisibleCount(PAGE_SIZE);
            }}
            className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
              onlyPdf
                ? 'bg-[#4B6B58] text-white border-[#4B6B58]'
                : 'bg-[#FAF8F5] text-[#4A453F] border-[#EAE4DC]'
            }`}
          >
            {onlyPdf ? '⚡ Прямой PDF ✓' : '⚡ Только прямой PDF'}
          </button>
        </div>

        <div className="flex items-center justify-between text-xs text-[#7B746B]">
          <span className="flex items-center gap-1">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Найдено схем: <strong className="text-[#1F1D1B]">{filtered.length}</strong>
          </span>
          {(craft !== 'all' || category !== 'all' || yarnWeight !== 'all' || difficulty !== 'all' || onlyPdf || search) && (
            <button
              onClick={() => {
                setCraft('all');
                setCategory('all');
                setYarnWeight('all');
                setDifficulty('all');
                setOnlyPdf(false);
                setSearch('');
                setVisibleCount(PAGE_SIZE);
              }}
              className="text-[#4B6B58] font-medium hover:underline"
            >
              Сбросить фильтры
            </button>
          )}
        </div>
      </div>

      {loading && patterns.length === 0 ? (
        <div className="bg-white border border-[#EAE4DC] rounded-2xl p-10 text-center text-sm text-[#6E675F] flex items-center justify-center gap-2.5">
          <div className="w-5 h-5 rounded-full border-2 border-[#4B6B58] border-t-transparent animate-spin" />
          Загружаем каталог схем вязания…
        </div>
      ) : displayed.length === 0 ? (
        <div className="bg-white border border-dashed border-[#DDD5C9] rounded-2xl p-8 text-center text-sm text-[#6E675F]">
          По заданным фильтрам схем не найдено.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {displayed.map((p) => (
              <div
                key={p.id}
                onClick={() => openModal(p)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openModal(p);
                  }
                }}
                className="bg-white border border-[#EAE4DC] rounded-2xl overflow-hidden flex flex-col justify-between shadow-2xs hover:border-[#4B6B58]/60 active:scale-[0.99] transition cursor-pointer"
              >
                <div>
                  <div className="relative h-44 bg-[#F3ECE3] overflow-hidden">
                    {p.imageUrl && (
                      <img
                        src={p.imageUrl}
                        alt={p.title}
                        loading="lazy"
                        className="w-full h-full object-cover object-top"
                      />
                    )}
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/65 text-white text-[10px] font-medium">
                      {p.sourceName}
                    </span>
                    <span
                      className={`absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full text-white text-[10px] font-semibold ${
                        p.craft === 'knitting' ? 'bg-[#4B6B58]' : 'bg-[#C85A3F]'
                      }`}
                    >
                      {p.craft === 'knitting' ? 'Спицы' : 'Крючок'}
                    </span>
                  </div>

                  <div className="p-4 space-y-2">
                    <div className="flex flex-wrap gap-1 text-[10px] font-medium">
                      <span className="px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#EAE4DC] text-[#4A453F]">
                        {CAT_LABELS[p.category]}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#EAE4DC] text-[#4A453F]">
                        {WEIGHT_LABELS[p.yarnWeight]}
                      </span>
                      {p.pdfUrl && (
                        <span className="px-2 py-0.5 rounded-md bg-[#4B6B58]/15 text-[#2E4839] font-semibold">
                          ⚡ PDF
                        </span>
                      )}
                    </div>
                    <h3 className="font-bold text-sm text-[#1F1D1B] leading-snug line-clamp-2">
                      {p.title}
                    </h3>
                  </div>
                </div>

                <div className="px-4 pb-4 flex gap-2">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      openModal(p);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#1F1D1B] text-white text-xs font-medium hover:bg-[#36322F] transition"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Открыть схему
                  </button>
                  <a
                    href={p.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="p-2 rounded-xl border border-[#EAE4DC] text-[#4A453F] hover:border-[#4B6B58]"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>
            ))}
          </div>

          {visibleCount < filtered.length && (
            <div className="text-center pt-2">
              <button
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="px-6 py-2.5 rounded-xl bg-white border border-[#DDD5C9] text-sm font-medium text-[#1F1D1B] hover:border-[#4B6B58] transition"
              >
                Показать ещё ({filtered.length - visibleCount} осталось)
              </button>
            </div>
          )}
        </>
      )}

      {/* Pattern Detail Modal with Swipe Gallery */}
      {selected && (
        <div
          onClick={closeModal}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-[#EAE4DC] rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-xl"
          >
            {selectedImages.length > 0 && (
              <div
                onTouchStart={(e) => setTouchStartX(e.touches[0].clientX)}
                onTouchEnd={(e) => {
                  if (touchStartX === null) return;
                  const dx = e.changedTouches[0].clientX - touchStartX;
                  setTouchStartX(null);
                  if (Math.abs(dx) > 40 && selectedImages.length > 1) {
                    setPhotoIdx((i) =>
                      dx < 0 ? (i + 1) % selectedImages.length : (i - 1 + selectedImages.length) % selectedImages.length
                    );
                  }
                }}
                className="relative h-64 sm:h-72 bg-[#1F1D1B] select-none"
              >
                <img
                  src={selectedImages[photoIdx] || selectedImages[0]}
                  alt={selected.title}
                  onClick={() => setLightboxOpen(true)}
                  className="w-full h-full object-contain cursor-zoom-in"
                />
                <button
                  onClick={closeModal}
                  className="absolute top-3 right-3 p-2 rounded-full bg-black/65 text-white"
                >
                  <X className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setLightboxOpen(true)}
                  className="absolute bottom-3 right-3 p-2 rounded-full bg-black/65 text-white"
                  title="Увеличить"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
                {selectedImages.length > 1 && (
                  <>
                    <button
                      onClick={() =>
                        setPhotoIdx((i) => (i - 1 + selectedImages.length) % selectedImages.length)
                      }
                      className="absolute left-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/60 text-white"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      onClick={() => setPhotoIdx((i) => (i + 1) % selectedImages.length)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/60 text-white"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-black/65 text-white text-[11px] font-medium">
                      {photoIdx + 1} / {selectedImages.length}
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="p-5 space-y-4">
              <div className="flex flex-wrap gap-1.5 text-[11px] font-medium">
                <span className="px-2 py-0.5 rounded-md bg-[#4B6B58]/15 text-[#2E4839] font-semibold">
                  {CRAFT_LABELS[selected.craft]}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#EAE4DC]">
                  {CAT_LABELS[selected.category]}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#EAE4DC]">
                  {WEIGHT_LABELS[selected.yarnWeight]}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#EAE4DC]">
                  {DIFF_LABELS[selected.difficulty]}
                </span>
              </div>

              <h2 className="text-lg font-bold text-[#1F1D1B] leading-snug">{selected.title}</h2>
              {selected.excerpt && (
                <p className="text-xs text-[#554F48] leading-relaxed">{selected.excerpt}</p>
              )}

              <div className="space-y-2 pt-1">
                <button
                  onClick={() => {
                    onStartKnittingProject(selected);
                    closeModal();
                  }}
                  className="w-full py-2.5 rounded-xl bg-[#4B6B58] text-white text-sm font-semibold hover:bg-[#3C5848] transition"
                >
                  Взять в проекты вязания (со счётчиком рядов)
                </button>
                <div className="grid grid-cols-2 gap-2">
                  {selected.pdfUrl && (
                    <a
                      href={selected.pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#C85A3F] text-white text-xs font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" /> Скачать PDF
                    </a>
                  )}
                  <a
                    href={selected.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-[#DDD5C9] text-[#1F1D1B] text-xs font-medium ${
                      selected.pdfUrl ? '' : 'col-span-2'
                    }`}
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Открыть описание ({selected.sourceName})
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Lightbox */}
      {lightboxOpen && selectedImages.length > 0 && (
        <div
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-[60] bg-black/95 flex flex-col items-center justify-center p-3"
        >
          <button
            onClick={() => setLightboxOpen(false)}
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white/15 text-white"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={selectedImages[photoIdx] || selectedImages[0]}
            alt={selected?.title || ''}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[82vh] object-contain"
          />
        </div>
      )}
    </div>
  );
}
