import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Sliders,
  Projector,
  Layers,
  ClipboardCheck,
  RefreshCw,
  Compass,
  UserCircle2,
  Cloud,
} from 'lucide-react';
import { CatalogView } from './components/CatalogView';
import { MachinesView } from './components/MachinesView';
import { ProjectorView } from './components/ProjectorView';
import { StashView } from './components/StashView';
import { ProjectsView } from './components/ProjectsView';
import { UpdateModal } from './components/UpdateModal';
import { AuthModal } from './components/AuthModal';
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

type MainTab = 'catalog' | 'machines' | 'projector' | 'stash' | 'projects';

// Clean empty defaults — no hardcoded demo data
const EMPTY_MEASUREMENTS: UserMeasurements = {
  heightCm: 168,
  bustCm: 88,
  waistCm: 70,
  hipsCm: 96,
};

const NAV_ITEMS: { id: MainTab; label: string; shortLabel: string; icon: typeof Sliders }[] = [
  { id: 'catalog', label: 'Каталог выкроек', shortLabel: 'Выкройки', icon: Compass },
  { id: 'machines', label: 'Машинки и Настройки', shortLabel: 'Машинки', icon: Sliders },
  { id: 'projector', label: 'Проектор PDF', shortLabel: 'Проектор', icon: Projector },
  { id: 'stash', label: 'Склад тканей', shortLabel: 'Склад', icon: Layers },
  { id: 'projects', label: 'Навигатор пошива', shortLabel: 'Проекты', icon: ClipboardCheck },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<MainTab>('catalog');

  // Use v2 keys so old demo data is wiped cleanly on upgrade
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
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const skipNextCloudSaveRef = useRef(false);

  // Auto-updater state
  const [appVersion, setAppVersion] = useState<string>('0.5.1');
  const [updateInfo, setUpdateInfo] = useState<ReleaseInfo | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateToast, setUpdateToast] = useState<string>('');

  // Load cloud state when user logs in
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

  // Debounced auto-save to Firestore when signed in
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
    sizeLabel: string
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
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                    active
                      ? 'bg-[#C85A3F]/10 text-[#C85A3F]'
                      : 'text-[#554F48] hover:bg-[#FAF8F5] hover:text-[#1F1D1B]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2.5">
          {/* Account button */}
          <button
            onClick={() => setShowAuthModal(true)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] hover:border-[#4B6B58] text-xs font-medium transition"
          >
            <span className="flex items-center gap-2 truncate">
              {user ? (
                <Cloud className="w-4 h-4 text-[#4B6B58] shrink-0" />
              ) : (
                <UserCircle2 className="w-4 h-4 text-[#6E675F] shrink-0" />
              )}
              <span className="truncate">{user ? user.email : 'Войти / Бэкап'}</span>
            </span>
          </button>

          {/* Version & Updater */}
          <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3 text-xs text-[#6E675F] space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#1F1D1B]">Версия v{appVersion}</span>
              {updateInfo?.hasUpdate && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#C85A3F] text-white text-[10px] font-semibold">
                  v{updateInfo.latestVersion}
                </span>
              )}
            </div>
            <button
              onClick={handleManualUpdateCheck}
              disabled={checkingUpdate}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-white border border-[#DDD5C9] text-[#1F1D1B] font-medium hover:border-[#C85A3F] disabled:opacity-60 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
              {checkingUpdate ? 'Проверяю…' : 'Проверить обновления'}
            </button>
            {updateToast && <div className="text-[11px] text-[#4B6B58] font-medium">{updateToast}</div>}
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="md:hidden sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#EAE4DC] px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <img
            src="./icon-192.png"
            alt="Булавка"
            className="w-8 h-8 rounded-lg shadow-2xs object-cover"
          />
          <span className="font-bold text-base tracking-tight">Булавка</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowAuthModal(true)}
            className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full border transition ${
              user
                ? 'bg-[#4B6B58]/10 border-[#4B6B58]/30 text-[#2E4839]'
                : 'bg-[#FAF8F5] border-[#EAE4DC] text-[#4A453F]'
            }`}
          >
            {user ? <Cloud className="w-3.5 h-3.5" /> : <UserCircle2 className="w-3.5 h-3.5" />}
            {user ? 'Облако' : 'Войти'}
          </button>
          <button
            onClick={handleManualUpdateCheck}
            disabled={checkingUpdate}
            className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full border transition ${
              updateInfo?.hasUpdate
                ? 'bg-[#C85A3F] text-white border-[#C85A3F]'
                : 'bg-[#FAF8F5] border-[#EAE4DC] text-[#6E675F]'
            }`}
          >
            <RefreshCw className={`w-3 h-3 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {updateInfo?.hasUpdate ? `v${updateInfo.latestVersion}` : `v${appVersion}`}
          </button>
        </div>
      </header>

      {updateToast && (
        <div className="md:hidden fixed top-16 inset-x-4 z-40 rounded-xl bg-[#1F1D1B] text-white text-xs text-center py-2 px-3 shadow-lg">
          {updateToast}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 w-full overflow-x-hidden md:pl-64 pb-24 md:pb-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
          {activeTab === 'catalog' && (
            <CatalogView
              measurements={measurements}
              setMeasurements={setMeasurements}
              livePatterns={livePatterns}
              setLivePatterns={setLivePatterns}
              onAdoptPatternToProject={handleAdoptPatternToProject}
              onOpenProjector={() => setActiveTab('projector')}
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
          {activeTab === 'projector' && <ProjectorView />}
          {activeTab === 'stash' && (
            <StashView
              stash={stash}
              setStash={setStash}
              onStartProjectFromStash={handleStartProjectFromStash}
            />
          )}
          {activeTab === 'projects' && (
            <ProjectsView projects={projects} setProjects={setProjects} stash={stash} />
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#EAE4DC] safe-bottom">
        <div className="grid grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center py-2.5 gap-1 text-[11px] font-medium transition ${
                  active ? 'text-[#C85A3F]' : 'text-[#7B746B]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      {showUpdateModal && (
        <UpdateModal release={updateInfo} onClose={() => setShowUpdateModal(false)} />
      )}
      {showAuthModal && (
        <AuthModal
          user={user}
          syncStatus={syncStatus}
          onClose={() => setShowAuthModal(false)}
          onForceSync={handleForceSync}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
        />
      )}
    </div>
  );
}
