import { useState } from 'react';
import { Sliders, Projector, Layers, ClipboardCheck, Scissors } from 'lucide-react';
import { MachinesView } from './components/MachinesView';
import { ProjectorView } from './components/ProjectorView';
import { StashView } from './components/StashView';
import { ProjectsView } from './components/ProjectsView';
import { useLocalStorage } from './hooks/useLocalStorage';
import { PROJECT_TEMPLATES } from './data/glossary';
import type { UserMachine, StashItem, SewingProject } from './types';

type MainTab = 'machines' | 'projector' | 'stash' | 'projects';

const DEFAULT_GARAGE: UserMachine[] = [
  { specId: 'janome-7524e', needleHours: 3, currentNeedle: 'Universal №80' },
  { specId: 'juki-654de', needleHours: 5, currentNeedle: 'Stretch №80' },
];

const DEFAULT_STASH: StashItem[] = [
  {
    id: 'demo-stash-1',
    name: 'Футер 3-нитка петля Графит',
    fabricId: 'futer-3',
    meters: 1.8,
    widthCm: 180,
    color: 'Тёмно-серый',
    status: 'in_stock',
    prewashed: true,
    notes: 'Покупала на худи оверсайз, кашкорсе в тон есть',
    createdAt: '2026-12-20',
  },
  {
    id: 'demo-stash-2',
    name: 'Вискоза штапель в мелкий цветок',
    fabricId: 'viscose-silk',
    meters: 1.6,
    widthCm: 140,
    color: 'Молочный с терракотовым принтом',
    status: 'in_stock',
    prewashed: false,
    notes: 'Не забыть постирать при 30°C — даёт усадку!',
    createdAt: '2026-12-22',
  },
  {
    id: 'demo-stash-3',
    name: 'Кулирка компакт-пенье Молочная',
    fabricId: 'kulirka',
    meters: 1.1,
    widthCm: 180,
    color: 'Молочный',
    status: 'in_stock',
    prewashed: true,
    notes: 'На базовую футболку',
    createdAt: '2026-12-24',
  },
];

const DEFAULT_PROJECTS: SewingProject[] = [
  {
    id: 'demo-proj-1',
    title: 'Свитшот из графитового футера',
    template: PROJECT_TEMPLATES.sweatshirt.label,
    stashItemId: 'demo-stash-1',
    sizeLabel: '44 / рост 168',
    status: 'in_progress',
    adjustments: 'Удлинить рукав на 2 см, пояс из кашкорсе шириной 6 см.',
    steps: PROJECT_TEMPLATES.sweatshirt.steps.map((s, idx) => ({
      ...s,
      id: `demo-st-${idx}`,
      done: idx < 2,
    })),
    createdAt: '2026-12-24',
  },
];

const NAV_ITEMS: { id: MainTab; label: string; shortLabel: string; icon: typeof Sliders }[] = [
  { id: 'machines', label: 'Машинки и Настройки', shortLabel: 'Машинки', icon: Sliders },
  { id: 'projector', label: 'Проектор PDF', shortLabel: 'Проектор', icon: Projector },
  { id: 'stash', label: 'Склад тканей', shortLabel: 'Склад', icon: Layers },
  { id: 'projects', label: 'Навигатор пошива', shortLabel: 'Проекты', icon: ClipboardCheck },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<MainTab>('machines');
  const [garage, setGarage] = useLocalStorage<UserMachine[]>('bulavka_garage_v1', DEFAULT_GARAGE);
  const [stash, setStash] = useLocalStorage<StashItem[]>('bulavka_stash_v1', DEFAULT_STASH);
  const [projects, setProjects] = useLocalStorage<SewingProject[]>(
    'bulavka_projects_v1',
    DEFAULT_PROJECTS
  );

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

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#FAF8F5] text-[#1F1D1B]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-[#EAE4DC] p-4 justify-between">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <div className="w-9 h-9 rounded-xl bg-[#C85A3F] text-white flex items-center justify-center shadow-xs">
              <Scissors className="w-5 h-5" />
            </div>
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

        <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3 text-xs text-[#6E675F]">
          <div className="font-semibold text-[#1F1D1B] mb-0.5">Прототип v0.1</div>
          Работает 100% оффлайн. Все данные сохраняются локально на устройстве.
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="md:hidden sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#EAE4DC] px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[#C85A3F] text-white flex items-center justify-center">
            <Scissors className="w-4 h-4" />
          </div>
          <span className="font-bold text-base tracking-tight">Булавка</span>
        </div>
        <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#FAF8F5] border border-[#EAE4DC] text-[#6E675F]">
          Оффлайн v0.1
        </span>
      </header>

      {/* Main Content */}
      <main className="flex-1 md:pl-64 pb-24 md:pb-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
          {activeTab === 'machines' && <MachinesView garage={garage} setGarage={setGarage} />}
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
        <div className="grid grid-cols-4">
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
    </div>
  );
}
