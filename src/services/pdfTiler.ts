import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';

export interface TilingPlan {
  cols: number;
  rows: number;
  totalTiles: number;
  pageWidthMm: number;
  pageHeightMm: number;
}

const MM_TO_PT = 72 / 25.4;
const A4_W_PT = 210 * MM_TO_PT; // 595.28 pt
const A4_H_PT = 297 * MM_TO_PT; // 841.89 pt

export function computeA4TilingPlan(
  sourceWidthPt: number,
  sourceHeightPt: number,
  marginMm = 10,
  scalePercent = 100
): TilingPlan {
  const scaledW = sourceWidthPt * (scalePercent / 100);
  const scaledH = sourceHeightPt * (scalePercent / 100);
  const marginPt = marginMm * MM_TO_PT;
  const usableW = A4_W_PT - marginPt * 2;
  const usableH = A4_H_PT - marginPt * 2;

  const cols = Math.max(1, Math.ceil(scaledW / usableW));
  const rows = Math.max(1, Math.ceil(scaledH / usableH));

  return {
    cols,
    rows,
    totalTiles: cols * rows,
    pageWidthMm: Math.round(scaledW / MM_TO_PT),
    pageHeightMm: Math.round(scaledH / MM_TO_PT),
  };
}

/**
 * Slices a PDF page (e.g. A0 or large pattern sheet) into exact 1:1 A4 pages
 * with cut/tape guide borders, Row/Col labels, 5x5 cm calibration square on page 1,
 * and optional blank-page skipping.
 */
export async function generateA4TiledPdf(options: {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNum: number;
  marginMm: number;
  scalePercent: number;
  skipBlankPages: boolean;
  onProgress?: (current: number, total: number) => void;
}): Promise<{ bytes: Uint8Array; pagesWritten: number; skippedPages: number }> {
  const { pdfDoc, pageNum, marginMm, scalePercent, skipBlankPages, onProgress } = options;

  const page = await pdfDoc.getPage(pageNum);
  const rawVp = page.getViewport({ scale: 1 }); // 72 DPI (PDF points)
  const plan = computeA4TilingPlan(rawVp.width, rawVp.height, marginMm, scalePercent);

  const marginPt = marginMm * MM_TO_PT;
  const usableW = A4_W_PT - marginPt * 2;
  const usableH = A4_H_PT - marginPt * 2;

  // Render source page to an offscreen canvas at ~144 DPI (2x PDF points) capped safely for mobile RAM
  const maxCanvasSide = 3600;
  const desiredScale = 2.0 * (scalePercent / 100);
  const safeScale = Math.min(
    desiredScale,
    maxCanvasSide / Math.max(1, Math.max(rawVp.width, rawVp.height))
  );
  const renderVp = page.getViewport({ scale: safeScale });

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = Math.round(renderVp.width);
  fullCanvas.height = Math.round(renderVp.height);
  const fullCtx = fullCanvas.getContext('2d', { alpha: false });
  if (!fullCtx) throw new Error('Canvas context unavailable');
  fullCtx.fillStyle = '#FFFFFF';
  fullCtx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);

  await page.render({
    canvasContext: fullCtx,
    viewport: renderVp,
    canvas: fullCanvas,
  }).promise;

  // Ratio from scaled PDF points to rendered canvas pixels
  const pxPerScaledPt = fullCanvas.width / (rawVp.width * (scalePercent / 100));
  const tileSrcW = Math.round(usableW * pxPerScaledPt);
  const tileSrcH = Math.round(usableH * pxPerScaledPt);

  const outPdf = await PDFDocument.create();
  const font = await outPdf.embedFont(StandardFonts.Helvetica);
  const tileCanvas = document.createElement('canvas');
  tileCanvas.width = Math.max(1, tileSrcW);
  tileCanvas.height = Math.max(1, tileSrcH);
  const tileCtx = tileCanvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!tileCtx) throw new Error('Tile canvas error');

  let pagesWritten = 0;
  let skippedPages = 0;
  let step = 0;

  for (let r = 0; r < plan.rows; r++) {
    for (let c = 0; c < plan.cols; c++) {
      step++;
      onProgress?.(step, plan.totalTiles);

      const sx = Math.round(c * usableW * pxPerScaledPt);
      const sy = Math.round(r * usableH * pxPerScaledPt);
      const sw = Math.min(tileSrcW, Math.max(0, fullCanvas.width - sx));
      const sh = Math.min(tileSrcH, Math.max(0, fullCanvas.height - sy));

      tileCtx.fillStyle = '#FFFFFF';
      tileCtx.fillRect(0, 0, tileCanvas.width, tileCanvas.height);
      if (sw > 0 && sh > 0) {
        tileCtx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
      }

      // Check if tile is almost completely white (blank)
      if (skipBlankPages && (r > 0 || c > 0)) {
        const imgData = tileCtx.getImageData(0, 0, tileCanvas.width, tileCanvas.height).data;
        let darkPixels = 0;
        // Sample every 16th pixel for speed
        for (let i = 0; i < imgData.length; i += 64) {
          if (imgData[i] < 240 || imgData[i + 1] < 240 || imgData[i + 2] < 240) {
            darkPixels++;
            if (darkPixels > 12) break;
          }
        }
        if (darkPixels <= 12) {
          skippedPages++;
          continue;
        }
      }

      const jpegDataUrl = tileCanvas.toDataURL('image/jpeg', 0.9);
      const jpegBytes = Uint8Array.from(atob(jpegDataUrl.split(',')[1]), (ch) => ch.charCodeAt(0));
      const embeddedImg = await outPdf.embedJpg(jpegBytes);

      const outPage = outPdf.addPage([A4_W_PT, A4_H_PT]);
      outPage.drawImage(embeddedImg, {
        x: marginPt,
        y: marginPt,
        width: usableW,
        height: usableH,
      });

      // Draw crisp cut/tape border frame
      outPage.drawRectangle({
        x: marginPt,
        y: marginPt,
        width: usableW,
        height: usableH,
        borderColor: rgb(0.55, 0.55, 0.55),
        borderWidth: 0.7,
        borderDashArray: [4, 3],
      });

      // Row / Col label at bottom margin
      outPage.drawText(`Bulavka A4 100%  |  Row ${r + 1} / Col ${c + 1}  (Page ${pagesWritten + 1})`, {
        x: marginPt + 4,
        y: Math.max(4, marginPt - 10),
        size: 8,
        font,
        color: rgb(0.35, 0.35, 0.35),
      });

      // On Page 1, draw a 5x5 cm calibration square in top-right corner
      if (pagesWritten === 0) {
        const sqPt = 50 * MM_TO_PT; // exact 5 cm
        const sqX = A4_W_PT - marginPt - sqPt - 8;
        const sqY = A4_H_PT - marginPt - sqPt - 8;
        outPage.drawRectangle({
          x: sqX,
          y: sqY,
          width: sqPt,
          height: sqPt,
          color: rgb(1, 1, 1),
          opacity: 0.85,
          borderColor: rgb(0.78, 0.35, 0.25),
          borderWidth: 1.5,
        });
        outPage.drawText('5 x 5 cm', {
          x: sqX + 46,
          y: sqY + sqPt / 2 - 4,
          size: 10,
          font,
          color: rgb(0.78, 0.35, 0.25),
        });
      }

      pagesWritten++;
    }
  }

  const bytes = await outPdf.save();
  return { bytes, pagesWritten, skippedPages };
}
