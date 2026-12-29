import type {
  MmPoint,
  PathCommand,
  PatternDocument,
  PatternLayer,
  PatternPath,
} from '../types/patternDocument';
import { flattenCommandsToPoints } from './patternGeometry';

const LAYER_PALETTE = [
  '#C85A3F',
  '#4B6B58',
  '#1F1D1B',
  '#2563EB',
  '#7C3AED',
  '#D97706',
  '#0891B2',
  '#DB2777',
];

function colorForIndex(i: number): string {
  return LAYER_PALETTE[i % LAYER_PALETTE.length];
}

/** Normalize all paths so minX/minY start at 10mm margin and return computed widthMm/heightMm */
function normalizePathsToPositiveSpace(paths: PatternPath[]): {
  paths: PatternPath[];
  widthMm: number;
  heightMm: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of paths) {
    for (const c of p.commands) {
      if (c.type === 'Z') continue;
      if (c.x < minX) minX = c.x;
      if (c.x > maxX) maxX = c.x;
      if (c.y < minY) minY = c.y;
      if (c.y > maxY) maxY = c.y;
    }
  }

  if (!isFinite(minX) || !isFinite(minY)) {
    return { paths, widthMm: 300, heightMm: 300 };
  }

  const pad = 10;
  const dx = pad - minX;
  const dy = pad - minY;

  const shifted = paths.map((p) => ({
    ...p,
    commands: p.commands.map((c): PathCommand => {
      if (c.type === 'Z') return c;
      if (c.type === 'M' || c.type === 'L') return { ...c, x: c.x + dx, y: c.y + dy };
      if (c.type === 'Q') return { ...c, cpx: c.cpx + dx, cpy: c.cpy + dy, x: c.x + dx, y: c.y + dy };
      return {
        ...c,
        cp1x: c.cp1x + dx,
        cp1y: c.cp1y + dy,
        cp2x: c.cp2x + dx,
        cp2y: c.cp2y + dy,
        x: c.x + dx,
        y: c.y + dy,
      };
    }),
  }));

  return {
    paths: shifted,
    widthMm: Math.max(50, maxX - minX + pad * 2),
    heightMm: Math.max(50, maxY - minY + pad * 2),
  };
}

/**
 * Parse AutoCAD / AAMA / ASTM ASCII DXF sewing patterns (CLO3D, Valentina, Seamly2D, Optitex, Gerber, Lectra)
 * Supports LINE, LWPOLYLINE, POLYLINE+VERTEX, ARC, CIRCLE, SPLINE and $INSUNITS (mm/cm/in).
 */
