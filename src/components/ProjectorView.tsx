import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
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
} from 'lucide-react';

// Configure PDF.js worker via Vite URL import (works 100% offline)
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export function ProjectorView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [isDemoMode, setIsDemoMode] = useState<boolean>(true);
  const [pageNum, setPageNum] = useState<number>(1);
  const [numPages, setNumPages] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  // Projector controls
  const [scalePercent, setScalePercent] = useState<number>(100);
  const [rotation, setRotation] = useState<number>(0);
  const [mirrored, setMirrored] = useState<boolean>(false);
  const [inverted, setInverted] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Pan state
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  // Render demo calibration sheet or PDF page
  useEffect(() => {
    let cancelled = false;

    const renderContent = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (isDemoMode || !pdfDoc) {
        // Draw crisp 10x10 cm calibration test pattern (96 DPI ≈ 37.795 px/cm)
        const pxPerCm = 37.795 * (scalePercent / 100);
        const width = Math.max(400, Math.round(pxPerCm * 20));
        const height = Math.max(300, Math.round(pxPerCm * 14));
        canvas.width = width;
        canvas.height = height;

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);

        // Light 1 cm grid
        ctx.strokeStyle = '#E5E5E5';
        ctx.lineWidth = 1;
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

        // Bold 10x10 cm calibration square
        const sqX = Math.round(pxPerCm * 2);
        const sqY = Math.round(pxPerCm * 2);
        const sqSize = Math.round(pxPerCm * 10);
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 3;
        ctx.strokeRect(sqX, sqY, sqSize, sqSize);

        // Inner 5x5 cm square
        ctx.strokeStyle = '#C85A3F';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(sqX, sqY, Math.round(pxPerCm * 5), Math.round(pxPerCm * 5));
        ctx.setLineDash([]);

        // Labels
        ctx.fillStyle = '#111111';
        ctx.font = `bold ${Math.max(12, Math.round(pxPerCm * 0.45))}px sans-serif`;
        ctx.fillText('Калибровочный квадрат 10 × 10 см', sqX + 12, sqY + Math.round(pxPerCm * 6.5));
        ctx.font = `${Math.max(11, Math.round(pxPerCm * 0.35))}px sans-serif`;
        ctx.fillStyle = '#555555';
        ctx.fillText('Приложите линейку и подгоните масштаб (%)', sqX + 12, sqY + Math.round(pxPerCm * 7.3));

        // Sample bodice-like curve for visual preview
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        const bx = sqX + sqSize + pxPerCm;
        ctx.moveTo(bx, sqY);
        ctx.lineTo(bx + pxPerCm * 5, sqY);
        ctx.quadraticCurveTo(bx + pxPerCm * 4.5, sqY + pxPerCm * 3.5, bx + pxPerCm * 6, sqY + pxPerCm * 5);
        ctx.lineTo(bx + pxPerCm * 5.2, sqY + pxPerCm * 10);
        ctx.lineTo(bx, sqY + pxPerCm * 10);
        ctx.closePath();
        ctx.stroke();

        ctx.fillStyle = '#111111';
        ctx.fillText('Полочка (тест)', bx + 10, sqY + pxPerCm * 5.5);
        return;
      }

      try {
        setLoading(true);
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;

        // PDF points are 72 DPI; 96/72 = 1.3333 gives 100% CSS physical size
        const renderScale = (96 / 72) * (scalePercent / 100);
        const viewport = page.getViewport({ scale: renderScale, rotation });
        canvas.width = viewport.width;
        canvas.height = viewport.height;

        await page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        }).promise;
      } catch (err) {
        if (!cancelled) {
          setError('Не удалось отрисовать страницу PDF. Попробуйте другой файл.');
          console.error(err);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    renderContent();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNum, scalePercent, rotation, isDemoMode]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setLoading(true);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      const doc = await loadingTask.promise;
      setPdfDoc(doc);
      setNumPages(doc.numPages);
      setPageNum(1);
      setFileName(file.name);
      setIsDemoMode(false);
      setPan({ x: 0, y: 0 });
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
      // Fallback for browsers without fullscreen API
      setIsFullscreen((v) => !v);
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const onPointerUp = () => {
    dragRef.current.active = false;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1F1D1B]">
            Режим Проектора PDF
          </h1>
          <p className="text-sm text-[#6E675F]">
            Откройте любую выкройку A0/A4, откалибруйте масштаб по линейке и проецируйте на ткань без бумаги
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
          {!isDemoMode && (
            <button
              onClick={() => {
                setIsDemoMode(true);
                setPan({ x: 0, y: 0 });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#EAE4DC] text-sm font-medium text-[#4A453F] hover:border-[#C85A3F] transition"
            >
              <Crosshair className="w-4 h-4" />
              Тестовая сетка
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Projector Workspace */}
      <div
        ref={containerRef}
        className={`rounded-2xl border border-[#EAE4DC] overflow-hidden flex flex-col ${
          isFullscreen ? 'fixed inset-0 z-50 rounded-none border-none' : 'h-[68vh] min-h-[460px]'
        } ${inverted ? 'bg-black' : 'bg-[#EFEAE2]'}`}
      >
        {/* Toolbar */}
        <div className="bg-[#1F1D1B] text-white px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs z-10">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-[#E68A72] shrink-0" />
            <span className="truncate max-w-[160px] sm:max-w-[240px] font-medium">
              {isDemoMode ? 'Калибровка 10×10 см (демо)' : fileName}
            </span>
            {!isDemoMode && numPages > 1 && (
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

          {/* Calibration & Transform controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1 bg-white/10 rounded-lg px-2 py-1">
              <button
                onClick={() => setScalePercent((s) => Math.max(25, Number((s - 1).toFixed(1))))}
                className="p-0.5 hover:text-[#E68A72]"
                title="-1%"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="number"
                step="0.5"
                min="25"
                max="300"
                value={scalePercent}
                onChange={(e) => setScalePercent(Math.max(25, Math.min(300, Number(e.target.value) || 100)))}
                className="w-14 bg-transparent text-center font-mono font-semibold focus:outline-none"
              />
              <span className="text-white/60">%</span>
              <button
                onClick={() => setScalePercent((s) => Math.min(300, Number((s + 1).toFixed(1))))}
                className="p-0.5 hover:text-[#E68A72]"
                title="+1%"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              onClick={() => setInverted((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg transition ${
                inverted ? 'bg-[#C85A3F] text-white' : 'bg-white/10 hover:bg-white/20'
              }`}
              title="Инверсия (для тёмных тканей)"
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
              title="Отразить по горизонтали"
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => setShowGrid((g) => !g)}
              className={`p-1.5 rounded-lg transition ${
                showGrid ? 'bg-[#4B6B58]' : 'bg-white/10 hover:bg-white/20'
              }`}
              title="Сетка калибровки"
            >
              <Grid className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => setPan({ x: 0, y: 0 })}
              className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition"
              title="Центрировать"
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
          className="relative flex-1 overflow-hidden cursor-grab active:cursor-grabbing select-none touch-none flex items-center justify-center"
        >
          {loading && (
            <div className="absolute inset-0 bg-black/30 flex items-center justify-center z-20 text-white text-sm font-medium">
              Отрисовка страницы…
            </div>
          )}

          {/* Optional overlay grid */}
          {showGrid && (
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
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scaleX(${mirrored ? -1 : 1}) ${
                isDemoMode ? `rotate(${rotation}deg)` : ''
              }`,
              filter: inverted ? 'invert(1) contrast(1.4)' : 'none',
            }}
            className="transition-filter duration-150 shadow-lg"
          >
            <canvas ref={canvasRef} className="block" />
          </div>
        </div>
      </div>

      {/* Quick calibration hint */}
      <div className="rounded-xl bg-white border border-[#EAE4DC] p-3.5 text-xs text-[#6E675F] flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>Как откалибровать:</strong> включите полный экран, положите линейку на стол под луч проектора и подгоните масштаб (%), чтобы квадрат 10×10 см совпал с линейкой. Перетаскивайте выкройку пальцем или мышью.
        </span>
      </div>
    </div>
  );
}
