import * as pdfjsLib from 'pdfjs-dist';
import type {
  MmPoint,
  PathCommand,
  PatternDocument,
  PatternLayer,
  PatternPath,
} from '../types/patternDocument';
import { flattenCommandsToPoints } from './patternGeometry';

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

/** Lightweight SVG importer into PatternDocument (mm) */
export function parseSvgToPatternDocument(svgText: string, title = 'SVG Выкройка'): PatternDocument {
  const parser = new DOMParser();
  const xml = parser.parseFromString(svgText, 'image/svg+xml');
  const svgEl = xml.querySelector('svg');
  const vb = (svgEl?.getAttribute('viewBox') || '0 0 500 500')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const widthMm = vb[2] || 500;
  const heightMm = vb[3] || 500;

  const paths: PatternPath[] = [];
  let idx = 1;

  const pathEls = xml.querySelectorAll('path');
  pathEls.forEach((el) => {
    const d = el.getAttribute('d') || '';
    const stroke = el.getAttribute('stroke') || '#1F1D1B';
    if (stroke === 'none') return;
    const dashed = Boolean(el.getAttribute('stroke-dasharray'));
    const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)/g) || [];
    const cmds: PathCommand[] = [];
    let i = 0;
    let cur = '';
    while (i < tokens.length) {
      if (/^[a-zA-Z]$/.test(tokens[i])) {
        cur = tokens[i++];
        if (cur === 'Z' || cur === 'z') cmds.push({ type: 'Z' });
        continue;
      }
      if (cur === 'M' || cur === 'L') {
        const x = Number(tokens[i++]);
        const y = Number(tokens[i++]);
        cmds.push({ type: cur, x, y });
        if (cur === 'M') cur = 'L';
      } else if (cur === 'Q') {
        const cpx = Number(tokens[i++]);
        const cpy = Number(tokens[i++]);
        const x = Number(tokens[i++]);
        const y = Number(tokens[i++]);
        cmds.push({ type: 'Q', cpx, cpy, x, y });
      } else if (cur === 'C') {
        const cp1x = Number(tokens[i++]);
        const cp1y = Number(tokens[i++]);
        const cp2x = Number(tokens[i++]);
        const cp2y = Number(tokens[i++]);
        const x = Number(tokens[i++]);
        const y = Number(tokens[i++]);
        cmds.push({ type: 'C', cp1x, cp1y, cp2x, cp2y, x, y });
      } else {
        i++;
      }
    }
    if (cmds.length >= 2) {
      paths.push({
        id: `svg-${idx++}`,
        layerId: 'default',
        pieceId: 'imported',
        role: 'contour',
        strokeColor: stroke.startsWith('#') ? stroke : '#1F1D1B',
        strokeWidthMm: 0.7,
        dashed,
        closed: cmds[cmds.length - 1].type === 'Z',
        commands: cmds,
      });
    }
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
