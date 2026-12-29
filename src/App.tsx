import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Sliders,
  Projector,
  Layers,
  ClipboardCheck,
  Compass,
  Settings,
} from 'lucide-react';
import { CatalogView } from './components/CatalogView';
import { useLocalStorage } from './hooks/useLocalStorage';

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

const NAV_ITEMS: { id: MainTab; label: string; shortLabel: string; icon: typeof Sliders }[] = [
  { id: 'catalog', label: 'Каталог выкроек', shortLabel: 'Выкройки', icon: Compass },
  { id: 'machines', label: 'Машинки и Ткани', shortLabel: 'Машинки', icon: Sliders },
  { id: 'projector', label: 'Проектор PDF', shortLabel: 'Проектор', icon: Projector },
  { id: 'stash', label: 'Склад тканей', shortLabel: 'Склад', icon: Layers },
  { id: 'projects', label: 'Навигатор пошива', shortLabel: 'Проекты', icon: ClipboardCheck },
  { id: 'settings', label: 'Настройки и Вход', shortLabel: 'Настройки', icon: Settings },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<MainTab>('catalog');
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

  // Firebase Auth + Cloud Sync state
  const [user, setUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const skipNextCloudSaveRef = useRef(false);

  // Auto-updater & PDF state
  const [appVersion, setAppVersion] = useState<string>('1.2.2');
  const [projectorMode, setProjectorMode] = useState<'projector' | 'editor'>('projector');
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

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => navigateTab(item.id)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                    active
                      ? 'bg-[#C85A3F]/10 text-[#C85A3F]'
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
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-7">
          <Suspense fallback={<TabFallback />}>
          {activeTab === 'catalog' && (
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
                navigateTab('projector');
              }}
              registerBackHandler={(fn) => {
                childBackHandlerRef.current = fn;
              }}
            />
          )}
          {activeTab === 'machines' && (
            <MachinesView
              garage={garage}
              setGarage={setGarage}
              customMachines={customMachines}
              setCustomMachines={setCustomMachines}
            />
          )}
          {activeTab === 'projector' && (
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
                  Редактор PDF / SVG
                </button>
              </div>

              {projectorMode === 'projector' ? (
                <ProjectorView externalPdf={externalPdf} />
              ) : (
                <VectorEditorView
                  initialPdfBytes={externalPdf?.bytes}
                  initialPdfName={externalPdf?.name}
                  onExportToProjector={(name, bytes, openPrint) => {
                    setExternalPdf({ name, bytes, openPrint, fitScaleX: 100, fitScaleY: 100 });
                    setProjectorMode('projector');
                  }}
                />
              )}
            </div>
          )}
          {activeTab === 'stash' && (
            <StashView
              stash={stash}
              setStash={setStash}
              onStartProjectFromStash={handleStartProjectFromStash}
            />
          )}
          {activeTab === 'projects' && (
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
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => navigateTab(item.id)}
                className={`relative flex flex-col items-center justify-center py-2.5 gap-0.5 text-[10px] font-medium transition ${
                  active ? 'text-[#C85A3F]' : 'text-[#7B746B]'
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
