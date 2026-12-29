import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  Upload,
  Scissors,
  Sliders,
  Layers,
  Undo2,
  Projector,
  Printer,
  Move,
  Plus,
  Maximize2,
  Download,
} from 'lucide-react';
import type { MmPoint, PathCommand, PatternDocument, PatternPath } from '../types/patternDocument';
import {
  parsePdfPageToPatternDocument,
  parseSvgToPatternDocument,
} from '../utils/pdfVectorParser';
import {
  parseDxfToPatternDocument,
  parsePltToPatternDocument,
  patternDocumentToDxfString,
  vectorizeImageFileToPatternDocument,
} from '../utils/patternFormatParsers';
import {
  computePolylineLengthMm,
  exportPatternDocumentToPdf,
  flattenCommandsToPoints,
  offsetClosedPathMm,
  patternDocumentToSvgString,
} from '../utils/patternGeometry';
import {
  analyzeMultiPagePdf,
  assemblePagesToSinglePdf,
  type SheetAssemblyPlan,
} from '../utils/pdfSheetAssembler';
import { PdfSheetAssemblerModal } from './PdfSheetAssemblerModal';

interface VectorEditorViewProps {
  initialPdfBytes?: Uint8Array | null;
  initialPdfName?: string;
  initialDocument?: PatternDocument | null;
  onExportToProjector: (name: string, bytes: Uint8Array, openPrint?: boolean) => void;
}

type EditorTool = 'pan' | 'scale' | 'slash' | 'segment' | 'allowance';

function segmentIntersection(
  a: MmPoint,
  b: MmPoint,
  c: MmPoint,
  d: MmPoint
): { point: MmPoint; t: number } | null {
  const rX = b.x - a.x;
  const rY = b.y - a.y;
  const sX = d.x - c.x;
  const sY = d.y - c.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-6) return null;
  const u = ((c.x - a.x) * rY - (c.y - a.y) * rX) / denom;
  const t = ((c.x - a.x) * sY - (c.y - a.y) * sX) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { point: { x: a.x + t * rX, y: a.y + t * rY }, t };
  }
  return null;
}

function sideOfLine(a: MmPoint, b: MmPoint, p: MmPoint): number {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}

/** Real Slash & Spread operation in mm: splits crossed contours and shifts one side perpendicular to cut line */
function applySlashAndSpread(
  doc: PatternDocument,
  lineA: MmPoint,
  lineB: MmPoint,
  shiftMm: number,
  hiddenColors: Set<string>,
  hiddenLayers: Set<string>
): PatternDocument {
  const dx = lineB.x - lineA.x;
  const dy = lineB.y - lineA.y;
  const len = Math.hypot(dx, dy);
  if (len < 1 || Math.abs(shiftMm) < 0.5) return doc;

  // Unit normal perpendicular to cut line
  const nx = -dy / len;
  const ny = dx / len;
  const shiftVec = { x: nx * shiftMm, y: ny * shiftMm };

  const newPaths: PatternPath[] = doc.paths.map((p) => {
    if (hiddenColors.has(p.strokeColor) || hiddenLayers.has(p.layerId)) return p;
    const pts = flattenCommandsToPoints(p.commands, 12);
    if (pts.length < 2) return p;

    const outPts: MmPoint[] = [];
    for (let i = 0; i < pts.length; i++) {
      const cur = pts[i];
      const curSide = sideOfLine(lineA, lineB, cur) >= 0;
      const shiftedCur = curSide ? { x: cur.x + shiftVec.x, y: cur.y + shiftVec.y } : cur;
      outPts.push(shiftedCur);

      if (i < pts.length - 1) {
        const next = pts[i + 1];
        const hit = segmentIntersection(cur, next, lineA, lineB);
        if (hit) {
          const hitA = hit.point;
          const hitB = { x: hit.point.x + shiftVec.x, y: hit.point.y + shiftVec.y };
          if (curSide) {
            outPts.push(hitB, hitA);
          } else {
            outPts.push(hitA, hitB);
          }
        }
      }
    }

    const cmds: PathCommand[] = outPts.map((pt, idx) =>
      idx === 0 ? { type: 'M', x: pt.x, y: pt.y } : { type: 'L', x: pt.x, y: pt.y }
    );
    if (p.closed) cmds.push({ type: 'Z' });
    return { ...p, commands: cmds };
  });

  return {
    ...doc,
    widthMm: doc.widthMm + Math.abs(shiftVec.x),
    heightMm: doc.heightMm + Math.abs(shiftVec.y),
    paths: newPaths,
  };
}

