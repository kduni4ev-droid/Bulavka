import { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { Capacitor } from '@capacitor/core';
import {
  Upload,
  Maximize2,
  Minimize2,
  RotateCw,
  FlipHorizontal,
  Contrast,
  Grid,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  FileText,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { computeA4TilingPlan, generateA4TiledPdf, type TilingPlan } from '../services/pdfTiler';
import { AppUpdater } from '../services/updater';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

const MAX_CANVAS_PX = 3200;

interface ProjectorViewProps {
  externalPdf?: {
    name: string;
    bytes: Uint8Array;
    openPrint?: boolean;
    fitScaleX?: number;
    fitScaleY?: number;
  } | null;
}

export function ProjectorView({ externalPdf }: ProjectorViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [showCalibration, setShowCalibration] = useState<boolean>(false);
  const [pageNum, setPageNum] = useState<number>(1);
  const [numPages, setNumPages] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  // A4 Print Tiling & Independent X/Y fit state
  const [showPrintPanel, setShowPrintPanel] = useState<boolean>(false);
  const [printMarginMm, setPrintMarginMm] = useState<number>(10);
  const [fitScaleX, setFitScaleX] = useState<number>(100);
  const [fitScaleY, setFitScaleY] = useState<number>(100);
  const [skipBlankPages, setSkipBlankPages] = useState<boolean>(true);
  const [tilingPlan, setTilingPlan] = useState<TilingPlan | null>(null);
  const [generatingPrintPdf, setGeneratingPrintPdf] = useState<boolean>(false);
  const [printProgress, setPrintProgress] = useState<string>('');
  const [printResultMsg, setPrintResultMsg] = useState<string>('');

  // Transform state (base CSS scale is applied via GPU transform, NOT PDF re-render!)
  const [scalePercent, setScalePercent] = useState<number>(100);
  const [rotation, setRotation] = useState<number>(0);
  const [mirrored, setMirrored] = useState<boolean>(false);
  const [inverted, setInverted] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Base render ratio stored so CSS scale matches real 100% size accurately
  const baseRenderFactorRef = useRef<number>(1);

  // Mutable pan/zoom refs for 60fps zero-rerender gestures
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const scaleRef = useRef<number>(100);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);

  const applyGpuTransform = useCallback(
    (sPercent: number, rot: number, mir: boolean, sxPct = fitScaleX, syPct = fitScaleY) => {
      const el = stageRef.current;
      if (!el) return;
      const base = (sPercent / 100) / baseRenderFactorRef.current;
      const sx = base * (sxPct / 100);
      const sy = base * (syPct / 100);
      el.style.transform = `translate3d(${panRef.current.x}px, ${panRef.current.y}px, 0) scale(${
        mir ? -sx : sx
      }, ${sy}) rotate(${rot}deg)`;
    },
    [fitScaleX, fitScaleY]
  );

  useEffect(() => {
    scaleRef.current = scalePercent;
    applyGpuTransform(scalePercent, rotation, mirrored, fitScaleX, fitScaleY);
  }, [scalePercent, rotation, mirrored, fitScaleX, fitScaleY, applyGpuTransform]);

  // Render PDF page OR calibration sheet ONLY when page/document changes (NOT on zoom/pan/rotate!)
  useEffect(() => {
    let cancelled = false;

    const renderSource = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      if (showCalibration) {
        const factor = 2;
        baseRenderFactorRef.current = factor;
        const pxPerCm = 37.795 * factor;
        const width = Math.round(pxPerCm * 16);
        const height = Math.round(pxPerCm * 14);
        canvas.width = width;
        canvas.height = height;

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);

        ctx.strokeStyle = '#E5E5E5';
        ctx.lineWidth = 1.5;
        for (let x = 0; x <= width; x += pxPerCm) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
        }
        for (let y = 0; y <= height; y += pxPerCm) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }

        const sqX = Math.round(pxPerCm * 3);
        const sqY = Math.round(pxPerCm * 2);
        const sqSize = Math.round(pxPerCm * 10);
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 5;
        ctx.strokeRect(sqX, sqY, sqSize, sqSize);

        ctx.strokeStyle = '#C85A3F';
        ctx.lineWidth = 3;
        ctx.setLineDash([14, 10]);
        ctx.strokeRect(sqX, sqY, Math.round(pxPerCm * 5), Math.round(pxPerCm * 5));
        ctx.setLineDash([]);

        ctx.fillStyle = '#111111';
        ctx.font = `bold ${Math.round(pxPerCm * 0.45)}px sans-serif`;
        ctx.fillText('Квадрат 10 × 10 см', sqX + 20, sqY + Math.round(pxPerCm * 6.5));
        ctx.font = `${Math.round(pxPerCm * 0.34)}px sans-serif`;
        ctx.fillStyle = '#555555';
        ctx.fillText('Приложите линейку и подгоните масштаб (%)', sqX + 20, sqY + Math.round(pxPerCm * 7.3));

        applyGpuTransform(scaleRef.current, rotation, mirrored);
        return;
      }

      if (!pdfDoc) return;

      try {
        setLoading(true);
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;

        // 96/72 = 1.3333 is 100% physical CSS size; render at up to 2x for crisp zoom, capped to prevent mobile OOM
        const rawVp = page.getViewport({ scale: 1 });
        setTilingPlan(computeA4TilingPlan(rawVp.width, rawVp.height, printMarginMm, fitScaleX, fitScaleY));

        const baseViewport = page.getViewport({ scale: 96 / 72 });
        const maxSide = Math.max(baseViewport.width, baseViewport.height);
        const qualityFactor = Math.min(2.0, MAX_CANVAS_PX / Math.max(1, maxSide));
        baseRenderFactorRef.current = qualityFactor;

        const viewport = page.getViewport({ scale: (96 / 72) * qualityFactor });
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        }).promise;

        if (!cancelled) {
          applyGpuTransform(scaleRef.current, rotation, mirrored);
        }
      } catch (err) {
        if (!cancelled) {
          setError('Не удалось отрисовать страницу PDF. Попробуйте другой файл.');
          console.error(err);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    renderSource();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNum, showCalibration, applyGpuTransform]);

  useEffect(() => {
    if (!externalPdf) return;
    let cancelled = false;
    setError('');
    setLoading(true);
    setShowCalibration(false);
    // Copy buffer because pdf.js transfers/detaches Uint8Array
    const copy = new Uint8Array(externalPdf.bytes);
    pdfjsLib
      .getDocument({ data: copy })
      .promise.then((doc) => {
        if (cancelled) return;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setPageNum(1);
        setFileName(externalPdf.name);
        panRef.current = { x: 0, y: 0 };
        setScalePercent(100);
        setFitScaleX(externalPdf.fitScaleX || 100);
        setFitScaleY(externalPdf.fitScaleY || 100);
        setRotation(0);
        if (externalPdf.openPrint) setShowPrintPanel(true);
      })
      .catch(() => {
        if (!cancelled) setError('Не удалось открыть скачанный PDF-файл.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [externalPdf]);

  useEffect(() => {
    if (!pdfDoc) return;
    pdfDoc.getPage(pageNum).then((p) => {
      const vp = p.getViewport({ scale: 1 });
      setTilingPlan(computeA4TilingPlan(vp.width, vp.height, printMarginMm, fitScaleX, fitScaleY));
    });
  }, [pdfDoc, pageNum, printMarginMm, fitScaleX, fitScaleY]);

  const handleGenerateA4Pdf = async () => {
    if (!pdfDoc) return;
    setGeneratingPrintPdf(true);
    setPrintResultMsg('');
    setError('');
    try {
      const { bytes, pagesWritten, skippedPages } = await generateA4TiledPdf({
        pdfDoc,
        pageNum,
        marginMm: printMarginMm,
        scaleXPercent: fitScaleX,
        scaleYPercent: fitScaleY,
        skipBlankPages,
        onProgress: (cur, tot) => setPrintProgress(`Нарезка листа ${cur} из ${tot}…`),
      });

      const outName = `${(fileName || 'pattern').replace(/\.pdf$/i, '')}-A4-print.pdf`;

      if (Capacitor.isNativePlatform()) {
        let binary = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        const b64 = btoa(binary);
        await AppUpdater.saveAndOpenPdf({ base64: b64, fileName: outName });
      } else {
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = outName;
        a.click();
        URL.revokeObjectURL(url);
      }

      setPrintResultMsg(
        `Готово! Собрано ${pagesWritten} листов A4 (пропущено пустых: ${skippedPages}). Масштаб 100%, контрольный квадрат 5×5 см на 1-м листе.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка нарезки PDF на A4');
    } finally {
      setGeneratingPrintPdf(false);
      setPrintProgress('');
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setLoading(true);
    setShowCalibration(false);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const doc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      setPdfDoc(doc);
      setNumPages(doc.numPages);
      setPageNum(1);
      setFileName(file.name);
      panRef.current = { x: 0, y: 0 };
      setScalePercent(100);
      setRotation(0);
    } catch (err) {
      setError('Ошибка чтения PDF. Убедитесь, что файл не повреждён и не защищён паролем.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  };

  // Multi-touch pinch-to-zoom + 60fps direct-DOM pan
  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        origX: panRef.current.x,
        origY: panRef.current.y,
      };
      pinchStartRef.current = null;
    } else if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist: Math.max(1, dist), scale: scaleRef.current };
      dragStartRef.current = null;
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const nextScale = Math.max(
        20,
        Math.min(400, Number(((pinchStartRef.current.scale * dist) / pinchStartRef.current.dist).toFixed(1)))
      );
      scaleRef.current = nextScale;
      applyGpuTransform(nextScale, rotation, mirrored);
    } else if (pointersRef.current.size === 1 && dragStartRef.current) {
      panRef.current = {
        x: dragStartRef.current.origX + (e.clientX - dragStartRef.current.x),
        y: dragStartRef.current.origY + (e.clientY - dragStartRef.current.y),
      };
      applyGpuTransform(scaleRef.current, rotation, mirrored);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2 && pinchStartRef.current) {
      setScalePercent(scaleRef.current);
      pinchStartRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      dragStartRef.current = null;
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    if (!pdfDoc && !showCalibration) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 5 : -5;
    setScalePercent((s) => Math.max(20, Math.min(400, Number((s + delta).toFixed(1)))));
  };

  const hasContent = Boolean(pdfDoc || showCalibration);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1F1D1B]">
            Режим Проектора PDF
          </h1>
          <p className="text-sm text-[#6E675F]">
            Плавное масштабирование (жест двумя пальцами), калибровка по линейке и инверсия для тёмных тканей
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C85A3F] text-white text-sm font-medium hover:bg-[#B24D34] cursor-pointer transition">
            <Upload className="w-4 h-4" />
            Открыть PDF
            <input
              type="file"
              accept="application/pdf"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
          <button
            onClick={() => {
              setShowCalibration((v) => !v);
              panRef.current = { x: 0, y: 0 };
              setScalePercent(100);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-sm font-medium transition ${
              showCalibration
                ? 'bg-[#1F1D1B] text-white border-[#1F1D1B]'
                : 'bg-white border-[#EAE4DC] text-[#4A453F] hover:border-[#C85A3F]'
            }`}
          >
            <Crosshair className="w-4 h-4" />
            {showCalibration ? 'Скрыть сетку' : 'Калибровка'}
          </button>

          {pdfDoc && (
            <button
              onClick={() => setShowPrintPanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-sm font-medium transition ${
                showPrintPanel
                  ? 'bg-[#4B6B58] text-white border-[#4B6B58]'
                  : 'bg-white border-[#EAE4DC] text-[#1F1D1B] hover:border-[#4B6B58]'
              }`}
            >
              <Printer className="w-4 h-4" />
              Печать на A4
            </button>
          )}
        </div>
      </div>

      {/* A4 Tiling & Print Panel */}
      {showPrintPanel && pdfDoc && tilingPlan && (
        <div className="bg-white border border-[#4B6B58]/35 rounded-2xl p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#1F1D1B]">
                Раскладка и нарезка выкройки для печати на бумаге A4 (1:1)
              </h2>
              <p className="text-xs text-[#6E675F]">
                Размер листа выкройки: <strong>{tilingPlan.pageWidthMm} × {tilingPlan.pageHeightMm} мм</strong> → сетка{' '}
                <strong className="text-[#4B6B58]">{tilingPlan.cols} × {tilingPlan.rows} ({tilingPlan.totalTiles} листов A4)</strong>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#FAF8F5] rounded-xl p-3 border border-[#EAE4DC]">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-[#4A453F] font-medium">Подгонка ширины (X)</span>
                <span className="font-mono font-bold text-[#C85A3F]">{fitScaleX}%</span>
              </div>
              <input
                type="range"
                min="80"
                max="120"
                step="0.5"
                value={fitScaleX}
                onChange={(e) => setFitScaleX(Number(e.target.value))}
                className="w-full accent-[#C85A3F]"
              />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-[#4A453F] font-medium">Подгонка длины/роста (Y)</span>
                <span className="font-mono font-bold text-[#4B6B58]">{fitScaleY}%</span>
              </div>
              <input
                type="range"
                min="80"
                max="120"
                step="0.5"
                value={fitScaleY}
                onChange={(e) => setFitScaleY(Number(e.target.value))}
                className="w-full accent-[#4B6B58]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="text-[#6E675F] font-medium">Поля принтера:</span>
              <select
                value={printMarginMm}
                onChange={(e) => setPrintMarginMm(Number(e.target.value))}
                className="rounded-lg border border-[#DDD5C9] bg-[#FAF8F5] px-2 py-1 font-semibold"
              >
                <option value={5}>5 мм</option>
                <option value={10}>10 мм (реком.)</option>
                <option value={15}>15 мм</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#3F3A35]">
              <input
                type="checkbox"
                checked={skipBlankPages}
                onChange={(e) => setSkipBlankPages(e.target.checked)}
                className="accent-[#4B6B58] w-4 h-4"
              />
              Экономия бумаги (пропускать пустые листы)
            </label>
          </div>

          <button
            type="button"
            disabled={generatingPrintPdf}
            onClick={handleGenerateA4Pdf}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#4B6B58] text-white text-xs sm:text-sm font-medium hover:bg-[#3C5848] disabled:opacity-60 transition"
          >
            {generatingPrintPdf ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                {printProgress || 'Подготовка листов A4…'}
              </>
            ) : (
              <>
                <Printer className="w-4 h-4" />
                Собрать PDF A4 для печати (с рамками склейки и квадратом 5×5 см)
              </>
            )}
          </button>

          {printResultMsg && (
            <div className="rounded-xl bg-[#4B6B58]/10 border border-[#4B6B58]/30 p-2.5 text-xs text-[#2E4839]">
              {printResultMsg}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Projector Workspace */}
      <div
        ref={containerRef}
        className={`rounded-2xl border border-[#EAE4DC] overflow-hidden flex flex-col ${
          isFullscreen ? 'fixed inset-0 z-50 rounded-none border-none' : 'h-[68vh] min-h-[440px]'
        } ${inverted ? 'bg-black' : 'bg-[#EFEAE2]'}`}
      >
        {/* Toolbar */}
        <div className="bg-[#1F1D1B] text-white px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs z-10">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-[#E68A72] shrink-0" />
            <span className="truncate max-w-[150px] sm:max-w-[240px] font-medium">
              {showCalibration
                ? 'Калибровка 10×10 см'
                : fileName || 'Файл не выбран'}
            </span>
            {pdfDoc && !showCalibration && numPages > 1 && (
              <div className="flex items-center gap-1 bg-white/10 rounded-lg px-1.5 py-0.5">
                <button
                  onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                  disabled={pageNum <= 1}
                  className="p-0.5 disabled:opacity-30"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span>
                  {pageNum}/{numPages}
                </span>
                <button
                  onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
                  disabled={pageNum >= numPages}
                  className="p-0.5 disabled:opacity-30"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1 bg-white/10 rounded-lg px-2 py-1">
              <button
                onClick={() => setScalePercent((s) => Math.max(20, Number((s - 1).toFixed(1))))}
                className="p-0.5 hover:text-[#E68A72]"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="number"
                step="0.5"
                min="20"
                max="400"
                value={scalePercent}
                onChange={(e) =>
                  setScalePercent(Math.max(20, Math.min(400, Number(e.target.value) || 100)))
                }
                className="w-14 bg-transparent text-center font-mono font-semibold focus:outline-none"
              />
              <span className="text-white/60">%</span>
              <button
                onClick={() => setScalePercent((s) => Math.min(400, Number((s + 1).toFixed(1))))}
                className="p-0.5 hover:text-[#E68A72]"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              onClick={() => setInverted((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg transition ${
                inverted ? 'bg-[#C85A3F] text-white' : 'bg-white/10 hover:bg-white/20'
              }`}
              title="Инверсия (белые линии на чёрном)"
            >
              <Contrast className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Инверсия</span>
            </button>

            <button
              onClick={() => setRotation((r) => (r + 90) % 360)}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition"
              title="Повернуть 90°"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => setMirrored((m) => !m)}
              className={`p-1.5 rounded-lg transition ${
                mirrored ? 'bg-[#C85A3F]' : 'bg-white/10 hover:bg-white/20'
              }`}
              title="Отразить"
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => setShowGrid((g) => !g)}
              className={`p-1.5 rounded-lg transition ${
                showGrid ? 'bg-[#4B6B58]' : 'bg-white/10 hover:bg-white/20'
              }`}
              title="Сетка 5 см"
            >
              <Grid className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => {
                panRef.current = { x: 0, y: 0 };
                applyGpuTransform(scaleRef.current, rotation, mirrored);
              }}
              className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition"
            >
              Центр
            </button>

            <button
              onClick={toggleFullscreen}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition"
              title="На весь экран"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Interactive Canvas Area */}
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
          className="relative flex-1 overflow-hidden cursor-grab active:cursor-grabbing select-none touch-none flex items-center justify-center"
        >
          {loading && (
            <div className="absolute inset-0 bg-black/35 flex items-center justify-center z-20 text-white text-sm font-medium">
              Отрисовка страницы…
            </div>
          )}

          {!hasContent && !loading && (
            <div className="text-center p-6 max-w-sm space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-white border border-[#EAE4DC] mx-auto flex items-center justify-center text-[#C85A3F]">
                <Upload className="w-6 h-6" />
              </div>
              <div className="font-bold text-base text-[#1F1D1B]">Загрузите PDF-выкройку</div>
              <p className="text-xs text-[#6E675F]">
                Откройте любой скачанный файл A0 или A4. Можно двигать одним пальцем и масштабировать двумя пальцами без задержек.
              </p>
            </div>
          )}

          {showGrid && hasContent && (
            <div
              className="pointer-events-none absolute inset-0 z-10 opacity-25"
              style={{
                backgroundImage: inverted
                  ? 'linear-gradient(to right, #38bdf8 1px, transparent 1px), linear-gradient(to bottom, #38bdf8 1px, transparent 1px)'
                  : 'linear-gradient(to right, #C85A3F 1px, transparent 1px), linear-gradient(to bottom, #C85A3F 1px, transparent 1px)',
                backgroundSize: `${37.795 * 5 * (scalePercent / 100)}px ${37.795 * 5 * (scalePercent / 100)}px`,
              }}
            />
          )}

          <div
            ref={stageRef}
            style={{
              display: hasContent ? 'block' : 'none',
              willChange: 'transform',
              filter: inverted ? 'invert(1) contrast(1.4)' : 'none',
            }}
            className="shadow-lg origin-center"
          >
            <canvas ref={canvasRef} className="block" />
          </div>
        </div>
      </div>
    </div>
  );
}
