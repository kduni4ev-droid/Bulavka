import { useEffect, useRef, useState } from 'react';
import { Plus, Minus, RotateCcw, Sun, Upload, ChevronUp, ChevronDown } from 'lucide-react';
import { useLocalStorage } from '../hooks/useLocalStorage';

interface CounterState {
  mainRow: number;
  repeatRow: number;
  repeatLength: number;
  shapingCount: number;
  title: string;
}

const DEFAULT_COUNTER: CounterState = {
  mainRow: 0,
  repeatRow: 0,
  repeatLength: 8,
  shapingCount: 0,
  title: 'Текущее вязание',
};

export function RowCounterView() {
  const [counter, setCounter] = useLocalStorage<CounterState>(
    'bulavka_row_counter_v1',
    DEFAULT_COUNTER
  );
  const [wakeActive, setWakeActive] = useState(false);
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);

  // Scheme image + movable Row Highlighter
  const [chartUrl, setChartUrl] = useState<string | null>(null);
  const [rulerYPercent, setRulerYPercent] = useState<number>(85);
  const [rulerStepPercent, setRulerStepPercent] = useState<number>(4);
  const [autoMoveRuler, setAutoMoveRuler] = useState<boolean>(true);

  useEffect(() => {
    return () => {
      wakeRef.current?.release().catch(() => {});
      if (chartUrl) URL.revokeObjectURL(chartUrl);
    };
  }, [chartUrl]);

  const toggleWakeLock = async () => {
    if (wakeActive) {
      await wakeRef.current?.release().catch(() => {});
      wakeRef.current = null;
      setWakeActive(false);
      return;
    }
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock) {
        wakeRef.current = await nav.wakeLock.request('screen');
        setWakeActive(true);
      }
    } catch {
      // ignore on unsupported WebViews
    }
  };

  const stepRow = (delta: 1 | -1) => {
    setCounter((c) => {
      const nextMain = Math.max(0, c.mainRow + delta);
      const len = Math.max(1, c.repeatLength || 1);
      let nextRep = c.repeatRow + delta;
      if (nextRep > len) nextRep = 1;
      if (nextRep < 0) nextRep = 0;
      return { ...c, mainRow: nextMain, repeatRow: nextRep };
    });
    if (chartUrl && autoMoveRuler) {
      // Charts are usually knitted bottom-to-top, so +1 moves ruler UP
      setRulerYPercent((y) => Math.max(2, Math.min(96, y - delta * rulerStepPercent)));
    }
  };

  const handleUploadChart = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (chartUrl) URL.revokeObjectURL(chartUrl);
    setChartUrl(URL.createObjectURL(file));
    setRulerYPercent(85);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1F1D1B]">
            Счётчик рядов и Схема
          </h1>
          <p className="text-sm text-[#6E675F]">
            Крупные кнопки счёта, авто-раппорт и подвижная линейка поверх фото схемы узора
          </p>
        </div>

        <button
          onClick={toggleWakeLock}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition ${
            wakeActive
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-white border-[#EAE4DC] text-[#4A453F]'
          }`}
        >
          <Sun className="w-4 h-4" />
          {wakeActive ? 'Экран не гаснет ✓' : 'Не гасить экран'}
        </button>
      </div>

      {/* Main Row Counter Card */}
      <div className="bg-white border border-[#EAE4DC] rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <input
            value={counter.title}
            onChange={(e) => setCounter((c) => ({ ...c, title: e.target.value }))}
            className="font-bold text-base text-[#1F1D1B] bg-transparent border-b border-transparent focus:border-[#4B6B58] focus:outline-none"
          />
          <button
            onClick={() => setCounter((c) => ({ ...c, mainRow: 0, repeatRow: 0, shapingCount: 0 }))}
            className="inline-flex items-center gap-1 text-xs text-[#7B746B] hover:text-rose-600"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Сбросить
          </button>
        </div>

        <div className="flex items-center justify-between gap-3">
          <button
            onClick={() => stepRow(-1)}
            className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#FAF8F5] border border-[#DDD5C9] flex items-center justify-center active:scale-95 transition"
          >
            <Minus className="w-7 h-7 text-[#1F1D1B]" />
          </button>

          <div className="text-center flex-1">
            <div className="text-xs uppercase tracking-wider text-[#7B746B]">Основной ряд</div>
            <div className="text-5xl sm:text-6xl font-black text-[#1F1D1B] tabular-nums leading-none mt-1">
              {counter.mainRow}
            </div>
          </div>

          <button
            onClick={() => stepRow(1)}
            className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-[#4B6B58] text-white flex items-center justify-center shadow-sm active:scale-95 transition"
          >
            <Plus className="w-9 h-9" />
          </button>
        </div>

        {/* Secondary Counters: Repeat & Shaping */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#F0EAE2]">
          <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3 flex items-center justify-between">
            <div>
              <div className="text-[11px] text-[#6E675F]">Ряд раппорта (узора)</div>
              <div className="text-xl font-bold text-[#C85A3F] tabular-nums">
                {counter.repeatRow} / {counter.repeatLength}
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-[#6E675F]">Длина:</span>
              <input
                type="number"
                min="1"
                max="200"
                value={counter.repeatLength}
                onChange={(e) =>
                  setCounter((c) => ({ ...c, repeatLength: Math.max(1, parseInt(e.target.value, 10) || 1) }))
                }
                className="w-14 rounded-lg border border-[#DDD5C9] bg-white px-2 py-1 text-center font-mono font-bold"
              />
            </div>
          </div>

          <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3 flex items-center justify-between">
            <div>
              <div className="text-[11px] text-[#6E675F]">Убавки / Прибавки</div>
              <div className="text-xl font-bold text-[#1F1D1B] tabular-nums">{counter.shapingCount}</div>
            </div>
            <div className="flex gap-1.5">
              <button
                onClick={() => setCounter((c) => ({ ...c, shapingCount: Math.max(0, c.shapingCount - 1) }))}
                className="p-2 rounded-lg bg-white border border-[#DDD5C9]"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCounter((c) => ({ ...c, shapingCount: c.shapingCount + 1 }))}
                className="p-2 rounded-lg bg-[#1F1D1B] text-white"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Scheme Viewer with Movable Row Tracker Ruler */}
      <div className="bg-white border border-[#EAE4DC] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-sm text-[#1F1D1B]">Схема узора с линейкой ряда</div>
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C85A3F] text-white text-xs font-medium cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            {chartUrl ? 'Заменить фото схемы' : 'Загрузить фото схемы'}
            <input type="file" accept="image/*" onChange={handleUploadChart} className="hidden" />
          </label>
        </div>

        {chartUrl ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoMoveRuler}
                  onChange={(e) => setAutoMoveRuler(e.target.checked)}
                  className="accent-[#4B6B58]"
                />
                Двигать линейку вверх при «+1 ряд»
              </label>
              <div className="flex items-center gap-2">
                <span>Шаг:</span>
                <input
                  type="range"
                  min="1"
                  max="12"
                  step="0.5"
                  value={rulerStepPercent}
                  onChange={(e) => setRulerStepPercent(Number(e.target.value))}
                  className="w-20 accent-[#4B6B58]"
                />
                <button
                  onClick={() => setRulerYPercent((y) => Math.max(2, y - rulerStepPercent))}
                  className="p-1.5 rounded-lg bg-[#FAF8F5] border border-[#DDD5C9]"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setRulerYPercent((y) => Math.min(96, y + rulerStepPercent))}
                  className="p-1.5 rounded-lg bg-[#FAF8F5] border border-[#DDD5C9]"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="relative rounded-xl overflow-hidden border border-[#EAE4DC] bg-[#FAF8F5]">
              <img src={chartUrl} alt="Схема вязания" className="w-full h-auto block" />
              <div
                style={{ top: `${rulerYPercent}%` }}
                className="absolute inset-x-0 h-6 -translate-y-1/2 bg-[#C85A3F]/30 border-y-2 border-[#C85A3F] pointer-events-none transition-all duration-150"
              />
            </div>
          </>
        ) : (
          <div className="rounded-xl border border-dashed border-[#DDD5C9] p-8 text-center text-xs text-[#6E675F]">
            Загрузите скриншот или фото схемы узора (жаккард, ажур, косы) — поверх появится подсвеченная линейка, которая будет автоматически подниматься на 1 ряд при каждом нажатии «+».
          </div>
        )}
      </div>
    </div>
  );
}
