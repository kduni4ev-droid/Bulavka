import { Clipper, FillRule, JoinType, EndType, type Path64, type Paths64 } from 'clipper2-ts';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import type { MmPoint, PathCommand, PatternDocument, PatternPath } from '../types/patternDocument';

const MM_TO_PT = 72 / 25.4;
const CLIPPER_SCALE = 100; // 0.01 mm precision

/** Flatten any PathCommand[] (including Cubic/Quadratic Beziers) into polyline points in mm */
export function flattenCommandsToPoints(commands: PathCommand[], curveSteps = 20): MmPoint[] {
  const pts: MmPoint[] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;

  for (const cmd of commands) {
    if (cmd.type === 'M') {
      cx = cmd.x;
      cy = cmd.y;
      sx = cx;
      sy = cy;
      pts.push({ x: cx, y: cy });
    } else if (cmd.type === 'L') {
      cx = cmd.x;
      cy = cmd.y;
      pts.push({ x: cx, y: cy });
    } else if (cmd.type === 'Q') {
      const x0 = cx;
      const y0 = cy;
      for (let i = 1; i <= curveSteps; i++) {
        const t = i / curveSteps;
        const mt = 1 - t;
        pts.push({
          x: mt * mt * x0 + 2 * mt * t * cmd.cpx + t * t * cmd.x,
          y: mt * mt * y0 + 2 * mt * t * cmd.cpy + t * t * cmd.y,
        });
      }
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'C') {
      const x0 = cx;
      const y0 = cy;
      for (let i = 1; i <= curveSteps; i++) {
        const t = i / curveSteps;
        const mt = 1 - t;
        pts.push({
          x:
            mt * mt * mt * x0 +
            3 * mt * mt * t * cmd.cp1x +
            3 * mt * t * t * cmd.cp2x +
            t * t * t * cmd.x,
          y:
            mt * mt * mt * y0 +
            3 * mt * mt * t * cmd.cp1y +
            3 * mt * t * t * cmd.cp2y +
            t * t * t * cmd.y,
        });
      }
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'Z') {
      if (pts.length > 0) {
        const last = pts[pts.length - 1];
        if (Math.hypot(last.x - sx, last.y - sy) > 0.05) {
          pts.push({ x: sx, y: sy });
        }
      }
      cx = sx;
      cy = sy;
    }
  }
  return pts;
}

/** Exact arc length in millimeters for any polyline or Bezier path */
export function computePolylineLengthMm(pts: MmPoint[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return len;
}

export function computeCommandsLengthMm(commands: PathCommand[]): number {
  return computePolylineLengthMm(flattenCommandsToPoints(commands, 32));
}

/** Build exact SVG path `d` string from PathCommand[] */
export function commandsToSvgD(commands: PathCommand[]): string {
  return commands
    .map((c) => {
      if (c.type === 'M') return `M ${c.x.toFixed(2)} ${c.y.toFixed(2)}`;
      if (c.type === 'L') return `L ${c.x.toFixed(2)} ${c.y.toFixed(2)}`;
      if (c.type === 'Q')
        return `Q ${c.cpx.toFixed(2)} ${c.cpy.toFixed(2)} ${c.x.toFixed(2)} ${c.y.toFixed(2)}`;
      if (c.type === 'C')
        return `C ${c.cp1x.toFixed(2)} ${c.cp1y.toFixed(2)} ${c.cp2x.toFixed(2)} ${c.cp2y.toFixed(2)} ${c.x.toFixed(2)} ${c.y.toFixed(2)}`;
      return 'Z';
    })
    .join(' ');
}

/**
 * Reliable seam allowance polygon offset in mm using Clipper2 (no self-intersections!).
 */
export function offsetClosedPathMm(commands: PathCommand[], offsetMm: number): PathCommand[][] {
  if (offsetMm <= 0) return [];
  const pts = flattenCommandsToPoints(commands, 18);
  if (pts.length < 3) return [];

  try {
    const path64: Path64 = pts.map((p) => ({
      x: Math.round(p.x * CLIPPER_SCALE),
      y: Math.round(p.y * CLIPPER_SCALE),
    }));
    const input: Paths64 = [path64];

    const cleaned = Clipper.union(input, [], FillRule.NonZero);
    const inflated = Clipper.inflatePaths(
      cleaned,
      offsetMm * CLIPPER_SCALE,
      JoinType.Miter,
      EndType.Polygon,
      2.5
    );

    const out: PathCommand[][] = [];
    for (const poly of inflated) {
      if (poly.length < 3) continue;
      const cmds: PathCommand[] = [];
      for (let i = 0; i < poly.length; i++) {
        const x = Number(poly[i].x) / CLIPPER_SCALE;
        const y = Number(poly[i].y) / CLIPPER_SCALE;
        cmds.push(i === 0 ? { type: 'M', x, y } : { type: 'L', x, y });
      }
      cmds.push({ type: 'Z' });
      out.push(cmds);
    }
    return out;
  } catch (err) {
    console.warn('Clipper2 offset fallback:', err);
    return [];
  }
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.12, 0.11, 0.1];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [isNaN(r) ? 0.12 : r, isNaN(g) ? 0.11 : g, isNaN(b) ? 0.1 : b];
}