export function VectorEditorView({
  initialPdfBytes,
  initialPdfName,
  initialDocument,
  onExportToProjector,
}: VectorEditorViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [doc, setDoc] = useState<PatternDocument | null>(() => initialDocument || null);
  const [undoStack, setUndoStack] = useState<PatternDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [scalePctX, setScalePctX] = useState<number>(100);
  const [scalePctY, setScalePctY] = useState<number>(100);

  // Multi-page PDF Sheet Assembler state
  const [multiPdfDoc, setMultiPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [multiPdfBytes, setMultiPdfBytes] = useState<Uint8Array | null>(null);
  const [multiPdfName, setMultiPdfName] = useState<string>('');
  const [multiPlan, setMultiPlan] = useState<SheetAssemblyPlan | null>(null);
  const [showAssembler, setShowAssembler] = useState<boolean>(false);

  // Tool & visibility filter state
  const [tool, setTool] = useState<EditorTool>('pan');
  const [hiddenLayers, setHiddenLayers] = useState<Set<string>>(new Set());
  const [hiddenColors, setHiddenColors] = useState<Set<string>>(new Set());
  const [hideDashed, setHideDashed] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  // Slash & Spread state
  const [slashStart, setSlashStart] = useState<MmPoint | null>(null);
  const [slashEnd, setSlashEnd] = useState<MmPoint | null>(null);
  const [slashShiftMm, setSlashShiftMm] = useState<number>(20);

  // Segment Curve Edit state (Neckline / Armhole / Hem)
  const [segPathId, setSegPathId] = useState<string | null>(null);
  const [segIdxA, setSegIdxA] = useState<number | null>(null);
  const [segIdxB, setSegIdxB] = useState<number | null>(null);
  const [segBulgeMm, setSegBulgeMm] = useState<number>(0);

  // Allowance generator state
  const [allowanceMm, setAllowanceMm] = useState<number>(10);

  // 60 FPS Canvas camera (pan & zoom)
  const camRef = useRef<{ x: number; y: number; scale: number }>({ x: 30, y: 30, scale: 0.7 });
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; ox: number; oy: number }>({
    active: false,
    sx: 0,
    sy: 0,
    ox: 0,
    oy: 0,
  });

  // Sync when a new PatternDocument is pushed from BasePatternBuilder
  useEffect(() => {
    if (!initialDocument) return;
    Promise.resolve().then(() => {
      setDoc(initialDocument);
      setUndoStack([]);
      camRef.current = { x: 24, y: 24, scale: Math.min(1.2, 320 / Math.max(200, initialDocument.widthMm)) };
    });
  }, [initialDocument]);

  // Auto-parse currently open PDF from Projector if provided
  useEffect(() => {
    if (!initialPdfBytes || doc) return;
    let cancelled = false;
    const copy = new Uint8Array(initialPdfBytes);
    Promise.resolve()
      .then(() => {
        if (cancelled) return null;
        setLoading(true);
        setError('');
        return pdfjsLib.getDocument({ data: copy }).promise;
      })
      .then((pdf) => {
        if (!pdf || cancelled) return null;
        return parsePdfPageToPatternDocument(pdf, 1, initialPdfName || 'PDF Выкройка');
      })
      .then((parsed) => {
        if (!cancelled && parsed) {
          setDoc(parsed);
          camRef.current = { x: 24, y: 24, scale: Math.min(1.2, 320 / Math.max(200, parsed.widthMm)) };
        }
      })
      .catch(() => {
        if (!cancelled) setError('Не удалось извлечь векторные линии из PDF (возможно, это скан/растр).');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialPdfBytes, initialPdfName, doc]);

  const uniqueColors = useMemo(() => {
    if (!doc) return [];
    return Array.from(new Set(doc.paths.map((p) => p.strokeColor)));
  }, [doc]);

  // Compute live arc length & delta for Segment Editor
  const segmentPreview = useMemo(() => {
    if (!doc || !segPathId || segIdxA === null || segIdxB === null) return null;
    const target = doc.paths.find((p) => p.id === segPathId);
    if (!target) return null;
    const pts = flattenCommandsToPoints(target.commands, 12);
    const lo = Math.min(segIdxA, segIdxB);
    const hi = Math.max(segIdxA, segIdxB);
    if (hi - lo < 1) return null;

    const origSlice = pts.slice(lo, hi + 1);
    const origLenMm = computePolylineLengthMm(origSlice);

    const a = pts[lo];
    const b = pts[hi];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const chord = Math.hypot(dx, dy) || 1;
    const nx = -dy / chord;
    const ny = dx / chord;

    const deformedSlice = origSlice.map((pt, idx) => {
      const t = idx / (origSlice.length - 1);
      const weight = Math.sin(Math.PI * t);
      return {
        x: pt.x + nx * segBulgeMm * weight,
        y: pt.y + ny * segBulgeMm * weight,
      };
    });

    const newLenMm = computePolylineLengthMm(deformedSlice);
    return {
      lo,
      hi,
      origLenMm,
      newLenMm,
      deltaMm: newLenMm - origLenMm,
      deformedSlice,
    };
  }, [doc, segPathId, segIdxA, segIdxB, segBulgeMm]);

  // Canvas2D 60fps Renderer
  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !doc) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#FAF8F5';
    ctx.fillRect(0, 0, rect.width, rect.height);

    const { x: cx, y: cy, scale } = camRef.current;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // Draw subtle 50mm (5cm) background grid
    ctx.strokeStyle = '#EAE4DC';
    ctx.lineWidth = 1 / scale;
    for (let gx = 0; gx <= doc.widthMm; gx += 50) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, doc.heightMm);
      ctx.stroke();
    }
    for (let gy = 0; gy <= doc.heightMm; gy += 50) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(doc.widthMm, gy);
      ctx.stroke();
    }

    // Draw visible paths
    for (const p of doc.paths) {
      if (hiddenLayers.has(p.layerId)) continue;
      if (hiddenColors.has(p.strokeColor)) continue;
      if (hideDashed && p.dashed) continue;

      const pts = flattenCommandsToPoints(p.commands, 12);
      if (pts.length < 2) continue;

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      if (p.closed) ctx.closePath();

      ctx.strokeStyle = p.id === segPathId ? '#C85A3F' : p.strokeColor;
      ctx.lineWidth = (p.id === segPathId ? 2.4 : 1.3) / scale;
      ctx.setLineDash(p.dashed ? [6 / scale, 4 / scale] : []);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Draw Slash & Spread cut line
    if (slashStart && slashEnd) {
      ctx.beginPath();
      ctx.moveTo(slashStart.x, slashStart.y);
      ctx.lineTo(slashEnd.x, slashEnd.y);
      ctx.strokeStyle = '#C85A3F';
      ctx.lineWidth = 2.5 / scale;
      ctx.setLineDash([8 / scale, 5 / scale]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Draw Segment Edit deformed preview
    if (segmentPreview) {
      ctx.beginPath();
      const s = segmentPreview.deformedSlice;
      ctx.moveTo(s[0].x, s[0].y);
      for (let i = 1; i < s.length; i++) ctx.lineTo(s[i].x, s[i].y);
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 3 / scale;
      ctx.stroke();

      for (const pt of [s[0], s[s.length - 1]]) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 5 / scale, 0, Math.PI * 2);
        ctx.fillStyle = '#2563EB';
        ctx.fill();
      }
    }

    ctx.restore();
  }, [doc, hiddenLayers, hiddenColors, hideDashed, slashStart, slashEnd, segPathId, segmentPreview]);

  useEffect(() => {
    drawCanvas();
  }, [drawCanvas]);

  const screenToMm = (clientX: number, clientY: number): MmPoint => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: (clientX - rect.left - camRef.current.x) / camRef.current.scale,
      y: (clientY - rect.top - camRef.current.y) / camRef.current.scale,
    };
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setError('');
    try {
      const lower = file.name.toLowerCase();
      let parsed: PatternDocument;
      if (lower.endsWith('.svg')) {
        const text = await file.text();
        parsed = parseSvgToPatternDocument(text, file.name.replace(/\.svg$/i, ''));
      } else if (lower.endsWith('.dxf')) {
        const text = await file.text();
        parsed = parseDxfToPatternDocument(text, file.name.replace(/\.dxf$/i, ''));
      } else if (lower.endsWith('.plt') || lower.endsWith('.hpgl')) {
        const text = await file.text();
        parsed = parsePltToPatternDocument(text, file.name.replace(/\.(plt|hpgl)$/i, ''));
      } else if (/\.(png|jpe?g|webp|bmp)$/i.test(lower)) {
        parsed = await vectorizeImageFileToPatternDocument(file, 400);
      } else {
        const buf = await file.arrayBuffer();
        const rawBytes = new Uint8Array(buf);
        const savedBytes = new Uint8Array(rawBytes);
        const pdf = await pdfjsLib.getDocument({ data: rawBytes }).promise;
        const baseName = file.name.replace(/\.pdf$/i, '');

        if (pdf.numPages > 1) {
          const { plan } = await analyzeMultiPagePdf(pdf);
          setMultiPdfDoc(pdf);
          setMultiPdfBytes(savedBytes);
          setMultiPdfName(file.name);
          setMultiPlan(plan);

          if (plan.autoConfidence === 'high') {
            const assembledBytes = await assemblePagesToSinglePdf(savedBytes, plan);
            const assembledPdf = await pdfjsLib.getDocument({ data: new Uint8Array(assembledBytes) }).promise;
            parsed = await parsePdfPageToPatternDocument(assembledPdf, 1, `${baseName} (собрано ${pdf.numPages} стр.)`);
          } else {
            // Cannot reliably auto-assemble -> open interactive manual sheet layout modal!
            setShowAssembler(true);
            parsed = await parsePdfPageToPatternDocument(pdf, 1, baseName);
          }
        } else {
          setMultiPdfDoc(null);
          setMultiPdfBytes(null);
          setMultiPlan(null);
          parsed = await parsePdfPageToPatternDocument(pdf, 1, baseName);
        }
      }
      if (parsed.paths.length === 0) {
        setError('В файле не найдено контуров. Попробуйте файл с более контрастными линиями.');
      }
      setDoc(parsed);
      setUndoStack([]);
      setScalePctX(100);
      setScalePctY(100);
      camRef.current = { x: 24, y: 24, scale: Math.min(1.2, 320 / Math.max(200, parsed.widthMm)) };
    } catch {
      setError('Не удалось разобрать файл. Поддерживаются PDF, SVG, DXF, PLT/HPGL, PNG, JPG, WebP.');
    } finally {
      setLoading(false);
    }
  };

  const handleApplyScale = () => {
    if (!doc) return;
    const fx = Math.max(0.2, Math.min(5, scalePctX / 100));
    const fy = Math.max(0.2, Math.min(5, scalePctY / 100));
    if (Math.abs(fx - 1) < 0.001 && Math.abs(fy - 1) < 0.001) return;
    pushUndo(doc);
    const scaledPaths: PatternPath[] = doc.paths.map((p) => ({
      ...p,
      commands: p.commands.map((c): PathCommand => {
        if (c.type === 'Z') return c;
        if (c.type === 'M' || c.type === 'L') return { ...c, x: c.x * fx, y: c.y * fy };
        if (c.type === 'Q') return { ...c, cpx: c.cpx * fx, cpy: c.cpy * fy, x: c.x * fx, y: c.y * fy };
        return {
          ...c,
          cp1x: c.cp1x * fx,
          cp1y: c.cp1y * fy,
          cp2x: c.cp2x * fx,
          cp2y: c.cp2y * fy,
          x: c.x * fx,
          y: c.y * fy,
        };
      }),
    }));
    setDoc({
      ...doc,
      widthMm: doc.widthMm * fx,
      heightMm: doc.heightMm * fy,
      paths: scaledPaths,
    });
    setScalePctX(100);
    setScalePctY(100);
  };

  const handleDownloadVector = (format: 'svg' | 'dxf') => {
    if (!doc) return;
    const filteredDoc: PatternDocument = {
      ...doc,
      paths: doc.paths.filter(
        (p) => !hiddenLayers.has(p.layerId) && !hiddenColors.has(p.strokeColor) && !(hideDashed && p.dashed)
      ),
    };
    const content = format === 'svg' ? patternDocumentToSvgString(filteredDoc) : patternDocumentToDxfString(filteredDoc);
    const mime = format === 'svg' ? 'image/svg+xml' : 'application/dxf';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.title || 'pattern'}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pushUndo = (current: PatternDocument) => {
    setUndoStack((prev) => [...prev.slice(-10), current]);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setDoc(prev);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!doc) return;
    const ptMm = screenToMm(e.clientX, e.clientY);

    if (tool === 'pan') {
      dragRef.current = {
        active: true,
        sx: e.clientX,
        sy: e.clientY,
        ox: camRef.current.x,
        oy: camRef.current.y,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } else if (tool === 'slash') {
      setSlashStart(ptMm);
      setSlashEnd(ptMm);
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } else if (tool === 'segment' || tool === 'allowance') {
      // Find nearest visible path & vertex
      let bestPath: PatternPath | null = null;
      let bestIdx = 0;
      let bestDist = Infinity;

      for (const p of doc.paths) {
        if (hiddenLayers.has(p.layerId) || hiddenColors.has(p.strokeColor) || (hideDashed && p.dashed)) {
          continue;
        }
        const pts = flattenCommandsToPoints(p.commands, 12);
        for (let i = 0; i < pts.length; i++) {
          const d = Math.hypot(pts[i].x - ptMm.x, pts[i].y - ptMm.y);
          if (d < bestDist) {
            bestDist = d;
            bestPath = p;
            bestIdx = i;
          }
        }
      }

      if (!bestPath || bestDist > 30 / camRef.current.scale) return;

      if (tool === 'allowance') {
        const offsets = offsetClosedPathMm(bestPath.commands, allowanceMm);
        if (offsets.length > 0) {
          pushUndo(doc);
          const added: PatternPath[] = offsets.map((cmds, j) => ({
            id: `sa-${Date.now()}-${j}`,
            layerId: bestPath!.layerId,
            pieceId: bestPath!.pieceId,
            role: 'seam_allowance',
            strokeColor: '#4B6B58',
            strokeWidthMm: 0.6,
            dashed: true,
            closed: true,
            commands: cmds,
          }));
          setDoc({ ...doc, paths: [...doc.paths, ...added] });
        }
        return;
      }

      // Segment edit: select 2 points on same path
      if (segPathId !== bestPath.id || segIdxA === null || segIdxB !== null) {
        setSegPathId(bestPath.id);
        setSegIdxA(bestIdx);
        setSegIdxB(null);
        setSegBulgeMm(0);
      } else {
        setSegIdxB(bestIdx);
        setSegBulgeMm(0);
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (tool === 'pan' && dragRef.current.active) {
      camRef.current.x = dragRef.current.ox + (e.clientX - dragRef.current.sx);
      camRef.current.y = dragRef.current.oy + (e.clientY - dragRef.current.sy);
      drawCanvas();
    } else if (tool === 'slash' && slashStart) {
      setSlashEnd(screenToMm(e.clientX, e.clientY));
    }
  };

  const onPointerUp = () => {
    dragRef.current.active = false;
  };

  const handleApplySlash = () => {
    if (!doc || !slashStart || !slashEnd) return;
    pushUndo(doc);
    setDoc(applySlashAndSpread(doc, slashStart, slashEnd, slashShiftMm, hiddenColors, hiddenLayers));
    setSlashStart(null);
    setSlashEnd(null);
  };

  const handleApplySegmentDeform = () => {
    if (!doc || !segPathId || !segmentPreview) return;
    pushUndo(doc);
    const updated = doc.paths.map((p) => {
      if (p.id !== segPathId) return p;
      const pts = flattenCommandsToPoints(p.commands, 12);
      const nextPts = [
        ...pts.slice(0, segmentPreview.lo),
        ...segmentPreview.deformedSlice,
        ...pts.slice(segmentPreview.hi + 1),
      ];
      const cmds: PathCommand[] = nextPts.map((pt, i) =>
        i === 0 ? { type: 'M', x: pt.x, y: pt.y } : { type: 'L', x: pt.x, y: pt.y }
      );
      if (p.closed) cmds.push({ type: 'Z' });
      return { ...p, commands: cmds };
    });
    setDoc({ ...doc, paths: updated });
    setSegIdxA(null);
    setSegIdxB(null);
    setSegBulgeMm(0);
  };

  const handleExport = async (openPrint: boolean) => {
    if (!doc) return;
    const filteredDoc: PatternDocument = {
      ...doc,
      paths: doc.paths.filter(
        (p) => !hiddenLayers.has(p.layerId) && !hiddenColors.has(p.strokeColor) && !(hideDashed && p.dashed)
      ),
    };
    const pdfBytes = await exportPatternDocumentToPdf(filteredDoc);
    onExportToProjector(`${doc.title}-edited.pdf`, pdfBytes, openPrint);
  };

  return (
    <div className="space-y-3.5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C85A3F] text-white text-xs font-medium hover:bg-[#B24D34] cursor-pointer transition">
            <Upload className="w-4 h-4" />
            Открыть PDF / SVG / DXF / PLT / Фото
            <input
              type="file"
              accept=".pdf,.svg,.dxf,.plt,.hpgl,.png,.jpg,.jpeg,.webp,application/pdf,image/svg+xml,image/*"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          {multiPdfDoc && multiPlan && (
            <button
              onClick={() => setShowAssembler(true)}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-semibold"
            >
              Раскладка листов ({multiPdfDoc.numPages} стр.)
            </button>
          )}
          {doc && (
            <>
              <button
                onClick={() => setShowFilters((v) => !v)}
                className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-xs font-medium ${
                  showFilters ? 'bg-[#1F1D1B] text-white border-[#1F1D1B]' : 'bg-white border-[#EAE4DC]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Фильтр линий ({doc.paths.length})
              </button>
              <button
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-[#EAE4DC] text-xs font-medium disabled:opacity-40"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Отмена
              </button>
            </>
          )}
        </div>

        {doc && (
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => handleExport(false)}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#1F1D1B] text-white text-xs font-medium"
            >
              <Projector className="w-3.5 h-3.5" /> В Проектор 1:1
            </button>
            <button
              onClick={() => handleExport(true)}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#4B6B58] text-white text-xs font-medium"
            >
              <Printer className="w-3.5 h-3.5" /> Нарезка A4
            </button>
            <button
              onClick={() => handleDownloadVector('svg')}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white border border-[#DDD5C9] text-[#1F1D1B] text-xs font-medium"
              title="Скачать вектор SVG"
            >
              <Download className="w-3.5 h-3.5" /> SVG
            </button>
            <button
              onClick={() => handleDownloadVector('dxf')}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white border border-[#DDD5C9] text-[#1F1D1B] text-xs font-medium"
              title="Скачать AutoCAD DXF"
            >
              <Download className="w-3.5 h-3.5" /> DXF
            </button>
          </div>
        )}
      </div>

      {/* Visibility Filters (OCG Layers, Stroke Colors, Dashed) */}
      {doc && showFilters && (
        <div className="bg-white border border-[#EAE4DC] rounded-2xl p-3.5 space-y-2.5 text-xs">
          <div className="font-bold text-[#1F1D1B]">
            Фильтрация контуров (отключите лишние размеры по цвету или слою)
          </div>
          {uniqueColors.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {uniqueColors.map((col) => {
                const hidden = hiddenColors.has(col);
                return (
                  <button
                    key={col}
                    onClick={() => {
                      const next = new Set(hiddenColors);
                      if (hidden) next.delete(col);
                      else next.add(col);
                      setHiddenColors(next);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${
                      hidden ? 'opacity-40 line-through bg-[#FAF8F5]' : 'bg-white border-[#DDD5C9]'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full border border-black/20" style={{ backgroundColor: col }} />
                    {col}
                  </button>
                );
              })}
              <button
                onClick={() => setHideDashed((v) => !v)}
                className={`px-2.5 py-1 rounded-lg border ${
                  hideDashed ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-white border-[#DDD5C9]'
                }`}
              >
                {hideDashed ? 'Пунктир скрыт' : 'Скрыть пунктир'}
              </button>
            </div>
          )}
          {doc.layers.length > 1 && (
            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#F0EAE2]">
              {doc.layers.map((l) => {
                const hidden = hiddenLayers.has(l.id);
                return (
                  <button
                    key={l.id}
                    onClick={() => {
                      const next = new Set(hiddenLayers);
                      if (hidden) next.delete(l.id);
                      else next.add(l.id);
                      setHiddenLayers(next);
                    }}
                    className={`px-2.5 py-1 rounded-lg border ${
                      hidden ? 'opacity-40 line-through bg-[#FAF8F5]' : 'bg-[#4B6B58]/10 border-[#4B6B58]/30'
                    }`}
                  >
                    {l.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tool Selector */}
      {doc && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 bg-[#EFEAE2] p-1 rounded-xl text-xs">
          {(
            [
              ['pan', 'Перемещение', Move],
              ['scale', 'Размер X / Y', Maximize2],
              ['slash', 'Разрежь и раздвинь', Scissors],
              ['segment', 'Правка участка', Sliders],
              ['allowance', 'Припуск (Clipper)', Plus],
            ] as [EditorTool, string, typeof Move][]
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setTool(id)}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg font-medium transition ${
                tool === id ? 'bg-white text-[#1F1D1B] shadow-xs' : 'text-[#6E675F]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Active Tool Controls */}
      {doc && tool === 'scale' && (
        <div className="bg-white border border-[#C85A3F]/30 rounded-2xl p-3.5 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#1F1D1B]">
              Текущий размер поля: {(doc.widthMm / 10).toFixed(1)} × {(doc.heightMm / 10).toFixed(1)} см
            </span>
            <button
              onClick={handleApplyScale}
              className="px-3.5 py-1.5 rounded-lg bg-[#C85A3F] text-white font-medium"
            >
              Применить масштаб
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between mb-1">
                <span>Ширина (X — обхваты)</span>
                <span className="font-mono font-bold text-[#C85A3F]">{scalePctX}%</span>
              </div>
              <input
                type="range"
                min="60"
                max="150"
                step="1"
                value={scalePctX}
                onChange={(e) => setScalePctX(Number(e.target.value))}
                className="w-full accent-[#C85A3F]"
              />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <span>Длина (Y — рост)</span>
                <span className="font-mono font-bold text-[#4B6B58]">{scalePctY}%</span>
              </div>
              <input
                type="range"
                min="60"
                max="150"
                step="1"
                value={scalePctY}
                onChange={(e) => setScalePctY(Number(e.target.value))}
                className="w-full accent-[#4B6B58]"
              />
            </div>
          </div>
        </div>
      )}

      {doc && tool === 'slash' && (
        <div className="bg-white border border-[#C85A3F]/30 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-[#4A453F]">
            Проведите линию разреза по детали, затем задайте сдвиг (мм):
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              value={slashShiftMm}
              onChange={(e) => setSlashShiftMm(Number(e.target.value) || 0)}
              className="w-20 rounded-lg border border-[#DDD5C9] bg-[#FAF8F5] px-2 py-1 font-mono font-bold"
            />
            <span>мм</span>
            <button
              disabled={!slashStart || !slashEnd}
              onClick={handleApplySlash}
              className="px-3.5 py-1.5 rounded-lg bg-[#C85A3F] text-white font-medium disabled:opacity-40"
            >
              Применить раздвижку
            </button>
          </div>
        </div>
      )}

      {doc && tool === 'segment' && (
        <div className="bg-white border border-blue-200 rounded-2xl p-3.5 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[#4A453F]">
              {!segmentPreview
                ? 'Тапните две точки на контуре (горловина / пройма / низ), чтобы выделить участок'
                : `Длина дуги: ${(segmentPreview.newLenMm / 10).toFixed(1)} см (${
                    segmentPreview.deltaMm >= 0 ? '+' : ''
                  }${(segmentPreview.deltaMm / 10).toFixed(1)} см)`}
            </span>
            {segmentPreview && (
              <button
                onClick={handleApplySegmentDeform}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white font-medium"
              >
                Применить правку
              </button>
            )}
          </div>
          {segmentPreview && (
            <div className="flex items-center gap-3">
              <span>Смещение:</span>
              <input
                type="range"
                min="-50"
                max="50"
                step="1"
                value={segBulgeMm}
                onChange={(e) => setSegBulgeMm(Number(e.target.value))}
                className="flex-1 accent-blue-600"
              />
              <span className="font-mono font-bold w-14 text-right">{segBulgeMm} мм</span>
            </div>
          )}
        </div>
      )}

      {doc && tool === 'allowance' && (
        <div className="bg-white border border-[#4B6B58]/30 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span>Тапните по замкнутому контуру детали, чтобы добавить припуск через Clipper2:</span>
          <div className="flex gap-1.5">
            {[7, 10, 15].map((mm) => (
              <button
                key={mm}
                onClick={() => setAllowanceMm(mm)}
                className={`px-3 py-1 rounded-lg font-semibold border ${
                  allowanceMm === mm ? 'bg-[#4B6B58] text-white border-[#4B6B58]' : 'bg-[#FAF8F5] border-[#DDD5C9]'
                }`}
              >
                {mm} мм
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* 60fps Canvas2D Surface */}
      <div className="relative rounded-2xl border border-[#EAE4DC] bg-[#FAF8F5] overflow-hidden h-[58vh] min-h-[380px]">
        {loading && (
          <div className="absolute inset-0 bg-black/30 z-20 flex items-center justify-center text-white text-sm font-medium">
            Извлечение векторных контуров (мм)…
          </div>
        )}

        {!doc && !loading && (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-2">
            <Scissors className="w-8 h-8 text-[#C85A3F]" />
            <div className="font-bold text-sm text-[#1F1D1B]">
              Векторный редактор чужих PDF / SVG выкроек
            </div>
            <p className="text-xs text-[#6E675F] max-w-sm">
              Загрузите векторный PDF или SVG — приложение извлечёт контуры в реальных миллиметрах, позволит скрыть лишние размеры, разрезать и раздвинуть деталь, поправить горловину/пройму и добавить припуски.
            </p>
          </div>
        )}

        {doc && (
          <>
            <div className="absolute bottom-3 right-3 z-10 flex gap-1.5">
              <button
                onClick={() => {
                  camRef.current.scale = Math.max(0.15, camRef.current.scale * 0.8);
                  drawCanvas();
                }}
                className="px-2.5 py-1 rounded-lg bg-[#1F1D1B] text-white text-xs font-bold"
              >
                −
              </button>
              <button
                onClick={() => {
                  camRef.current.scale = Math.min(5, camRef.current.scale * 1.25);
                  drawCanvas();
                }}
                className="px-2.5 py-1 rounded-lg bg-[#1F1D1B] text-white text-xs font-bold"
              >
                +
              </button>
            </div>
            <canvas
              ref={canvasRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              className="w-full h-full block touch-none cursor-crosshair"
            />
          </>
        )}
      </div>

      {showAssembler && multiPdfDoc && multiPdfBytes && multiPlan && (
        <PdfSheetAssemblerModal
          pdfDoc={multiPdfDoc}
          sourcePdfBytes={multiPdfBytes}
          fileName={multiPdfName || 'pattern.pdf'}
          initialPlan={multiPlan}
          onClose={() => setShowAssembler(false)}
          onAssembledToProjector={(name, bytes) => onExportToProjector(name, bytes, false)}
          onAssembledToEditor={async (name, bytes) => {
            setLoading(true);
            setError('');
            try {
              const assembledPdf = await pdfjsLib.getDocument({ data: new Uint8Array(bytes) }).promise;
              const parsed = await parsePdfPageToPatternDocument(assembledPdf, 1, name.replace(/\.pdf$/i, ''));
              setDoc(parsed);
              setUndoStack([]);
              camRef.current = { x: 24, y: 24, scale: Math.min(1.2, 320 / Math.max(200, parsed.widthMm)) };
            } catch {
              setError('Не удалось векторизовать собранный PDF.');
            } finally {
              setLoading(false);
            }
          }}
        />
      )}
    </div>
  );
}
