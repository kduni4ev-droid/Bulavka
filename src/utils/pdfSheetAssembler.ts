import * as pdfjsLib from 'pdfjs-dist';
import { PDFDocument, degrees } from 'pdf-lib';

const MM_TO_PT = 72 / 25.4;

export interface DetectedSheetInfo {
  pageNum: number; // 1-based
  widthPt: number;
  heightPt: number;
  detectedLabel?: string;
  detectedRow?: number; // 0-based
  detectedCol?: number; // 0-based
  likelyInstruction: boolean;
}

export interface SheetCell {
  pageNum: number; // 1-based
  rotation: 0 | 90 | 180 | 270;
}

export interface SheetAssemblyPlan {
  rows: number;
  cols: number;
  /** grid[row * cols + col] = SheetCell | null */
  cells: (SheetCell | null)[];
  excludedPages: number[];
  autoConfidence: 'high' | 'low';
  reason: string;
  tileWidthPt: number;
  tileHeightPt: number;
  marginTrimMm: number;
}

/**
 * Inspect text & dimensions of all pages in a multi-page PDF to try auto-detecting
 * the A4/Letter tiling grid (e.g. A1/A2/B1, 1-1/1-2, Row 1 Col 2, or numbered pages).
 */
export async function analyzeMultiPagePdf(
  pdfDoc: pdfjsLib.PDFDocumentProxy
): Promise<{ sheets: DetectedSheetInfo[]; plan: SheetAssemblyPlan }> {
  const numPages = pdfDoc.numPages;
  const sheets: DetectedSheetInfo[] = [];

  for (let p = 1; p <= numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    let text = '';
    try {
      const tc = await page.getTextContent();
      text = tc.items
        .map((it) => ('str' in it ? it.str : ''))
        .join(' ')
        .trim();
    } catch {
      text = '';
    }

    // Detect A1 / B2 / C3 style grid coordinates
    let detectedRow: number | undefined;
    let detectedCol: number | undefined;
    let detectedLabel: string | undefined;

    const alphaNum = text.match(/\b([A-J])[\s\-_]?(\d{1,2})\b/);
    const rowColText = text.match(/\b(?:row|ряд|r)[\s.:_-]*(\d{1,2})[\s,;/-]+(?:col|кол|c)[\s.:_-]*(\d{1,2})\b/i);
    const pairDash = text.match(/\b(\d{1,2})\s*[-/]\s*(\d{1,2})\b/);

    if (rowColText) {
      detectedRow = Math.max(0, parseInt(rowColText[1], 10) - 1);
      detectedCol = Math.max(0, parseInt(rowColText[2], 10) - 1);
      detectedLabel = `R${detectedRow + 1}C${detectedCol + 1}`;
    } else if (alphaNum) {
      const rowChar = alphaNum[1].charCodeAt(0) - 'A'.charCodeAt(0);
      const colNum = parseInt(alphaNum[2], 10) - 1;
      if (rowChar >= 0 && rowChar <= 12 && colNum >= 0 && colNum <= 15) {
        detectedRow = rowChar;
        detectedCol = colNum;
        detectedLabel = `${alphaNum[1]}${alphaNum[2]}`;
      }
    } else if (pairDash) {
      const r = parseInt(pairDash[1], 10) - 1;
      const c = parseInt(pairDash[2], 10) - 1;
      if (r >= 0 && r <= 12 && c >= 0 && c <= 12) {
        detectedRow = r;
        detectedCol = c;
        detectedLabel = `${r + 1}-${c + 1}`;
      }
    }

    // Heuristic: pages with lots of prose text (> 450 chars) and no grid label are likely cover/instructions
    const likelyInstruction = text.length > 450 && detectedRow === undefined;

    sheets.push({
      pageNum: p,
      widthPt: vp.width,
      heightPt: vp.height,
      detectedLabel,
      detectedRow,
      detectedCol,
      likelyInstruction,
    });
  }

  // Find dominant page size (A4 / Letter)
  const tileCandidates = sheets.filter((s) => !s.likelyInstruction);
  const activeSheets = tileCandidates.length > 0 ? tileCandidates : sheets;
  const excludedPages = sheets
    .filter((s) => !activeSheets.includes(s))
    .map((s) => s.pageNum);

  const tileWidthPt = activeSheets[0]?.widthPt || 595.28;
  const tileHeightPt = activeSheets[0]?.heightPt || 841.89;

  // Check if we have reliable row/col labels on >= 60% of tile pages
  const labeled = activeSheets.filter(
    (s) => s.detectedRow !== undefined && s.detectedCol !== undefined
  );

  if (labeled.length >= Math.max(2, Math.ceil(activeSheets.length * 0.6))) {
    const maxRow = Math.max(...labeled.map((s) => s.detectedRow!));
    const maxCol = Math.max(...labeled.map((s) => s.detectedCol!));
    const rows = maxRow + 1;
    const cols = maxCol + 1;
    const cells: (SheetCell | null)[] = new Array(rows * cols).fill(null);
    const unplaced: number[] = [...excludedPages];

    for (const s of activeSheets) {
      if (s.detectedRow !== undefined && s.detectedCol !== undefined) {
        const idx = s.detectedRow * cols + s.detectedCol;
        if (idx >= 0 && idx < cells.length && !cells[idx]) {
          cells[idx] = { pageNum: s.pageNum, rotation: 0 };
        } else {
          unplaced.push(s.pageNum);
        }
      } else {
        unplaced.push(s.pageNum);
      }
    }

    return {
      sheets,
      plan: {
        rows,
        cols,
        cells,
        excludedPages: unplaced,
        autoConfidence: unplaced.length === excludedPages.length ? 'high' : 'low',
        reason:
          unplaced.length === excludedPages.length
            ? `Автоматически распознана сетка ${cols}×${rows} по нумерации листов (${labeled[0].detectedLabel}…)`
            : 'Часть листов не удалось однозначно распознать по нумерации — проверьте и перетащите их вручную.',
        tileWidthPt,
        tileHeightPt,
        marginTrimMm: 10,
      },
    };
  }

  // Fallback: guess near-square grid (low confidence → prompt user to adjust manually!)
  const count = activeSheets.length;
  const cols = Math.max(1, Math.ceil(Math.sqrt(count)));
  const rows = Math.max(1, Math.ceil(count / cols));
  const cells: (SheetCell | null)[] = new Array(rows * cols).fill(null);
  activeSheets.forEach((s, i) => {
    cells[i] = { pageNum: s.pageNum, rotation: 0 };
  });

  return {
    sheets,
    plan: {
      rows,
      cols,
      cells,
      excludedPages,
      autoConfidence: 'low',
      reason:
        'В PDF не найдены стандартные координаты сетки (A1, B1…). Разложите листы вручную, перетаскивая их в нужные ячейки и настроив число колонок.',
      tileWidthPt,
      tileHeightPt,
      marginTrimMm: 10,
    },
  };
}

