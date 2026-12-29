import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Sliders,
  Projector,
  Layers,
  ClipboardCheck,
  Compass,
  Settings,
  Scissors,
  Sparkles,
  Hash,
  Calculator,
} from 'lucide-react';
import { CatalogView } from './components/CatalogView';
import { useLocalStorage } from './hooks/useLocalStorage';
import { DEFAULT_KNITTING_STEPS } from './data/knittingData';
import type { PatternDocument } from './types/patternDocument';
import type {
  AppMode,
  KnittingPattern,
  KnittingProject,
  UserNeedle,
  YarnStashItem,
} from './types/knitting';

const MachinesView = lazy(() =>
  import('./components/MachinesView').then((m) => ({ default: m.MachinesView }))
);
const ProjectorView = lazy(() =>
  import('./components/ProjectorView').then((m) => ({ default: m.ProjectorView }))
);
const VectorEditorView = lazy(() =>
  import('./components/VectorEditorView').then((m) => ({ default: m.VectorEditorView }))
);
const StashView = lazy(() =>
  import('./components/StashView').then((m) => ({ default: m.StashView }))
);
const ProjectsView = lazy(() =>
  import('./components/ProjectsView').then((m) => ({ default: m.ProjectsView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const UpdateModal = lazy(() =>
  import('./components/UpdateModal').then((m) => ({ default: m.UpdateModal }))
);
const KnittingCatalogView = lazy(() =>
  import('./components/KnittingCatalogView').then((m) => ({ default: m.KnittingCatalogView }))
);
const KnittingToolsView = lazy(() =>
  import('./components/KnittingToolsView').then((m) => ({ default: m.KnittingToolsView }))
);
const RowCounterView = lazy(() =>
  import('./components/RowCounterView').then((m) => ({ default: m.RowCounterView }))
);
const YarnStashView = lazy(() =>
  import('./components/YarnStashView').then((m) => ({ default: m.YarnStashView }))
);
const KnittingProjectsView = lazy(() =>
  import('./components/KnittingProjectsView').then((m) => ({ default: m.KnittingProjectsView }))
);

function TabFallback() {
  return (
    <div className="flex items-center justify-center py-20 text-sm text-[#7B746B]">
      <div className="w-5 h-5 rounded-full border-2 border-[#C85A3F] border-t-transparent animate-spin mr-2.5" />
      Загрузка раздела…
    </div>
  );
}
import { PROJECT_TEMPLATES } from './data/glossary';
import {
  checkForUpdates,
  getCurrentAppVersion,
  type ReleaseInfo,
} from './services/updater';
import {
  loadUserDataFromCloud,
  saveUserDataToCloud,
  subscribeAuth,
  type CloudUserData,
} from './services/firebase';
import type {
  UserMachine,
  MachineSpec,
  StashItem,
  SewingProject,
  MeasurementProfile,
  ParsedPattern,
} from './types';

type MainTab = 'catalog' | 'machines' | 'projector' | 'stash' | 'projects' | 'settings';

declare global {
  interface Window {
    __bulavkaHandleBack?: () => boolean;
  }
}

const SEWING_NAV_ITEMS: { id: MainTab; label: string; shortLabel: string; icon: typeof Sliders }[] = [
  { id: 'catalog', label: 'Каталог выкроек', shortLabel: 'Выкройки', icon: Compass },
  { id: 'machines', label: 'Машинки и Ткани', shortLabel: 'Машинки', icon: Sliders },
  { id: 'projector', label: 'Проектор и Редактор', shortLabel: 'Проектор', icon: Projector },
  { id: 'stash', label: 'Склад тканей', shortLabel: 'Склад', icon: Layers },
  { id: 'projects', label: 'Навигатор пошива', shortLabel: 'Проекты', icon: ClipboardCheck },
  { id: 'settings', label: 'Настройки и Вход', shortLabel: 'Настройки', icon: Settings },
];

const KNITTING_NAV_ITEMS: { id: MainTab; label: string; shortLabel: string; icon: typeof Sliders }[] = [
  { id: 'catalog', label: 'Схемы вязания', shortLabel: 'Схемы', icon: Sparkles },
  { id: 'machines', label: 'Пряжа и Спицы', shortLabel: 'Пряжа', icon: Calculator },
  { id: 'projector', label: 'Счётчик рядов', shortLabel: 'Счётчик', icon: Hash },
  { id: 'stash', label: 'Склад пряжи', shortLabel: 'Запас', icon: Layers },
  { id: 'projects', label: 'Проекты вязания', shortLabel: 'Проекты', icon: ClipboardCheck },
  { id: 'settings', label: 'Настройки и Вход', shortLabel: 'Настройки', icon: Settings },
];

export default function App() {
  const [appMode, setAppMode] = useLocalStorage<AppMode>('bulavka_app_mode_v1', 'sewing');
  const [activeTab, setActiveTab] = useState<MainTab>('catalog');
  const navItems = appMode === 'knitting' ? KNITTING_NAV_ITEMS : SEWING_NAV_ITEMS;
  const tabHistoryRef = useRef<MainTab[]>([]);
  const childBackHandlerRef = useRef<(() => boolean) | null>(null);

  const navigateTab = useCallback((nextTab: MainTab) => {
    setActiveTab((prev) => {
      if (prev !== nextTab) {
        tabHistoryRef.current = [...tabHistoryRef.current.slice(-15), prev];
      }
      return nextTab;
    });
  }, []);

  // Multi-person measurement profiles (empty by default — NO hardcoded presets!)
  const [profiles, setProfiles] = useLocalStorage<MeasurementProfile[]>(
    'bulavka_measurement_profiles_v1',
    []
  );
  const [activeProfileId, setActiveProfileId] = useLocalStorage<string | null>(
    'bulavka_active_profile_v1',
    null
  );
  const [livePatterns, setLivePatterns] = useLocalStorage<ParsedPattern[]>(
    'bulavka_live_patterns_v2',
    []
  );
  const [garage, setGarage] = useLocalStorage<UserMachine[]>('bulavka_garage_v2', []);
  const [customMachines, setCustomMachines] = useLocalStorage<MachineSpec[]>(
    'bulavka_custom_machines_v2',
    []
  );
  const [stash, setStash] = useLocalStorage<StashItem[]>('bulavka_stash_v2', []);
  const [projects, setProjects] = useLocalStorage<SewingProject[]>('bulavka_projects_v2', []);

  // Knitting state (empty by default — NO hardcoded examples!)
  const [needles, setNeedles] = useLocalStorage<UserNeedle[]>('bulavka_needles_v1', []);
  const [yarnStash, setYarnStash] = useLocalStorage<YarnStashItem[]>('bulavka_yarn_stash_v1', []);
  const [knittingProjects, setKnittingProjects] = useLocalStorage<KnittingProject[]>(
    'bulavka_knitting_projects_v1',
    []
  );

  // Firebase Auth + Cloud Sync state
  const [user, setUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const skipNextCloudSaveRef = useRef(false);

  // Auto-updater & PDF/Vector state
  const [appVersion, setAppVersion] = useState<string>('1.3.1');
  const [projectorMode, setProjectorMode] = useState<'projector' | 'editor'>('projector');
  const [editorDocument, setEditorDocument] = useState<PatternDocument | null>(null);
  const [externalPdf, setExternalPdf] = useState<{
    name: string;
    bytes: Uint8Array;
    openPrint?: boolean;
    fitScaleX?: number;
    fitScaleY?: number;
  } | null>(null);
  const [updateInfo, setUpdateInfo] = useState<ReleaseInfo | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateToast, setUpdateToast] = useState<string>('');

  // Android hardware back button / gesture handler
  useEffect(() => {
    window.__bulavkaHandleBack = () => {
      if (showUpdateModal) {
        setShowUpdateModal(false);
        return true;
      }
      if (childBackHandlerRef.current && childBackHandlerRef.current()) {
        return true;
      }
      if (tabHistoryRef.current.length > 0) {
        const prev = tabHistoryRef.current.pop()!;
        setActiveTab(prev);
        return true;
      }
      if (activeTab !== 'catalog') {
        setActiveTab('catalog');
        return true;
      }
      return false;
    };
    return () => {
      delete window.__bulavkaHandleBack;
    };
  }, [showUpdateModal, activeTab]);

  const pullFromCloud = useCallback(
    async (uid: string) => {
      setSyncStatus('syncing');
      try {
        const cloud = await loadUserDataFromCloud(uid);
        if (cloud) {
          skipNextCloudSaveRef.current = true;
          if (Array.isArray(cloud.garage)) setGarage(cloud.garage);
          if (Array.isArray(cloud.customMachines)) setCustomMachines(cloud.customMachines);
          if (Array.isArray(cloud.stash)) setStash(cloud.stash);
          if (Array.isArray(cloud.projects)) setProjects(cloud.projects);
          if (Array.isArray(cloud.measurementProfiles)) setProfiles(cloud.measurementProfiles);
          if (cloud.activeProfileId !== undefined) setActiveProfileId(cloud.activeProfileId);
        }
        setSyncStatus('synced');
      } catch {
        setSyncStatus('error');
      }
    },
    [setGarage, setCustomMachines, setStash, setProjects, setProfiles, setActiveProfileId]
  );

  useEffect(() => {
    const unsub = subscribeAuth((u) => {
      setUser(u);
      if (u) {
        pullFromCloud(u.uid);
      } else {
        setSyncStatus('idle');
      }
    });
    return unsub;
  }, [pullFromCloud]);

  useEffect(() => {
    if (!user) return;
    if (skipNextCloudSaveRef.current) {
      skipNextCloudSaveRef.current = false;
      return;
    }
    const timer = setTimeout(async () => {
      setSyncStatus('syncing');
      try {
        const payload: CloudUserData = {
          garage,
          customMachines,
          stash,
          projects,
          measurementProfiles: profiles,
          activeProfileId,
          updatedAt: new Date().toISOString(),
        };
        await saveUserDataToCloud(user.uid, payload);
        setSyncStatus('synced');
      } catch {
        setSyncStatus('error');
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [user, garage, customMachines, stash, projects, profiles, activeProfileId]);

  useEffect(() => {
    getCurrentAppVersion().then(setAppVersion);
    checkForUpdates()
      .then((info) => {
        setUpdateInfo(info);
        if (info.hasUpdate) setShowUpdateModal(true);
      })
      .catch(() => {});
  }, []);

  const handleManualUpdateCheck = async () => {
    setCheckingUpdate(true);
    setUpdateToast('');
    try {
      const info = await checkForUpdates();
      setUpdateInfo(info);
      if (info.hasUpdate) {
        setShowUpdateModal(true);
      } else {
        setUpdateToast(`Установлена последняя версия (v${info.currentVersion})`);
        setTimeout(() => setUpdateToast(''), 3500);
      }
    } catch {
      setUpdateToast('Нет сети — проверка обновлений недоступна');
      setTimeout(() => setUpdateToast(''), 3500);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleForceSync = async () => {
    if (!user) return;
    setSyncStatus('syncing');
    try {
      await saveUserDataToCloud(user.uid, {
        garage,
        customMachines,
        stash,
        projects,
        measurementProfiles: profiles,
        activeProfileId,
        updatedAt: new Date().toISOString(),
      });
      setSyncStatus('synced');
    } catch {
      setSyncStatus('error');
    }
  };

  const handleExportBackup = () => {
    const data: CloudUserData = {
      garage,
      customMachines,
      stash,
      projects,
      measurementProfiles: profiles,
      activeProfileId,
      updatedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bulavka-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (jsonText: string) => {
    const parsed = JSON.parse(jsonText) as Partial<CloudUserData>;
    if (Array.isArray(parsed.garage)) setGarage(parsed.garage);
    if (Array.isArray(parsed.customMachines)) setCustomMachines(parsed.customMachines);
    if (Array.isArray(parsed.stash)) setStash(parsed.stash);
    if (Array.isArray(parsed.projects)) setProjects(parsed.projects);
    if (Array.isArray(parsed.measurementProfiles)) setProfiles(parsed.measurementProfiles);
    if (parsed.activeProfileId !== undefined) setActiveProfileId(parsed.activeProfileId);
  };

  const handleStartProjectFromStash = (item: StashItem) => {
    const isKnit = item.fabricId === 'kulirka' || item.fabricId === 'futer-3';
    const tpl = isKnit ? PROJECT_TEMPLATES.sweatshirt : PROJECT_TEMPLATES.dress;
    const newProj: SewingProject = {
      id: `proj-${Date.now()}`,
      title: `Проект из: ${item.name}`,
      template: tpl.label,
      stashItemId: item.id,
      sizeLabel: 'Свои мерки',
      status: 'in_progress',
      adjustments: '',
      fitScaleX: 100,
      fitScaleY: 100,
      steps: tpl.steps.map((s, idx) => ({
        ...s,
        id: `st-${Date.now()}-${idx}`,
        done: idx === 0 && item.prewashed,
      })),
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setProjects((prev) => [newProj, ...prev]);
    navigateTab('projects');
  };

  const handleStartKnittingFromPattern = (p: KnittingPattern) => {
    const newProj: KnittingProject = {
      id: `kproj-${Date.now()}`,
      title: p.title,
      craft: p.craft,
      sourceUrl: p.sourceUrl,
      needleMm: p.yarnWeight === 'bulky' ? 7 : p.yarnWeight === 'worsted' ? 5 : p.yarnWeight === 'dk' ? 4 : 2.75,
      currentRow: 0,
      repeatRow: 0,
      repeatLength: 8,
      status: 'in_progress',
      notes: `Источник: ${p.sourceName}`,
      steps: DEFAULT_KNITTING_STEPS.map((st, idx) => ({
        id: `ks-${Date.now()}-${idx}`,
        title: st,
        done: false,
      })),
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setKnittingProjects((prev) => [newProj, ...prev]);
    navigateTab('projects');
  };

  const handleStartKnittingFromYarn = (item: YarnStashItem) => {
    const newProj: KnittingProject = {
      id: `kproj-${Date.now()}`,
      title: `Проект из: ${item.name}`,
      craft: 'knitting',
      yarnStashId: item.id,
      needleMm: item.weight === 'bulky' ? 7 : item.weight === 'worsted' ? 5 : item.weight === 'dk' ? 4 : 2.75,
      currentRow: 0,
      repeatRow: 0,
      repeatLength: 8,
      status: 'in_progress',
      notes: `${item.composition}, цвет: ${item.color}`,
      steps: DEFAULT_KNITTING_STEPS.map((st, idx) => ({
        id: `ks-${Date.now()}-${idx}`,
        title: st,
        done: false,
      })),
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setKnittingProjects((prev) => [newProj, ...prev]);
    navigateTab('projects');
  };

  const handleAdoptPatternToProject = (
    pattern: ParsedPattern,
    adjustmentsSummary: string,
    sizeLabel: string,
    pdfMeta?: {
      storageId: string;
      fileName: string;
      fitScaleX?: number;
      fitScaleY?: number;
      profileId?: string;
    }
  ) => {
    const tpl =
      pattern.category === 'knitwear'
        ? PROJECT_TEMPLATES.sweatshirt
        : pattern.category === 'skirt' || pattern.category === 'pants'
          ? PROJECT_TEMPLATES.skirt
          : PROJECT_TEMPLATES.dress;

    const newProj: SewingProject = {
      id: `proj-${Date.now()}`,
      title: pattern.title,
      template: `${tpl.label} (${pattern.sourceName})`,
      sizeLabel,
      status: 'in_progress',
      adjustments: adjustmentsSummary,
      pdfStorageId: pdfMeta?.storageId || undefined,
      pdfFileName: pdfMeta?.fileName || undefined,
      fitScaleX: pdfMeta?.fitScaleX || 100,
      fitScaleY: pdfMeta?.fitScaleY || 100,
      profileId: pdfMeta?.profileId,
      sourceUrl: pattern.sourceUrl || undefined,
      steps: tpl.steps.map((s, idx) => ({ ...s, id: `st-${Date.now()}-${idx}` })),
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setProjects((prev) => [newProj, ...prev]);
    navigateTab('projects');
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden flex flex-col md:flex-row bg-[#FAF8F5] text-[#1F1D1B]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-[#EAE4DC] p-4 justify-between">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <img
              src="./icon-192.png"
              alt="Булавка"
              className="w-10 h-10 rounded-xl shadow-xs object-cover"
            />
            <div>
              <div className="font-bold text-lg leading-none tracking-tight">Булавка</div>
              <div className="text-[11px] text-[#7B746B] mt-0.5">Швейный ассистент</div>
            </div>
          </div>

          {/* Desktop Mode Switcher: Шитьё / Вязание */}
          <div className="grid grid-cols-2 gap-1 bg-[#EFEAE2] p-1 rounded-xl">
            <button
              onClick={() => setAppMode('sewing')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                appMode === 'sewing'
                  ? 'bg-[#C85A3F] text-white shadow-xs'
                  : 'text-[#6E675F] hover:text-[#1F1D1B]'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              Шитьё
            </button>
            <button
              onClick={() => setAppMode('knitting')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                appMode === 'knitting'
                  ? 'bg-[#4B6B58] text-white shadow-xs'
                  : 'text-[#6E675F] hover:text-[#1F1D1B]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Вязание
            </button>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => navigateTab(item.id)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                    active
                      ? appMode === 'knitting'
                        ? 'bg-[#4B6B58]/10 text-[#4B6B58]'
                        : 'bg-[#C85A3F]/10 text-[#C85A3F]'
                      : 'text-[#554F48] hover:bg-[#FAF8F5] hover:text-[#1F1D1B]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </span>
                  {item.id === 'settings' && updateInfo?.hasUpdate && (
                    <span className="w-2 h-2 rounded-full bg-[#C85A3F]" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3 text-xs text-[#6E675F]">
          <div className="font-semibold text-[#1F1D1B]">Булавка v{appVersion}</div>
          <div className="mt-0.5 truncate">{user ? `Облако: ${user.email}` : 'Локальный режим'}</div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 w-full overflow-x-hidden md:pl-64 pb-24 md:pb-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-[calc(env(safe-area-inset-top,0px)+2.75rem)] pb-4 sm:py-7 md:pt-7">
          {/* Mobile Mode Switcher: Шитьё / Вязание (safely below Android status bar) */}
          <div className="md:hidden mb-4 grid grid-cols-2 gap-1 bg-[#EFEAE2] p-1 rounded-xl shadow-2xs">
            <button
              onClick={() => setAppMode('sewing')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition ${
                appMode === 'sewing'
                  ? 'bg-[#C85A3F] text-white shadow-xs'
                  : 'text-[#6E675F]'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              Шитьё
            </button>
            <button
              onClick={() => setAppMode('knitting')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition ${
                appMode === 'knitting'
                  ? 'bg-[#4B6B58] text-white shadow-xs'
                  : 'text-[#6E675F]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Вязание
            </button>
          </div>

          <Suspense fallback={<TabFallback />}>
          {activeTab === 'catalog' && appMode === 'sewing' && (
            <CatalogView
              profiles={profiles}
              activeProfileId={activeProfileId}
              setActiveProfileId={setActiveProfileId}
              onGoToSettings={() => navigateTab('settings')}
              livePatterns={livePatterns}
              setLivePatterns={setLivePatterns}
              onAdoptPatternToProject={handleAdoptPatternToProject}
              onOpenPdfInProjector={(name, bytes, openPrint, fitScaleX, fitScaleY) => {
                setExternalPdf({ name, bytes, openPrint, fitScaleX, fitScaleY });
                setProjectorMode('projector');
                navigateTab('projector');
              }}
              onOpenDocumentInEditor={(doc) => {
                setEditorDocument(doc);
                setProjectorMode('editor');
                navigateTab('projector');
              }}
              registerBackHandler={(fn) => {
                childBackHandlerRef.current = fn;
              }}
            />
          )}
          {activeTab === 'catalog' && appMode === 'knitting' && (
            <KnittingCatalogView
              onStartKnittingProject={handleStartKnittingFromPattern}
              registerBackHandler={(fn) => {
                childBackHandlerRef.current = fn;
              }}
            />
          )}
          {activeTab === 'machines' && appMode === 'sewing' && (
            <MachinesView
              garage={garage}
              setGarage={setGarage}
              customMachines={customMachines}
              setCustomMachines={setCustomMachines}
            />
          )}
          {activeTab === 'machines' && appMode === 'knitting' && (
            <KnittingToolsView needles={needles} setNeedles={setNeedles} />
          )}
          {activeTab === 'projector' && appMode === 'sewing' && (
            <div className="space-y-4">
              <div className="flex gap-1.5 bg-[#EFEAE2] p-1 rounded-xl w-full sm:w-fit">
                <button
                  onClick={() => setProjectorMode('projector')}
                  className={`flex-1 sm:flex-none px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition ${
                    projectorMode === 'projector'
                      ? 'bg-white text-[#1F1D1B] shadow-xs'
                      : 'text-[#6E675F]'
                  }`}
                >
                  Проектор 1:1 / Печать A4
                </button>
                <button
                  onClick={() => setProjectorMode('editor')}
                  className={`flex-1 sm:flex-none px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition ${
                    projectorMode === 'editor'
                      ? 'bg-white text-[#1F1D1B] shadow-xs'
                      : 'text-[#6E675F]'
                  }`}
                >
                  Редактор PDF / DXF / SVG / Фото
                </button>
              </div>

              {projectorMode === 'projector' ? (
                <ProjectorView
                  externalPdf={externalPdf}
                  onOpenAssembledInEditor={(name, bytes) => {
                    setExternalPdf({ name, bytes, openPrint: false, fitScaleX: 100, fitScaleY: 100 });
                    setEditorDocument(null);
                    setProjectorMode('editor');
                  }}
                />
              ) : (
                <VectorEditorView
                  initialPdfBytes={externalPdf?.bytes}
                  initialPdfName={externalPdf?.name}
                  initialDocument={editorDocument}
                  onExportToProjector={(name, bytes, openPrint) => {
                    setExternalPdf({ name, bytes, openPrint, fitScaleX: 100, fitScaleY: 100 });
                    setProjectorMode('projector');
                  }}
                />
              )}
            </div>
          )}
          {activeTab === 'projector' && appMode === 'knitting' && <RowCounterView />}
          {activeTab === 'stash' && appMode === 'sewing' && (
            <StashView
              stash={stash}
              setStash={setStash}
              onStartProjectFromStash={handleStartProjectFromStash}
            />
          )}
          {activeTab === 'stash' && appMode === 'knitting' && (
            <YarnStashView
              yarnStash={yarnStash}
              setYarnStash={setYarnStash}
              onStartProjectFromYarn={handleStartKnittingFromYarn}
            />
          )}
          {activeTab === 'projects' && appMode === 'sewing' && (
            <ProjectsView
              projects={projects}
              setProjects={setProjects}
              stash={stash}
              setStash={setStash}
              garage={garage}
              onLogNeedleHours={(hrs) => {
                setGarage((prev) =>
                  prev.map((g, idx) =>
                    idx === 0 ? { ...g, needleHours: Math.min(20, Number((g.needleHours + hrs).toFixed(1))) } : g
                  )
                );
              }}
              onOpenPdfInProjector={(name, bytes, openPrint, fitScaleX, fitScaleY) => {
                setExternalPdf({ name, bytes, openPrint, fitScaleX, fitScaleY });
                navigateTab('projector');
              }}
            />
          )}
          {activeTab === 'projects' && appMode === 'knitting' && (
            <KnittingProjectsView
              projects={knittingProjects}
              setProjects={setKnittingProjects}
              yarnStash={yarnStash}
              setYarnStash={setYarnStash}
            />
          )}
          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              syncStatus={syncStatus}
              onForceSync={handleForceSync}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              profiles={profiles}
              setProfiles={setProfiles}
              activeProfileId={activeProfileId}
              setActiveProfileId={setActiveProfileId}
              appVersion={appVersion}
              updateInfo={updateInfo}
              checkingUpdate={checkingUpdate}
              updateToast={updateToast}
              onCheckUpdates={handleManualUpdateCheck}
            />
          )}
          </Suspense>
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#EAE4DC] safe-bottom">
        <div className="grid grid-cols-6">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => navigateTab(item.id)}
                className={`relative flex flex-col items-center justify-center py-2.5 gap-0.5 text-[10px] font-medium transition ${
                  active
                    ? appMode === 'knitting'
                      ? 'text-[#4B6B58]'
                      : 'text-[#C85A3F]'
                    : 'text-[#7B746B]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-full px-0.5">{item.shortLabel}</span>
                {item.id === 'settings' && updateInfo?.hasUpdate && (
                  <span className="absolute top-1.5 right-2.5 w-2 h-2 rounded-full bg-[#C85A3F]" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Update Modal */}
      {showUpdateModal && (
        <Suspense fallback={null}>
          <UpdateModal release={updateInfo} onClose={() => setShowUpdateModal(false)} />
        </Suspense>
      )}
    </div>
  );
}
