import * as pdfjsLib from 'pdfjs-dist';
import type {
  MmPoint,
  PathCommand,
  PatternDocument,
  PatternLayer,
  PatternPath,
} from '../types/patternDocument';
import { flattenCommandsToPoints } from './patternGeometry';
import { vectorizeCanvasToPatternDocument } from './patternFormatParsers';

const PT_TO_MM = 25.4 / 72;
const STITCH_TOLERANCE_MM = 0.25;

type Matrix6 = [number, number, number, number, number, number];

function mulMatrix(m1: Matrix6, m2: Matrix6): Matrix6 {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMatrix(m: Matrix6, x: number, y: number): MmPoint {
  return {
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const to255 = (v: number) => Math.max(0, Math.min(255, Math.round(v > 1 ? v : v * 255)));
  return (
    '#' +
    [to255(r), to255(g), to255(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Chain-stitch broken vector segments sharing the same layer/color/dash within tolerance (0.25 mm)
 */
function chainStitchPaths(rawPaths: PatternPath[]): PatternPath[] {
  const groups = new Map<string, PatternPath[]>();
  for (const p of rawPaths) {
    const key = `${p.layerId}|${p.strokeColor}|${p.dashed ? '1' : '0'}`;
    const arr = groups.get(key) || [];
    arr.push(p);
    groups.set(key, arr);
  }

  const stitched: PatternPath[] = [];
  let seq = 1;

  for (const groupPaths of groups.values()) {
    const chains: { pts: MmPoint[]; meta: PatternPath; closed: boolean }[] = [];

    for (const p of groupPaths) {
      const pts = flattenCommandsToPoints(p.commands, 12);
      if (pts.length < 2) continue;
      if (p.closed) {
        chains.push({ pts, meta: p, closed: true });
        continue;
      }

      const start = pts[0];
      const end = pts[pts.length - 1];
      let merged = false;

      for (const ch of chains) {
        if (ch.closed) continue;
        const cStart = ch.pts[0];
        const cEnd = ch.pts[ch.pts.length - 1];

        if (Math.hypot(cEnd.x - start.x, cEnd.y - start.y) <= STITCH_TOLERANCE_MM) {
          ch.pts.push(...pts.slice(1));
          merged = true;
          break;
        }
        if (Math.hypot(cEnd.x - end.x, cEnd.y - end.y) <= STITCH_TOLERANCE_MM) {
          ch.pts.push(...pts.slice(0, -1).reverse());
          merged = true;
          break;
        }
        if (Math.hypot(cStart.x - end.x, cStart.y - end.y) <= STITCH_TOLERANCE_MM) {
          ch.pts.unshift(...pts.slice(0, -1));
          merged = true;
          break;
        }
        if (Math.hypot(cStart.x - start.x, cStart.y - start.y) <= STITCH_TOLERANCE_MM) {
          ch.pts.unshift(...pts.slice(1).reverse());
          merged = true;
          break;
        }
      }

      if (!merged) {
        chains.push({ pts: [...pts], meta: p, closed: false });
      }
    }

    for (const ch of chains) {
      if (ch.pts.length < 2) continue;
      const first = ch.pts[0];
      const last = ch.pts[ch.pts.length - 1];
      const isClosed =
        ch.closed || (ch.pts.length >= 3 && Math.hypot(first.x - last.x, first.y - last.y) <= 0.5);

      const commands: PathCommand[] = ch.pts.map((pt, i) =>
        i === 0 ? { type: 'M', x: pt.x, y: pt.y } : { type: 'L', x: pt.x, y: pt.y }
      );
      if (isClosed) commands.push({ type: 'Z' });

      stitched.push({
        ...ch.meta,
        id: `vec-${seq++}`,
        closed: isClosed,
        commands,
      });
    }
  }

  return stitched;
}

/**
 * Extracts vector paths from a PDF page via pdfjs-dist `getOperatorList()`,
 * converts PDF points to millimeters, tracks stroke colors, dashes, and OCG layers,
 * and stitches fragmented segments into continuous contours.
 */
export async function parsePdfPageToPatternDocument(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNum: number,
  title = 'PDF Выкройка'
): Promise<PatternDocument> {
  const page = await pdfDoc.getPage(pageNum);
  const vp = page.getViewport({ scale: 1 });
  const widthMm = vp.width * PT_TO_MM;
  const heightMm = vp.height * PT_TO_MM;

  const opList = await page.getOperatorList();
  const OPS = pdfjsLib.OPS;

  const stateStack: { ctm: Matrix6; strokeColor: string; lineWidth: number; dashed: boolean }[] = [];
  let ctm: Matrix6 = [1, 0, 0, 1, 0, 0];
  let strokeColor = '#1F1D1B';
  let lineWidth = 0.6;
  let dashed = false;

  const layerStack: string[] = ['default'];
  const layersMap = new Map<string, PatternLayer>();
  layersMap.set('default', { id: 'default', name: 'Основной слой', color: '#1F1D1B', visible: true });

  const rawPaths: PatternPath[] = [];
  let pendingCommands: PathCommand[] = [];
  let idxCounter = 0;

  const toMm = (px: number, py: number): MmPoint => {
    const t = applyMatrix(ctm, px, py);
    return {
      x: t.x * PT_TO_MM,
      y: heightMm - t.y * PT_TO_MM,
    };
  };

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i];

    if (fn === OPS.save) {
      stateStack.push({ ctm: [...ctm] as Matrix6, strokeColor, lineWidth, dashed });
    } else if (fn === OPS.restore) {
      const prev = stateStack.pop();
      if (prev) {
        ctm = prev.ctm;
        strokeColor = prev.strokeColor;
        lineWidth = prev.lineWidth;
        dashed = prev.dashed;
      }
    } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
      ctm = mulMatrix(ctm, args as Matrix6);
    } else if (fn === OPS.setStrokeRGBColor && Array.isArray(args)) {
      strokeColor = rgbToHex(args[0] || 0, args[1] || 0, args[2] || 0);
    } else if (fn === OPS.setStrokeGray && Array.isArray(args)) {
      const g = args[0] ?? 0;
      strokeColor = rgbToHex(g, g, g);
    } else if (fn === OPS.setStrokeCMYKColor && Array.isArray(args)) {
      const [c, m, y, k] = args;
      strokeColor = rgbToHex((1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k));
    } else if (fn === OPS.setLineWidth && Array.isArray(args)) {
      lineWidth = Math.max(0.2, (Number(args[0]) || 1) * PT_TO_MM);
    } else if (fn === OPS.setDash && Array.isArray(args)) {
      const dashArr = args[0];
      dashed = Array.isArray(dashArr) && dashArr.length > 0;
    } else if (fn === OPS.beginMarkedContentProps && Array.isArray(args)) {
      const props = args[1];
      const ocgId = typeof props === 'object' && props?.id ? String(props.id) : null;
      if (ocgId) {
        layerStack.push(ocgId);
        if (!layersMap.has(ocgId)) {
          layersMap.set(ocgId, {
            id: ocgId,
            name: props?.name ? String(props.name) : `Слой ${ocgId}`,
            color: strokeColor,
            visible: true,
          });
        }
      }
    } else if (fn === OPS.endMarkedContent) {
      if (layerStack.length > 1) layerStack.pop();
    } else if (fn === OPS.constructPath && Array.isArray(args)) {
      const subOps = args[0] as number[];
      const coords = args[1] as number[];
      let ci = 0;
      const cmds: PathCommand[] = [];

      for (const sop of subOps) {
        if (sop === OPS.moveTo) {
          const p = toMm(coords[ci++], coords[ci++]);
          cmds.push({ type: 'M', x: p.x, y: p.y });
        } else if (sop === OPS.lineTo) {
          const p = toMm(coords[ci++], coords[ci++]);
          cmds.push({ type: 'L', x: p.x, y: p.y });
        } else if (sop === OPS.curveTo) {
          const p1 = toMm(coords[ci++], coords[ci++]);
          const p2 = toMm(coords[ci++], coords[ci++]);
          const p3 = toMm(coords[ci++], coords[ci++]);
          cmds.push({ type: 'C', cp1x: p1.x, cp1y: p1.y, cp2x: p2.x, cp2y: p2.y, x: p3.x, y: p3.y });
        } else if (sop === OPS.curveTo2 || sop === OPS.curveTo3) {
          const p1 = toMm(coords[ci++], coords[ci++]);
          const p2 = toMm(coords[ci++], coords[ci++]);
          cmds.push({ type: 'Q', cpx: p1.x, cpy: p1.y, x: p2.x, y: p2.y });
        } else if (sop === OPS.rectangle) {
          const rx = coords[ci++];
          const ry = coords[ci++];
          const rw = coords[ci++];
          const rh = coords[ci++];
          const p1 = toMm(rx, ry);
          const p2 = toMm(rx + rw, ry);
          const p3 = toMm(rx + rw, ry + rh);
          const p4 = toMm(rx, ry + rh);
          cmds.push(
            { type: 'M', x: p1.x, y: p1.y },
            { type: 'L', x: p2.x, y: p2.y },
            { type: 'L', x: p3.x, y: p3.y },
            { type: 'L', x: p4.x, y: p4.y },
            { type: 'Z' }
          );
        } else if (sop === OPS.closePath) {
          cmds.push({ type: 'Z' });
        }
      }
      pendingCommands.push(...cmds);
    } else if (
      fn === OPS.stroke ||
      fn === OPS.closeStroke ||
      fn === OPS.fillStroke ||
      fn === OPS.eoFillStroke ||
      fn === OPS.closeFillStroke ||
      fn === OPS.closeEOFillStroke
    ) {
      if (pendingCommands.length >= 2) {
        const closed =
          fn === OPS.closeStroke ||
          fn === OPS.closeFillStroke ||
          fn === OPS.closeEOFillStroke ||
          pendingCommands[pendingCommands.length - 1].type === 'Z';
        rawPaths.push({
          id: `raw-${idxCounter++}`,
          layerId: layerStack[layerStack.length - 1],
          pieceId: 'imported',
          role: 'contour',
          strokeColor,
          strokeWidthMm: lineWidth,
          dashed,
          closed,
          commands: pendingCommands,
        });
      }
      pendingCommands = [];
    } else if (fn === OPS.fill || fn === OPS.eoFill || fn === OPS.endPath) {
      pendingCommands = [];
    }
  }

  const stitched = chainStitchPaths(rawPaths);

  // Automatic Raster-to-Vector fallback if PDF is a scan / image-based PDF!
  if (stitched.length < 3 && typeof document !== 'undefined') {
    const renderScale = Math.min(2, 1200 / Math.max(1, vp.width, vp.height));
    const renderVp = page.getViewport({ scale: renderScale });
    const offscreen = document.createElement('canvas');
    offscreen.width = Math.round(renderVp.width);
    offscreen.height = Math.round(renderVp.height);
    const offCtx = offscreen.getContext('2d');
    if (offCtx) {
      offCtx.fillStyle = '#FFFFFF';
      offCtx.fillRect(0, 0, offscreen.width, offscreen.height);
      await page.render({ canvasContext: offCtx, viewport: renderVp, canvas: offscreen }).promise;
      return vectorizeCanvasToPatternDocument(offscreen, widthMm, heightMm, `${title} (авто-вектор)`);
    }
  }

  return {
    id: `pdf-vec-${Date.now()}`,
    title,
    units: 'mm',
    widthMm,
    heightMm,
    layers: Array.from(layersMap.values()),
    pieces: [],
    paths: stitched,
  };
}

/** Full SVG importer into PatternDocument (mm): path (abs+rel), polyline, polygon, line, rect, circle, ellipse */
export function parseSvgToPatternDocument(svgText: string, title = 'SVG Выкройка'): PatternDocument {
  const parser = new DOMParser();
  const xml = parser.parseFromString(svgText, 'image/svg+xml');
  const svgEl = xml.querySelector('svg');
  const vb = (svgEl?.getAttribute('viewBox') || '')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
    .filter((n) => !Number.isNaN(n));

  const parseDimMm = (val: string | null, fallback: number): number => {
    if (!val) return fallback;
    const m = val.trim().match(/^([\d.]+)\s*(mm|cm|in|pt|px)?$/i);
    if (!m) return fallback;
    const num = parseFloat(m[1]);
    const unit = (m[2] || '').toLowerCase();
    if (unit === 'mm') return num;
    if (unit === 'cm') return num * 10;
    if (unit === 'in') return num * 25.4;
    if (unit === 'pt') return num * (25.4 / 72);
    return num * (25.4 / 96);
  };

  const vbW = vb.length >= 4 && vb[2] > 0 ? vb[2] : 500;
  const vbH = vb.length >= 4 && vb[3] > 0 ? vb[3] : 500;
  const widthMm = parseDimMm(svgEl?.getAttribute('width') || null, vbW);
  const heightMm = parseDimMm(svgEl?.getAttribute('height') || null, vbH);
  const scaleX = vbW > 0 ? widthMm / vbW : 1;
  const scaleY = vbH > 0 ? heightMm / vbH : 1;
  const vbMinX = vb.length >= 4 ? vb[0] : 0;
  const vbMinY = vb.length >= 4 ? vb[1] : 0;

  const tx = (x: number) => (x - vbMinX) * scaleX;
  const ty = (y: number) => (y - vbMinY) * scaleY;

  const paths: PatternPath[] = [];
  let idx = 1;

  const pushPath = (cmds: PathCommand[], strokeRaw: string | null, dashed: boolean) => {
    const stroke = strokeRaw && strokeRaw !== 'none' ? (strokeRaw.startsWith('#') ? strokeRaw : '#1F1D1B') : '#1F1D1B';
    if (cmds.length >= 2) {
      paths.push({
        id: `svg-${idx++}`,
        layerId: 'default',
        pieceId: 'imported',
        role: 'contour',
        strokeColor: stroke,
        strokeWidthMm: 0.7,
        dashed,
        closed: cmds[cmds.length - 1].type === 'Z',
        commands: cmds,
      });
    }
  };

  xml.querySelectorAll('path').forEach((el) => {
    const d = el.getAttribute('d') || '';
    const stroke = el.getAttribute('stroke');
    if (stroke === 'none') return;
    const dashed = Boolean(el.getAttribute('stroke-dasharray'));
    const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g) || [];
    const cmds: PathCommand[] = [];
    let i = 0;
    let cur = '';
    let cx = 0;
    let cy = 0;
    let sx = 0;
    let sy = 0;
    while (i < tokens.length) {
      if (/^[a-zA-Z]$/.test(tokens[i])) {
        cur = tokens[i++];
        if (cur === 'Z' || cur === 'z') {
          cmds.push({ type: 'Z' });
          cx = sx;
          cy = sy;
        }
        continue;
      }
      if (cur === 'M' || cur === 'L') {
        cx = Number(tokens[i++]);
        cy = Number(tokens[i++]);
        if (cur === 'M') {
          sx = cx;
          sy = cy;
        }
        cmds.push({ type: cur, x: tx(cx), y: ty(cy) });
        if (cur === 'M') cur = 'L';
      } else if (cur === 'm' || cur === 'l') {
        cx += Number(tokens[i++]);
        cy += Number(tokens[i++]);
        if (cur === 'm') {
          sx = cx;
          sy = cy;
        }
        cmds.push({ type: cur === 'm' ? 'M' : 'L', x: tx(cx), y: ty(cy) });
        if (cur === 'm') cur = 'l';
      } else if (cur === 'H') {
        cx = Number(tokens[i++]);
        cmds.push({ type: 'L', x: tx(cx), y: ty(cy) });
      } else if (cur === 'h') {
        cx += Number(tokens[i++]);
        cmds.push({ type: 'L', x: tx(cx), y: ty(cy) });
      } else if (cur === 'V') {
        cy = Number(tokens[i++]);
        cmds.push({ type: 'L', x: tx(cx), y: ty(cy) });
      } else if (cur === 'v') {
        cy += Number(tokens[i++]);
        cmds.push({ type: 'L', x: tx(cx), y: ty(cy) });
      } else if (cur === 'Q') {
        const cpx = Number(tokens[i++]);
        const cpy = Number(tokens[i++]);
        cx = Number(tokens[i++]);
        cy = Number(tokens[i++]);
        cmds.push({ type: 'Q', cpx: tx(cpx), cpy: ty(cpy), x: tx(cx), y: ty(cy) });
      } else if (cur === 'q') {
        const cpx = cx + Number(tokens[i++]);
        const cpy = cy + Number(tokens[i++]);
        cx += Number(tokens[i++]);
        cy += Number(tokens[i++]);
        cmds.push({ type: 'Q', cpx: tx(cpx), cpy: ty(cpy), x: tx(cx), y: ty(cy) });
      } else if (cur === 'C') {
        const cp1x = Number(tokens[i++]);
        const cp1y = Number(tokens[i++]);
        const cp2x = Number(tokens[i++]);
        const cp2y = Number(tokens[i++]);
        cx = Number(tokens[i++]);
        cy = Number(tokens[i++]);
        cmds.push({
          type: 'C',
          cp1x: tx(cp1x),
          cp1y: ty(cp1y),
          cp2x: tx(cp2x),
          cp2y: ty(cp2y),
          x: tx(cx),
          y: ty(cy),
        });
      } else if (cur === 'c') {
        const cp1x = cx + Number(tokens[i++]);
        const cp1y = cy + Number(tokens[i++]);
        const cp2x = cx + Number(tokens[i++]);
        const cp2y = cy + Number(tokens[i++]);
        cx += Number(tokens[i++]);
        cy += Number(tokens[i++]);
        cmds.push({
          type: 'C',
          cp1x: tx(cp1x),
          cp1y: ty(cp1y),
          cp2x: tx(cp2x),
          cp2y: ty(cp2y),
          x: tx(cx),
          y: ty(cy),
        });
      } else {
        i++;
      }
    }
    pushPath(cmds, stroke, dashed);
  });

  xml.querySelectorAll('polyline, polygon').forEach((el) => {
    const ptsRaw = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
    const cmds: PathCommand[] = [];
    for (let i = 0; i + 1 < ptsRaw.length; i += 2) {
      cmds.push(i === 0 ? { type: 'M', x: tx(ptsRaw[i]), y: ty(ptsRaw[i + 1]) } : { type: 'L', x: tx(ptsRaw[i]), y: ty(ptsRaw[i + 1]) });
    }
    if (el.tagName.toLowerCase() === 'polygon' && cmds.length >= 3) cmds.push({ type: 'Z' });
    pushPath(cmds, el.getAttribute('stroke'), Boolean(el.getAttribute('stroke-dasharray')));
  });

  xml.querySelectorAll('line').forEach((el) => {
    const x1 = Number(el.getAttribute('x1') || 0);
    const y1 = Number(el.getAttribute('y1') || 0);
    const x2 = Number(el.getAttribute('x2') || 0);
    const y2 = Number(el.getAttribute('y2') || 0);
    pushPath(
      [
        { type: 'M', x: tx(x1), y: ty(y1) },
        { type: 'L', x: tx(x2), y: ty(y2) },
      ],
      el.getAttribute('stroke'),
      Boolean(el.getAttribute('stroke-dasharray'))
    );
  });

  xml.querySelectorAll('rect').forEach((el) => {
    const x = Number(el.getAttribute('x') || 0);
    const y = Number(el.getAttribute('y') || 0);
    const w = Number(el.getAttribute('width') || 0);
    const h = Number(el.getAttribute('height') || 0);
    if (w <= 0 || h <= 0 || el.getAttribute('stroke') === 'none') return;
    pushPath(
      [
        { type: 'M', x: tx(x), y: ty(y) },
        { type: 'L', x: tx(x + w), y: ty(y) },
        { type: 'L', x: tx(x + w), y: ty(y + h) },
        { type: 'L', x: tx(x), y: ty(y + h) },
        { type: 'Z' },
      ],
      el.getAttribute('stroke'),
      Boolean(el.getAttribute('stroke-dasharray'))
    );
  });

  return {
    id: `svg-vec-${Date.now()}`,
    title,
    units: 'mm',
    widthMm,
    heightMm,
    layers: [{ id: 'default', name: 'SVG слой', color: '#1F1D1B', visible: true }],
    pieces: [],
    paths,
  };
}