export function parseDxfToPatternDocument(dxfText: string, title = 'DXF Выкройка'): PatternDocument {
  const rawLines = dxfText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const pairs: { code: number; value: string }[] = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = parseInt(rawLines[i].trim(), 10);
    if (!Number.isNaN(code)) {
      pairs.push({ code, value: rawLines[i + 1].trim() });
    }
  }

  // Detect unit scale ($INSUNITS: 1=in, 4=mm, 5=cm, 6=m)
  let unitScaleToMm = 1;
  for (let i = 0; i < pairs.length - 1; i++) {
    if (pairs[i].code === 9 && pairs[i].value === '$INSUNITS') {
      const next = pairs[i + 1];
      if (next && next.code === 70) {
        const u = parseInt(next.value, 10);
        if (u === 1) unitScaleToMm = 25.4; // inches
        else if (u === 5) unitScaleToMm = 10; // cm
        else if (u === 6) unitScaleToMm = 1000; // meters
        else unitScaleToMm = 1; // mm (4) or unitless
      }
      break;
    }
  }

  // Locate ENTITIES section
  let idx = 0;
  while (idx < pairs.length) {
    if (pairs[idx].code === 2 && pairs[idx].value.toUpperCase() === 'ENTITIES') {
      idx++;
      break;
    }
    idx++;
  }

  const layersMap = new Map<string, PatternLayer>();
  const ensureLayer = (layerName: string): PatternLayer => {
    const clean = layerName || '0';
    let l = layersMap.get(clean);
    if (!l) {
      l = {
        id: clean,
        name: clean === '0' ? 'Основной слой' : clean,
        color: colorForIndex(layersMap.size),
        visible: true,
      };
      layersMap.set(clean, l);
    }
    return l;
  };

  const paths: PatternPath[] = [];
  let seq = 1;

  // DXF Y-axis points UP; we invert Y (-y) and normalize afterwards
  const sx = (v: number) => v * unitScaleToMm;
  const sy = (v: number) => -v * unitScaleToMm;

  while (idx < pairs.length) {
    const cur = pairs[idx];
    if (cur.code === 0 && cur.value.toUpperCase() === 'ENDSEC') break;

    if (cur.code === 0) {
      const entityType = cur.value.toUpperCase();
      idx++;

      if (entityType === 'LINE') {
        let layer = '0';
        let x1 = 0;
        let y1 = 0;
        let x2 = 0;
        let y2 = 0;
        while (idx < pairs.length && pairs[idx].code !== 0) {
          const { code, value } = pairs[idx++];
          if (code === 8) layer = value;
          else if (code === 10) x1 = parseFloat(value) || 0;
          else if (code === 20) y1 = parseFloat(value) || 0;
          else if (code === 11) x2 = parseFloat(value) || 0;
          else if (code === 21) y2 = parseFloat(value) || 0;
        }
        const l = ensureLayer(layer);
        paths.push({
          id: `dxf-${seq++}`,
          layerId: l.id,
          pieceId: l.id,
          role: 'contour',
          strokeColor: l.color,
          strokeWidthMm: 0.7,
          closed: false,
          commands: [
            { type: 'M', x: sx(x1), y: sy(y1) },
            { type: 'L', x: sx(x2), y: sy(y2) },
          ],
        });
      } else if (entityType === 'LWPOLYLINE') {
        let layer = '0';
        let closed = false;
        const pts: MmPoint[] = [];
        let pendingX: number | null = null;
        while (idx < pairs.length && pairs[idx].code !== 0) {
          const { code, value } = pairs[idx++];
          if (code === 8) layer = value;
          else if (code === 70) closed = (parseInt(value, 10) & 1) === 1;
          else if (code === 10) {
            pendingX = parseFloat(value) || 0;
          } else if (code === 20 && pendingX !== null) {
            pts.push({ x: sx(pendingX), y: sy(parseFloat(value) || 0) });
            pendingX = null;
          }
        }
        if (pts.length >= 2) {
          const l = ensureLayer(layer);
          const cmds: PathCommand[] = pts.map((pt, i) =>
            i === 0 ? { type: 'M', x: pt.x, y: pt.y } : { type: 'L', x: pt.x, y: pt.y }
          );
          if (closed) cmds.push({ type: 'Z' });
          paths.push({
            id: `dxf-${seq++}`,
            layerId: l.id,
            pieceId: l.id,
            role: 'contour',
            strokeColor: l.color,
            strokeWidthMm: 0.7,
            closed,
            commands: cmds,
          });
        }
      } else if (entityType === 'POLYLINE') {
        let layer = '0';
        let closed = false;
        while (idx < pairs.length && pairs[idx].code !== 0) {
          const { code, value } = pairs[idx++];
          if (code === 8) layer = value;
          else if (code === 70) closed = (parseInt(value, 10) & 1) === 1;
        }
        const pts: MmPoint[] = [];
        while (idx < pairs.length) {
          if (pairs[idx].code === 0) {
            const sub = pairs[idx].value.toUpperCase();
            if (sub === 'SEQEND') {
              idx++;
              while (idx < pairs.length && pairs[idx].code !== 0) idx++;
              break;
            }
            if (sub === 'VERTEX') {
              idx++;
              let vx = 0;
              let vy = 0;
              while (idx < pairs.length && pairs[idx].code !== 0) {
                const { code, value } = pairs[idx++];
                if (code === 10) vx = parseFloat(value) || 0;
                else if (code === 20) vy = parseFloat(value) || 0;
              }
              pts.push({ x: sx(vx), y: sy(vy) });
              continue;
            }
            break;
          }
          idx++;
        }
        if (pts.length >= 2) {
          const l = ensureLayer(layer);
          const cmds: PathCommand[] = pts.map((pt, i) =>
            i === 0 ? { type: 'M', x: pt.x, y: pt.y } : { type: 'L', x: pt.x, y: pt.y }
          );
          if (closed) cmds.push({ type: 'Z' });
          paths.push({
            id: `dxf-${seq++}`,
            layerId: l.id,
            pieceId: l.id,
            role: 'contour',
            strokeColor: l.color,
            strokeWidthMm: 0.7,
            closed,
            commands: cmds,
          });
        }
      } else if (entityType === 'ARC' || entityType === 'CIRCLE') {
        let layer = '0';
        let cx = 0;
        let cy = 0;
        let r = 0;
        let aStart = 0;
        let aEnd = 360;
        while (idx < pairs.length && pairs[idx].code !== 0) {
          const { code, value } = pairs[idx++];
          if (code === 8) layer = value;
          else if (code === 10) cx = parseFloat(value) || 0;
          else if (code === 20) cy = parseFloat(value) || 0;
          else if (code === 40) r = parseFloat(value) || 0;
          else if (code === 50) aStart = parseFloat(value) || 0;
          else if (code === 51) aEnd = parseFloat(value) || 360;
        }
        if (r > 0) {
          const isCircle = entityType === 'CIRCLE';
          let sweep = isCircle ? 360 : aEnd - aStart;
          if (sweep <= 0) sweep += 360;
          const steps = Math.max(12, Math.round((sweep / 360) * 36));
          const cmds: PathCommand[] = [];
          for (let s = 0; s <= steps; s++) {
            const ang = ((aStart + (sweep * s) / steps) * Math.PI) / 180;
            const px = sx(cx + r * Math.cos(ang));
            const py = sy(cy + r * Math.sin(ang));
            cmds.push(s === 0 ? { type: 'M', x: px, y: py } : { type: 'L', x: px, y: py });
          }
          if (isCircle) cmds.push({ type: 'Z' });
          const l = ensureLayer(layer);
          paths.push({
            id: `dxf-${seq++}`,
            layerId: l.id,
            pieceId: l.id,
            role: 'contour',
            strokeColor: l.color,
            strokeWidthMm: 0.7,
            closed: isCircle,
            commands: cmds,
          });
        }
      } else if (entityType === 'SPLINE') {
        let layer = '0';
        const fitPts: MmPoint[] = [];
        const ctrlPts: MmPoint[] = [];
        let fx: number | null = null;
        let cx: number | null = null;
        while (idx < pairs.length && pairs[idx].code !== 0) {
          const { code, value } = pairs[idx++];
          if (code === 8) layer = value;
          else if (code === 11) fx = parseFloat(value) || 0;
          else if (code === 21 && fx !== null) {
            fitPts.push({ x: sx(fx), y: sy(parseFloat(value) || 0) });
            fx = null;
          } else if (code === 10) cx = parseFloat(value) || 0;
          else if (code === 20 && cx !== null) {
            ctrlPts.push({ x: sx(cx), y: sy(parseFloat(value) || 0) });
            cx = null;
          }
        }
        const pts = fitPts.length >= 2 ? fitPts : ctrlPts;
        if (pts.length >= 2) {
          const l = ensureLayer(layer);
          const cmds: PathCommand[] = pts.map((pt, i) =>
            i === 0 ? { type: 'M', x: pt.x, y: pt.y } : { type: 'L', x: pt.x, y: pt.y }
          );
          paths.push({
            id: `dxf-${seq++}`,
            layerId: l.id,
            pieceId: l.id,
            role: 'contour',
            strokeColor: l.color,
            strokeWidthMm: 0.7,
            closed: false,
            commands: cmds,
          });
        }
      } else {
        while (idx < pairs.length && pairs[idx].code !== 0) idx++;
      }
    } else {
      idx++;
    }
  }

  const normalized = normalizePathsToPositiveSpace(paths);
  const layers =
    layersMap.size > 0
      ? Array.from(layersMap.values())
      : [{ id: '0', name: 'Основной слой', color: '#C85A3F', visible: true }];

  return {
    id: `dxf-${Date.now()}`,
    title,
    units: 'mm',
    widthMm: normalized.widthMm,
    heightMm: normalized.heightMm,
    layers,
    pieces: [],
    paths: normalized.paths,
  };
}

