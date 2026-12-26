import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';

export interface TilingPlan {
  cols: number;
  rows: number;
  totalTiles: number;
  pageWidthMm: number;
  pageHeightMm: number;
}

const MM_TO_PT = 72 / 25.4; // exact 2.834645669 pt per mm
const A4_W_PT = 210 * MM_TO_PT; // 595.2756 pt
const A4_H_PT = 297 * MM_TO_PT; // 841.8898 pt

export function computeA4TilingPlan(
  sourceWidthPt: number,
  sourceHeightPt: number,
  marginMm = 10,
  scaleXPercent = 100,
  scaleYPercent = 100
): TilingPlan {
  const scaledW = sourceWidthPt * (scaleXPercent / 100);
  const scaledH = sourceHeightPt * (scaleYPercent / 100);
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
 * Slices a PDF page into exact 1:1 A4 pages with independent X (width) & Y (height) fit scaling,
 * zero cumulative rounding drift, cut/tape guide borders, Row/Col labels,
 * exact 50.0 x 50.0 mm (5x5 cm) calibration square on page 1, and optional blank-page skipping.
 */
export async function generateA4TiledPdf(options: {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNum: number;
  marginMm: number;
  scaleXPercent: number;
  scaleYPercent: number;
  skipBlankPages: boolean;
  onProgress?: (current: number, total: number) => void;
}): Promise<{ bytes: Uint8Array; pagesWritten: number; skippedPages: number }> {
  const { pdfDoc, pageNum, marginMm, scaleXPercent, scaleYPercent, skipBlankPages, onProgress } =
    options;

  const page = await pdfDoc.getPage(pageNum);
  const rawVp = page.getViewport({ scale: 1 }); // exact PDF points (1/72 inch)
  const plan = computeA4TilingPlan(rawVp.width, rawVp.height, marginMm, scaleXPercent, scaleYPercent);

  const marginPt = marginMm * MM_TO_PT;
  const usableW = A4_W_PT - marginPt * 2;
  const usableH = A4_H_PT - marginPt * 2;

  // Render source page at high resolution (capped safely at 3600px for mobile RAM)
  const maxCanvasSide = 3600;
  const maxFit = Math.max(scaleXPercent, scaleYPercent) / 100;
  const safeRenderScale = Math.min(
    2.0 * maxFit,
    maxCanvasSide / Math.max(1, Math.max(rawVp.width, rawVp.height))
  );
  const renderVp = page.getViewport({ scale: safeRenderScale });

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

  // Independent X and Y ratios from scaled physical PDF points to rendered canvas pixels
  const scaledTotalW = rawVp.width * (scaleXPercent / 100);
  const scaledTotalH = rawVp.height * (scaleYPercent / 100);
  const pxPerPtX = fullCanvas.width / scaledTotalW;
  const pxPerPtY = fullCanvas.height / scaledTotalH;

  // Exact pixel size of one A4 usable area on the rendered canvas
  const tileSrcW = Math.max(1, Math.round(usableW * pxPerPtX));
  const tileSrcH = Math.max(1, Math.round(usableH * pxPerPtY));

  const outPdf = await PDFDocument.create();
  const font = await outPdf.embedFont(StandardFonts.Helvetica);
  const tileCanvas = document.createElement('canvas');
  tileCanvas.width = tileSrcW;
  tileCanvas.height = tileSrcH;
  const tileCtx = tileCanvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!tileCtx) throw new Error('Tile canvas error');

  let pagesWritten = 0;
  let skippedPages = 0;
  let step = 0;

  for (let r = 0; r < plan.rows; r++) {
    for (let c = 0; c < plan.cols; c++) {
      step++;
      onProgress?.(step, plan.totalTiles);

      // Compute exact floating-point origin to prevent drift across tiles
      const sx = c * usableW * pxPerPtX;
      const sy = r * usableH * pxPerPtY;
      const sw = Math.min(usableW * pxPerPtX, Math.max(0, fullCanvas.width - sx));
      const sh = Math.min(usableH * pxPerPtY, Math.max(0, fullCanvas.height - sy));

      tileCtx.fillStyle = '#FFFFFF';
      tileCtx.fillRect(0, 0, tileCanvas.width, tileCanvas.height);
      if (sw > 0 && sh > 0) {
        const destW = (sw / (usableW * pxPerPtX)) * tileCanvas.width;
        const destH = (sh / (usableH * pxPerPtY)) * tileCanvas.height;
        tileCtx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, destW, destH);
      }

      if (skipBlankPages && (r > 0 || c > 0)) {
        const imgData = tileCtx.getImageData(0, 0, tileCanvas.width, tileCanvas.height).data;
        let darkPixels = 0;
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

      const jpegDataUrl = tileCanvas.toDataURL('image/jpeg', 0.92);
      const jpegBytes = Uint8Array.from(atob(jpegDataUrl.split(',')[1]), (ch) => ch.charCodeAt(0));
      const embeddedImg = await outPdf.embedJpg(jpegBytes);

      const outPage = outPdf.addPage([A4_W_PT, A4_H_PT]);
      outPage.drawImage(embeddedImg, {
        x: marginPt,
        y: marginPt,
        width: usableW,
        height: usableH,
      });

      // Exact cut/tape frame
      outPage.drawRectangle({
        x: marginPt,
        y: marginPt,
        width: usableW,
        height: usableH,
        borderColor: rgb(0.5, 0.5, 0.5),
        borderWidth: 0.7,
        borderDashArray: [4, 3],
      });

      outPage.drawText(
        `Bulavka A4  |  Row ${r + 1} / Col ${c + 1}  |  Fit X:${scaleXPercent}% Y:${scaleYPercent}%  (Print at 100%)`,
        {
          x: marginPt + 4,
          y: Math.max(4, marginPt - 10),
          size: 7.5,
          font,
          color: rgb(0.35, 0.35, 0.35),
        }
      );

      // Exact 50.0 x 50.0 mm (5 x 5 cm) calibration square on Page 1
      if (pagesWritten === 0) {
        const sqPt = 50 * MM_TO_PT;
        const sqX = A4_W_PT - marginPt - sqPt - 8;
        const sqY = A4_H_PT - marginPt - sqPt - 8;
        outPage.drawRectangle({
          x: sqX,
          y: sqY,
          width: sqPt,
          height: sqPt,
          color: rgb(1, 1, 1),
          opacity: 0.88,
          borderColor: rgb(0.78, 0.35, 0.25),
          borderWidth: 1.5,
        });
        outPage.drawText('5 x 5 cm', {
          x: sqX + 46,
          y: sqY + sqPt / 2 + 2,
          size: 10,
          font,
          color: rgb(0.78, 0.35, 0.25),
        });
        outPage.drawText(`X:${scaleXPercent}% Y:${scaleYPercent}%`, {
          x: sqX + 34,
          y: sqY + sqPt / 2 - 12,
          size: 8,
          font,
          color: rgb(0.35, 0.35, 0.35),
        });
      }

      pagesWritten++;
    }
  }

  const bytes = await outPdf.save();
  return { bytes, pagesWritten, skippedPages };
}
