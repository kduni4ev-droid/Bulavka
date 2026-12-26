import { useCallback, useEffect, useRef, useState } from 'react';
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
import { MachinesView } from './components/MachinesView';
import { ProjectorView } from './components/ProjectorView';
import { StashView } from './components/StashView';
import { ProjectsView } from './components/ProjectsView';
import { SettingsView } from './components/SettingsView';
import { UpdateModal } from './components/UpdateModal';
import { useLocalStorage } from './hooks/useLocalStorage';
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
  UserMeasurements,
  ParsedPattern,
} from './types';

type MainTab = 'catalog' | 'machines' | 'projector' | 'stash' | 'projects' | 'settings';

const EMPTY_MEASUREMENTS: UserMeasurements = {
  heightCm: 168,
  bustCm: 88,
  waistCm: 70,
  hipsCm: 96,
};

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

  const [measurements, setMeasurements] = useLocalStorage<UserMeasurements>(
    'bulavka_measurements_v2',
    EMPTY_MEASUREMENTS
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

  // Auto-updater state
  const [appVersion, setAppVersion] = useState<string>('0.9.0');
  const [externalPdf, setExternalPdf] = useState<{
    name: string;
    bytes: Uint8Array;
    openPrint?: boolean;
  } | null>(null);
  const [updateInfo, setUpdateInfo] = useState<ReleaseInfo | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateToast, setUpdateToast] = useState<string>('');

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
          if (cloud.measurements) setMeasurements(cloud.measurements);
        }
        setSyncStatus('synced');
      } catch {
        setSyncStatus('error');
      }
    },
    [setGarage, setCustomMachines, setStash, setProjects, setMeasurements]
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
          measurements,
          updatedAt: new Date().toISOString(),
        };
        await saveUserDataToCloud(user.uid, payload);
        setSyncStatus('synced');
      } catch {
        setSyncStatus('error');
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [user, garage, customMachines, stash, projects, measurements]);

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
        measurements,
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
      measurements,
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
    if (parsed.measurements) setMeasurements(parsed.measurements);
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
      steps: tpl.steps.map((s, idx) => ({
        ...s,
        id: `st-${Date.now()}-${idx}`,
        done: idx === 0 && item.prewashed,
      })),
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setProjects((prev) => [newProj, ...prev]);
    setActiveTab('projects');
  };

  const handleAdoptPatternToProject = (
    pattern: ParsedPattern,
    adjustmentsSummary: string,
    sizeLabel: string,
    pdfMeta?: { storageId: string; fileName: string }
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
      pdfStorageId: pdfMeta?.storageId,
      pdfFileName: pdfMeta?.fileName,
      sourceUrl: pattern.sourceUrl || undefined,
      steps: tpl.steps.map((s, idx) => ({ ...s, id: `st-${Date.now()}-${idx}` })),
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setProjects((prev) => [newProj, ...prev]);
    setActiveTab('projects');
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
                  onClick={() => setActiveTab(item.id)}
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

      {/* Main Content (no top mobile header bar — full screen space!) */}
      <main className="flex-1 min-w-0 w-full overflow-x-hidden md:pl-64 pb-24 md:pb-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-7">
          {activeTab === 'catalog' && (
            <CatalogView
              measurements={measurements}
              setMeasurements={setMeasurements}
              livePatterns={livePatterns}
              setLivePatterns={setLivePatterns}
              onAdoptPatternToProject={handleAdoptPatternToProject}
              onOpenPdfInProjector={(name, bytes, openPrint) => {
                setExternalPdf({ name, bytes, openPrint });
                setActiveTab('projector');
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
          {activeTab === 'projector' && <ProjectorView externalPdf={externalPdf} />}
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
              onOpenPdfInProjector={(name, bytes, openPrint) => {
                setExternalPdf({ name, bytes, openPrint });
                setActiveTab('projector');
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
              measurements={measurements}
              setMeasurements={setMeasurements}
              appVersion={appVersion}
              updateInfo={updateInfo}
              checkingUpdate={checkingUpdate}
              updateToast={updateToast}
              onCheckUpdates={handleManualUpdateCheck}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation (6 tabs including Settings) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#EAE4DC] safe-bottom">
        <div className="grid grid-cols-6">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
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
        <UpdateModal release={updateInfo} onClose={() => setShowUpdateModal(false)} />
      )}
    </div>
  );
}
