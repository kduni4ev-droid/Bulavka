import { useMemo, useState } from 'react';
import { Download, Ruler, Scissors } from 'lucide-react';
import type { UserMeasurements } from '../types';

interface BasePatternBuilderProps {
  measurements: UserMeasurements;
  setMeasurements: React.Dispatch<React.SetStateAction<UserMeasurements>>;
  onSaveToProjects: (title: string, summary: string, sizeLabel: string) => void;
}

type BaseBlockType = 'straight_skirt' | 'circle_skirt' | 'bodice_block' | 'sweatshirt_block';

export function BasePatternBuilder({
  measurements,
  setMeasurements,
  onSaveToProjects,
}: BasePatternBuilderProps) {
  const [blockType, setBlockType] = useState<BaseBlockType>('straight_skirt');
  const [lengthCm, setLengthCm] = useState<number>(62);
  const [easeCm, setEaseCm] = useState<number>(2);
  const [allowanceMm, setAllowanceMm] = useState<number>(10);

  const { heightCm, bustCm, waistCm, hipsCm } = measurements;

  // Parametric construction math (in cm)
  const calc = useMemo(() => {
    const hipDepth = Number((heightCm * 0.115).toFixed(1)); // высота бёдер ~18-20 см
    const backWaistLen = Number((heightCm * 0.245).toFixed(1)); // Дтс ~40-43 см
    const armholeDepth = Number((bustCm * 0.1 + 11.5).toFixed(1)); // глубина проймы

    if (blockType === 'straight_skirt') {
      const halfHips = Number(((hipsCm + easeCm) / 2).toFixed(1));
      const halfWaist = Number(((waistCm + easeCm * 0.5) / 2).toFixed(1));
      const totalDart = Math.max(0, Number((halfHips - halfWaist).toFixed(1)));
      const sideDart = Number((totalDart * 0.5).toFixed(1));
      const backDart = Number((totalDart * 0.3).toFixed(1));
      const frontDart = Number((totalDart * 0.2).toFixed(1));
      const backWidth = Number((halfHips / 2 - 0.5).toFixed(1));
      const frontWidth = Number((halfHips / 2 + 0.5).toFixed(1));
      const fabricMeters = Number(((lengthCm + 15) / 100).toFixed(2));
      return {
        title: 'Базовая прямая юбка (с вытачками)',
        summary: [
          `Ширина сетки (1/2 ОБ + прибавка): ${halfHips} см (спинка ${backWidth} см, перед ${frontWidth} см)`,
          `Длина юбки: ${lengthCm} см · Линия бёдер: ${hipDepth} см от талии`,
          `Суммарный раствор вытачек: ${totalDart} см → боковая ${sideDart} см, задняя ${backDart} см (длина 14 см), передняя ${frontDart} см (длина 10 см)`,
          `Припуски: ${allowanceMm} мм (на подгибку низа 30–40 мм)`,
          `Ориентировочный расход ткани (шир. 140 см): ~${fabricMeters} м`,
        ],
        metrics: { halfHips, backWidth, frontWidth, hipDepth, sideDart, backDart, frontDart, fabricMeters },
      };
    }

    if (blockType === 'circle_skirt') {
      const radiusFull = Number(((waistCm + easeCm) / (2 * Math.PI)).toFixed(1));
      const radiusHalf = Number(((waistCm + easeCm) / Math.PI).toFixed(1));
      const fabricHalf = Number((((radiusHalf + lengthCm) * 2 + 15) / 100).toFixed(2));
      return {
        title: 'Юбка-полусолнце / солнце (расчёт радиуса)',
        summary: [
          `Радиус талии для полусолнца: R = ${radiusHalf} см`,
          `Радиус талии для полного солнца: R = ${radiusFull} см`,
          `Длина юбки: ${lengthCm} см · Внешний радиус (полусолнце): ${(radiusHalf + lengthCm).toFixed(1)} см`,
          `Припуски: ${allowanceMm} мм (по талии 10 мм, низ — московский шов или обтачка)`,
          `Расход ткани для полусолнца (шир. 150 см): ~${fabricHalf} м`,
        ],
        metrics: { radiusFull, radiusHalf, fabricHalf },
      };
    }

    if (blockType === 'bodice_block') {
      const halfBust = Number(((bustCm + Math.max(4, easeCm + 4)) / 2).toFixed(1));
      const backW = Number((bustCm * 0.18 + 2).toFixed(1));
      const frontW = Number((bustCm * 0.19 + 2.5).toFixed(1));
      const armholeW = Number((halfBust - backW - frontW).toFixed(1));
      const bustDart = Number(Math.max(2, (bustCm - 76) * 0.22).toFixed(1));
      const fabricMeters = Number(((backWaistLen + hipDepth + 65) / 100).toFixed(2));
      return {
        title: 'Базовая основа лифа / платья (до бёдер)',
        summary: [
          `Ширина базисной сетки (1/2 ОГ + свобода): ${halfBust} см`,
          `Ширина спинки: ${backW} см · Ширина проймы: ${armholeW} см · Ширина переда: ${frontW} см`,
          `Длина спины до талии (Дтс): ${backWaistLen} см · Глубина проймы: ${armholeDepth} см`,
          `Раствор нагрудной вытачки: ${bustDart} см`,
          `Припуски: ${allowanceMm} мм · Расход ткани на блузу/лиф: ~${fabricMeters} м`,
        ],
        metrics: { halfBust, backW, frontW, armholeW, backWaistLen, armholeDepth, bustDart },
      };
    }

    // sweatshirt_block
    const totalEase = Math.max(8, easeCm + 10);
    const halfWidth = Number(((bustCm + totalEase) / 2).toFixed(1));
    const quarterWidth = Number((halfWidth / 2).toFixed(1));
    const sleeveLen = Number((heightCm * 0.36).toFixed(1));
    const fabricMeters = Number(((lengthCm + sleeveLen + 25) / 100).toFixed(2));
    return {
      title: 'Базовый свитшот / лонгслив (спущенное плечо)',
      summary: [
        `Ширина полочки и спинки (1/2 обхвата с оверсайз-прибавкой +${totalEase} см): ${halfWidth} см (1/4 детали: ${quarterWidth} см)`,
        `Длина изделия: ${lengthCm} см · Глубина проймы: ${(armholeDepth + 3).toFixed(1)} см`,
        `Длина рукава (от горловины/плеча): ${sleeveLen} см`,
        `Припуски под 4-ниточный оверлок: 7 мм (на манжеты и пояс — кашкорсе 0.8 от длины среза)`,
        `Ориентировочный расход футера (шир. 180 см): ~${fabricMeters} м`,
      ],
      metrics: { halfWidth, quarterWidth, sleeveLen, armholeDepth: armholeDepth + 3 },
    };
  }, [blockType, heightCm, bustCm, waistCm, hipsCm, lengthCm, easeCm, allowanceMm]);

  // Generate clean blueprint SVG preview with real cm labels
  const svgMarkup = useMemo(() => {
    if (blockType === 'straight_skirt') {
      const m = calc.metrics as {
        halfHips: number;
        backWidth: number;
        frontWidth: number;
        hipDepth: number;
        sideDart: number;
        backDart: number;
        frontDart: number;
      };
      const w = 360;
      const h = 300;
      const sx = 280 / Math.max(30, m.halfHips);
      const sy = 230 / Math.max(40, lengthCm);
      const left = 40;
      const top = 35;
      const totalW = m.halfHips * sx;
      const totalH = lengthCm * sy;
      const splitX = left + m.backWidth * sx;
      const hipY = top + m.hipDepth * sy;
      const sideD = (m.sideDart / 2) * sx;

      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
        <rect width="${w}" height="${h}" fill="#FAF8F5"/>
        <!-- Grid box -->
        <rect x="${left}" y="${top}" width="${totalW}" height="${totalH}" fill="#FFFFFF" stroke="#C85A3F" stroke-width="2"/>
        <!-- Hip line -->
        <line x1="${left}" y1="${hipY}" x2="${left + totalW}" y2="${hipY}" stroke="#4B6B58" stroke-dasharray="5,4" stroke-width="1.5"/>
        <!-- Side seam & dart -->
        <line x1="${splitX}" y1="${hipY}" x2="${splitX}" y2="${top + totalH}" stroke="#1F1D1B" stroke-width="1.5"/>
        <path d="M ${splitX - sideD} ${top} Q ${splitX - sideD * 0.2} ${(top + hipY) / 2} ${splitX} ${hipY} Q ${splitX + sideD * 0.2} ${(top + hipY) / 2} ${splitX + sideD} ${top}" fill="#C85A3F22" stroke="#C85A3F" stroke-width="1.8"/>
        <!-- Back dart -->
        <polygon points="${left + m.backWidth * sx * 0.45 - 6},${top} ${left + m.backWidth * sx * 0.45},${top + 52} ${left + m.backWidth * sx * 0.45 + 6},${top}" fill="#C85A3F22" stroke="#C85A3F" stroke-width="1.5"/>
        <!-- Front dart -->
        <polygon points="${splitX + m.frontWidth * sx * 0.55 - 5},${top} ${splitX + m.frontWidth * sx * 0.55},${top + 38} ${splitX + m.frontWidth * sx * 0.55 + 5},${top}" fill="#C85A3F22" stroke="#C85A3F" stroke-width="1.5"/>
        <!-- Labels -->
        <text x="${left + 8}" y="${top + 22}" font-size="11" font-family="sans-serif" fill="#1F1D1B" font-weight="bold">Спинка (${m.backWidth} см)</text>
        <text x="${splitX + 8}" y="${top + 22}" font-size="11" font-family="sans-serif" fill="#1F1D1B" font-weight="bold">Перед (${m.frontWidth} см)</text>
        <text x="${left + 8}" y="${hipY - 5}" font-size="10" font-family="sans-serif" fill="#4B6B58">Линия бёдер (${m.hipDepth} см)</text>
        <text x="${left + totalW / 2}" y="${top + totalH + 18}" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#6E675F">Ширина 1/2: ${m.halfHips} см · Длина: ${lengthCm} см</text>
      </svg>`;
    }

    if (blockType === 'circle_skirt') {
      const m = calc.metrics as { radiusHalf: number; radiusFull: number };
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 260" width="360" height="260">
        <rect width="360" height="260" fill="#FAF8F5"/>
        <path d="M 40 210 A 140 140 0 0 1 320 210 L 235 210 A 55 55 0 0 0 125 210 Z" fill="#FFFFFF" stroke="#C85A3F" stroke-width="2.2"/>
        <line x1="180" y1="210" x2="180" y2="155" stroke="#4B6B58" stroke-dasharray="4,3" stroke-width="1.5"/>
        <line x1="180" y1="155" x2="180" y2="70" stroke="#1F1D1B" stroke-width="1.5"/>
        <text x="180" y="188" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#4B6B58" font-weight="bold">R = ${m.radiusHalf} см</text>
        <text x="186" y="116" font-size="11" font-family="sans-serif" fill="#1F1D1B" font-weight="bold">L = ${lengthCm} см</text>
        <text x="180" y="238" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#6E675F">Полусолнце: R талии = ${m.radiusHalf} см · Полное солнце: R = ${m.radiusFull} см</text>
      </svg>`;
    }

    if (blockType === 'bodice_block') {
      const m = calc.metrics as { halfBust: number; backW: number; frontW: number; backWaistLen: number; armholeDepth: number };
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 280" width="360" height="280">
        <rect width="360" height="280" fill="#FAF8F5"/>
        <rect x="45" y="30" width="270" height="210" fill="#FFFFFF" stroke="#DDD5C9" stroke-width="1.5"/>
        <!-- Back & Front bodice silhouette -->
        <path d="M 45 42 Q 72 42 82 32 L 132 42 Q 138 95 178 105 Q 218 95 224 42 L 274 32 Q 288 55 315 58 L 315 240 L 45 240 Z" fill="#C85A3F12" stroke="#C85A3F" stroke-width="2"/>
        <line x1="45" y1="105" x2="315" y2="105" stroke="#4B6B58" stroke-dasharray="5,4" stroke-width="1.4"/>
        <line x1="45" y1="185" x2="315" y2="185" stroke="#1F1D1B" stroke-dasharray="4,4" stroke-width="1.2"/>
        <line x1="178" y1="105" x2="178" y2="240" stroke="#1F1D1B" stroke-width="1.2"/>
        <text x="55" y="98" font-size="10" font-family="sans-serif" fill="#4B6B58">Грудь (пройма ${m.armholeDepth} см)</text>
        <text x="55" y="178" font-size="10" font-family="sans-serif" fill="#1F1D1B">Талия (Дтс ${m.backWaistLen} см)</text>
        <text x="180" y="262" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#6E675F">Сетка 1/2: ${m.halfBust} см (Спинка ${m.backW} · Перед ${m.frontW})</text>
      </svg>`;
    }

    const m = calc.metrics as { halfWidth: number; sleeveLen: number };
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 270" width="360" height="270">
      <rect width="360" height="270" fill="#FAF8F5"/>
      <!-- Sweatshirt body -->
      <path d="M 55 45 L 95 35 Q 115 48 135 35 L 175 45 L 175 225 L 55 225 Z" fill="#FFFFFF" stroke="#C85A3F" stroke-width="2"/>
      <!-- Sleeve -->
      <path d="M 210 55 L 315 55 L 295 215 L 230 215 Z" fill="#FFFFFF" stroke="#4B6B58" stroke-width="2"/>
      <text x="115" y="135" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#1F1D1B" font-weight="bold">Полочка / Спинка</text>
      <text x="115" y="152" text-anchor="middle" font-size="10" font-family="sans-serif" fill="#6E675F">${m.halfWidth} × ${lengthCm} см</text>
      <text x="262" y="135" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#4B6B58" font-weight="bold">Рукав</text>
      <text x="262" y="152" text-anchor="middle" font-size="10" font-family="sans-serif" fill="#6E675F">L = ${m.sleeveLen} см</text>
      <text x="180" y="252" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#6E675F">Припуск под оверлок: 7 мм · Оверсайз-посадка</text>
    </svg>`;
  }, [blockType, calc.metrics, lengthCm]);

  const handleDownloadSvg = () => {
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bulavka-${blockType}-${bustCm}-${waistCm}-${hipsCm}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Selector + Measurements */}
      <div className="bg-white border border-[#EAE4DC] rounded-2xl p-4 space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#6E675F] mb-2">
            1. Выберите базовую основу для построения по вашим меркам
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                ['straight_skirt', 'Прямая юбка'],
                ['circle_skirt', 'Юбка-солнце'],
                ['bodice_block', 'Основа лифа'],
                ['sweatshirt_block', 'Базовый свитшот'],
              ] as [BaseBlockType, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setBlockType(key)}
                className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition ${
                  blockType === key
                    ? 'bg-[#C85A3F] text-white border-[#C85A3F]'
                    : 'bg-[#FAF8F5] text-[#3F3A35] border-[#EAE4DC] hover:border-[#C85A3F]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-[#6E675F] mb-1">Рост (см)</label>
            <input
              type="number"
              value={heightCm}
              onChange={(e) =>
                setMeasurements((m) => ({ ...m, heightCm: parseInt(e.target.value, 10) || 168 }))
              }
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-1.5 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#6E675F] mb-1">ОГ — Грудь (см)</label>
            <input
              type="number"
              value={bustCm}
              onChange={(e) =>
                setMeasurements((m) => ({ ...m, bustCm: parseInt(e.target.value, 10) || 88 }))
              }
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-1.5 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#6E675F] mb-1">ОТ — Талия (см)</label>
            <input
              type="number"
              value={waistCm}
              onChange={(e) =>
                setMeasurements((m) => ({ ...m, waistCm: parseInt(e.target.value, 10) || 70 }))
              }
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-1.5 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#6E675F] mb-1">ОБ — Бёдра (см)</label>
            <input
              type="number"
              value={hipsCm}
              onChange={(e) =>
                setMeasurements((m) => ({ ...m, hipsCm: parseInt(e.target.value, 10) || 96 }))
              }
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-1.5 text-sm font-semibold"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 pt-1">
          <div>
            <label className="block text-[11px] font-medium text-[#6E675F] mb-1">Длина (см)</label>
            <input
              type="number"
              value={lengthCm}
              onChange={(e) => setLengthCm(Math.max(30, parseInt(e.target.value, 10) || 60))}
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-1.5 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#6E675F] mb-1">Свобода (см)</label>
            <input
              type="number"
              value={easeCm}
              onChange={(e) => setEaseCm(Math.max(0, parseInt(e.target.value, 10) || 0))}
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-1.5 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#6E675F] mb-1">Припуск (мм)</label>
            <select
              value={allowanceMm}
              onChange={(e) => setAllowanceMm(parseInt(e.target.value, 10))}
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-2 py-1.5 text-sm font-semibold"
            >
              <option value={7}>7 мм (оверлок)</option>
              <option value={10}>10 мм</option>
              <option value={15}>15 мм (примерка)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Generated Blueprint + Numbers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-white border border-[#EAE4DC] rounded-2xl p-4 flex flex-col items-center justify-center">
          <div
            className="w-full max-w-[360px]"
            dangerouslySetInnerHTML={{ __html: svgMarkup }}
          />
        </div>

        <div className="lg:col-span-6 bg-white border border-[#EAE4DC] rounded-2xl p-4 space-y-3 flex flex-col justify-between">
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#C85A3F] uppercase">
              <Ruler className="w-4 h-4" /> Расчёт построения
            </div>
            <h3 className="text-lg font-bold text-[#1F1D1B]">{calc.title}</h3>
            <ul className="space-y-1.5 text-xs text-[#3F3A35] list-disc pl-4">
              {calc.summary.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              onClick={handleDownloadSvg}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#C85A3F] text-white text-xs font-medium hover:bg-[#B24D34] transition"
            >
              <Download className="w-4 h-4" />
              Скачать чертёж SVG
            </button>
            <button
              onClick={() =>
                onSaveToProjects(
                  calc.title,
                  calc.summary.join('\n'),
                  `ОГ ${bustCm} / ОТ ${waistCm} / ОБ ${hipsCm} · рост ${heightCm}`
                )
              }
              className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#1F1D1B] text-white text-xs font-medium hover:bg-[#36322F] transition"
            >
              <Scissors className="w-4 h-4" />
              Взять в проекты
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
