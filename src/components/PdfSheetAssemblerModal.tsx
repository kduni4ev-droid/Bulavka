import { useEffect, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  X,
  RotateCw,
  Projector,
  Sliders,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Minus,
  Trash2,
  Grid,
} from 'lucide-react';
import {
  assemblePagesToSinglePdf,
  renderPageThumbnails,
  type SheetAssemblyPlan,
  type SheetCell,
} from '../utils/pdfSheetAssembler';

interface PdfSheetAssemblerModalProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  sourcePdfBytes: Uint8Array;
  fileName: string;
  initialPlan: SheetAssemblyPlan;
  onClose: () => void;
  onAssembledToProjector: (assembledName: string, assembledBytes: Uint8Array) => void;
  onAssembledToEditor?: (assembledName: string, assembledBytes: Uint8Array) => void;
}

function rowLetter(r: number): string {
  return String.fromCharCode(65 + (r % 26));
}

export function PdfSheetAssemblerModal({
  pdfDoc,
  sourcePdfBytes,
  fileName,
  initialPlan,
  onClose,
  onAssembledToProjector,
  onAssembledToEditor,
}: PdfSheetAssemblerModalProps) {
  const [plan, setPlan] = useState<SheetAssemblyPlan>(initialPlan);
  const [thumbs, setThumbs] = useState<Map<number, string>>(new Map());
  const [loadingThumbs, setLoadingThumbs] = useState(true);
  const [assembling, setAssembling] = useState(false);

  // Selection for tap-to-swap (touch) & drag-and-drop (desktop)
  const [selectedSource, setSelectedSource] = useState<
    { from: 'grid'; index: number } | { from: 'tray'; pageNum: number } | null
  >(null);

  useEffect(() => {
    let cancelled = false;
    renderPageThumbnails(pdfDoc, 140)
      .then((map) => {
        if (!cancelled) setThumbs(map);
      })
      .finally(() => {
        if (!cancelled) setLoadingThumbs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc]);

  const resizeGrid = (nextRows: number, nextCols: number) => {
    const r = Math.max(1, Math.min(12, nextRows));
    const c = Math.max(1, Math.min(12, nextCols));
    setPlan((prev) => {
      const nextCells: (SheetCell | null)[] = new Array(r * c).fill(null);
      const overflow: number[] = [...prev.excludedPages];
      for (let row = 0; row < prev.rows; row++) {
        for (let col = 0; col < prev.cols; col++) {
          const item = prev.cells[row * prev.cols + col];
          if (!item) continue;
          if (row < r && col < c) {
            nextCells[row * c + col] = item;
          } else {
            overflow.push(item.pageNum);
          }
        }
      }
      return { ...prev, rows: r, cols: c, cells: nextCells, excludedPages: overflow };
    });
    setSelectedSource(null);
  };

  const reflowOrder = (snake: boolean) => {
    setPlan((prev) => {
      const placed = prev.cells.filter((c): c is SheetCell => c !== null);
      const nextCells: (SheetCell | null)[] = new Array(prev.rows * prev.cols).fill(null);
      let idx = 0;
      for (let r = 0; r < prev.rows; r++) {
        for (let c = 0; c < prev.cols; c++) {
          if (idx >= placed.length) break;
          const actualCol = snake && r % 2 === 1 ? prev.cols - 1 - c : c;
          nextCells[r * prev.cols + actualCol] = placed[idx++];
        }
      }
      return { ...prev, cells: nextCells };
    });
    setSelectedSource(null);
  };

  const applyMoveOrSwap = (
    src: { from: 'grid'; index: number } | { from: 'tray'; pageNum: number },
    targetGridIdx: number
  ) => {
    setPlan((prev) => {
      const nextCells = [...prev.cells];
      const nextExcluded = [...prev.excludedPages];

      if (src.from === 'grid') {
        if (src.index === targetGridIdx) return prev;
        const tmp = nextCells[targetGridIdx];
        nextCells[targetGridIdx] = nextCells[src.index];
        nextCells[src.index] = tmp;
      } else {
        const existingTarget = nextCells[targetGridIdx];
        const trayIdx = nextExcluded.indexOf(src.pageNum);
        if (trayIdx >= 0) nextExcluded.splice(trayIdx, 1);
        nextCells[targetGridIdx] = { pageNum: src.pageNum, rotation: 0 };
        if (existingTarget) {
          nextExcluded.push(existingTarget.pageNum);
        }
      }
      return { ...prev, cells: nextCells, excludedPages: nextExcluded };
    });
    setSelectedSource(null);
  };

  const handleCellClick = (gridIdx: number) => {
    if (!selectedSource) {
      if (plan.cells[gridIdx]) {
        setSelectedSource({ from: 'grid', index: gridIdx });
      }
      return;
    }
    if (selectedSource.from === 'grid' && selectedSource.index === gridIdx) {
      setSelectedSource(null);
      return;
    }
    applyMoveOrSwap(selectedSource, gridIdx);
  };

  const rotateCell = (gridIdx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setPlan((prev) => {
      const next = [...prev.cells];
      const cur = next[gridIdx];
      if (!cur) return prev;
      next[gridIdx] = { ...cur, rotation: ((cur.rotation + 90) % 360) as 0 | 90 | 180 | 270 };
      return { ...prev, cells: next };
    });
  };

  const excludeCell = (gridIdx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setPlan((prev) => {
      const next = [...prev.cells];
      const cur = next[gridIdx];
      if (!cur) return prev;
      next[gridIdx] = null;
      return {
        ...prev,
        cells: next,
        excludedPages: [...prev.excludedPages, cur.pageNum].sort((a, b) => a - b),
      };
    });
    setSelectedSource(null);
  };

  const handleAssemble = async (target: 'projector' | 'editor') => {
    setAssembling(true);
    try {
      const bytes = await assemblePagesToSinglePdf(sourcePdfBytes, plan);
      const outName = `${fileName.replace(/\.pdf$/i, '')}-assembled.pdf`;
      if (target === 'editor' && onAssembledToEditor) {
        onAssembledToEditor(outName, bytes);
      } else {
        onAssembledToProjector(outName, bytes);
      }
      onClose();
    } catch (err) {
      console.error('Assemble PDF error:', err);
    } finally {
      setAssembling(false);
    }
  };

  const placedCount = plan.cells.filter(Boolean).length;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF8F5] border border-[#EAE4DC] rounded-2xl max-w-4xl w-full max-h-[94vh] flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="bg-white border-b border-[#EAE4DC] px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Grid className="w-5 h-5 text-[#C85A3F] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-bold text-sm sm:text-base text-[#1F1D1B] truncate">
                Сборка листов выкройки ({pdfDoc.numPages} стр.)
              </h2>
              <div className="text-[11px] text-[#6E675F] truncate">{fileName}</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-[#FAF8F5] text-[#6E675F]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4">
          {/* Auto-detection status banner */}
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2 ${
              plan.autoConfidence === 'high'
                ? 'bg-[#4B6B58]/10 border-[#4B6B58]/30 text-[#2E4839]'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            {plan.autoConfidence === 'high' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#4B6B58]" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            )}
            <div>
              <div className="font-semibold">{plan.reason}</div>
              <div className="opacity-85 mt-0.5">
                Перетаскивайте листы мышкой или просто <strong>тапните лист → тапните целевую ячейку</strong>, чтобы переставить или поменять местами.
              </div>
            </div>
          </div>

          {/* Grid Controls */}
          <div className="bg-white border border-[#EAE4DC] rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-[#6E675F] font-medium">Колонки:</span>
                <button
                  onClick={() => resizeGrid(plan.rows, plan.cols - 1)}
                  className="p-1.5 rounded-lg bg-[#FAF8F5] border border-[#DDD5C9]"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono font-bold w-5 text-center">{plan.cols}</span>
                <button
                  onClick={() => resizeGrid(plan.rows, plan.cols + 1)}
                  className="p-1.5 rounded-lg bg-[#FAF8F5] border border-[#DDD5C9]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[#6E675F] font-medium">Ряды:</span>
                <button
                  onClick={() => resizeGrid(plan.rows - 1, plan.cols)}
                  className="p-1.5 rounded-lg bg-[#FAF8F5] border border-[#DDD5C9]"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono font-bold w-5 text-center">{plan.rows}</span>
                <button
                  onClick={() => resizeGrid(plan.rows + 1, plan.cols)}
                  className="p-1.5 rounded-lg bg-[#FAF8F5] border border-[#DDD5C9]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[#6E675F] font-medium">Обрезка полей:</span>
                <input
                  type="number"
                  min="0"
                  max="25"
                  value={plan.marginTrimMm}
                  onChange={(e) =>
                    setPlan((p) => ({ ...p, marginTrimMm: Math.max(0, Math.min(25, Number(e.target.value) || 0)) }))
                  }
                  className="w-14 rounded-lg border border-[#DDD5C9] bg-[#FAF8F5] px-2 py-1 font-mono font-bold text-center"
                />
                <span>мм</span>
              </div>
            </div>

            <div className="flex gap-1.5">
              <button
                onClick={() => reflowOrder(false)}
                className="px-2.5 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#DDD5C9] font-medium hover:border-[#C85A3F]"
              >
                По строкам
              </button>
              <button
                onClick={() => reflowOrder(true)}
                className="px-2.5 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#DDD5C9] font-medium hover:border-[#C85A3F]"
              >
                Змейкой
              </button>
            </div>
          </div>

          {selectedSource && (
            <div className="rounded-xl bg-[#C85A3F]/10 border border-[#C85A3F]/40 px-3 py-2 text-xs text-[#8F3A26] font-medium flex items-center justify-between">
              <span>
                Выбран{' '}
                {selectedSource.from === 'grid'
                  ? `лист стр. ${plan.cells[selectedSource.index]?.pageNum}`
                  : `скрытый лист стр. ${selectedSource.pageNum}`}
                — нажмите на любую ячейку сетки, чтобы перенести или поменять местами.
              </span>
              <button onClick={() => setSelectedSource(null)} className="underline ml-2">
                Отмена
              </button>
            </div>
          )}

          {/* Visual Interactive Sheet Grid */}
          <div className="overflow-x-auto pb-1">
            <div
              className="grid gap-1.5 mx-auto"
              style={{
                gridTemplateColumns: `repeat(${plan.cols}, minmax(96px, 1fr))`,
                maxWidth: `${Math.max(320, plan.cols * 145)}px`,
              }}
            >
              {plan.cells.map((cell, idx) => {
                const r = Math.floor(idx / plan.cols);
                const c = idx % plan.cols;
                const coord = `${rowLetter(r)}${c + 1}`;
                const isSelected = selectedSource?.from === 'grid' && selectedSource.index === idx;
                const thumb = cell ? thumbs.get(cell.pageNum) : undefined;

                return (
                  <div
                    key={idx}
                    draggable={Boolean(cell)}
                    onDragStart={() => cell && setSelectedSource({ from: 'grid', index: idx })}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (selectedSource) applyMoveOrSwap(selectedSource, idx);
                    }}
                    onClick={() => handleCellClick(idx)}
                    className={`relative rounded-xl border-2 aspect-[3/4] flex flex-col items-center justify-center overflow-hidden cursor-pointer select-none transition ${
                      isSelected
                        ? 'border-[#C85A3F] ring-2 ring-[#C85A3F]/30 bg-rose-50/40'
                        : cell
                          ? 'border-[#DDD5C9] bg-white hover:border-[#C85A3F]/70'
                          : 'border-dashed border-[#D5CEC4] bg-[#F3EFE9]/60 hover:border-[#4B6B58]'
                    }`}
                  >
                    <span className="absolute top-1 left-1 z-10 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-bold">
                      {coord}
                    </span>

                    {cell ? (
                      <>
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={`Стр. ${cell.pageNum}`}
                            style={{ transform: `rotate(${cell.rotation}deg)` }}
                            className="w-full h-full object-contain pointer-events-none transition-transform"
                          />
                        ) : (
                          <span className="text-xs text-[#7B746B]">
                            {loadingThumbs ? '…' : `Стр. ${cell.pageNum}`}
                          </span>
                        )}

                        <span className="absolute bottom-1 left-1 z-10 px-1.5 py-0.5 rounded bg-[#C85A3F] text-white text-[10px] font-semibold">
                          Стр. {cell.pageNum}
                        </span>

                        <div className="absolute top-1 right-1 z-10 flex gap-0.5">
                          <button
                            onClick={(e) => rotateCell(idx, e)}
                            className="p-1 rounded bg-white/90 border border-[#DDD5C9] text-[#1F1D1B]"
                            title="Повернуть на 90°"
                          >
                            <RotateCw className="w-3 h-3" />
                          </button>
                          <button
                            onClick={(e) => excludeCell(idx, e)}
                            className="p-1 rounded bg-white/90 border border-[#DDD5C9] text-rose-600"
                            title="Убрать лист (обложка/инструкция)"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </>
                    ) : (
                      <span className="text-[11px] text-[#9A9288] font-medium">Пусто</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Excluded / Unplaced Pages Tray */}
          {plan.excludedPages.length > 0 && (
            <div className="bg-white border border-[#EAE4DC] rounded-2xl p-3 space-y-2">
              <div className="text-xs font-bold text-[#1F1D1B]">
                Скрытые листы / Инструкции ({plan.excludedPages.length}) — нажмите, чтобы вернуть в сетку:
              </div>
              <div className="flex flex-wrap gap-2">
                {plan.excludedPages.map((pNum) => {
                  const isSel = selectedSource?.from === 'tray' && selectedSource.pageNum === pNum;
                  const thumb = thumbs.get(pNum);
                  return (
                    <button
                      key={pNum}
                      draggable
                      onDragStart={() => setSelectedSource({ from: 'tray', pageNum: pNum })}
                      onClick={() => setSelectedSource({ from: 'tray', pageNum: pNum })}
                      className={`w-16 rounded-lg border-2 overflow-hidden bg-[#FAF8F5] transition ${
                        isSel ? 'border-[#C85A3F] ring-2 ring-[#C85A3F]/30' : 'border-[#DDD5C9]'
                      }`}
                    >
                      {thumb && (
                        <img
                          src={thumb}
                          alt={`Стр. ${pNum}`}
                          className="w-full h-16 object-contain bg-white"
                        />
                      )}
                      <div className="text-[10px] font-semibold py-0.5 text-center">Стр. {pNum}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="bg-white border-t border-[#EAE4DC] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-[#6E675F]">
            В макете: <strong className="text-[#1F1D1B]">{placedCount} листов</strong> ({plan.cols}×{plan.rows})
          </span>
          <div className="flex flex-wrap gap-2">
            {onAssembledToEditor && (
              <button
                disabled={assembling || placedCount === 0}
                onClick={() => handleAssemble('editor')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 transition"
              >
                <Sliders className="w-3.5 h-3.5" />
                {assembling ? 'Склейка…' : 'Собрать → В Редактор'}
              </button>
            )}
            <button
              disabled={assembling || placedCount === 0}
              onClick={() => handleAssemble('projector')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C85A3F] text-white text-xs font-semibold hover:bg-[#B24D34] disabled:opacity-50 transition"
            >
              <Projector className="w-4 h-4" />
              {assembling ? 'Склейка 1:1…' : 'Собрать в 1 лист → В Проектор 1:1'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
