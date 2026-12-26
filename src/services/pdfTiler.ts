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
const A4_W_PT = 210 * MM_TO_PT;
const A4_H_PT = 297 * MM_TO_PT;

function rowIndexToLetter(r: number): string {
  let label = '';
  let n = r;
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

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
 * Generates a 1:1 multi-page A4 PDF:
 * - Page 1: Assembly Map (grid A1, A2, B1... showing skipped blank tiles)
 * - Subsequent pages: Exact 1:1 tiles with corner coordinates (A1, A2...), cut frame,
 *   and exact 50.0 x 50.0 mm (5x5 cm) calibration square on the first pattern tile.
 */
export async function generateA4TiledPdf(options: {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNum: number;
  marginMm: number;
  scaleXPercent: number;
  scaleYPercent: number;
  skipBlankPages: boolean;
  optionalContentConfigPromise?: ReturnType<pdfjsLib.PDFDocumentProxy['getOptionalContentConfig']>;
  onProgress?: (current: number, total: number) => void;
}): Promise<{ bytes: Uint8Array; pagesWritten: number; skippedPages: number }> {
  const {
    pdfDoc,
    pageNum,
    marginMm,
    scaleXPercent,
    scaleYPercent,
    skipBlankPages,
    optionalContentConfigPromise,
    onProgress,
  } = options;

  const page = await pdfDoc.getPage(pageNum);
  const rawVp = page.getViewport({ scale: 1 });
  const plan = computeA4TilingPlan(rawVp.width, rawVp.height, marginMm, scaleXPercent, scaleYPercent);

  const marginPt = marginMm * MM_TO_PT;
  const usableW = A4_W_PT - marginPt * 2;
  const usableH = A4_H_PT - marginPt * 2;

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
    optionalContentConfigPromise,
  }).promise;

  const scaledTotalW = rawVp.width * (scaleXPercent / 100);
  const scaledTotalH = rawVp.height * (scaleYPercent / 100);
  const pxPerPtX = fullCanvas.width / scaledTotalW;
  const pxPerPtY = fullCanvas.height / scaledTotalH;

  const tileSrcW = Math.max(1, Math.round(usableW * pxPerPtX));
  const tileSrcH = Math.max(1, Math.round(usableH * pxPerPtY));

  const outPdf = await PDFDocument.create();
  const font = await outPdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await outPdf.embedFont(StandardFonts.HelveticaBold);

  // Reserve Page 1 for the Assembly Map
  const mapPage = outPdf.addPage([A4_W_PT, A4_H_PT]);

  const tileCanvas = document.createElement('canvas');
  tileCanvas.width = tileSrcW;
  tileCanvas.height = tileSrcH;
  const tileCtx = tileCanvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!tileCtx) throw new Error('Tile canvas error');

  const gridStatus: { r: number; c: number; code: string; skipped: boolean; pageIndex?: number }[] = [];
  let pagesWritten = 0;
  let skippedPages = 0;
  let step = 0;

  for (let r = 0; r < plan.rows; r++) {
    for (let c = 0; c < plan.cols; c++) {
      step++;
      onProgress?.(step, plan.totalTiles);

      const code = `${rowIndexToLetter(r)}${c + 1}`;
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
          gridStatus.push({ r, c, code, skipped: true });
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

      // Exact dashed cut/tape border
      outPage.drawRectangle({
        x: marginPt,
        y: marginPt,
        width: usableW,
        height: usableH,
        borderColor: rgb(0.45, 0.45, 0.45),
        borderWidth: 0.75,
        borderDashArray: [4, 3],
      });

      // Corner coordinate labels (A1, A2, B1...) in all 4 corners for effortless taping
      const cornerColor = rgb(0.78, 0.35, 0.25);
      outPage.drawText(code, { x: marginPt + 6, y: A4_H_PT - marginPt - 14, size: 10, font: fontBold, color: cornerColor });
      outPage.drawText(code, { x: A4_W_PT - marginPt - 22, y: A4_H_PT - marginPt - 14, size: 10, font: fontBold, color: cornerColor });
      outPage.drawText(code, { x: marginPt + 6, y: marginPt + 6, size: 10, font: fontBold, color: cornerColor });
      outPage.drawText(code, { x: A4_W_PT - marginPt - 22, y: marginPt + 6, size: 10, font: fontBold, color: cornerColor });

      outPage.drawText(
        `Bulavka A4  |  Tile ${code}  |  Margin ${marginMm}mm  |  Fit X:${scaleXPercent}% Y:${scaleYPercent}%  |  Print at 100%`,
        {
          x: marginPt + 4,
          y: Math.max(4, marginPt - 10),
          size: 7.5,
          font,
          color: rgb(0.35, 0.35, 0.35),
        }
      );

      // Exact 50.0 x 50.0 mm (5 x 5 cm) calibration square on first pattern tile
      if (pagesWritten === 0) {
        const sqPt = 50 * MM_TO_PT;
        const sqX = A4_W_PT - marginPt - sqPt - 10;
        const sqY = A4_H_PT - marginPt - sqPt - 26;
        outPage.drawRectangle({
          x: sqX,
          y: sqY,
          width: sqPt,
          height: sqPt,
          color: rgb(1, 1, 1),
          opacity: 0.9,
          borderColor: cornerColor,
          borderWidth: 1.5,
        });
        outPage.drawText('5 x 5 cm', {
          x: sqX + 46,
          y: sqY + sqPt / 2 + 2,
          size: 10,
          font: fontBold,
          color: cornerColor,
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
      gridStatus.push({ r, c, code, skipped: false, pageIndex: pagesWritten + 1 });
    }
  }

  // Draw the Assembly Map on Page 1
  mapPage.drawText('Bulavka - A4 Assembly Map (1:1)', {
    x: 42,
    y: A4_H_PT - 55,
    size: 18,
    font: fontBold,
    color: rgb(0.12, 0.11, 0.1),
  });
  mapPage.drawText(
    `Grid: ${plan.cols} cols x ${plan.rows} rows  |  Active tiles: ${pagesWritten}  |  Skipped blank: ${skippedPages}`,
    {
      x: 42,
      y: A4_H_PT - 78,
      size: 10,
      font,
      color: rgb(0.35, 0.35, 0.35),
    }
  );
  mapPage.drawText(
    `Size: ${plan.pageWidthMm} x ${plan.pageHeightMm} mm  |  Margin: ${marginMm} mm  |  Fit X:${scaleXPercent}% Y:${scaleYPercent}%  |  PRINT AT 100%`,
    {
      x: 42,
      y: A4_H_PT - 95,
      size: 9.5,
      font: fontBold,
      color: rgb(0.78, 0.35, 0.25),
    }
  );

  // Draw visual grid preview on Map Page
  const mapMaxW = A4_W_PT - 84;
  const mapMaxH = A4_H_PT - 180;
  const cellAspect = A4_W_PT / A4_H_PT;
  const cellW = Math.min(mapMaxW / plan.cols, (mapMaxH / plan.rows) * cellAspect);
  const cellH = cellW / cellAspect;
  const startX = 42 + (mapMaxW - cellW * plan.cols) / 2;
  const startY = A4_H_PT - 130;

  for (const cell of gridStatus) {
    const x = startX + cell.c * cellW;
    const y = startY - (cell.r + 1) * cellH;
    mapPage.drawRectangle({
      x,
      y,
      width: cellW - 2,
      height: cellH - 2,
      color: cell.skipped ? rgb(0.93, 0.92, 0.91) : rgb(0.98, 0.96, 0.94),
      borderColor: cell.skipped ? rgb(0.8, 0.8, 0.8) : rgb(0.78, 0.35, 0.25),
      borderWidth: cell.skipped ? 0.5 : 1.1,
    });
    const fontSize = Math.max(7, Math.min(12, cellW * 0.28));
    mapPage.drawText(cell.code, {
      x: x + cellW * 0.22,
      y: y + cellH * 0.52,
      size: fontSize,
      font: fontBold,
      color: cell.skipped ? rgb(0.6, 0.6, 0.6) : rgb(0.12, 0.11, 0.1),
    });
    mapPage.drawText(cell.skipped ? 'empty' : `p.${cell.pageIndex}`, {
      x: x + cellW * 0.18,
      y: y + cellH * 0.24,
      size: Math.max(6, fontSize - 2),
      font,
      color: cell.skipped ? rgb(0.65, 0.65, 0.65) : rgb(0.29, 0.42, 0.35),
    });
  }

  const bytes = await outPdf.save();
  return { bytes, pagesWritten: pagesWritten + 1, skippedPages };
}