/** Render crisp small thumbnail data URLs for all pages so the user can visually align lines */
export async function renderPageThumbnails(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  thumbWidthPx = 150
): Promise<Map<number, string>> {
  const map = new Map<number, string>();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return map;

  for (let p = 1; p <= pdfDoc.numPages; p++) {
    try {
      const page = await pdfDoc.getPage(p);
      const rawVp = page.getViewport({ scale: 1 });
      const scale = thumbWidthPx / Math.max(1, rawVp.width);
      const vp = page.getViewport({ scale });
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
      map.set(p, canvas.toDataURL('image/jpeg', 0.72));
    } catch {
      // skip broken page
    }
  }
  return map;
}

/**
 * Losslessly assemble the arranged multi-page PDF tiles into ONE continuous 1:1 vector PDF sheet!
 * Trims printer margins on each tile so pattern contours line up accurately.
 */
export async function assemblePagesToSinglePdf(
  sourcePdfBytes: Uint8Array,
  plan: SheetAssemblyPlan
): Promise<Uint8Array> {
  const srcPdf = await PDFDocument.load(sourcePdfBytes, { ignoreEncryption: true });
  const outPdf = await PDFDocument.create();

  const trimPt = Math.max(0, plan.marginTrimMm) * MM_TO_PT;
  const effW = Math.max(40, plan.tileWidthPt - trimPt * 2);
  const effH = Math.max(40, plan.tileHeightPt - trimPt * 2);

  const totalW = effW * plan.cols;
  const totalH = effH * plan.rows;

  const outPage = outPdf.addPage([totalW, totalH]);

  for (let r = 0; r < plan.rows; r++) {
    for (let c = 0; c < plan.cols; c++) {
      const cell = plan.cells[r * plan.cols + c];
      if (!cell) continue;
      const srcIdx = cell.pageNum - 1;
      if (srcIdx < 0 || srcIdx >= srcPdf.getPageCount()) continue;

      const srcPage = srcPdf.getPage(srcIdx);
      const { width: pw, height: ph } = srcPage.getSize();

      // Embed clipped interior of the source page (trimming printer margins on all 4 sides)
      const clipLeft = Math.min(trimPt, pw * 0.25);
      const clipBottom = Math.min(trimPt, ph * 0.25);
      const clipRight = Math.max(clipLeft + 20, pw - clipLeft);
      const clipTop = Math.max(clipBottom + 20, ph - clipBottom);

      const embedded = await outPdf.embedPage(srcPage, {
        left: clipLeft,
        bottom: clipBottom,
        right: clipRight,
        top: clipTop,
      });

      const drawX = c * effW;
      // PDF y-axis is bottom-up, whereas grid row 0 is at the TOP
      const drawY = totalH - (r + 1) * effH;

      if (cell.rotation === 0) {
        outPage.drawPage(embedded, {
          x: drawX,
          y: drawY,
          width: effW,
          height: effH,
        });
      } else if (cell.rotation === 90) {
        outPage.drawPage(embedded, {
          x: drawX + effW,
          y: drawY,
          width: effH,
          height: effW,
          rotate: degrees(90),
        });
      } else if (cell.rotation === 180) {
        outPage.drawPage(embedded, {
          x: drawX + effW,
          y: drawY + effH,
          width: effW,
          height: effH,
          rotate: degrees(180),
        });
      } else if (cell.rotation === 270) {
        outPage.drawPage(embedded, {
          x: drawX,
          y: drawY + effH,
          width: effH,
          height: effW,
          rotate: degrees(270),
        });
      }
    }
  }

  return outPdf.save();
}
