import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Search,
  Ruler,
  RefreshCw,
  ExternalLink,
  Scissors,
  Sparkles,
  SlidersHorizontal,
  X,
  CheckCircle2,
  Projector,
  BookOpen,
  Globe,
  Compass,
  Download,
  ChevronLeft,
  ChevronRight,
  Maximize2,
} from 'lucide-react';
import {
  calculateFitAdjustment,
  fetchGitHubPatterns,
  fetchLiveOpenPatterns,
} from '../services/patternCatalog';

const BasePatternBuilder = lazy(() =>
  import('./BasePatternBuilder').then((m) => ({ default: m.BasePatternBuilder }))
);
const JournalView = lazy(() =>
  import('./JournalView').then((m) => ({ default: m.JournalView }))
);

let cachedBundledPatterns: ParsedPattern[] | null = null;
import { AppUpdater } from '../services/updater';
import { savePdfToStore } from '../services/pdfStore';
import { getFitRiskAssessment } from '../utils/fitRisk';
import { useLocalStorage } from '../hooks/useLocalStorage';
import type { PatternDocument } from '../types/patternDocument';
import type {
  FabricGroup,
  MeasurementProfile,
  ParsedPattern,
  PatternAudience,
  PatternCategory,
  PatternDifficulty,
  UserMeasurements,
} from '../types';

interface CatalogViewProps {
  profiles: MeasurementProfile[];
  activeProfileId: string | null;
  setActiveProfileId: React.Dispatch<React.SetStateAction<string | null>>;
  onGoToSettings: () => void;
  livePatterns: ParsedPattern[];
  setLivePatterns: React.Dispatch<React.SetStateAction<ParsedPattern[]>>;
  onAdoptPatternToProject: (
    pattern: ParsedPattern,
    adjustmentsSummary: string,
    sizeLabel: string,
    pdfMeta?: { storageId: string; fileName: string; fitScaleX?: number; fitScaleY?: number; profileId?: string }
  ) => void;
  onOpenPdfInProjector: (
    name: string,
    bytes: Uint8Array,
    openPrint?: boolean,
    fitScaleX?: number,
    fitScaleY?: number
  ) => void;
  onOpenDocumentInEditor?: (doc: PatternDocument) => void;
  registerBackHandler: (fn: (() => boolean) | null) => void;
}

const CATEGORY_LABELS: Record<PatternCategory | 'all', string> = {
  all: 'Все категории',
  dress: 'Платья и сарафаны',
  top: 'Блузы и топы',
  skirt: 'Юбки',
  pants: 'Брюки и шорты',
  knitwear: 'Худи и трикотаж',
  outerwear: 'Жакеты и пальто',
  accessories: 'Сумки и аксессуары',
};

const FABRIC_LABELS: Record<FabricGroup | 'all', string> = {
  all: 'Любая ткань',
  knit: 'Трикотаж',
  woven: 'Хлопок / Лён',
  delicate: 'Вискоза / Шёлк',
  heavy: 'Плотная / Джинса',
};

const DIFFICULTY_LABELS: Record<PatternDifficulty | 'all', string> = {
  all: 'Любая сложность',
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Опытный',
};

const AUDIENCE_LABELS: Record<PatternAudience | 'all', string> = {
  all: 'Все',
  women: 'Женское',
  kids: 'Детское',
  unisex: 'Унисекс',
};

const PAGE_SIZE = 30;

interface CatalogFilters {
  subTab: 'patterns' | 'builder' | 'journal';
  search: string;
  category: PatternCategory | 'all';
  fabricGroup: FabricGroup | 'all';
  difficulty: PatternDifficulty | 'all';
  audience: PatternAudience | 'all';
  onlyDirectPdf: boolean;
}

const DEFAULT_FILTERS: CatalogFilters = {
  subTab: 'patterns',
  search: '',
  category: 'all',
  fabricGroup: 'all',
  difficulty: 'all',
  audience: 'all',
  onlyDirectPdf: false,
};

