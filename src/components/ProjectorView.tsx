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
  Lock,
  Unlock,
  Sun,
  Layers,
  Bookmark,
  Plus,
  Trash2,
} from 'lucide-react';
import { computeA4TilingPlan, generateA4TiledPdf, type TilingPlan } from '../services/pdfTiler';
import { AppUpdater } from '../services/updater';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { getFitRiskAssessment } from '../utils/fitRisk';
import {
  analyzeMultiPagePdf,
  assemblePagesToSinglePdf,
  type SheetAssemblyPlan,
} from '../utils/pdfSheetAssembler';
import { PdfSheetAssemblerModal } from './PdfSheetAssemblerModal';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

const MAX_CANVAS_PX = 3200;

interface CalibrationPreset {
  id: string;
  name: string;
  scalePercent: number;
}

interface OcgLayerItem {
  id: string;
  name: string;
  visible: boolean;
}

interface ProjectorViewProps {
  externalPdf?: {
    name: string;
    bytes: Uint8Array;
    openPrint?: boolean;
    fitScaleX?: number;
    fitScaleY?: number;
  } | null;
  onOpenAssembledInEditor?: (name: string, bytes: Uint8Array) => void;
}

export function ProjectorView({ externalPdf, onOpenAssembledInEditor }: ProjectorViewProps) {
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

  // Projector controls
  const [scalePercent, setScalePercent] = useState<number>(100);
  const [rotation, setRotation] = useState<number>(0);
  const [mirrored, setMirrored] = useState<boolean>(false);
  const [inverted, setInverted] = useState<boolean>(false);
  const [lineContrast, setLineContrast] = useState<number>(150); // 100-300% for dark fabrics
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [scaleLocked, setScaleLocked] = useState<boolean>(false);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  // OCG Layers (PDF Sizes)
  const [ocgLayers, setOcgLayers] = useState<OcgLayerItem[]>([]);
  const [showLayersPanel, setShowLayersPanel] = useState<boolean>(false);
  const [ocgRevision, setOcgRevision] = useState<number>(0);

  // Multi-page PDF Sheet Assembler state
  const [sourcePdfBytes, setSourcePdfBytes] = useState<Uint8Array | null>(null);
  const [assemblyPlan, setAssemblyPlan] = useState<SheetAssemblyPlan | null>(null);
  const [showAssemblerModal, setShowAssemblerModal] = useState<boolean>(false);
  const [autoAssembling, setAutoAssembling] = useState<boolean>(false);

  // Calibration presets
  const [presets, setPresets] = useLocalStorage<CalibrationPreset[]>(
    'bulavka_projector_presets_v1',
    []
  );
  const [showPresetsPanel, setShowPresetsPanel] = useState<boolean>(false);
  const [newPresetName, setNewPresetName] = useState<string>('');

  // A4 Print Tiling & X/Y fit
  const [showPrintPanel, setShowPrintPanel] = useState<boolean>(false);
  const [printMarginMm, setPrintMarginMm] = useState<number>(10);
  const [fitScaleX, setFitScaleX] = useState<number>(100);
  const [fitScaleY, setFitScaleY] = useState<number>(100);
  const [skipBlankPages, setSkipBlankPages] = useState<boolean>(true);
  const [tilingPlan, setTilingPlan] = useState<TilingPlan | null>(null);
  const [generatingPrintPdf, setGeneratingPrintPdf] = useState<boolean>(false);
  const [printProgress, setPrintProgress] = useState<string>('');
  const [printResultMsg, setPrintResultMsg] = useState<string>('');

  const baseRenderFactorRef = useRef<number>(1);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const scaleRef = useRef<number>(100);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);

  // WakeLock helper (keeps screen awake during projection)
  const toggleWakeLock = useCallback(async () => {
    if (wakeLockActive) {
      try {
        await wakeLockRef.current?.release();
      } catch {
        // ignore
      }
      wakeLockRef.current = null;
      setWakeLockActive(false);
      return;
    }
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
        setWakeLockActive(true);
      } else {
        setWakeLockActive(true); // UI state fallback
      }
    } catch {
      setWakeLockActive(false);
    }
  }, [wakeLockActive]);

  useEffect(() => {
    return () => {
      wakeLockRef.current?.release().catch(() => {});
    };
  }, []);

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

  // Build OptionalContentConfigPromise reflecting user's toggled OCG layers
  const buildOcgConfigPromise = useCallback(async () => {
    if (!pdfDoc) return undefined;
    const cfg = await pdfDoc.getOptionalContentConfig();
    if (!cfg) return undefined;
    for (const layer of ocgLayers) {
      cfg.setVisibility(layer.id, layer.visible);
    }
    return cfg;
  }, [pdfDoc, ocgLayers]);

  // Extract OCG layers when a new PDF is loaded
  useEffect(() => {
    let cancelled = false;
    if (!pdfDoc) {
      Promise.resolve().then(() => {
        if (!cancelled) setOcgLayers([]);
      });
      return () => {
        cancelled = true;
      };
    }
    pdfDoc
      .getOptionalContentConfig()
      .then((cfg) => {
        if (cancelled || !cfg) {
          if (!cancelled) setOcgLayers([]);
          return;
        }
        const cfgAny = cfg as unknown as {
          getGroups?: () => Record<string, { name?: string; visible?: boolean }> | null;
          getOrder?: () => (string | { name?: string })[] | null;
          getGroup?: (id: string) => { name?: string; visible?: boolean } | null;
        };
        const groupsMap = cfgAny.getGroups?.();
        let list: OcgLayerItem[] = [];
        if (groupsMap) {
          list = Object.entries(groupsMap).map(([id, g]) => ({
            id,
            name: g?.name || `Слой ${id}`,
            visible: g?.visible !== false,
          }));
        } else if (cfgAny.getOrder && cfgAny.getGroup) {
          const order = cfgAny.getOrder() || [];
          for (const entry of order) {
            if (typeof entry === 'string') {
              const g = cfgAny.getGroup(entry);
              if (g) {
                list.push({
                  id: entry,
                  name: g.name || `Слой ${entry}`,
                  visible: g.visible !== false,
                });
              }
            }
          }
        }
        setOcgLayers(list);
      })
      .catch(() => {
        if (!cancelled) setOcgLayers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc]);

  // Keep latest transform/print/OCG params in a ref so renderSource doesn't re-rasterize PDF on rotation/scale changes
  const renderParamsRef = useRef({
    rotation,
    mirrored,
    fitScaleX,
    fitScaleY,
    printMarginMm,
    hasOcgLayers: ocgLayers.length > 0,
    buildOcgConfigPromise,
  });
  useEffect(() => {
    renderParamsRef.current = {
      rotation,
      mirrored,
      fitScaleX,
      fitScaleY,
      printMarginMm,
      hasOcgLayers: ocgLayers.length > 0,
      buildOcgConfigPromise,
    };
  }, [rotation, mirrored, fitScaleX, fitScaleY, printMarginMm, ocgLayers.length, buildOcgConfigPromise]);

  // Render PDF page OR calibration sheet (re-renders only on doc/page/OCG change!)
  useEffect(() => {
    let cancelled = false;

    const renderSource = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;
      const params = renderParamsRef.current;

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

        applyGpuTransform(
          scaleRef.current,
          params.rotation,
          params.mirrored,
          params.fitScaleX,
          params.fitScaleY
        );
        return;
      }

      if (!pdfDoc) return;

      try {
        setLoading(true);
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;

        const rawVp = page.getViewport({ scale: 1 });
        setTilingPlan(
          computeA4TilingPlan(
            rawVp.width,
            rawVp.height,
            params.printMarginMm,
            params.fitScaleX,
            params.fitScaleY
          )
        );

        const baseViewport = page.getViewport({ scale: 96 / 72 });
        const maxSide = Math.max(baseViewport.width, baseViewport.height);
        const qualityFactor = Math.min(2.0, MAX_CANVAS_PX / Math.max(1, maxSide));
        baseRenderFactorRef.current = qualityFactor;

        const viewport = page.getViewport({ scale: (96 / 72) * qualityFactor });
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const ocgPromise = params.hasOcgLayers ? params.buildOcgConfigPromise() : undefined;

        await page.render({
          canvasContext: ctx,
          viewport,
          canvas,
          optionalContentConfigPromise: ocgPromise as ReturnType<
            pdfjsLib.PDFDocumentProxy['getOptionalContentConfig']
          >,
        }).promise;

        if (!cancelled) {
          const latest = renderParamsRef.current;
          applyGpuTransform(
            scaleRef.current,
            latest.rotation,
            latest.mirrored,
            latest.fitScaleX,
            latest.fitScaleY
          );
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
  }, [pdfDoc, pageNum, showCalibration, ocgRevision, applyGpuTransform]);

  useEffect(() => {
    if (!externalPdf) return;
    let cancelled = false;
    const copy = new Uint8Array(externalPdf.bytes);
    const savedCopy = new Uint8Array(externalPdf.bytes);
    Promise.resolve()
      .then(() => {
        if (cancelled) return null;
        setError('');
        setLoading(true);
        setShowCalibration(false);
        setAssemblyPlan(null);
        setShowAssemblerModal(false);
        setSourcePdfBytes(savedCopy);
        return pdfjsLib.getDocument({ data: copy }).promise;
      })
      .then(async (doc) => {
        if (cancelled || !doc) return;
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
        if (doc.numPages > 1) {
          const { plan } = await analyzeMultiPagePdf(doc);
          if (!cancelled) setAssemblyPlan(plan);
        }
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
      const ocgPromise =
        ocgLayers.length > 0
          ? (buildOcgConfigPromise() as ReturnType<
              pdfjsLib.PDFDocumentProxy['getOptionalContentConfig']
            >)
          : undefined;
      const { bytes, pagesWritten, skippedPages } = await generateA4TiledPdf({
        pdfDoc,
        pageNum,
        marginMm: printMarginMm,
        scaleXPercent: fitScaleX,
        scaleYPercent: fitScaleY,
        skipBlankPages,
        optionalContentConfigPromise: ocgPromise,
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
        `Готово! Собрано ${pagesWritten} стр. (1-я стр. — карта склейки A1/A2/B1…, пропущено пустых: ${skippedPages}).`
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
      const rawBytes = new Uint8Array(arrayBuffer);
      const savedBytes = new Uint8Array(rawBytes);
      const doc = await pdfjsLib.getDocument({ data: rawBytes }).promise;
      setSourcePdfBytes(savedBytes);
      setAssemblyPlan(null);
      setPdfDoc(doc);
      setNumPages(doc.numPages);
      setPageNum(1);
      setFileName(file.name);
      panRef.current = { x: 0, y: 0 };
      setScalePercent(100);
      setRotation(0);
      if (doc.numPages > 1) {
        const { plan } = await analyzeMultiPagePdf(doc);
        setAssemblyPlan(plan);
        if (plan.autoConfidence === 'low') {
          setShowAssemblerModal(true);
        }
      }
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
    } else if (pointersRef.current.size === 2 && !scaleLocked) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist: Math.max(1, dist), scale: scaleRef.current };
      dragStartRef.current = null;
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current && !scaleLocked) {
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
    if ((!pdfDoc && !showCalibration) || scaleLocked) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 5 : -5;
    setScalePercent((s) => Math.max(20, Math.min(400, Number((s + delta).toFixed(1)))));
  };

  const savePreset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPresetName.trim()) return;
    setPresets((prev) => [
      ...prev,
      { id: `pr-${Date.now()}`, name: newPresetName.trim(), scalePercent },
    ]);
    setNewPresetName('');
  };

  const hasContent = Boolean(pdfDoc || showCalibration);
  const risk = getFitRiskAssessment(fitScaleX, fitScaleY);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1F1D1B]">
            Проектор PDF и Печать A4
          </h1>
          <p className="text-sm text-[#6E675F]">
            Слои размеров OCG, блокировка калибровки, WakeLock и нарезка A4 с картой склейки
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C85A3F] text-white text-xs sm:text-sm font-medium hover:bg-[#B24D34] cursor-pointer transition">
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
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium transition ${
              showCalibration
                ? 'bg-[#1F1D1B] text-white border-[#1F1D1B]'
                : 'bg-white border-[#EAE4DC] text-[#4A453F] hover:border-[#C85A3F]'
            }`}
          >
            <Crosshair className="w-4 h-4" />
            Калибровка
          </button>

          <button
            onClick={() => setShowPresetsPanel((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium transition ${
              showPresetsPanel
                ? 'bg-[#1F1D1B] text-white border-[#1F1D1B]'
                : 'bg-white border-[#EAE4DC] text-[#4A453F] hover:border-[#C85A3F]'
            }`}
          >
            <Bookmark className="w-4 h-4" />
            Пресеты ({presets.length})
          </button>

          {ocgLayers.length > 0 && (
            <button
              onClick={() => setShowLayersPanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium transition ${
                showLayersPanel
                  ? 'bg-[#C85A3F] text-white border-[#C85A3F]'
                  : 'bg-white border-[#EAE4DC] text-[#1F1D1B] hover:border-[#C85A3F]'
              }`}
            >
              <Layers className="w-4 h-4" />
              Слои ({ocgLayers.length})
            </button>
          )}

          {pdfDoc && (
            <button
              onClick={() => setShowPrintPanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium transition ${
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

      {/* Calibration Presets Panel */}
      {showPresetsPanel && (
        <div className="bg-white border border-[#EAE4DC] rounded-2xl p-4 space-y-3">
          <div className="text-xs font-bold text-[#1F1D1B]">
            Пресеты калибровки проектора (текущий масштаб: {scalePercent}%)
          </div>
          <form onSubmit={savePreset} className="flex gap-2">
            <input
              value={newPresetName}
              onChange={(e) => setNewPresetName(e.target.value)}
              placeholder="Название (напр.: Потолок, Стол, Планшет)"
              className="flex-1 rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1F1D1B] text-white text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Сохранить
            </button>
          </form>
          {presets.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {presets.map((pr) => (
                <div
                  key={pr.id}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] text-xs"
                >
                  <button
                    onClick={() => setScalePercent(pr.scalePercent)}
                    className="font-semibold text-[#1F1D1B] hover:text-[#C85A3F]"
                  >
                    {pr.name} ({pr.scalePercent}%)
                  </button>
                  <button
                    onClick={() => setPresets((prev) => prev.filter((x) => x.id !== pr.id))}
                    className="text-[#9A9288] hover:text-rose-600"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PDF OCG Layers Panel */}
      {showLayersPanel && ocgLayers.length > 0 && (
        <div className="bg-white border border-[#C85A3F]/30 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#1F1D1B]">
              Слои PDF (размеры) — скрытые слои не попадут и в печать A4
            </span>
            <button
              onClick={() => {
                const allVis = ocgLayers.every((l) => l.visible);
                setOcgLayers((prev) => prev.map((l) => ({ ...l, visible: !allVis })));
                setOcgRevision((r) => r + 1);
              }}
              className="text-xs text-[#C85A3F] font-medium hover:underline"
            >
              Переключить все
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {ocgLayers.map((layer) => (
              <label
                key={layer.id}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs cursor-pointer transition ${
                  layer.visible
                    ? 'bg-[#4B6B58]/10 border-[#4B6B58]/40 text-[#1F1D1B] font-medium'
                    : 'bg-[#FAF8F5] border-[#EAE4DC] text-[#9A9288] line-through'
                }`}
              >
                <input
                  type="checkbox"
                  checked={layer.visible}
                  onChange={() => {
                    setOcgLayers((prev) =>
                      prev.map((x) => (x.id === layer.id ? { ...x, visible: !x.visible } : x))
                    );
                    setOcgRevision((r) => r + 1);
                  }}
                  className="accent-[#4B6B58]"
                />
                {layer.name}
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Multi-page PDF Sheet Assembly Banner */}
      {pdfDoc && numPages > 1 && sourcePdfBytes && assemblyPlan && (
        <div
          className={`rounded-2xl border p-3.5 flex flex-wrap items-center justify-between gap-2.5 text-xs ${
            assemblyPlan.autoConfidence === 'high'
              ? 'bg-[#4B6B58]/10 border-[#4B6B58]/35 text-[#1F1D1B]'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="space-y-0.5 flex-1 min-w-[200px]">
            <div className="font-bold">
              Многостраничный PDF ({numPages} листов) — можно склеить в 1 общую выкройку
            </div>
            <div className="opacity-85">{assemblyPlan.reason}</div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {assemblyPlan.autoConfidence === 'high' && (
              <button
                disabled={autoAssembling}
                onClick={async () => {
                  setAutoAssembling(true);
                  try {
                    const assembled = await assemblePagesToSinglePdf(sourcePdfBytes, assemblyPlan);
                    const nextCopy = new Uint8Array(assembled);
                    const nextDoc = await pdfjsLib.getDocument({ data: nextCopy }).promise;
                    setSourcePdfBytes(assembled);
                    setPdfDoc(nextDoc);
                    setNumPages(nextDoc.numPages);
                    setPageNum(1);
                    setFileName(`${fileName.replace(/\.pdf$/i, '')}-assembled.pdf`);
                    setAssemblyPlan(null);
                  } catch {
                    setShowAssemblerModal(true);
                  } finally {
                    setAutoAssembling(false);
                  }
                }}
                className="px-3 py-2 rounded-xl bg-[#4B6B58] text-white font-semibold disabled:opacity-50"
              >
                {autoAssembling ? 'Склейка…' : 'Собрать автоматически'}
              </button>
            )}
            <button
              onClick={() => setShowAssemblerModal(true)}
              className="px-3 py-2 rounded-xl bg-[#C85A3F] text-white font-semibold"
            >
              {assemblyPlan.autoConfidence === 'high'
                ? 'Поправить раскладку вручную'
                : 'Открыть макет и собрать вручную'}
            </button>
          </div>
        </div>
      )}

      {/* A4 Tiling & Print Panel */}
      {showPrintPanel && pdfDoc && tilingPlan && (
        <div className="bg-white border border-[#4B6B58]/35 rounded-2xl p-4 space-y-3 shadow-xs">
          <div>
            <h2 className="text-sm font-bold text-[#1F1D1B]">
              Раскладка и нарезка выкройки для печати на бумаге A4 (1:1)
            </h2>
            <p className="text-xs text-[#6E675F]">
              Размер листа: <strong>{tilingPlan.pageWidthMm} × {tilingPlan.pageHeightMm} мм</strong> → сетка{' '}
              <strong className="text-[#4B6B58]">
                {tilingPlan.cols} × {tilingPlan.rows} ({tilingPlan.totalTiles} листов A4 + карта склейки)
              </strong>
            </p>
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

          {/* Color-coded Fit Risk Indicator */}
          <div className={`rounded-xl border px-3 py-2 text-xs font-medium ${risk.classes}`}>
            {risk.label}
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
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#3F3A35]">
              <input
                type="checkbox"
                checked={skipBlankPages}
                onChange={(e) => setSkipBlankPages(e.target.checked)}
                className="accent-[#4B6B58] w-4 h-4"
              />
              Пропускать пустые листы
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
                Собрать PDF A4 (карта склейки + A1/A2 + квадрат 5×5 см)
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
          isFullscreen ? 'fixed inset-0 z-50 rounded-none border-none' : 'h-[66vh] min-h-[420px]'
        } ${inverted ? 'bg-black' : 'bg-[#EFEAE2]'}`}
      >
        {/* Toolbar */}
        <div className="bg-[#1F1D1B] text-white px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs z-10">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-[#E68A72] shrink-0" />
            <span className="truncate max-w-[130px] sm:max-w-[200px] font-medium">
              {showCalibration ? 'Калибровка 10×10 см' : fileName || 'Файл не выбран'}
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
                disabled={scaleLocked}
                onClick={() => setScalePercent((s) => Math.max(20, Number((s - 1).toFixed(1))))}
                className="p-0.5 hover:text-[#E68A72] disabled:opacity-30"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="number"
                step="0.5"
                min="20"
                max="400"
                disabled={scaleLocked}
                value={scalePercent}
                onChange={(e) =>
                  setScalePercent(Math.max(20, Math.min(400, Number(e.target.value) || 100)))
                }
                className="w-12 bg-transparent text-center font-mono font-semibold focus:outline-none disabled:opacity-50"
              />
              <span className="text-white/60">%</span>
              <button
                disabled={scaleLocked}
                onClick={() => setScalePercent((s) => Math.min(400, Number((s + 1).toFixed(1))))}
                className="p-0.5 hover:text-[#E68A72] disabled:opacity-30"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              onClick={() => setScaleLocked((v) => !v)}
              className={`p-1.5 rounded-lg transition ${
                scaleLocked ? 'bg-amber-500 text-black' : 'bg-white/10 hover:bg-white/20'
              }`}
              title={scaleLocked ? 'Масштаб заблокирован' : 'Заблокировать масштаб/калибровку'}
            >
              {scaleLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>

            <button
              onClick={toggleWakeLock}
              className={`p-1.5 rounded-lg transition ${
                wakeLockActive ? 'bg-amber-400 text-black' : 'bg-white/10 hover:bg-white/20'
              }`}
              title="Не выключать экран (WakeLock)"
            >
              <Sun className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => setInverted((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg transition ${
                inverted ? 'bg-[#C85A3F] text-white' : 'bg-white/10 hover:bg-white/20'
              }`}
              title="Инверсия (для тёмных тканей)"
            >
              <Contrast className="w-3.5 h-3.5" />
            </button>

            {inverted && (
              <input
                type="range"
                min="100"
                max="300"
                step="10"
                value={lineContrast}
                onChange={(e) => setLineContrast(Number(e.target.value))}
                className="w-16 accent-[#C85A3F]"
                title={`Контраст линий: ${lineContrast}%`}
              />
            )}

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
                Поддерживаются слои размеров (OCG), блокировка масштаба, удержание экрана и нарезка на A4 с картой склейки.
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
              filter: inverted ? `invert(1) contrast(${lineContrast}%)` : 'none',
            }}
            className="shadow-lg origin-center"
          >
            <canvas ref={canvasRef} className="block" />
          </div>
        </div>
      </div>

      {/* Interactive Multi-Page PDF Sheet Assembler Modal */}
      {showAssemblerModal && pdfDoc && sourcePdfBytes && assemblyPlan && (
        <PdfSheetAssemblerModal
          pdfDoc={pdfDoc}
          sourcePdfBytes={sourcePdfBytes}
          fileName={fileName || 'pattern.pdf'}
          initialPlan={assemblyPlan}
          onClose={() => setShowAssemblerModal(false)}
          onAssembledToProjector={async (assembledName, assembledBytes) => {
            const copy = new Uint8Array(assembledBytes);
            const nextDoc = await pdfjsLib.getDocument({ data: copy }).promise;
            setSourcePdfBytes(assembledBytes);
            setPdfDoc(nextDoc);
            setNumPages(nextDoc.numPages);
            setPageNum(1);
            setFileName(assembledName);
            setAssemblyPlan(null);
            panRef.current = { x: 0, y: 0 };
            setScalePercent(100);
          }}
          onAssembledToEditor={onOpenAssembledInEditor}
        />
      )}
    </div>
  );
}