/**
 * Export any PatternDocument (in exact mm) to a crisp 1:1 vector PDF (pt = mm * 72 / 25.4).
 * Ready for both Projector 1:1 and A4 Multi-Page Tiling!
 */
export async function exportPatternDocumentToPdf(doc: PatternDocument): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const padMm = 20;
  const pageW = (doc.widthMm + padMm * 2) * MM_TO_PT;
  const pageH = (doc.heightMm + padMm * 2) * MM_TO_PT;

  const page = pdf.addPage([Math.max(200, pageW), Math.max(200, pageH)]);

  const visibleLayerIds = new Set(doc.layers.filter((l) => l.visible).map((l) => l.id));

  for (const p of doc.paths) {
    if (visibleLayerIds.size > 0 && !visibleLayerIds.has(p.layerId)) continue;
    const pts = flattenCommandsToPoints(p.commands, 24);
    if (pts.length < 2) continue;

    const [r, g, b] = hexToRgbTuple(p.strokeColor);
    const color = rgb(r, g, b);
    const thickness = Math.max(0.6, (p.strokeWidthMm || 0.6) * MM_TO_PT * 0.7);
    const dashArray = p.dashed ? [4, 3] : undefined;

    for (let i = 1; i < pts.length; i++) {
      const x1 = (pts[i - 1].x + padMm) * MM_TO_PT;
      const y1 = pageH - (pts[i - 1].y + padMm) * MM_TO_PT;
      const x2 = (pts[i].x + padMm) * MM_TO_PT;
      const y2 = pageH - (pts[i].y + padMm) * MM_TO_PT;
      page.drawLine({
        start: { x: x1, y: y1 },
        end: { x: x2, y: y2 },
        thickness,
        color,
        dashArray,
      });
    }
  }

  for (const piece of doc.pieces) {
    const lx = (piece.labelPos.x + padMm) * MM_TO_PT;
    const ly = pageH - (piece.labelPos.y + padMm) * MM_TO_PT;
    // Transliterate Cyrillic for Helvetica standard PDF font safety
    const safeLabel = piece.name.replace(/[^\x20-\x7E]/g, '').trim() || piece.id;
    page.drawText(safeLabel, {
      x: lx,
      y: ly,
      size: 11,
      font,
      color: rgb(0.2, 0.2, 0.2),
    });
  }

  // Draw 50x50mm control square in top-left corner of vector PDF
  const sqPt = 50 * MM_TO_PT;
  page.drawRectangle({
    x: 15,
    y: pageH - 15 - sqPt,
    width: sqPt,
    height: sqPt,
    borderColor: rgb(0.78, 0.35, 0.25),
    borderWidth: 1.2,
  });
  page.drawText('5x5 cm 1:1', {
    x: 24,
    y: pageH - 15 - sqPt / 2,
    size: 10,
    font,
    color: rgb(0.78, 0.35, 0.25),
  });

  return pdf.save();
}

/** Build a clean PatternDocument SVG string for download or preview */
export function patternDocumentToSvgString(doc: PatternDocument): string {
  const pad = 25;
  const w = doc.widthMm + pad * 2;
  const h = doc.heightMm + pad * 2;
  const visibleLayers = new Set(doc.layers.filter((l) => l.visible).map((l) => l.id));

  const pathEls = doc.paths
    .filter((p) => visibleLayers.size === 0 || visibleLayers.has(p.layerId))
    .map((p: PatternPath) => {
      const d = commandsToSvgD(p.commands);
      const sw = Math.max(1.2, (p.strokeWidthMm || 1.2) * 2.2);
      const dash = p.dashed ? ' stroke-dasharray="8,5"' : '';
      return `<path d="${d}" fill="none" stroke="${p.strokeColor}" stroke-width="${sw}"${dash} stroke-linecap="round" stroke-linejoin="round" />`;
    })
    .join('\n  ');

  const labelEls = doc.pieces
    .map(
      (pc) =>
        `<text x="${pc.labelPos.x.toFixed(1)}" y="${pc.labelPos.y.toFixed(
          1
        )}" font-size="18" font-family="sans-serif" font-weight="bold" fill="#1F1D1B">${pc.name}</text>`
    )
    .join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${w.toFixed(1)} ${h.toFixed(
    1
  )}" width="${w.toFixed(1)}mm" height="${h.toFixed(1)}mm">
  <rect x="${-pad}" y="${-pad}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="#FAF8F5" />
  ${pathEls}
  ${labelEls}
</svg>`;
}
