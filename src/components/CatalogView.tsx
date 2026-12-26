import { useMemo, useState } from 'react';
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
} from 'lucide-react';
import bundledData from '../data/parsedPatterns.json';
import { BasePatternBuilder } from './BasePatternBuilder';
import { JournalView } from './JournalView';
import {
  calculateFitAdjustment,
  fetchGitHubPatterns,
  fetchLiveOpenPatterns,
} from '../services/patternCatalog';
import { AppUpdater } from '../services/updater';
import { savePdfToStore } from '../services/pdfStore';
import { useLocalStorage } from '../hooks/useLocalStorage';
import type {
  FabricGroup,
  ParsedPattern,
  PatternAudience,
  PatternCategory,
  PatternDifficulty,
  UserMeasurements,
} from '../types';

interface CatalogViewProps {
  measurements: UserMeasurements;
  setMeasurements: React.Dispatch<React.SetStateAction<UserMeasurements>>;
  livePatterns: ParsedPattern[];
  setLivePatterns: React.Dispatch<React.SetStateAction<ParsedPattern[]>>;
  onAdoptPatternToProject: (
    pattern: ParsedPattern,
    adjustmentsSummary: string,
    sizeLabel: string,
    pdfMeta?: { storageId: string; fileName: string }
  ) => void;
  onOpenPdfInProjector: (name: string, bytes: Uint8Array, openPrint?: boolean) => void;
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
  measurements,
  setMeasurements,
  livePatterns,
  setLivePatterns,
  onAdoptPatternToProject,
  onOpenPdfInProjector,
}: CatalogViewProps) {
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

  const [showMeasurements, setShowMeasurements] = useState(false);
  const [selectedPattern, setSelectedPattern] = useState<ParsedPattern | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [parsingLive, setParsingLive] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState('');
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const handleDownloadAndSaveToProject = async (pattern: ParsedPattern, openProjectorAfter: boolean) => {
    setPdfError('');
    const targetUrl = pattern.pdfUrl || pattern.sourceUrl;
    const fit = calculateFitAdjustment(pattern, measurements);
    const summary = [
      fit.gradingSummary,
      ...fit.heightAdjustments,
      `Рекомендуемый припуск: ${fit.recommendedAllowanceMm} мм`,
      `Источник: ${pattern.sourceUrl}`,
    ].join('\n');
    const sizeLbl = `RU ${fit.bustSize.ru}/${fit.hipsSize.ru} · рост ${measurements.heightCm}`;

    if (!Capacitor.isNativePlatform()) {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      onAdoptPatternToProject(pattern, summary, sizeLbl);
      setSelectedPattern(null);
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

      setSelectedPattern(null);
      if (openProjectorAfter) {
        onOpenPdfInProjector(pdfName, bytes, false);
      } else {
        onAdoptPatternToProject(pattern, summary, sizeLbl, { storageId, fileName: pdfName });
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
    for (const p of bundledData.patterns as ParsedPattern[]) {
      map.set(p.id, p);
    }
    for (const p of livePatterns) {
      map.set(p.id, p);
    }
    return Array.from(map.values());
  }, [livePatterns]);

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
    ? calculateFitAdjustment(selectedPattern, measurements)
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
          <button
            onClick={() => setShowMeasurements((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium transition ${
              showMeasurements
                ? 'bg-[#C85A3F] text-white border-[#C85A3F]'
                : 'bg-white text-[#1F1D1B] border-[#EAE4DC] hover:border-[#C85A3F]'
            }`}
          >
            <Ruler className="w-4 h-4" />
            Мерки ({measurements.bustCm}/{measurements.waistCm}/{measurements.hipsCm})
          </button>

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

      {/* Measurements panel */}
      {showMeasurements && (
        <div className="bg-white border border-[#C85A3F]/30 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#1F1D1B]">
                Ваш профиль мерок для авто-подгонки выкроек
              </h2>
              <p className="text-xs text-[#6E675F]">
                Для каждой выкройки рассчитывается нужный размер (RU/EU/US), градация и коррекция роста
              </p>
            </div>
            <button onClick={() => setShowMeasurements(false)} className="text-[#6E675F] hover:text-[#1F1D1B]">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#6E675F] mb-1">Рост (см)</label>
              <input
                type="number"
                min="120"
                max="210"
                value={measurements.heightCm}
                onChange={(e) =>
                  setMeasurements((m) => ({ ...m, heightCm: parseInt(e.target.value, 10) || 168 }))
                }
                className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-semibold focus:outline-none focus:border-[#C85A3F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#6E675F] mb-1">ОГ — Грудь (см)</label>
              <input
                type="number"
                min="65"
                max="150"
                value={measurements.bustCm}
                onChange={(e) =>
                  setMeasurements((m) => ({ ...m, bustCm: parseInt(e.target.value, 10) || 92 }))
                }
                className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-semibold focus:outline-none focus:border-[#C85A3F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#6E675F] mb-1">ОТ — Талия (см)</label>
              <input
                type="number"
                min="50"
                max="140"
                value={measurements.waistCm}
                onChange={(e) =>
                  setMeasurements((m) => ({ ...m, waistCm: parseInt(e.target.value, 10) || 72 }))
                }
                className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-semibold focus:outline-none focus:border-[#C85A3F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#6E675F] mb-1">ОБ — Бёдра (см)</label>
              <input
                type="number"
                min="70"
                max="160"
                value={measurements.hipsCm}
                onChange={(e) =>
                  setMeasurements((m) => ({ ...m, hipsCm: parseInt(e.target.value, 10) || 98 }))
                }
                className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-semibold focus:outline-none focus:border-[#C85A3F]"
              />
            </div>
          </div>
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

          {displayedPatterns.length === 0 ? (
            <div className="bg-white border border-dashed border-[#DDD5C9] rounded-2xl p-8 text-center text-sm text-[#6E675F]">
              По заданным параметрам выкроек не найдено. Попробуйте ослабить фильтры.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {displayedPatterns.map((p) => {
                  const fit = calculateFitAdjustment(p, measurements);
                  return (
                    <div
                      key={p.id}
                      onClick={() => setSelectedPattern(p)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedPattern(p);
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

                          {p.audience !== 'kids' && (
                            <div className="text-[11px] rounded-lg bg-[#FAF8F5] border border-[#EAE4DC] px-2.5 py-1.5 text-[#3F3A35]">
                              Ваш размер: <strong className="text-[#C85A3F]">RU {fit.bustSize.ru}</strong> ({fit.bustSize.intl})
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
                            setSelectedPattern(p);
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
        <BasePatternBuilder
          measurements={measurements}
          setMeasurements={setMeasurements}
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
                baseHeightCm: measurements.heightCm,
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
      )}

      {/* SUBTAB 3: JOURNAL & PERSONAL BLOG/VLOG */}
      {subTab === 'journal' && <JournalView measurements={measurements} />}

      {/* Pattern Detail & Fit Adapter Modal */}
      {selectedPattern && selectedFit && (
        <div
          onClick={() => setSelectedPattern(null)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-[#EAE4DC] rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-xl"
          >
            {selectedPattern.imageUrl && (
              <div className="relative h-56 sm:h-64 bg-[#F3ECE3]">
                <img
                  src={selectedPattern.imageUrl}
                  alt={selectedPattern.title}
                  className="w-full h-full object-cover object-top"
                />
                <button
                  onClick={() => setSelectedPattern(null)}
                  className="absolute top-3 right-3 p-2 rounded-full bg-black/55 text-white hover:bg-black/75 transition"
                >
                  <X className="w-4 h-4" />
                </button>
                <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-black/65 text-white text-xs font-medium">
                  {selectedPattern.sourceName}
                </span>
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
                    <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                      {selectedPattern.sizeRange}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-[#1F1D1B] leading-snug">
                    {selectedPattern.title}
                  </h2>
                </div>
                {!selectedPattern.imageUrl && (
                  <button
                    onClick={() => setSelectedPattern(null)}
                    className="p-1.5 rounded-lg text-[#9A9288] hover:text-[#1F1D1B] hover:bg-[#FAF8F5]"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>

              {selectedPattern.excerpt && (
                <p className="text-xs text-[#554F48] leading-relaxed">{selectedPattern.excerpt}</p>
              )}

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-2.5">
                <div className="text-[10px] uppercase text-[#7B746B]">Грудь ({measurements.bustCm})</div>
                <div className="text-base font-bold text-[#1F1D1B]">RU {selectedFit.bustSize.ru}</div>
                <div className="text-[11px] text-[#C85A3F] font-medium">
                  {selectedFit.bustSize.intl} / US {selectedFit.bustSize.us}
                </div>
              </div>
              <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-2.5">
                <div className="text-[10px] uppercase text-[#7B746B]">Талия ({measurements.waistCm})</div>
                <div className="text-base font-bold text-[#1F1D1B]">RU {selectedFit.waistSize.ru}</div>
                <div className="text-[11px] text-[#C85A3F] font-medium">
                  {selectedFit.waistSize.intl} / US {selectedFit.waistSize.us}
                </div>
              </div>
              <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-2.5">
                <div className="text-[10px] uppercase text-[#7B746B]">Бёдра ({measurements.hipsCm})</div>
                <div className="text-base font-bold text-[#1F1D1B]">RU {selectedFit.hipsSize.ru}</div>
                <div className="text-[11px] text-[#C85A3F] font-medium">
                  {selectedFit.hipsSize.intl} / US {selectedFit.hipsSize.us}
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="rounded-xl bg-amber-50/80 border border-amber-200 p-3 text-xs text-amber-950 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-700" />
                  План совмещения размеров
                </div>
                <p>{selectedFit.gradingSummary}</p>
              </div>

              <div className="rounded-xl bg-[#4B6B58]/8 border border-[#4B6B58]/25 p-3 text-xs text-[#2E4839] space-y-1.5">
                <div className="font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Корректировка под ваш рост ({measurements.heightCm} см) и припуски
                </div>
                <ul className="list-disc pl-4 space-y-1">
                  {selectedFit.heightAdjustments.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                  <li>
                    Рекомендуемый припуск для «{FABRIC_LABELS[selectedPattern.fabricGroup]}»:{' '}
                    <strong>{selectedFit.recommendedAllowanceMm} мм</strong>.
                  </li>
                  <li>
                    Ориентировочный расход ткани: <strong>~{selectedPattern.recommendedMeters} м</strong>.
                  </li>
                </ul>
              </div>
            </div>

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
                      selectedFit.gradingSummary,
                      ...selectedFit.heightAdjustments,
                      `Источник: ${selectedPattern.sourceUrl}`,
                    ].join('\n');
                    const sizeLbl = `RU ${selectedFit.bustSize.ru}/${selectedFit.hipsSize.ru} · рост ${measurements.heightCm}`;
                    onAdoptPatternToProject(selectedPattern, summary, sizeLbl);
                    setSelectedPattern(null);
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
    </div>
  );
}