/**
 * Parse HPGL / PLT plotter files (Lekala, Gerber, Optitex, industrial plotters).
 * Standard HPGL resolution is 40 plotter units = 1 mm.
 */
export function parsePltToPatternDocument(pltText: string, title = 'PLT Выкройка'): PatternDocument {
  const HPGL_TO_MM = 1 / 40;
  const tokens = pltText.split(';');
  const paths: PatternPath[] = [];
  const layersMap = new Map<string, PatternLayer>();
  let pen = 1;
  let penDown = false;
  let curX = 0;
  let curY = 0;
  let curPts: MmPoint[] = [];
  let seq = 1;

  const ensurePenLayer = (pNum: number): PatternLayer => {
    const id = `pen-${pNum}`;
    let l = layersMap.get(id);
    if (!l) {
      l = {
        id,
        name: `Перо ${pNum}`,
        color: colorForIndex(pNum - 1),
        visible: true,
      };
      layersMap.set(id, l);
    }
    return l;
  };

  const flush = () => {
    if (curPts.length >= 2) {
      const l = ensurePenLayer(pen);
      const first = curPts[0];
      const last = curPts[curPts.length - 1];
      const closed = curPts.length >= 3 && Math.hypot(first.x - last.x, first.y - last.y) <= 0.5;
      const cmds: PathCommand[] = curPts.map((pt, i) =>
        i === 0 ? { type: 'M', x: pt.x, y: pt.y } : { type: 'L', x: pt.x, y: pt.y }
      );
      if (closed) cmds.push({ type: 'Z' });
      paths.push({
        id: `plt-${seq++}`,
        layerId: l.id,
        pieceId: l.id,
        role: 'contour',
        strokeColor: l.color,
        strokeWidthMm: 0.7,
        closed,
        commands: cmds,
      });
    }
    curPts = [];
  };

  for (const raw of tokens) {
    const t = raw.trim();
    if (t.length < 2) continue;
    const cmd = t.slice(0, 2).toUpperCase();
    const rest = t.slice(2).trim();
    const nums = rest
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number)
      .filter((n) => !Number.isNaN(n));

    if (cmd === 'SP') {
      flush();
      pen = Math.max(1, nums[0] || 1);
    } else if (cmd === 'PU') {
      flush();
      penDown = false;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        curX = nums[i] * HPGL_TO_MM;
        curY = -nums[i + 1] * HPGL_TO_MM;
      }
    } else if (cmd === 'PD') {
      if (!penDown) {
        penDown = true;
        curPts = [{ x: curX, y: curY }];
      }
      for (let i = 0; i + 1 < nums.length; i += 2) {
        curX = nums[i] * HPGL_TO_MM;
        curY = -nums[i + 1] * HPGL_TO_MM;
        curPts.push({ x: curX, y: curY });
      }
    } else if (cmd === 'PA') {
      for (let i = 0; i + 1 < nums.length; i += 2) {
        curX = nums[i] * HPGL_TO_MM;
        curY = -nums[i + 1] * HPGL_TO_MM;
        if (penDown) {
          if (curPts.length === 0) curPts.push({ x: curX, y: curY });
          else curPts.push({ x: curX, y: curY });
        }
      }
    } else if (cmd === 'PR') {
      for (let i = 0; i + 1 < nums.length; i += 2) {
        curX += nums[i] * HPGL_TO_MM;
        curY -= nums[i + 1] * HPGL_TO_MM;
        if (penDown) curPts.push({ x: curX, y: curY });
      }
    }
  }
  flush();

  const normalized = normalizePathsToPositiveSpace(paths);
  const layers =
    layersMap.size > 0
      ? Array.from(layersMap.values())
      : [{ id: 'pen-1', name: 'Перо 1', color: '#C85A3F', visible: true }];

  return {
    id: `plt-${Date.now()}`,
    title,
    units: 'mm',
    widthMm: normalized.widthMm,
    heightMm: normalized.heightMm,
    layers,
    pieces: [],
    paths: normalized.paths,
  };
}