export function CatalogView({
  profiles,
  activeProfileId,
  setActiveProfileId,
  onGoToSettings,
  livePatterns,
  setLivePatterns,
  onAdoptPatternToProject,
  onOpenPdfInProjector,
  onOpenDocumentInEditor,
  registerBackHandler,
}: CatalogViewProps) {
  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) || profiles[0] || null;
  const fallbackMeasurements: UserMeasurements = activeProfile || {
    heightCm: 168,
    bustCm: 88,
    waistCm: 70,
    hipsCm: 96,
  };

  const [filters, setFilters] = useLocalStorage<CatalogFilters>(
    'bulavka_catalog_filters_v3',
    DEFAULT_FILTERS
  );
  const { subTab, search, category, fabricGroup, difficulty, audience, onlyDirectPdf } = filters;

  const setSubTab = (v: 'patterns' | 'builder' | 'journal') => setFilters((f) => ({ ...f, subTab: v }));
  const setSearch = (v: string) => setFilters((f) => ({ ...f, search: v }));
  const setCategory = (v: PatternCategory | 'all') => setFilters((f) => ({ ...f, category: v }));
  const setFabricGroup = (v: FabricGroup | 'all') => setFilters((f) => ({ ...f, fabricGroup: v }));
  const setDifficulty = (v: PatternDifficulty | 'all') => setFilters((f) => ({ ...f, difficulty: v }));
  const setAudience = (v: PatternAudience | 'all') => setFilters((f) => ({ ...f, audience: v }));
  const setOnlyDirectPdf = (v: boolean) => setFilters((f) => ({ ...f, onlyDirectPdf: v }));

  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [bundledPatterns, setBundledPatterns] = useState<ParsedPattern[]>(
    () => cachedBundledPatterns || []
  );
  const [bundledLoading, setBundledLoading] = useState<boolean>(!cachedBundledPatterns);

  useEffect(() => {
    if (cachedBundledPatterns) return;
    let cancelled = false;
    fetch('./data/patterns.json')
      .then((res) => (res.ok ? res.json() : { patterns: [] }))
      .then((data: { patterns?: ParsedPattern[] }) => {
        const list = Array.isArray(data?.patterns) ? data.patterns : [];
        cachedBundledPatterns = list;
        if (!cancelled) {
          setBundledPatterns(list);
        }
      })
      .catch(() => {
        // Offline / fallback to livePatterns if available
      })
      .finally(() => {
        if (!cancelled) setBundledLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const [selectedPattern, setSelectedPattern] = useState<ParsedPattern | null>(null);
  const [photoIndex, setPhotoIndex] = useState<number>(0);
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [fitScaleX, setFitScaleX] = useState<number>(100);
  const [fitScaleY, setFitScaleY] = useState<number>(100);
  const [refreshing, setRefreshing] = useState(false);
  const [parsingLive, setParsingLive] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState('');
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const selectedImages = useMemo(() => {
    if (!selectedPattern) return [];
    if (selectedPattern.images && selectedPattern.images.length > 0) {
      return selectedPattern.images;
    }
    return selectedPattern.imageUrl ? [selectedPattern.imageUrl] : [];
  }, [selectedPattern]);

  const nextPhoto = () => {
    if (selectedImages.length <= 1) return;
    setPhotoIndex((i) => (i + 1) % selectedImages.length);
  };

  const prevPhoto = () => {
    if (selectedImages.length <= 1) return;
    setPhotoIndex((i) => (i - 1 + selectedImages.length) % selectedImages.length);
  };

  const handleSwipeStart = (e: React.TouchEvent) => {
    setTouchStartX(e.touches[0].clientX);
  };

  const handleSwipeEnd = (e: React.TouchEvent) => {
    if (touchStartX === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    setTouchStartX(null);
    if (Math.abs(dx) > 40) {
      if (dx < 0) nextPhoto();
      else prevPhoto();
    }
  };

  // Register Android back handler to close Lightbox first, then pattern modal
  const openPatternModal = (p: ParsedPattern) => {
    setSelectedPattern(p);
    setPhotoIndex(0);
    setLightboxOpen(false);
    setPdfError('');
    if (activeProfile) {
      const baseH = p.baseHeightCm || 168;
      const autoY = Math.max(80, Math.min(120, Number(((activeProfile.heightCm / baseH) * 100).toFixed(1))));
      setFitScaleX(100);
      setFitScaleY(autoY);
    } else {
      setFitScaleX(100);
      setFitScaleY(100);
    }
    registerBackHandler(() => {
      setLightboxOpen((isLb) => {
        if (isLb) return false;
        setSelectedPattern(null);
        registerBackHandler(null);
        return false;
      });
      return true;
    });
  };

  const closePatternModal = () => {
    setLightboxOpen(false);
    setSelectedPattern(null);
    registerBackHandler(null);
  };

  const handleDownloadAndSaveToProject = async (pattern: ParsedPattern, openProjectorAfter: boolean) => {
    setPdfError('');
    const targetUrl = pattern.pdfUrl || pattern.sourceUrl;
    const fit = calculateFitAdjustment(pattern, fallbackMeasurements);
    const summary = [
      activeProfile ? `Профиль мерок: ${activeProfile.name} (${activeProfile.heightCm} см, ОГ ${activeProfile.bustCm}, ОТ ${activeProfile.waistCm}, ОБ ${activeProfile.hipsCm})` : 'Профиль мерок не выбран',
      `Подгонка масштаба PDF: Ширина X = ${fitScaleX}%, Длина/Рост Y = ${fitScaleY}%`,
      fit.gradingSummary,
      ...fit.heightAdjustments,
      `Рекомендуемый припуск: ${fit.recommendedAllowanceMm} мм`,
      `Источник: ${pattern.sourceUrl}`,
    ].join('\n');
    const sizeLbl = activeProfile
      ? `${activeProfile.name}: RU ${fit.bustSize.ru}/${fit.hipsSize.ru} · ${activeProfile.heightCm} см`
      : `Масштаб X:${fitScaleX}% Y:${fitScaleY}%`;

    if (!Capacitor.isNativePlatform()) {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      onAdoptPatternToProject(pattern, summary, sizeLbl, {
        storageId: '',
        fileName: '',
        fitScaleX,
        fitScaleY,
        profileId: activeProfile?.id,
      });
      closePatternModal();
      return;
    }

    try {
      setDownloadingPdf(true);
      const res = await AppUpdater.openAndDownloadPdf({ url: targetUrl });
      const binStr = atob(res.base64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) {
        bytes[i] = binStr.charCodeAt(i);
      }
      const storageId = `pdf-${Date.now()}`;
      const pdfName = res.fileName || `${pattern.title}.pdf`;
      await savePdfToStore(storageId, pdfName, bytes);

      closePatternModal();
      if (openProjectorAfter) {
        onOpenPdfInProjector(pdfName, bytes, false, fitScaleX, fitScaleY);
      } else {
        onAdoptPatternToProject(pattern, summary, sizeLbl, {
          storageId,
          fileName: pdfName,
          fitScaleX,
          fitScaleY,
          profileId: activeProfile?.id,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось загрузить PDF';
      if (!msg.includes('отменено')) {
        setPdfError(msg);
      }
    } finally {
      setDownloadingPdf(false);
    }
  };

  const allPatterns = useMemo(() => {
    const map = new Map<string, ParsedPattern>();
    for (const p of bundledPatterns) {
      map.set(p.id, p);
    }
    for (const p of livePatterns) {
      map.set(p.id, p);
    }
    return Array.from(map.values());
  }, [bundledPatterns, livePatterns]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allPatterns.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (fabricGroup !== 'all' && p.fabricGroup !== fabricGroup) return false;
      if (difficulty !== 'all' && p.difficulty !== difficulty) return false;
      if (audience !== 'all' && p.audience !== audience) return false;
      if (onlyDirectPdf && !p.pdfUrl) return false;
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
  }, [allPatterns, search, category, fabricGroup, difficulty, audience, onlyDirectPdf]);

  const displayedPatterns = filtered.slice(0, visibleCount);

  // 1. Instant sync from GitHub releases/patterns.json
  const handleRefreshFromGitHub = async () => {
    setRefreshing(true);
    setRefreshMsg('');
    try {
      const ghPatterns = await fetchGitHubPatterns();
      if (ghPatterns.length > 0) {
        setLivePatterns(ghPatterns);
        setRefreshMsg(`База обновлена с GitHub: ${ghPatterns.length} выкроек`);
      } else {
        setRefreshMsg('На GitHub пока нет новых выкроек — используется встроенная база');
      }
    } catch {
      setRefreshMsg('Нет подключения к сети — используется встроенная оффлайн-база');
    } finally {
      setRefreshing(false);
      setTimeout(() => setRefreshMsg(''), 4000);
    }
  };

  // 2. Direct in-app live parser from open catalogs (no console needed)
  const handleLiveParseInApp = async () => {
    setParsingLive(true);
    setRefreshMsg('');
    try {
      const fresh = await fetchLiveOpenPatterns();
      if (fresh.length > 0) {
        setLivePatterns((prev) => {
          const map = new Map<string, ParsedPattern>();
          for (const p of prev) map.set(p.id, p);
          for (const p of fresh) map.set(p.id, p);
          return Array.from(map.values());
        });
        setRefreshMsg(`Спарсено напрямую с открытых сайтов: ${fresh.length} выкроек`);
      } else {
        setRefreshMsg('Открытые каталоги не ответили — попробуйте позже');
      }
    } catch {
      setRefreshMsg('Ошибка сети при прямом парсинге');
    } finally {
      setParsingLive(false);
      setTimeout(() => setRefreshMsg(''), 4000);
    }
  };

  const selectedFit = selectedPattern
    ? calculateFitAdjustment(selectedPattern, fallbackMeasurements)
    : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1F1D1B]">
            Открытый каталог выкроек
          </h1>
          <p className="text-sm text-[#6E675F]">
            В базе <strong className="text-[#1F1D1B]">{allPatterns.length} моделей</strong> из открытых каталогов с подгонкой под ваши мерки
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {profiles.length > 0 ? (
            <select
              value={activeProfile?.id || ''}
              onChange={(e) => setActiveProfileId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#EAE4DC] bg-white text-xs sm:text-sm font-medium text-[#1F1D1B] focus:outline-none focus:border-[#C85A3F]"
            >
              {profiles.map((prof) => (
                <option key={prof.id} value={prof.id}>
                  Мерки: {prof.name} ({prof.bustCm}/{prof.waistCm}/{prof.hipsCm})
                </option>
              ))}
            </select>
          ) : (
            <button
              onClick={onGoToSettings}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-[#C85A3F] bg-white text-[#C85A3F] text-xs sm:text-sm font-medium hover:bg-rose-50/40 transition"
            >
              <Ruler className="w-4 h-4" />
              Добавить мерки
            </button>
          )}

          <button
            onClick={handleRefreshFromGitHub}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1F1D1B] text-white text-xs sm:text-sm font-medium hover:bg-[#36322F] disabled:opacity-60 transition"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Загрузка…' : 'Обновить базу'}
          </button>

          <button
            onClick={handleLiveParseInApp}
            disabled={parsingLive}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#EAE4DC] text-[#4A453F] text-xs sm:text-sm font-medium hover:border-[#C85A3F] disabled:opacity-60 transition"
            title="Спарсить свежие модели напрямую с открытых сайтов"
          >
            <Globe className={`w-4 h-4 ${parsingLive ? 'animate-spin text-[#C85A3F]' : ''}`} />
            {parsingLive ? 'Парсинг…' : 'Спарсить сайты'}
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="grid grid-cols-3 sm:flex gap-1 bg-[#EFEAE2] p-1 rounded-xl w-full sm:w-fit">
        <button
          onClick={() => setSubTab('patterns')}
          className={`flex items-center justify-center gap-1 px-2 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition min-w-0 ${
            subTab === 'patterns'
              ? 'bg-white text-[#1F1D1B] shadow-xs'
              : 'text-[#6E675F] hover:text-[#1F1D1B]'
          }`}
        >
          <Scissors className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="truncate">Каталог</span>
        </button>
        <button
          onClick={() => setSubTab('builder')}
          className={`flex items-center justify-center gap-1 px-2 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition min-w-0 ${
            subTab === 'builder'
              ? 'bg-white text-[#1F1D1B] shadow-xs'
              : 'text-[#6E675F] hover:text-[#1F1D1B]'
          }`}
        >
          <Compass className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="truncate">База по меркам</span>
        </button>
        <button
          onClick={() => setSubTab('journal')}
          className={`flex items-center justify-center gap-1 px-2 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition min-w-0 ${
            subTab === 'journal'
              ? 'bg-white text-[#1F1D1B] shadow-xs'
              : 'text-[#6E675F] hover:text-[#1F1D1B]'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="truncate">Статьи и Блог</span>
        </button>
      </div>

      {refreshMsg && (
        <div className="rounded-xl bg-[#4B6B58]/10 border border-[#4B6B58]/30 px-3.5 py-2 text-xs font-medium text-[#2E4839]">
          {refreshMsg}
        </div>
      )}

      {/* SUBTAB 1: PATTERNS */}
      {subTab === 'patterns' && (
        <>
          <div className="bg-white border border-[#EAE4DC] rounded-2xl p-3.5 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#8B8379] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder="Поиск выкроек: платье, брюки, жакет, блуза, dress, skirt, bag…"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] text-sm focus:outline-none focus:border-[#C85A3F]"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value as PatternCategory | 'all');
                  setVisibleCount(PAGE_SIZE);
                }}
                className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] px-2.5 py-2 text-xs font-medium focus:outline-none focus:border-[#C85A3F]"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                value={fabricGroup}
                onChange={(e) => {
                  setFabricGroup(e.target.value as FabricGroup | 'all');
                  setVisibleCount(PAGE_SIZE);
                }}
                className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] px-2.5 py-2 text-xs font-medium focus:outline-none focus:border-[#C85A3F]"
              >
                {Object.entries(FABRIC_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                value={difficulty}
                onChange={(e) => {
                  setDifficulty(e.target.value as PatternDifficulty | 'all');
                  setVisibleCount(PAGE_SIZE);
                }}
                className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] px-2.5 py-2 text-xs font-medium focus:outline-none focus:border-[#C85A3F]"
              >
                {Object.entries(DIFFICULTY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                value={audience}
                onChange={(e) => {
                  setAudience(e.target.value as PatternAudience | 'all');
                  setVisibleCount(PAGE_SIZE);
                }}
                className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] px-2.5 py-2 text-xs font-medium focus:outline-none focus:border-[#C85A3F]"
              >
                {Object.entries(AUDIENCE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    Для кого: {label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  setOnlyDirectPdf(!onlyDirectPdf);
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition col-span-2 sm:col-span-1 ${
                  onlyDirectPdf
                    ? 'bg-[#4B6B58] text-white border-[#4B6B58]'
                    : 'bg-[#FAF8F5] border-[#EAE4DC] text-[#2E4839] hover:border-[#4B6B58]'
                }`}
              >
                {onlyDirectPdf ? '⚡ Прямой PDF ✓' : '⚡ Только прямой PDF'}
              </button>
            </div>

            <div className="flex items-center justify-between text-xs text-[#7B746B]">
              <span className="flex items-center gap-1">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Найдено моделей: <strong className="text-[#1F1D1B]">{filtered.length}</strong>
              </span>
              {(category !== 'all' ||
                fabricGroup !== 'all' ||
                difficulty !== 'all' ||
                audience !== 'all' ||
                onlyDirectPdf ||
                search) && (
                <button
                  onClick={() => {
                    setCategory('all');
                    setFabricGroup('all');
                    setDifficulty('all');
                    setAudience('all');
                    setOnlyDirectPdf(false);
                    setSearch('');
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className="text-[#C85A3F] font-medium hover:underline"
                >
                  Сбросить фильтры
                </button>
              )}
            </div>
          </div>

          {bundledLoading && allPatterns.length === 0 ? (
            <div className="bg-white border border-[#EAE4DC] rounded-2xl p-10 text-center text-sm text-[#6E675F] flex items-center justify-center gap-2.5">
              <div className="w-5 h-5 rounded-full border-2 border-[#C85A3F] border-t-transparent animate-spin" />
              Загружаем каталог выкроек…
            </div>
          ) : displayedPatterns.length === 0 ? (
            <div className="bg-white border border-dashed border-[#DDD5C9] rounded-2xl p-8 text-center text-sm text-[#6E675F]">
              По заданным параметрам выкроек не найдено. Попробуйте ослабить фильтры.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {displayedPatterns.map((p) => {
                  const fit = activeProfile ? calculateFitAdjustment(p, activeProfile) : null;
                  return (
                    <div
                      key={p.id}
                      onClick={() => openPatternModal(p)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openPatternModal(p);
                        }
                      }}
                      className="bg-white border border-[#EAE4DC] rounded-2xl overflow-hidden flex flex-col justify-between shadow-2xs hover:border-[#C85A3F]/60 active:scale-[0.99] transition cursor-pointer"
                    >
                      <div>
                        {p.imageUrl ? (
                          <div className="relative h-44 bg-[#F3ECE3] overflow-hidden">
                            <img
                              src={p.imageUrl}
                              alt={p.title}
                              loading="lazy"
                              className="w-full h-full object-cover object-top"
                            />
                            <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/65 text-white text-[10px] font-medium backdrop-blur-xs">
                              {p.sourceName}
                            </span>
                            {p.pdfUrl ? (
                              <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-[#4B6B58] text-white text-[10px] font-semibold">
                                ⚡ PDF
                              </span>
                            ) : (
                              <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-white/90 text-[#1F1D1B] text-[10px] font-semibold">
                                ~{p.recommendedMeters} м
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="h-28 bg-gradient-to-br from-[#F3ECE3] to-[#E7DDD0] p-3 flex items-start justify-between">
                            <span className="px-2 py-0.5 rounded-full bg-white/90 text-[#1F1D1B] text-[10px] font-medium">
                              {p.sourceName}
                            </span>
                            <span className="text-xs font-semibold text-[#C85A3F]">~{p.recommendedMeters} м</span>
                          </div>
                        )}

                        <div className="p-4 space-y-2">
                          <div className="flex flex-wrap gap-1 text-[10px] font-medium">
                            <span className="px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#EAE4DC] text-[#4A453F]">
                              {CATEGORY_LABELS[p.category]}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#EAE4DC] text-[#4A453F]">
                              {FABRIC_LABELS[p.fabricGroup]}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-[#4B6B58]/10 text-[#2E4839]">
                              {DIFFICULTY_LABELS[p.difficulty]}
                            </span>
                          </div>

                          <h3 className="font-bold text-sm text-[#1F1D1B] leading-snug line-clamp-2">
                            {p.title}
                          </h3>

                          {fit && activeProfile && p.audience !== 'kids' && (
                            <div className="text-[11px] rounded-lg bg-[#FAF8F5] border border-[#EAE4DC] px-2.5 py-1.5 text-[#3F3A35]">
                              {activeProfile.name}: <strong className="text-[#C85A3F]">RU {fit.bustSize.ru}</strong> ({fit.bustSize.intl})
                              {fit.needsGrading && (
                                <span className="text-amber-700 font-medium"> · градация</span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="px-4 pb-4 flex gap-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openPatternModal(p);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#1F1D1B] text-white text-xs font-medium hover:bg-[#36322F] transition"
                        >
                          <Ruler className="w-3.5 h-3.5" />
                          Открыть и подогнать
                        </button>
                        <a
                          href={p.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="p-2 rounded-xl border border-[#EAE4DC] text-[#4A453F] hover:border-[#C85A3F] hover:text-[#C85A3F] transition"
                          title="Открыть источник PDF"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>

              {visibleCount < filtered.length && (
                <div className="text-center pt-2">
                  <button
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                    className="px-6 py-2.5 rounded-xl bg-white border border-[#DDD5C9] text-sm font-medium text-[#1F1D1B] hover:border-[#C85A3F] transition"
                  >
                    Показать ещё ({filtered.length - visibleCount} осталось)
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* SUBTAB 2: BASE PATTERN BUILDER */}
      {subTab === 'builder' && (
        <Suspense
          fallback={
            <div className="py-12 text-center text-sm text-[#7B746B]">Загрузка конструктора…</div>
          }
        >
        <BasePatternBuilder
          measurements={fallbackMeasurements}
          setMeasurements={() => onGoToSettings()}
          onOpenPdfInProjector={(name, bytes, openPrint) =>
            onOpenPdfInProjector(name, bytes, openPrint, 100, 100)
          }
          onOpenInVectorEditor={onOpenDocumentInEditor}
          onSaveToProjects={(title, summary, sizeLabel) => {
            onAdoptPatternToProject(
              {
                id: `base-${Date.now()}`,
                title,
                excerpt: summary,
                sourceName: 'Конструктор Булавки',
                sourceUrl: '',
                imageUrl: '',
                language: 'ru',
                sizeRange: sizeLabel,
                baseHeightCm: fallbackMeasurements.heightCm,
                category: title.toLowerCase().includes('юбка')
                  ? 'skirt'
                  : title.toLowerCase().includes('свитшот')
                    ? 'knitwear'
                    : 'dress',
                audience: 'women',
                fabricGroup: title.toLowerCase().includes('свитшот') ? 'knit' : 'woven',
                difficulty: 'beginner',
                recommendedMeters: 1.5,
              },
              summary,
              sizeLabel
            );
          }}
        />
        </Suspense>
      )}

      {/* SUBTAB 3: JOURNAL & PERSONAL BLOG/VLOG */}
      {subTab === 'journal' && (
        <Suspense
          fallback={
            <div className="py-12 text-center text-sm text-[#7B746B]">Загрузка статей и блога…</div>
          }
        >
          <JournalView measurements={fallbackMeasurements} />
        </Suspense>
      )}

      {/* Pattern Detail & Real Fit Adapter Modal */}
      {selectedPattern && selectedFit && (
        <div
          onClick={closePatternModal}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-[#EAE4DC] rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-xl"
          >
            {selectedImages.length > 0 && (
              <div
                onTouchStart={handleSwipeStart}
                onTouchEnd={handleSwipeEnd}
                className="relative h-64 sm:h-72 bg-[#1F1D1B] select-none"
              >
                <img
                  src={selectedImages[photoIndex] || selectedImages[0]}
                  alt={selectedPattern.title}
                  onClick={() => setLightboxOpen(true)}
                  className="w-full h-full object-contain cursor-zoom-in"
                />

                {/* Close modal */}
                <button
                  onClick={closePatternModal}
                  className="absolute top-3 right-3 p-2 rounded-full bg-black/60 text-white hover:bg-black/80 transition"
                >
                  <X className="w-4 h-4" />
                </button>

                {/* Open Fullscreen Lightbox */}
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-black/60 text-white text-[11px] font-medium hover:bg-black/80 transition"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  Открыть фото
                </button>

                {/* Prev / Next arrows when multiple photos */}
                {selectedImages.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        prevPhoto();
                      }}
                      className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/55 text-white hover:bg-black/80 transition"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        nextPhoto();
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/55 text-white hover:bg-black/80 transition"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}

                {/* Bottom overlay: source + photo counter + dots */}
                <div className="absolute bottom-2.5 inset-x-3 flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-black/65 text-white text-[11px] font-medium">
                    {selectedPattern.sourceName}
                  </span>
                  {selectedImages.length > 1 && (
                    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/65">
                      {selectedImages.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPhotoIndex(idx);
                          }}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === photoIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/45'
                          }`}
                        />
                      ))}
                      <span className="text-[10px] text-white font-semibold ml-1">
                        {photoIndex + 1}/{selectedImages.length}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap gap-1.5 mb-1.5 text-[11px] font-medium">
                    <span className="px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#EAE4DC] text-[#4A453F]">
                      {CATEGORY_LABELS[selectedPattern.category]}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#EAE4DC] text-[#4A453F]">
                      {FABRIC_LABELS[selectedPattern.fabricGroup]}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#4B6B58]/10 text-[#2E4839]">
                      {DIFFICULTY_LABELS[selectedPattern.difficulty]}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-[#1F1D1B] leading-snug">
                    {selectedPattern.title}
                  </h2>
                  {selectedPattern.excerpt && (
                    <p className="text-xs text-[#6E675F] mt-1.5 leading-relaxed">
                      {selectedPattern.excerpt}
                    </p>
                  )}
                  <a
                    href={selectedPattern.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#C85A3F] hover:underline mt-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Открыть описание и мастер-класс на сайте
                  </a>
                </div>
                {!selectedPattern.imageUrl && (
                  <button
                    onClick={closePatternModal}
                    className="p-1.5 rounded-lg text-[#9A9288] hover:text-[#1F1D1B] hover:bg-[#FAF8F5]"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>

              {/* Profile selector + REAL X/Y PDF Fit Controls */}
              <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#1F1D1B]">Подгонка выкройки под мерки</span>
                  {profiles.length > 0 ? (
                    <select
                      value={activeProfile?.id || ''}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setActiveProfileId(nextId);
                        const pr = profiles.find((x) => x.id === nextId);
                        if (pr) {
                          const autoY = Math.max(
                            80,
                            Math.min(120, Number(((pr.heightCm / (selectedPattern.baseHeightCm || 168)) * 100).toFixed(1)))
                          );
                          setFitScaleY(autoY);
                        }
                      }}
                      className="rounded-lg border border-[#DDD5C9] bg-white px-2 py-1 text-xs font-semibold"
                    >
                      {profiles.map((pr) => (
                        <option key={pr.id} value={pr.id}>
                          {pr.name} ({pr.heightCm} см)
                        </option>
                      ))}
                    </select>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        closePatternModal();
                        onGoToSettings();
                      }}
                      className="text-xs font-semibold text-[#C85A3F] hover:underline"
                    >
                      + Добавить профиль мерок
                    </button>
                  )}
                </div>

                {activeProfile && (
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-white border border-[#EAE4DC] p-2">
                      <div className="text-[10px] text-[#7B746B]">Грудь ({activeProfile.bustCm})</div>
                      <div className="text-sm font-bold text-[#1F1D1B]">RU {selectedFit.bustSize.ru}</div>
                      <div className="text-[10px] text-[#C85A3F]">{selectedFit.bustSize.intl}</div>
                    </div>
                    <div className="rounded-lg bg-white border border-[#EAE4DC] p-2">
                      <div className="text-[10px] text-[#7B746B]">Талия ({activeProfile.waistCm})</div>
                      <div className="text-sm font-bold text-[#1F1D1B]">RU {selectedFit.waistSize.ru}</div>
                      <div className="text-[10px] text-[#C85A3F]">{selectedFit.waistSize.intl}</div>
                    </div>
                    <div className="rounded-lg bg-white border border-[#EAE4DC] p-2">
                      <div className="text-[10px] text-[#7B746B]">Бёдра ({activeProfile.hipsCm})</div>
                      <div className="text-sm font-bold text-[#1F1D1B]">RU {selectedFit.hipsSize.ru}</div>
                      <div className="text-[10px] text-[#C85A3F]">{selectedFit.hipsSize.intl}</div>
                    </div>
                  </div>
                )}

                {/* Real X & Y scale sliders applied directly to PDF in Projector and A4 Print */}
                <div className="space-y-2 pt-1">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[#4A453F] font-medium">Масштаб по ширине (X — обхваты)</span>
                      <span className="font-mono font-bold text-[#C85A3F]">{fitScaleX}%</span>
                    </div>
                    <input
                      type="range"
                      min="80"
                      max="120"
                      step="0.5"
                      value={fitScaleX}
                      onChange={(e) => setFitScaleX(Number(e.target.value))}
                      className="w-full accent-[#C85A3F]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[#4A453F] font-medium">Масштаб по длине (Y — рост)</span>
                      <span className="font-mono font-bold text-[#4B6B58]">{fitScaleY}%</span>
                    </div>
                    <input
                      type="range"
                      min="80"
                      max="120"
                      step="0.5"
                      value={fitScaleY}
                      onChange={(e) => setFitScaleY(Number(e.target.value))}
                      className="w-full accent-[#4B6B58]"
                    />
                  </div>
                  <div className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${getFitRiskAssessment(fitScaleX, fitScaleY).classes}`}>
                    {getFitRiskAssessment(fitScaleX, fitScaleY).label}
                  </div>
                </div>
              </div>

              {activeProfile && (
                <div className="space-y-2">
                  <div className="rounded-xl bg-amber-50/80 border border-amber-200 p-3 text-xs text-amber-950">
                    <div className="font-semibold flex items-center gap-1.5 mb-0.5">
                      <Sparkles className="w-4 h-4 text-amber-700" />
                      Совмещение размеров
                    </div>
                    <p>{selectedFit.gradingSummary}</p>
                  </div>
                  <div className="rounded-xl bg-[#4B6B58]/8 border border-[#4B6B58]/25 p-3 text-xs text-[#2E4839]">
                    <div className="font-semibold flex items-center gap-1.5 mb-1">
                      <CheckCircle2 className="w-4 h-4" />
                      Рекомендации под рост {activeProfile.heightCm} см
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {selectedFit.heightAdjustments.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

            <div className="space-y-2 pt-1">
              {pdfError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-800">
                  {pdfError}
                </div>
              )}

              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => handleDownloadAndSaveToProject(selectedPattern, false)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#C85A3F] text-white text-sm font-medium hover:bg-[#B24D34] disabled:opacity-60 transition"
              >
                <Download className="w-4 h-4" />
                {downloadingPdf
                  ? 'Скачиваю и сохраняю PDF…'
                  : selectedPattern.pdfUrl
                    ? '⚡ Скачать PDF и сохранить в Проекты'
                    : 'Открыть источник и сохранить в Проекты'}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={downloadingPdf}
                  onClick={() => handleDownloadAndSaveToProject(selectedPattern, true)}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#1F1D1B] text-white text-xs font-medium hover:bg-[#36322F] disabled:opacity-60 transition"
                >
                  <Projector className="w-3.5 h-3.5" />
                  Сразу в Проектор
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const summary = [
                      `Подгонка PDF: Ширина X=${fitScaleX}%, Длина Y=${fitScaleY}%`,
                      selectedFit.gradingSummary,
                      ...selectedFit.heightAdjustments,
                      `Источник: ${selectedPattern.sourceUrl}`,
                    ].join('\n');
                    const sizeLbl = activeProfile
                      ? `${activeProfile.name}: RU ${selectedFit.bustSize.ru}/${selectedFit.hipsSize.ru} · ${activeProfile.heightCm} см`
                      : `X:${fitScaleX}% Y:${fitScaleY}%`;
                    onAdoptPatternToProject(selectedPattern, summary, sizeLbl, {
                      storageId: '',
                      fileName: '',
                      fitScaleX,
                      fitScaleY,
                      profileId: activeProfile?.id,
                    });
                    closePatternModal();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-[#DDD5C9] text-[#1F1D1B] text-xs font-medium hover:border-[#C85A3F] transition"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  В Проекты без PDF
                </button>
              </div>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Photo Lightbox (swipeable, full uncropped view) */}
      {lightboxOpen && selectedImages.length > 0 && (
        <div
          onClick={() => setLightboxOpen(false)}
          onTouchStart={handleSwipeStart}
          onTouchEnd={handleSwipeEnd}
          className="fixed inset-0 z-[60] bg-black/95 flex flex-col items-center justify-center p-3 select-none"
        >
          <div className="absolute top-4 inset-x-4 flex items-center justify-between text-white z-10">
            <span className="text-xs font-semibold px-3 py-1 rounded-full bg-white/15">
              Фото {photoIndex + 1} из {selectedImages.length}
            </span>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              className="p-2 rounded-full bg-white/15 hover:bg-white/25 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <img
            src={selectedImages[photoIndex] || selectedImages[0]}
            alt={selectedPattern?.title || 'Фото выкройки'}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[82vh] object-contain rounded-lg"
          />

          {selectedImages.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  prevPhoto();
                }}
                className="absolute left-3 top-1/2 -translate-y-1/2 p-3 rounded-full bg-white/15 text-white hover:bg-white/30"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  nextPhoto();
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-3 rounded-full bg-white/15 text-white hover:bg-white/30"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
              <div className="mt-4 flex gap-2 overflow-x-auto max-w-full px-2">
                {selectedImages.map((imgUrl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPhotoIndex(idx);
                    }}
                    className={`w-12 h-12 rounded-lg overflow-hidden border-2 shrink-0 transition ${
                      idx === photoIndex ? 'border-[#C85A3F] scale-105' : 'border-white/25 opacity-60'
                    }`}
                  >
                    <img src={imgUrl} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
