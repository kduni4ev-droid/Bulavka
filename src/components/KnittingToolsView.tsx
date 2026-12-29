import { useState } from 'react';
import { Calculator, BookOpen, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { YARN_FIBER_SPECS, YARN_WEIGHT_SPECS } from '../data/knittingData';
import type { UserNeedle, YarnWeight } from '../types/knitting';

interface KnittingToolsViewProps {
  needles: UserNeedle[];
  setNeedles: React.Dispatch<React.SetStateAction<UserNeedle[]>>;
}

const NEEDLE_KIND_LABELS: Record<UserNeedle['kind'], string> = {
  circular: 'Круговые спицы',
  dpn: 'Чулочные спицы',
  straight: 'Прямые спицы',
  crochet_hook: 'Крючок',
};

export function KnittingToolsView({ needles, setNeedles }: KnittingToolsViewProps) {
  const [subTab, setSubTab] = useState<'calc' | 'guide' | 'my_tools'>('calc');

  // Gauge Calculator state
  const [swatchStitches, setSwatchStitches] = useState('22');
  const [swatchRows, setSwatchRows] = useState('30');
  const [targetWidthCm, setTargetWidthCm] = useState('52');
  const [targetHeightCm, setTargetHeightCm] = useState('60');

  // Even decrease/increase calculator
  const [startStitches, setStartStitches] = useState('114');
  const [endStitches, setEndStitches] = useState('84');
  const [shapingRows, setShapingRows] = useState('45');

  // Guide selection
  const [selectedWeight, setSelectedWeight] = useState<YarnWeight>('dk');
  const [selectedFiberId, setSelectedFiberId] = useState(YARN_FIBER_SPECS[0].id);

  // Add needle form
  const [kind, setKind] = useState<UserNeedle['kind']>('circular');
  const [sizeMm, setSizeMm] = useState('3.5');
  const [cableCm, setCableCm] = useState('80');
  const [material, setMaterial] = useState('Металл');
  const [notes, setNotes] = useState('');

  const stPerCm = (parseFloat(swatchStitches) || 0) / 10;
  const rowsPerCm = (parseFloat(swatchRows) || 0) / 10;
  const calcStitches = Math.round(stPerCm * (parseFloat(targetWidthCm) || 0));
  const calcRows = Math.round(rowsPerCm * (parseFloat(targetHeightCm) || 0));

  const diffSt = (parseInt(endStitches, 10) || 0) - (parseInt(startStitches, 10) || 0);
  const absDiff = Math.abs(diffSt);
  const rowsNum = Math.max(1, parseInt(shapingRows, 10) || 1);
  const everyNRows = absDiff > 0 ? Math.max(1, Math.floor(rowsNum / Math.max(1, absDiff / 2))) : 0;

  const weightSpec = YARN_WEIGHT_SPECS.find((w) => w.id === selectedWeight) || YARN_WEIGHT_SPECS[1];
  const fiberSpec = YARN_FIBER_SPECS.find((f) => f.id === selectedFiberId) || YARN_FIBER_SPECS[0];

  const handleAddNeedle = (e: React.FormEvent) => {
    e.preventDefault();
    const item: UserNeedle = {
      id: `needle-${Date.now()}`,
      kind,
      sizeMm: parseFloat(sizeMm) || 3.5,
      cableCm: kind === 'circular' ? parseInt(cableCm, 10) || 80 : undefined,
      material: material.trim() || 'Металл',
      notes: notes.trim() || undefined,
    };
    setNeedles((prev) => [item, ...prev]);
    setNotes('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1F1D1B]">
          Пряжа, Спицы и Калькулятор
        </h1>
        <p className="text-sm text-[#6E675F]">
          Точный расчёт петель по образцу, подбор спиц под пряжу и учёт своих инструментов
        </p>
      </div>

      <div className="grid grid-cols-3 sm:flex gap-1 bg-[#EFEAE2] p-1 rounded-xl w-full sm:w-fit text-xs sm:text-sm">
        <button
          onClick={() => setSubTab('calc')}
          className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg font-medium transition ${
            subTab === 'calc' ? 'bg-white text-[#1F1D1B] shadow-xs' : 'text-[#6E675F]'
          }`}
        >
          <Calculator className="w-4 h-4 shrink-0" />
          <span className="truncate">Калькулятор</span>
        </button>
        <button
          onClick={() => setSubTab('guide')}
          className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg font-medium transition ${
            subTab === 'guide' ? 'bg-white text-[#1F1D1B] shadow-xs' : 'text-[#6E675F]'
          }`}
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          <span className="truncate">Справочник</span>
        </button>
        <button
          onClick={() => setSubTab('my_tools')}
          className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg font-medium transition ${
            subTab === 'my_tools' ? 'bg-white text-[#1F1D1B] shadow-xs' : 'text-[#6E675F]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="truncate">Мои ({needles.length})</span>
        </button>
      </div>

      {subTab === 'calc' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Gauge Calculator */}
          <div className="bg-white border border-[#EAE4DC] rounded-2xl p-4 sm:p-5 space-y-4">
            <h2 className="font-bold text-base text-[#1F1D1B]">
              1. Расчёт петель и рядов по образцу (10×10 см)
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[#6E675F] mb-1">Петель в 10 см</label>
                <input
                  type="number"
                  step="0.5"
                  value={swatchStitches}
                  onChange={(e) => setSwatchStitches(e.target.value)}
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[#6E675F] mb-1">Рядов в 10 см</label>
                <input
                  type="number"
                  step="0.5"
                  value={swatchRows}
                  onChange={(e) => setSwatchRows(e.target.value)}
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[#6E675F] mb-1">Нужная ширина (см)</label>
                <input
                  type="number"
                  step="1"
                  value={targetWidthCm}
                  onChange={(e) => setTargetWidthCm(e.target.value)}
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[#6E675F] mb-1">Нужная высота (см)</label>
                <input
                  type="number"
                  step="1"
                  value={targetHeightCm}
                  onChange={(e) => setTargetHeightCm(e.target.value)}
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="rounded-xl bg-[#4B6B58]/10 border border-[#4B6B58]/30 p-3 text-center">
                <div className="text-[11px] text-[#2E4839] font-medium">Набрать петель</div>
                <div className="text-2xl font-bold text-[#1F1D1B] mt-0.5">{calcStitches}</div>
                <div className="text-[10px] text-[#6E675F]">(+2 кромочные: {calcStitches + 2})</div>
              </div>
              <div className="rounded-xl bg-[#C85A3F]/10 border border-[#C85A3F]/30 p-3 text-center">
                <div className="text-[11px] text-[#8F3A26] font-medium">Связать рядов</div>
                <div className="text-2xl font-bold text-[#1F1D1B] mt-0.5">{calcRows}</div>
                <div className="text-[10px] text-[#6E675F]">
                  {stPerCm.toFixed(2)} п/см · {rowsPerCm.toFixed(2)} р/см
                </div>
              </div>
            </div>
          </div>

          {/* Even Shaping Calculator */}
          <div className="bg-white border border-[#EAE4DC] rounded-2xl p-4 sm:p-5 space-y-4">
            <h2 className="font-bold text-base text-[#1F1D1B]">
              2. Равномерные убавки / прибавки (рукав, реглан, талия)
            </h2>
            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div>
                <label className="block text-[#6E675F] mb-1">Было петель</label>
                <input
                  type="number"
                  value={startStitches}
                  onChange={(e) => setStartStitches(e.target.value)}
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[#6E675F] mb-1">Нужно петель</label>
                <input
                  type="number"
                  value={endStitches}
                  onChange={(e) => setEndStitches(e.target.value)}
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[#6E675F] mb-1">За рядов</label>
                <input
                  type="number"
                  value={shapingRows}
                  onChange={(e) => setShapingRows(e.target.value)}
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
            </div>

            <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3.5 text-xs text-[#3F3A35] space-y-1.5">
              {absDiff === 0 ? (
                <div>Количество петель не меняется.</div>
              ) : (
                <>
                  <div className="font-bold text-sm text-[#1F1D1B]">
                    {diffSt < 0 ? `Убавить ${absDiff} петель` : `Прибавить ${absDiff} петель`} за {rowsNum} рядов
                  </div>
                  <div>
                    По краям детали (по 2 петли за раз):{' '}
                    <strong className="text-[#C85A3F]">
                      {diffSt < 0 ? 'убавлять' : 'прибавлять'} по 1 петле с каждого края в каждом {everyNRows}-м ряду
                    </strong>{' '}
                    ({Math.floor(absDiff / 2)} раз).
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'guide' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#EAE4DC] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#6E675F] mb-1">Толщина пряжи</label>
                <select
                  value={selectedWeight}
                  onChange={(e) => setSelectedWeight(e.target.value as YarnWeight)}
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2.5 text-sm font-medium"
                >
                  {YARN_WEIGHT_SPECS.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E675F] mb-1">Состав волокна</label>
                <select
                  value={selectedFiberId}
                  onChange={(e) => setSelectedFiberId(e.target.value)}
                  className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2.5 text-sm font-medium"
                >
                  {YARN_FIBER_SPECS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
              <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3">
                <div className="text-[10px] uppercase text-[#7B746B]">Метраж</div>
                <div className="font-bold text-xs sm:text-sm mt-0.5">{weightSpec.metersPer100g}</div>
              </div>
              <div className="rounded-xl bg-[#4B6B58]/10 border border-[#4B6B58]/30 p-3">
                <div className="text-[10px] uppercase text-[#2E4839]">Спицы</div>
                <div className="font-bold text-xs sm:text-sm mt-0.5">{weightSpec.needleMm}</div>
              </div>
              <div className="rounded-xl bg-[#C85A3F]/10 border border-[#C85A3F]/30 p-3">
                <div className="text-[10px] uppercase text-[#8F3A26]">Крючок</div>
                <div className="font-bold text-xs sm:text-sm mt-0.5">{weightSpec.hookMm}</div>
              </div>
              <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3">
                <div className="text-[10px] uppercase text-[#7B746B]">Плотность (10 см)</div>
                <div className="font-bold text-xs sm:text-sm mt-0.5">{weightSpec.gauge10cm}</div>
              </div>
            </div>

            <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3.5 text-xs space-y-1.5">
              <div className="font-bold text-[#1F1D1B]">Ориентировочный расход этой толщины:</div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                <div>Шапка: <strong>{weightSpec.usageMeters.hat}</strong></div>
                <div>Шарф: <strong>{weightSpec.usageMeters.scarf}</strong></div>
                <div>Носки: <strong>{weightSpec.usageMeters.socks}</strong></div>
                <div>Свитер M: <strong>{weightSpec.usageMeters.sweaterM}</strong></div>
                <div>Плед: <strong>{weightSpec.usageMeters.blanket}</strong></div>
              </div>
            </div>

            <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5 text-xs space-y-1.5 text-amber-950">
              <div className="font-bold">{fiberSpec.name}</div>
              <div><strong>Лучше всего для:</strong> {fiberSpec.bestFor}</div>
              <div><strong>Спицы и полотно:</strong> {fiberSpec.needlesTip}</div>
              <div><strong>ВТО и уход:</strong> {fiberSpec.careTip}</div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'my_tools' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddNeedle}
            className="bg-white border border-[#EAE4DC] rounded-2xl p-4 space-y-3"
          >
            <div className="text-sm font-bold text-[#1F1D1B]">Добавить свои спицы или крючок</div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as UserNeedle['kind'])}
                className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-2.5 py-2"
              >
                {Object.entries(NEEDLE_KIND_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="0.25"
                min="0.5"
                max="25"
                value={sizeMm}
                onChange={(e) => setSizeMm(e.target.value)}
                placeholder="Размер мм"
                className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-2.5 py-2"
              />
              {kind === 'circular' && (
                <input
                  type="number"
                  value={cableCm}
                  onChange={(e) => setCableCm(e.target.value)}
                  placeholder="Леска (см)"
                  className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-2.5 py-2"
                />
              )}
              <input
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                placeholder="Материал (металл, бамбук)"
                className="rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-2.5 py-2"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#4B6B58] text-white font-semibold px-3 py-2"
              >
                <Plus className="w-4 h-4" /> Добавить
              </button>
            </div>
          </form>

          {needles.length === 0 ? (
            <div className="bg-white border border-dashed border-[#DDD5C9] rounded-2xl p-8 text-center text-sm text-[#6E675F]">
              Ваш органайзер спиц и крючков пока пуст. Добавьте свои размеры, чтобы не покупать дубли в магазине.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {needles.map((n) => (
                <div
                  key={n.id}
                  className="bg-white border border-[#EAE4DC] rounded-2xl p-3.5 flex items-center justify-between"
                >
                  <div>
                    <div className="font-bold text-sm text-[#1F1D1B]">
                      {NEEDLE_KIND_LABELS[n.kind]} · <span className="text-[#4B6B58]">{n.sizeMm} мм</span>
                    </div>
                    <div className="text-xs text-[#6E675F]">
                      {n.material}
                      {n.cableCm ? ` · леска ${n.cableCm} см` : ''}
                    </div>
                  </div>
                  <button
                    onClick={() => setNeedles((prev) => prev.filter((x) => x.id !== n.id))}
                    className="p-1.5 rounded-lg text-[#9A9288] hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
