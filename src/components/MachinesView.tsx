import { useState } from 'react';
import {
  Wrench,
  Plus,
  Trash2,
  Sliders,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Sparkles,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  ListOrdered,
  Search,
} from 'lucide-react';
import { MACHINE_CATALOG } from '../data/machines';
import { FABRIC_CATALOG } from '../data/fabrics';
import { TROUBLESHOOT_CASES } from '../data/troubleshoot';
import type { UserMachine, MachineCategory, MachineSpec } from '../types';

interface MachinesViewProps {
  garage: UserMachine[];
  setGarage: React.Dispatch<React.SetStateAction<UserMachine[]>>;
  customMachines: MachineSpec[];
  setCustomMachines: React.Dispatch<React.SetStateAction<MachineSpec[]>>;
}

type SubTab = 'calculator' | 'garage' | 'troubleshoot';

function clampTension(val: number): string {
  const clamped = Math.max(1, Math.min(9, val));
  return Number.isInteger(clamped) ? String(clamped) : clamped.toFixed(1);
}

export function MachinesView({
  garage,
  setGarage,
  customMachines,
  setCustomMachines,
}: MachinesViewProps) {
  const allMachines = [...customMachines, ...MACHINE_CATALOG];
  const [subTab, setSubTab] = useState<SubTab>('calculator');
  const [selectedMachineId, setSelectedMachineId] = useState<string>(
    garage[0]?.specId || allMachines[0].id
  );
  const [selectedFabricId, setSelectedFabricId] = useState<string>(FABRIC_CATALOG[0].id);
  const [machineQuery, setMachineQuery] = useState('');
  const [fabricQuery, setFabricQuery] = useState('');
  const [showAddMachine, setShowAddMachine] = useState(false);

  const filteredMachines = allMachines.filter((m) =>
    `${m.brand} ${m.model} ${m.categoryLabel}`.toLowerCase().includes(machineQuery.trim().toLowerCase())
  );
  const filteredFabrics = FABRIC_CATALOG.filter((f) =>
    `${f.name} ${f.groupLabel}`.toLowerCase().includes(fabricQuery.trim().toLowerCase())
  );

  // Custom machine form
  const [customBrand, setCustomBrand] = useState('');
  const [customModel, setCustomModel] = useState('');
  const [customCategory, setCustomCategory] = useState<MachineCategory>('sewing');

  // Troubleshooter state
  const [tsCategory, setTsCategory] = useState<'sewing' | 'overlock'>('sewing');
  const [openCaseId, setOpenCaseId] = useState<string | null>(TROUBLESHOOT_CASES[0].id);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});

  const selectedMachine =
    allMachines.find((m) => m.id === selectedMachineId) || allMachines[0];
  const selectedFabric =
    FABRIC_CATALOG.find((f) => f.id === selectedFabricId) || FABRIC_CATALOG[0];
  const offset = selectedMachine.defaultTensionOffset || 0;

  const handleCreateCustomMachine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customBrand.trim() || !customModel.trim()) return;
    const catLabel =
      customCategory === 'overlock'
        ? 'Оверлок'
        : customCategory === 'coverstitch'
          ? 'Распошивальная машина'
          : 'Швейная машина';
    const newSpec: MachineSpec = {
      id: `custom-${Date.now()}`,
      brand: customBrand.trim(),
      model: customModel.trim(),
      category: customCategory,
      categoryLabel: catLabel,
      tensionNote: 'Стандартная заводская шкала натяжения (4).',
      defaultTensionOffset: 0,
      tips: 'Ваша пользовательская модель. При необходимости корректируйте натяжение на ±0.5 на тестовом лоскуте.',
    };
    setCustomMachines((prev) => [newSpec, ...prev]);
    setGarage((prev) => [
      ...prev,
      { specId: newSpec.id, needleHours: 0, currentNeedle: 'Universal №80' },
    ]);
    setSelectedMachineId(newSpec.id);
    setCustomBrand('');
    setCustomModel('');
    setShowAddMachine(false);
  };

  const addMachineToGarage = (specId: string) => {
    if (garage.some((g) => g.specId === specId)) return;
    setGarage((prev) => [
      ...prev,
      { specId, needleHours: 0, currentNeedle: 'Universal №80' },
    ]);
    setSelectedMachineId(specId);
    setShowAddMachine(false);
  };

  const removeMachine = (specId: string) => {
    setGarage((prev) => prev.filter((g) => g.specId !== specId));
  };

  const incrementHours = (specId: string, delta: number) => {
    setGarage((prev) =>
      prev.map((g) =>
        g.specId === specId
          ? { ...g, needleHours: Math.max(0, Math.min(20, g.needleHours + delta)) }
          : g
      )
    );
  };

  const resetNeedle = (specId: string) => {
    setGarage((prev) =>
      prev.map((g) => (g.specId === specId ? { ...g, needleHours: 0 } : g))
    );
  };

  const toggleStep = (caseId: string, idx: number) => {
    const key = `${caseId}-${idx}`;
    setCheckedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const filteredCases = TROUBLESHOOT_CASES.filter((c) => c.machineCategory === tsCategory);

  const categoryBadge = (cat: MachineCategory) => {
    if (cat === 'overlock') return 'bg-amber-50 text-amber-800 border-amber-200';
    if (cat === 'coverstitch') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    return 'bg-rose-50 text-[#C85A3F] border-rose-200';
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1F1D1B]">
            Машинки и Настройки
          </h1>
          <p className="text-sm text-[#6E675F]">
            Подбор игл и натяжения под вашу модель + диагностика строчки оффлайн
          </p>
        </div>
      </div>

      {/* Sub-navigation pills */}
      <div className="grid grid-cols-3 sm:flex gap-1 bg-[#EFEAE2] p-1 rounded-xl w-full sm:w-fit">
        <button
          onClick={() => setSubTab('calculator')}
          className={`flex items-center justify-center gap-1 px-2 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition min-w-0 ${
            subTab === 'calculator'
              ? 'bg-white text-[#1F1D1B] shadow-xs'
              : 'text-[#6E675F] hover:text-[#1F1D1B]'
          }`}
        >
          <Sliders className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="truncate">Настройки</span>
        </button>
        <button
          onClick={() => setSubTab('troubleshoot')}
          className={`flex items-center justify-center gap-1 px-2 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition min-w-0 ${
            subTab === 'troubleshoot'
              ? 'bg-white text-[#1F1D1B] shadow-xs'
              : 'text-[#6E675F] hover:text-[#1F1D1B]'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="truncate">Диагностика</span>
        </button>
        <button
          onClick={() => setSubTab('garage')}
          className={`flex items-center justify-center gap-1 px-2 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition min-w-0 ${
            subTab === 'garage'
              ? 'bg-white text-[#1F1D1B] shadow-xs'
              : 'text-[#6E675F] hover:text-[#1F1D1B]'
          }`}
        >
          <Wrench className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="truncate">Мои ({garage.length})</span>
        </button>
      </div>

      {/* SUBTAB 1: CALCULATOR */}
      {subTab === 'calculator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Selectors */}
          <div className="lg:col-span-5 space-y-4 min-w-0">
            <div className="bg-white border border-[#EAE4DC] rounded-2xl p-4 space-y-4 overflow-hidden">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#6E675F] mb-2">
                  1. Выберите вашу машину
                </label>
                {garage.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {garage.map((g) => {
                      const spec = allMachines.find((m) => m.id === g.specId);
                      if (!spec) return null;
                      const active = selectedMachineId === spec.id;
                      return (
                        <button
                          key={spec.id}
                          onClick={() => setSelectedMachineId(spec.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                            active
                              ? 'bg-[#C85A3F] text-white border-[#C85A3F]'
                              : 'bg-[#FAF8F5] text-[#1F1D1B] border-[#EAE4DC] hover:border-[#C85A3F]/50'
                          }`}
                        >
                          {spec.brand} {spec.model.split(' ')[0]}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="relative mb-2">
                  <Search className="w-3.5 h-3.5 text-[#8B8379] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={machineQuery}
                    onChange={(e) => setMachineQuery(e.target.value)}
                    placeholder="Найти модель (Janome, Juki, Brother, Elna…)"
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] text-xs focus:outline-none focus:border-[#C85A3F]"
                  />
                </div>
                <select
                  value={selectedMachineId}
                  onChange={(e) => setSelectedMachineId(e.target.value)}
                  className="w-full max-w-full min-w-0 rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#C85A3F]/30 focus:border-[#C85A3F]"
                >
                  {customMachines.filter((m) => filteredMachines.includes(m)).length > 0 && (
                    <optgroup label="Мои добавленные модели">
                      {customMachines
                        .filter((m) => filteredMachines.includes(m))
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.brand} {m.model}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  <optgroup label="Швейные машины">
                    {filteredMachines
                      .filter((m) => m.category === 'sewing' && !customMachines.includes(m))
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.brand} {m.model}
                        </option>
                      ))}
                  </optgroup>
                  <optgroup label="Оверлоки">
                    {filteredMachines
                      .filter((m) => m.category === 'overlock' && !customMachines.includes(m))
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.brand} {m.model}
                        </option>
                      ))}
                  </optgroup>
                  <optgroup label="Распошивальные">
                    {filteredMachines
                      .filter((m) => m.category === 'coverstitch' && !customMachines.includes(m))
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.brand} {m.model}
                        </option>
                      ))}
                  </optgroup>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#6E675F] mb-2">
                  2. Выберите ткань ({FABRIC_CATALOG.length} видов)
                </label>
                <div className="relative mb-2">
                  <Search className="w-3.5 h-3.5 text-[#8B8379] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={fabricQuery}
                    onChange={(e) => setFabricQuery(e.target.value)}
                    placeholder="Поиск ткани: футер, шёлк, муслин, бифлекс…"
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] text-xs focus:outline-none focus:border-[#C85A3F]"
                  />
                </div>
                <div className="grid grid-cols-1 gap-1.5 max-h-72 overflow-y-auto pr-1">
                  {filteredFabrics.map((f) => {
                    const active = selectedFabricId === f.id;
                    return (
                      <button
                        key={f.id}
                        onClick={() => setSelectedFabricId(f.id)}
                        className={`text-left px-3 py-2.5 rounded-xl border transition flex items-center justify-between gap-2 min-w-0 ${
                          active
                            ? 'bg-[#C85A3F]/8 border-[#C85A3F] text-[#1F1D1B]'
                            : 'bg-[#FAF8F5] border-transparent hover:border-[#DDD5C9] text-[#3F3A35]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{f.name}</div>
                          <div className="text-xs text-[#7B746B] truncate">
                            {f.groupLabel} · {f.weight}
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] px-2 py-0.5 rounded-full bg-white border border-[#EAE4DC] text-[#6E675F]">
                          {f.stretch}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Result Card */}
          <div className="lg:col-span-7 space-y-4 min-w-0">
            <div className="bg-white border border-[#EAE4DC] rounded-2xl p-4 sm:p-5 shadow-xs space-y-5 overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#F0EAE2] pb-4">
                <div>
                  <span
                    className={`inline-block text-xs font-medium px-2.5 py-0.5 rounded-full border mb-1.5 ${categoryBadge(
                      selectedMachine.category
                    )}`}
                  >
                    {selectedMachine.categoryLabel}
                  </span>
                  <h2 className="text-xl font-bold text-[#1F1D1B]">
                    {selectedMachine.brand} {selectedMachine.model}
                  </h2>
                  <p className="text-sm text-[#6E675F]">
                    Настройки для: <span className="font-semibold text-[#1F1D1B]">{selectedFabric.name}</span>
                  </p>
                </div>
              </div>

              {/* Needle & Thread */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3.5">
                  <div className="text-xs font-semibold uppercase text-[#7B746B] mb-1">
                    Игла
                  </div>
                  <div className="text-base font-bold text-[#C85A3F]">
                    {selectedMachine.category === 'coverstitch'
                      ? selectedFabric.coverstitchSettings.needles
                      : `${selectedFabric.needleType} ${selectedFabric.needleSize}`}
                  </div>
                </div>
                <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3.5">
                  <div className="text-xs font-semibold uppercase text-[#7B746B] mb-1">
                    Нитки
                  </div>
                  <div className="text-sm font-semibold text-[#1F1D1B]">
                    {selectedFabric.threadType}
                  </div>
                </div>
              </div>

              {/* Machine-specific dials */}
              {selectedMachine.category === 'sewing' && (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E675F]">
                    Параметры швейной машины
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-xl bg-[#1F1D1B] text-white p-3 text-center">
                      <div className="text-[11px] text-white/70">Натяжение</div>
                      <div className="text-2xl font-bold mt-0.5">
                        {clampTension(selectedFabric.sewingSettings.tension + offset)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3 text-center">
                      <div className="text-[11px] text-[#6E675F]">Длина стежка</div>
                      <div className="text-sm font-bold mt-1.5 text-[#1F1D1B]">
                        {selectedFabric.sewingSettings.lengthMm}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3 text-center col-span-2">
                      <div className="text-[11px] text-[#6E675F]">Давление лапки</div>
                      <div className="text-sm font-bold mt-1.5 text-[#1F1D1B]">
                        {selectedFabric.sewingSettings.presserPressure}
                      </div>
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3.5 space-y-1.5 text-sm">
                    <div>
                      <span className="font-semibold text-[#1F1D1B]">Строчка: </span>
                      <span className="text-[#4A453F]">{selectedFabric.sewingSettings.stitch}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-[#1F1D1B]">Лапка: </span>
                      <span className="text-[#4A453F]">{selectedFabric.sewingSettings.foot}</span>
                    </div>
                  </div>
                </div>
              )}

              {selectedMachine.category === 'overlock' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E675F]">
                      Диски натяжения оверлока
                    </h3>
                    <span className="text-xs font-medium text-[#4B6B58]">
                      {selectedFabric.overlockSettings.seamType}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-center">
                      <div className="text-[11px] text-rose-800 font-medium">Левая игла</div>
                      <div className="text-2xl font-bold text-rose-950 mt-0.5">
                        {clampTension(selectedFabric.overlockSettings.leftNeedle + offset)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-center">
                      <div className="text-[11px] text-amber-800 font-medium">Правая игла</div>
                      <div className="text-2xl font-bold text-amber-950 mt-0.5">
                        {clampTension(selectedFabric.overlockSettings.rightNeedle + offset)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-center">
                      <div className="text-[11px] text-emerald-800 font-medium">Верх. петлитель</div>
                      <div className="text-2xl font-bold text-emerald-950 mt-0.5">
                        {clampTension(selectedFabric.overlockSettings.upperLooper + offset)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 text-center">
                      <div className="text-[11px] text-sky-800 font-medium">Нижн. петлитель</div>
                      <div className="text-2xl font-bold text-sky-950 mt-0.5">
                        {clampTension(selectedFabric.overlockSettings.lowerLooper + offset)}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-sm">
                    <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3">
                      <div className="text-xs text-[#6E675F]">Дифференциал</div>
                      <div className="font-semibold mt-0.5">{selectedFabric.overlockSettings.differential}</div>
                    </div>
                    <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3">
                      <div className="text-xs text-[#6E675F]">Длина стежка</div>
                      <div className="font-semibold mt-0.5">{selectedFabric.overlockSettings.stitchLength}</div>
                    </div>
                    <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3">
                      <div className="text-xs text-[#6E675F]">Ширина ножа</div>
                      <div className="font-semibold mt-0.5">{selectedFabric.overlockSettings.knifeWidth}</div>
                    </div>
                  </div>

                  {selectedMachine.threadingOrder && (
                    <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-[#6E675F] mb-2">
                        <ListOrdered className="w-4 h-4 text-[#C85A3F]" />
                        Порядок заправки {selectedMachine.brand} {selectedMachine.model}
                      </div>
                      <ul className="space-y-1 text-sm text-[#3F3A35]">
                        {selectedMachine.threadingOrder.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {selectedMachine.category === 'coverstitch' && (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E675F]">
                    Параметры распошивальной машины
                  </h3>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-center">
                      <div className="text-[11px] text-rose-800">Левая игла</div>
                      <div className="text-2xl font-bold text-rose-950">
                        {selectedFabric.coverstitchSettings.leftNeedle}
                      </div>
                    </div>
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-center">
                      <div className="text-[11px] text-amber-800">Правая игла</div>
                      <div className="text-2xl font-bold text-amber-950">
                        {selectedFabric.coverstitchSettings.rightNeedle}
                      </div>
                    </div>
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-center">
                      <div className="text-[11px] text-emerald-800">Петлитель</div>
                      <div className="text-2xl font-bold text-emerald-950">
                        {selectedFabric.coverstitchSettings.looper}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-sm">
                    <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3">
                      <div className="text-xs text-[#6E675F]">Дифференциал</div>
                      <div className="font-semibold">{selectedFabric.coverstitchSettings.differential}</div>
                    </div>
                    <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3">
                      <div className="text-xs text-[#6E675F]">Длина стежка</div>
                      <div className="font-semibold">{selectedFabric.coverstitchSettings.stitchLength}</div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tips */}
              <div className="space-y-2.5 pt-2 border-t border-[#F0EAE2]">
                <div className="rounded-xl bg-[#4B6B58]/8 border border-[#4B6B58]/20 p-3.5 text-sm">
                  <div className="font-semibold text-[#2E4839] mb-0.5 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" /> Совет по ткани и ВТО
                  </div>
                  <p className="text-[#3A4D42]">{selectedFabric.vtoTip}</p>
                  <p className="text-[#3A4D42] mt-1">{selectedFabric.proTip}</p>
                </div>

                <div className="rounded-xl bg-amber-50/70 border border-amber-200/70 p-3.5 text-sm">
                  <div className="font-semibold text-amber-950 mb-0.5">
                    Нюанс {selectedMachine.brand} {selectedMachine.model}
                  </div>
                  <p className="text-amber-900/90">{selectedMachine.tips}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: TROUBLESHOOTER */}
      {subTab === 'troubleshoot' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setTsCategory('sewing');
                setOpenCaseId('sew-birdnest');
              }}
              className={`px-4 py-2 rounded-xl text-sm font-medium border transition ${
                tsCategory === 'sewing'
                  ? 'bg-[#1F1D1B] text-white border-[#1F1D1B]'
                  : 'bg-white text-[#4A453F] border-[#EAE4DC] hover:border-[#C85A3F]'
              }`}
            >
              Швейная машина
            </button>
            <button
              onClick={() => {
                setTsCategory('overlock');
                setOpenCaseId('ovl-wave');
              }}
              className={`px-4 py-2 rounded-xl text-sm font-medium border transition ${
                tsCategory === 'overlock'
                  ? 'bg-[#1F1D1B] text-white border-[#1F1D1B]'
                  : 'bg-white text-[#4A453F] border-[#EAE4DC] hover:border-[#C85A3F]'
              }`}
            >
              Оверлок
            </button>
          </div>

          <div className="space-y-3">
            {filteredCases.map((item) => {
              const isOpen = openCaseId === item.id;
              return (
                <div
                  key={item.id}
                  className="bg-white border border-[#EAE4DC] rounded-2xl overflow-hidden transition"
                >
                  <button
                    onClick={() => setOpenCaseId(isOpen ? null : item.id)}
                    className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-[#FAF8F5]/60"
                  >
                    <div>
                      <div className="font-semibold text-[#1F1D1B]">{item.symptom}</div>
                      <div className="text-xs text-[#6E675F] mt-0.5">{item.shortDesc}</div>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-5 h-5 text-[#6E675F] shrink-0" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-[#6E675F] shrink-0" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="px-4 pb-4 pt-1 border-t border-[#F0EAE2] space-y-3">
                      <div className="rounded-xl bg-rose-50/70 border border-rose-200/70 p-3 text-sm text-rose-950">
                        <span className="font-semibold">Частая причина: </span>
                        {item.likelyCause}
                      </div>
                      <div className="space-y-2">
                        <div className="text-xs font-semibold uppercase tracking-wider text-[#6E675F]">
                          Проверьте по шагам:
                        </div>
                        {item.steps.map((step, idx) => {
                          const checked = !!checkedSteps[`${item.id}-${idx}`];
                          return (
                            <label
                              key={idx}
                              className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                                checked
                                  ? 'bg-[#4B6B58]/8 border-[#4B6B58]/30 text-[#5C6B62] line-through'
                                  : 'bg-[#FAF8F5] border-[#EAE4DC] text-[#1F1D1B]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleStep(item.id, idx)}
                                className="mt-0.5 accent-[#4B6B58] w-4 h-4 shrink-0"
                              />
                              <span className="text-sm">{step}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUBTAB 3: GARAGE */}
      {subTab === 'garage' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-sm text-[#6E675F]">
              Добавьте свою технику, чтобы быстро открывать её в калькуляторе и следить за заменой игл (рекомендуется каждые 8 часов шитья).
            </p>
            <button
              onClick={() => setShowAddMachine((v) => !v)}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C85A3F] text-white text-sm font-medium hover:bg-[#B24D34] transition"
            >
              <Plus className="w-4 h-4" />
              Добавить
            </button>
          </div>

          {showAddMachine && (
            <div className="bg-white border border-[#C85A3F]/30 rounded-2xl p-4 space-y-4">
              <form onSubmit={handleCreateCustomMachine} className="space-y-2.5 pb-3 border-b border-[#F0EAE2]">
                <div className="text-sm font-semibold text-[#1F1D1B]">
                  Добавить свою модель вручную:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    required
                    value={customBrand}
                    onChange={(e) => setCustomBrand(e.target.value)}
                    placeholder="Бренд (напр. Elna)"
                    className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
                  />
                  <input
                    required
                    value={customModel}
                    onChange={(e) => setCustomModel(e.target.value)}
                    placeholder="Модель (напр. 664 Pro)"
                    className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
                  />
                  <select
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value as MachineCategory)}
                    className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
                  >
                    <option value="sewing">Швейная машина</option>
                    <option value="overlock">Оверлок</option>
                    <option value="coverstitch">Распошивальная</option>
                  </select>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#1F1D1B] text-white text-sm font-medium py-2 hover:bg-[#36322F] transition"
                  >
                    Сохранить
                  </button>
                </div>
              </form>

              <div className="text-sm font-semibold text-[#1F1D1B]">
                Или выберите из справочника:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {MACHINE_CATALOG.map((m) => {
                  const alreadyIn = garage.some((g) => g.specId === m.id);
                  return (
                    <button
                      key={m.id}
                      disabled={alreadyIn}
                      onClick={() => addMachineToGarage(m.id)}
                      className={`text-left p-3 rounded-xl border transition ${
                        alreadyIn
                          ? 'bg-[#FAF8F5] border-[#EAE4DC] opacity-55 cursor-not-allowed'
                          : 'bg-[#FAF8F5] border-[#EAE4DC] hover:border-[#C85A3F] hover:bg-white'
                      }`}
                    >
                      <div className="text-xs text-[#6E675F]">{m.categoryLabel}</div>
                      <div className="font-semibold text-sm text-[#1F1D1B]">
                        {m.brand} {m.model}
                      </div>
                      {alreadyIn && (
                        <div className="text-[11px] text-[#4B6B58] mt-1 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> В гараже
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {garage.length === 0 ? (
            <div className="bg-white border border-dashed border-[#DDD5C9] rounded-2xl p-8 text-center">
              <p className="text-[#6E675F] text-sm">В списке «Мои» пока пусто. Добавьте свою швейную машинку, оверлок или распошивалку.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {garage.map((item) => {
                const spec = allMachines.find((m) => m.id === item.specId);
                if (!spec) return null;
                const progress = Math.min(100, (item.needleHours / 8) * 100);
                const needsChange = item.needleHours >= 8;
                return (
                  <div
                    key={item.specId}
                    className="bg-white border border-[#EAE4DC] rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span
                          className={`inline-block text-[11px] font-medium px-2 py-0.5 rounded-full border mb-1 ${categoryBadge(
                            spec.category
                          )}`}
                        >
                          {spec.categoryLabel}
                        </span>
                        <h3 className="font-bold text-base text-[#1F1D1B]">
                          {spec.brand} {spec.model}
                        </h3>
                      </div>
                      <button
                        onClick={() => removeMachine(item.specId)}
                        className="p-1.5 rounded-lg text-[#9A9288] hover:text-rose-600 hover:bg-rose-50 transition"
                        title="Удалить из гаража"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1 font-medium text-[#4A453F]">
                          <Clock className="w-3.5 h-3.5" /> Ресурс иглы
                        </span>
                        <span
                          className={`font-semibold ${
                            needsChange ? 'text-rose-600' : 'text-[#4B6B58]'
                          }`}
                        >
                          {item.needleHours} / 8 ч {needsChange && '· Пора менять!'}
                        </span>
                      </div>
                      <div className="h-2 bg-[#EAE4DC] rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all rounded-full ${
                            needsChange ? 'bg-rose-500' : 'bg-[#4B6B58]'
                          }`}
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {(
                          [
                            ['Футболка +1.5ч', 1.5],
                            ['Худи +2.5ч', 2.5],
                            ['Брюки +3ч', 3],
                            ['Пальто +6ч', 6],
                          ] as [string, number][]
                        ).map(([lbl, hrs]) => (
                          <button
                            key={lbl}
                            onClick={() => incrementHours(item.specId, hrs)}
                            className="px-2 py-1 rounded-lg bg-white border border-[#DDD5C9] text-[11px] font-medium hover:border-[#C85A3F] transition"
                          >
                            {lbl}
                          </button>
                        ))}
                        <button
                          onClick={() => resetNeedle(item.specId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#4B6B58]/10 border border-[#4B6B58]/30 text-[11px] font-semibold text-[#2E4839] hover:bg-[#4B6B58]/20 transition"
                        >
                          <RotateCcw className="w-3 h-3" /> Новая игла
                        </button>
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        setSelectedMachineId(spec.id);
                        setSubTab('calculator');
                      }}
                      className="w-full py-2 rounded-xl bg-[#1F1D1B] text-white text-xs font-medium hover:bg-[#36322F] transition"
                    >
                      Открыть настройки для этой модели
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