/** Ramer-Douglas-Peucker polyline simplification in mm */
function simplifyRdp(pts: MmPoint[], epsilon: number): MmPoint[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let maxIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const lenSq = dx * dx + dy * dy;

  for (let i = 1; i < pts.length - 1; i++) {
    let dist: number;
    if (lenSq < 1e-6) {
      dist = Math.hypot(pts[i].x - first.x, pts[i].y - first.y);
    } else {
      const t = Math.max(0, Math.min(1, ((pts[i].x - first.x) * dx + (pts[i].y - first.y) * dy) / lenSq));
      dist = Math.hypot(pts[i].x - (first.x + t * dx), pts[i].y - (first.y + t * dy));
    }
    if (dist > maxDist) {
      maxDist = dist;
      maxIdx = i;
    }
  }

  if (maxDist > epsilon) {
    const left = simplifyRdp(pts.slice(0, maxIdx + 1), epsilon);
    const right = simplifyRdp(pts.slice(maxIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

/**
 * Pure-TS automatic Raster-to-Vector contour tracer (Marching Squares + Chain Stitching + RDP).
 * Converts scanned PDFs or JPG/PNG pattern photos into clean editable vector contours in mm!
 */
export function vectorizeCanvasToPatternDocument(
  sourceCanvas: HTMLCanvasElement,
  widthMm: number,
  heightMm: number,
  title = 'Векторизованная выкройка',
  darkThreshold = 165
): PatternDocument {
  // Downscale to crisp working grid (~600px max side) for instant 60ms vectorization on Android
  const maxGrid = 640;
  const scale = Math.min(1, maxGrid / Math.max(sourceCanvas.width, sourceCanvas.height));
  const w = Math.max(16, Math.round(sourceCanvas.width * scale));
  const h = Math.max(16, Math.round(sourceCanvas.height * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d');
  if (!ctx) {
    return {
      id: `trace-${Date.now()}`,
      title,
      units: 'mm',
      widthMm,
      heightMm,
      layers: [{ id: 'traced', name: 'Векторизованный контур', color: '#C85A3F', visible: true }],
      pieces: [],
      paths: [],
    };
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h).data;

  // Binary mask: 1 = ink/line pixel, 0 = background
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = img[i * 4];
    const g = img[i * 4 + 1];
    const b = img[i * 4 + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    mask[i] = lum < darkThreshold ? 1 : 0;
  }

  // Marching Squares edge extraction on 2x2 cells
  type Seg = [number, number, number, number];
  const segments: Seg[] = [];

  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const tl = mask[y * w + x];
      const tr = mask[y * w + x + 1];
      const br = mask[(y + 1) * w + x + 1];
      const bl = mask[(y + 1) * w + x];
      const state = (tl << 3) | (tr << 2) | (br << 1) | bl;
      if (state === 0 || state === 15) continue;

      const top: [number, number] = [x + 0.5, y];
      const right: [number, number] = [x + 1, y + 0.5];
      const bottom: [number, number] = [x + 0.5, y + 1];
      const left: [number, number] = [x, y + 0.5];

      const pushSeg = (a: [number, number], b: [number, number]) =>
        segments.push([a[0], a[1], b[0], b[1]]);

      switch (state) {
        case 1:
        case 14:
          pushSeg(left, bottom);
          break;
        case 2:
        case 13:
          pushSeg(bottom, right);
          break;
        case 3:
        case 12:
          pushSeg(left, right);
          break;
        case 4:
        case 11:
          pushSeg(top, right);
          break;
        case 5:
          pushSeg(left, top);
          pushSeg(bottom, right);
          break;
        case 6:
        case 9:
          pushSeg(top, bottom);
          break;
        case 7:
        case 8:
          pushSeg(left, top);
          break;
        case 10:
          pushSeg(left, bottom);
          pushSeg(top, right);
          break;
      }
    }
  }

  // Adjacency map to chain marching-squares segments into polylines
  const keyOf = (x: number, y: number) => `${Math.round(x * 2)},${Math.round(y * 2)}`;
  const adj = new Map<string, number[]>();
  segments.forEach((s, i) => {
    const k1 = keyOf(s[0], s[1]);
    const k2 = keyOf(s[2], s[3]);
    const a1 = adj.get(k1) || [];
    a1.push(i);
    adj.set(k1, a1);
    const a2 = adj.get(k2) || [];
    a2.push(i);
    adj.set(k2, a2);
  });

  const used = new Uint8Array(segments.length);
  const paths: PatternPath[] = [];
  const pxToMmX = widthMm / w;
  const pxToMmY = heightMm / h;
  let seq = 1;

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const s = segments[i];
    const chain: [number, number][] = [
      [s[0], s[1]],
      [s[2], s[3]],
    ];

    // Extend forward
    let growing = true;
    while (growing && chain.length < 4000) {
      growing = false;
      const tail = chain[chain.length - 1];
      const candidates = adj.get(keyOf(tail[0], tail[1])) || [];
      for (const ci of candidates) {
        if (used[ci]) continue;
        used[ci] = 1;
        const cs = segments[ci];
        if (keyOf(cs[0], cs[1]) === keyOf(tail[0], tail[1])) {
          chain.push([cs[2], cs[3]]);
        } else {
          chain.push([cs[0], cs[1]]);
        }
        growing = true;
        break;
      }
    }

    // Filter out tiny noise specks (< 12 pixels)
    if (chain.length < 12) continue;

    const mmPts: MmPoint[] = chain.map(([px, py]) => ({
      x: px * pxToMmX,
      y: py * pxToMmY,
    }));

    const simplified = simplifyRdp(mmPts, Math.max(0.6, widthMm / 600));
    if (simplified.length < 3) continue;

    const first = simplified[0];
    const last = simplified[simplified.length - 1];
    const closed = Math.hypot(first.x - last.x, first.y - last.y) <= 2.5;
    const cmds: PathCommand[] = simplified.map((pt, idx) =>
      idx === 0 ? { type: 'M', x: pt.x, y: pt.y } : { type: 'L', x: pt.x, y: pt.y }
    );
    if (closed) cmds.push({ type: 'Z' });

    paths.push({
      id: `trace-${seq++}`,
      layerId: 'traced',
      pieceId: 'traced',
      role: 'contour',
      strokeColor: '#C85A3F',
      strokeWidthMm: 0.7,
      closed,
      commands: cmds,
    });
  }

  return {
    id: `trace-${Date.now()}`,
    title,
    units: 'mm',
    widthMm,
    heightMm,
    layers: [{ id: 'traced', name: 'Авто-векторизация (контуры)', color: '#C85A3F', visible: true }],
    pieces: [],
    paths,
  };
}

/** Load an uploaded PNG / JPG / WebP image file and auto-vectorize it into a PatternDocument */
export function vectorizeImageFileToPatternDocument(
  file: File,
  targetWidthMm = 400
): Promise<PatternDocument> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');
        ctx.drawImage(img, 0, 0);
        const heightMm = Math.round((canvas.height / Math.max(1, canvas.width)) * targetWidthMm);
        const doc = vectorizeCanvasToPatternDocument(
          canvas,
          targetWidthMm,
          heightMm,
          file.name.replace(/\.[^.]+$/, '')
        );
        resolve(doc);
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось прочитать изображение'));
    };
    img.src = url;
  });
}

/** Export any PatternDocument (in exact mm) to a clean ASCII AutoCAD DXF file */
export function patternDocumentToDxfString(doc: PatternDocument): string {
  const lines: string[] = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$INSUNITS',
    '70',
    '4', // millimeters
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
  ];

  const visibleLayers = new Set(doc.layers.filter((l) => l.visible).map((l) => l.id));

  for (const p of doc.paths) {
    if (visibleLayers.size > 0 && !visibleLayers.has(p.layerId)) continue;
    const pts = flattenCommandsToPoints(p.commands, 16);
    if (pts.length < 2) continue;

    lines.push('0', 'LWPOLYLINE', '8', p.layerId || '0', '90', String(pts.length), '70', p.closed ? '1' : '0');
    for (const pt of pts) {
      lines.push('10', pt.x.toFixed(3), '20', (doc.heightMm - pt.y).toFixed(3));
    }
  }

  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n');
}
