import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import { ensureCanvasFontsLoaded, getFontOption } from '../data/fonts';
import { getPresetPosterForMovie } from '../data/imdbPresetPosters';
import { DEFAULT_MOVIES_BY_TEMPLATE, DEFAULT_MOVIE_NIGHT_PASSES } from '../data/movies';
import { PRODUCT_TEMPLATES, resolveAdaptiveGrid, resolvePageSpec } from '../data/templates';
import { resolveEffectiveTheme } from '../data/themes';
import {
  CustomHeaderSettings,
  EditablePosterTheme,
  ExportedPosterAsset,
  MovieItem,
  MovieNightPass,
  OrientationMode,
  PrintRatioKey,
  ProductTemplate,
  SlotDisplayMode,
  UserSlotCustomization,
} from '../types/studio';
import { fitTwoLineMovieLabel } from './posterTextLayout';
import { encodeStrippedPng, injectJpegDpi, injectPngDpi } from './imageExportMetadata';

const PT_TO_MM = 0.352777778;
const exportImageDataUrlCache = new Map<string, string>();

function sampleBitmapBorderCss(img: HTMLImageElement, fallback = '#121319'): string {
  try {
    const sc = document.createElement('canvas');
    sc.width = 16;
    sc.height = 16;
    const sctx = sc.getContext('2d');
    if (!sctx) return fallback;
    sctx.drawImage(img, 0, 0, 16, 16);
    const data = sctx.getImageData(0, 0, 16, 16).data;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;
    for (let y = 1; y < 15; y++) {
      for (const x of [0, 15]) {
        const i = (y * 16 + x) * 4;
        if (data[i + 3] > 20) {
          rSum += data[i];
          gSum += data[i + 1];
          bSum += data[i + 2];
          count++;
        }
      }
    }
    if (count === 0) return fallback;
    return `rgb(${Math.round(rSum / count)}, ${Math.round(gSum / count)}, ${Math.round(bSum / count)})`;
  } catch {
    return fallback;
  }
}

async function toFitted3x4DataUrl(src: string): Promise<string | null> {
  if (!src) return null;
  const cached = exportImageDataUrlCache.get(src);
  if (cached) return cached;

  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const targetW = 600;
        const targetH = 800;
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = sampleBitmapBorderCss(img, '#121319');
        ctx.fillRect(0, 0, targetW, targetH);

        const scale = Math.min(targetW / Math.max(1, img.width), targetH / Math.max(1, img.height));
        const dw = img.width * scale;
        const dh = img.height * scale;
        const dx = (targetW - dw) / 2;
        const dy = (targetH - dh) / 2;
        ctx.drawImage(img, dx, dy, dw, dh);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
        exportImageDataUrlCache.set(src, dataUrl);
        resolve(dataUrl);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function resolveCustomizationsForExport(
  movies: MovieItem[],
  customizations: Record<string, UserSlotCustomization>,
  slotMode: SlotDisplayMode
): Promise<Record<string, UserSlotCustomization>> {
  if (slotMode === 'blank') return customizations;

  const resolved: Record<string, UserSlotCustomization> = { ...customizations };
  const targets = movies
    .map((m) => {
      const cur = customizations[m.id];
      const title = cur?.title || m.title;
      const year = cur?.year || m.year;
      const src = cur?.imageDataUrl || getPresetPosterForMovie(title, year)?.posterUrl || '';
      return { movie: m, cur, src };
    })
    .filter((item) => Boolean(item.src));

  for (let i = 0; i < targets.length; i += 15) {
    const slice = targets.slice(i, i + 15);
    await Promise.all(
      slice.map(async ({ movie, cur, src }) => {
        const dataUrl = await toFitted3x4DataUrl(src);
        if (dataUrl) {
          resolved[movie.id] = { ...(cur || { rating: 0 }), imageDataUrl: dataUrl };
        }
      })
    );
  }
  return resolved;
}

async function loadBitmapMap(
  movies: MovieItem[],
  customizations: Record<string, UserSlotCustomization>,
  slotMode: SlotDisplayMode
): Promise<Record<string, HTMLImageElement>> {
  const bitmaps: Record<string, HTMLImageElement> = {};
  if (slotMode === 'blank') return bitmaps;

  await Promise.all(
    movies.map(
      (m) =>
        new Promise<void>((resolve) => {
          const cur = customizations[m.id];
          const src =
            cur?.imageDataUrl ||
            getPresetPosterForMovie(cur?.title || m.title, cur?.year || m.year)?.posterUrl ||
            '';
          if (!src) {
            resolve();
            return;
          }
          const img = new Image();
          img.referrerPolicy = 'no-referrer';
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            bitmaps[m.id] = img;
            resolve();
          };
          img.onerror = () => resolve();
          img.src = src;
        })
    )
  );
  return bitmaps;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(
    clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean,
    16
  );
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function sanitizeFooterQuote(quote: string): string {
  return quote.replace(/\s*·\s*300 DPI Edition/gi, '').trim();
}

function drawVectorStarPdf(
  doc: jsPDF,
  cx: number,
  cy: number,
  outerR: number,
  strokeRgb: [number, number, number],
  fillRgb: [number, number, number],
  filled: boolean
) {
  const innerR = outerR * 0.42;
  const points: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    points.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle)]);
  }
  doc.setDrawColor(...(filled ? fillRgb : strokeRgb));
  doc.setFillColor(...fillRgb);
  doc.setLineWidth(0.32);

  const lines: [number, number][] = [];
  for (let i = 1; i < points.length; i++) {
    lines.push([points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]]);
  }
  doc.lines(lines, points[0][0], points[0][1], [1, 1], filled ? 'FD' : 'S', true);
}

function draw5StarsPdf(
  doc: jsPDF,
  centerX: number,
  centerY: number,
  starRadius: number,
  gap: number,
  rating: number,
  strokeRgb: [number, number, number],
  fillRgb: [number, number, number]
) {
  const totalWidth = 5 * (starRadius * 2) + 4 * gap;
  let x = centerX - totalWidth / 2 + starRadius;
  for (let s = 1; s <= 5; s++) {
    drawVectorStarPdf(doc, x, centerY, starRadius, strokeRgb, fillRgb, s <= rating);
    x += starRadius * 2 + gap;
  }
}

function drawBarcodePdf(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  height: number,
  colorRgb: [number, number, number],
  seed: number
) {
  doc.setFillColor(...colorRgb);
  let cx = x;
  let i = 0;
  while (cx < x + width - 1) {
    const w = (seed + i * 7) % 3 === 0 ? 1.2 : (seed + i) % 2 === 0 ? 0.75 : 0.45;
    const gap = (seed + i * 5) % 2 === 0 ? 0.85 : 0.6;
    if (cx + w <= x + width) {
      doc.rect(cx, y, w, height, 'F');
    }
    cx += w + gap;
    i++;
  }
}

function safeAddImage(doc: jsPDF, dataUrl: string, x: number, y: number, w: number, h: number) {
  try {
    if (!dataUrl.startsWith('data:image/')) return;
    const fmt = dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    doc.addImage(dataUrl, fmt, x, y, w, h, undefined, 'FAST');
  } catch {
    // Fallback gracefully if image format is unsupported
  }
}

function mixRgb(
  fg: [number, number, number],
  bg: [number, number, number],
  alpha: number
): [number, number, number] {
  const a = Math.max(0.05, Math.min(1, alpha));
  return [
    Math.round(bg[0] + (fg[0] - bg[0]) * a),
    Math.round(bg[1] + (fg[1] - bg[1]) * a),
    Math.round(bg[2] + (fg[2] - bg[2]) * a),
  ];
}

function resolveBrandFooterReserveMm(
  headerSettings: CustomHeaderSettings,
  scaleFactor: number
): number {
  const txt = (headerSettings.brandFooterText || '').trim();
  if (headerSettings.brandFooterVisible === false || !txt) return 0;
  const pt = headerSettings.brandFooterSizePt || 9;
  return Math.max(7.5 * scaleFactor, pt * PT_TO_MM * scaleFactor * 2.1);
}

function resolveTitleAnchorX(
  align: 'left' | 'center' | 'right',
  offsetXPct: number,
  pageW: number,
  innerX: number,
  innerW: number
): number {
  const base =
    align === 'left' ? innerX : align === 'right' ? innerX + innerW : pageW / 2;
  return base + ((offsetXPct || 0) / 100) * innerW;
}

function drawPosterTitlePdf(
  doc: jsPDF,
  cleanTitle: string,
  headerSettings: CustomHeaderSettings,
  pageW: number,
  innerX: number,
  innerW: number,
  baselineY: number,
  scaleFactor: number,
  titleColorRgb: [number, number, number],
  pdfFamily: 'times' | 'helvetica' | 'courier'
) {
  if (!cleanTitle) return;
  const align = headerSettings.titleAlign || 'center';
  const titlePt = (headerSettings.titleFontSizePt || 26) * scaleFactor;
  const tx = resolveTitleAnchorX(
    align,
    headerSettings.titleOffsetX || 0,
    pageW,
    innerX,
    innerW
  );
  const ty = baselineY + (headerSettings.titleOffsetY || 0) * scaleFactor;
  const charSpace =
    (headerSettings.titleLetterSpacingEm || 0) * titlePt * PT_TO_MM;

  doc.setTextColor(...titleColorRgb);
  doc.setFont(pdfFamily, 'bold');
  doc.setFontSize(titlePt);
  doc.text(cleanTitle, tx, ty, { align, charSpace });
}

function drawBrandFooterPdf(
  doc: jsPDF,
  headerSettings: CustomHeaderSettings,
  pageW: number,
  pageH: number,
  margin: number,
  innerX: number,
  innerW: number,
  scaleFactor: number,
  resolvedTheme: EditablePosterTheme
) {
  const raw = (headerSettings.brandFooterText || '').trim();
  if (headerSettings.brandFooterVisible === false || !raw) return;
  const text = headerSettings.brandFooterUppercase ? raw.toUpperCase() : raw;
  const fontOpt = getFontOption(headerSettings.brandFooterFont);
  const pt = (headerSettings.brandFooterSizePt || 9) * scaleFactor;
  const align = headerSettings.brandFooterAlign || 'center';
  const tx = resolveTitleAnchorX(
    align,
    headerSettings.brandFooterOffsetX || 0,
    pageW,
    innerX,
    innerW
  );
  const ty =
    pageH -
    margin -
    3.5 * scaleFactor +
    (headerSettings.brandFooterOffsetY || 0) * scaleFactor;

  const isBold = headerSettings.brandFooterWeight !== '400';
  const isItalic = headerSettings.brandFooterItalic === true;
  const style =
    isBold && isItalic
      ? 'bolditalic'
      : isBold
      ? 'bold'
      : isItalic
      ? 'italic'
      : 'normal';

  const fgHex = (headerSettings.brandFooterColor || '').trim() || resolvedTheme.textMuted;
  const blendedRgb = mixRgb(
    hexToRgb(fgHex),
    hexToRgb(resolvedTheme.bg),
    headerSettings.brandFooterOpacity ?? 0.85
  );
  const charSpace = (headerSettings.brandFooterTrackingEm ?? 0.14) * pt * PT_TO_MM;

  doc.setTextColor(...blendedRgb);
  doc.setFont(fontOpt.pdfFamily, style);
  doc.setFontSize(pt);
  doc.text(text, tx, ty, { align, charSpace });
}

export function buildTemplatePdf(
  template: ProductTemplate,
  ratioKey: PrintRatioKey,
  orientationMode: OrientationMode,
  slotMode: SlotDisplayMode,
  customizations: Record<string, UserSlotCustomization>,
  headerSettings: CustomHeaderSettings,
  passes: MovieNightPass[] = DEFAULT_MOVIE_NIGHT_PASSES,
  moviesOverride?: MovieItem[],
  themeOverride?: EditablePosterTheme
): jsPDF {
  const pageSpec = resolvePageSpec(ratioKey, orientationMode);
  const pageW = pageSpec.widthMm;
  const pageH = pageSpec.heightMm;
  const pdfOrient = pageW > pageH ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation: pdfOrient,
    unit: 'mm',
    format: [pageW, pageH],
    compress: true,
  });

  const resolvedTheme = themeOverride || resolveEffectiveTheme(template, {});
  const titleFontOpt = getFontOption(headerSettings.titleFont);
  const bodyFontOpt = getFontOption(headerSettings.bodyFont);
  const titlePtBase = headerSettings.titleFontSizePt || 26;
  const cleanTitle = (headerSettings.customTitle || '').trim();

  const bg = hexToRgb(resolvedTheme.bg);
  const surface = hexToRgb(resolvedTheme.surface);
  const border = hexToRgb(resolvedTheme.border);
  const slotBg = hexToRgb(resolvedTheme.slotBg);
  const slotBorder = hexToRgb(resolvedTheme.slotBorder);
  const textPrimary = hexToRgb(resolvedTheme.textPrimary);
  const textMuted = hexToRgb(resolvedTheme.textMuted);
  const titleColor = hexToRgb(resolvedTheme.titleColor);
  const accent = hexToRgb(resolvedTheme.accent);
  const starStroke = hexToRgb(resolvedTheme.starStroke);
  const starFill = hexToRgb(resolvedTheme.starFill);

  const scaleFactor = Math.min(pageW, pageH) / 594;
  const cleanFooterQuote = sanitizeFooterQuote(headerSettings.footerQuote);

  // Full background
  doc.setFillColor(...bg);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Outer double editorial frame border
  const margin = Math.min(pageW, pageH) * 0.03;
  doc.setDrawColor(...border);
  doc.setLineWidth(0.6 * scaleFactor);
  doc.rect(margin, margin, pageW - margin * 2, pageH - margin * 2);
  doc.setLineWidth(0.25 * scaleFactor);
  doc.rect(
    margin + 2.2 * scaleFactor,
    margin + 2.2 * scaleFactor,
    pageW - (margin + 2.2 * scaleFactor) * 2,
    pageH - (margin + 2.2 * scaleFactor) * 2
  );

  const movies: MovieItem[] = moviesOverride || DEFAULT_MOVIES_BY_TEMPLATE[template.id];
  const effectiveSlotCount =
    template.group === 'A' || template.id === 'top10-filmstrip'
      ? movies.length
      : template.slotCount;
  const grid = resolveAdaptiveGrid(template.id, effectiveSlotCount, orientationMode);
  const showWatchedFooter = headerSettings.showWatchedFooter === true;
  const titleAtBottom = headerSettings.titlePlacement === 'bottom';
  const brandReserve = resolveBrandFooterReserveMm(headerSettings, scaleFactor);
  const innerX = margin + 6 * scaleFactor;
  const innerW = pageW - (margin + 6 * scaleFactor) * 2;
  const titleHApprox = cleanTitle ? titlePtBase * PT_TO_MM * scaleFactor : 0;
  const topTitleBaselineY = margin + 10 * scaleFactor + titleHApprox * 0.78;
  const titleBlockReserve = cleanTitle ? Math.max(11 * scaleFactor, titleHApprox * 1.4) : 0;

  // Group A Watchlist Grids (#1 to #6) + Top 50/100 override on Filmstrip
  if (template.group === 'A' || (template.id === 'top10-filmstrip' && effectiveSlotCount >= 50)) {
    const isTop10 = effectiveSlotCount <= 10;
    const isTop20 = effectiveSlotCount > 10 && effectiveSlotCount <= 20;

    const watchedH = showWatchedFooter ? 14 * scaleFactor : 0;
    const topTitleY = topTitleBaselineY;
    const bottomTitleBaselineY = pageH - margin - brandReserve - watchedH - 2 * scaleFactor;

    if (cleanTitle) {
      drawPosterTitlePdf(
        doc,
        cleanTitle,
        headerSettings,
        pageW,
        innerX,
        innerW,
        titleAtBottom ? bottomTitleBaselineY : topTitleY,
        scaleFactor,
        titleColor,
        titleFontOpt.pdfFamily
      );
    }

    const gridTop = !titleAtBottom && cleanTitle
      ? topTitleY + Math.max(8, titleHApprox * 0.45) * scaleFactor
      : margin + 8 * scaleFactor;
    const bottomTitleGap = titleAtBottom && cleanTitle ? titleBlockReserve + 3 * scaleFactor : 0;
    const footerH = watchedH + brandReserve + bottomTitleGap + 2 * scaleFactor;
    const gridH = pageH - margin - footerH - gridTop;

    const cols = grid.cols;
    const rows = grid.rows;
    const colGap = innerW * (cols >= 20 ? 0.008 : cols >= 10 ? 0.015 : isTop10 ? 0.032 : isTop20 ? 0.022 : 0.015);
    const rowGap = gridH * (isTop10 ? 0.028 : isTop20 ? 0.022 : 0.018);
    const cellW = (innerW - colGap * (cols - 1)) / cols;
    const maxCellH = (gridH - rowGap * (rows - 1)) / rows;

    // Reserve dedicated space for STRICTLY 2 lines (Title / Year OR 2-line Title+(Year)) + 5 stars
    const textAndStarsH = Math.max((isTop10 ? 18 : isTop20 ? 14 : 9.8) * scaleFactor, maxCellH * 0.22);
    let slotW = cellW;
    let slotH = slotW * (4 / 3);
    if (slotH + textAndStarsH > maxCellH) {
      slotH = maxCellH - textAndStarsH;
      slotW = slotH * (3 / 4);
    }

    const totalGridW = cols * cellW + (cols - 1) * colGap;
    const startX = (pageW - totalGridW) / 2;

    movies.forEach((movie, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cellX = startX + col * (cellW + colGap);
      const cellY = gridTop + row * (maxCellH + rowGap);
      const boxX = cellX + (cellW - slotW) / 2;
      const boxY = cellY;

      const custom = customizations[movie.id];
      const title = custom?.title || movie.title;
      const year = custom?.year || movie.year;
      const rating = custom?.rating || 0;

      // 3:4 Poster Slot
      doc.setFillColor(...slotBg);
      doc.setDrawColor(...slotBorder);
      doc.setLineWidth(0.35 * scaleFactor);
      doc.rect(boxX, boxY, slotW, slotH, 'FD');

      if (slotMode === 'custom-art' && custom?.imageDataUrl) {
        safeAddImage(doc, custom.imageDataUrl, boxX + 0.25, boxY + 0.25, slotW - 0.5, slotH - 0.5);
      } else {
        doc.setTextColor(...textMuted);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize((isTop10 ? 7.5 : 5.5) * scaleFactor);
        doc.text(
          String(movie.index).padStart(2, '0'),
          boxX + 1.5 * scaleFactor,
          boxY + 3.5 * scaleFactor
        );
      }

      // Strictly 2 lines max (Title fits line 1 -> Year on line 2; else Title wraps onto line 2 with (Year) inline!)
      const baseTitlePt = (cols >= 20 ? 4.3 : cols >= 10 ? 5.2 : isTop10 ? 9.6 : isTop20 ? 7.8 : 6.5) * scaleFactor;
      const fitted = fitTwoLineMovieLabel(
        title,
        year,
        cellW * 0.96,
        baseTitlePt,
        (txt, sz) => {
          doc.setFont(bodyFontOpt.pdfFamily, 'bold');
          doc.setFontSize(sz);
          return doc.getTextWidth(txt);
        }
      );

      const lineStep = baseTitlePt * 0.44;
      const line1Y = boxY + slotH + (isTop10 ? 4.2 : 2.8) * scaleFactor;

      doc.setTextColor(...textPrimary);
      doc.setFont(bodyFontOpt.pdfFamily, 'bold');
      doc.setFontSize(fitted.fontSize);
      doc.text(fitted.lines[0], cellX + cellW / 2, line1Y, { align: 'center' });

      if (fitted.lines[1]) {
        doc.setTextColor(...(fitted.hasInlineYearOnLine2 ? textPrimary : textMuted));
        doc.setFont(bodyFontOpt.pdfFamily, fitted.hasInlineYearOnLine2 ? 'bold' : 'normal');
        doc.setFontSize(fitted.hasInlineYearOnLine2 ? fitted.fontSize : baseTitlePt * 0.88);
        doc.text(fitted.lines[1], cellX + cellW / 2, line1Y + lineStep, { align: 'center' });
      }

      // 5 Hollow (or filled) stars strictly aligned below line 2
      const starR = (cols >= 20 ? 1.0 : cols >= 10 ? 1.25 : isTop10 ? 2.5 : isTop20 ? 2.0 : 1.55) * scaleFactor;
      const starsY = line1Y + lineStep * 2 + (isTop10 ? 2.2 : 1.2) * scaleFactor;
      draw5StarsPdf(doc, cellX + cellW / 2, starsY, starR, (isTop10 ? 1.3 : 0.85) * scaleFactor, rating, starStroke, starFill);
    });

    if (showWatchedFooter) {
      const ratedCount = movies.filter((m) => (customizations[m.id]?.rating || 0) > 0).length;
      const counterText =
        ratedCount > 0
          ? `${template.counterLabel}:  ${ratedCount}  /  ${effectiveSlotCount}`
          : `${template.counterLabel}:  _____  /  ${effectiveSlotCount}`;
      doc.setTextColor(...accent);
      doc.setFont(bodyFontOpt.pdfFamily, 'bold');
      doc.setFontSize(11 * scaleFactor);
      doc.text(counterText, pageW / 2, pageH - margin - brandReserve - 5.5 * scaleFactor, { align: 'center' });
    }
    drawBrandFooterPdf(doc, headerSettings, pageW, pageH, margin, innerX, innerW, scaleFactor, resolvedTheme);
    return doc;
  }

  // #7 Custom Top 4 Cinema Ticket Print
  if (template.id === 'top4-ticket') {
    const bottomTitleBaselineY = pageH - margin - brandReserve - 10 * scaleFactor;
    if (cleanTitle) {
      drawPosterTitlePdf(
        doc,
        cleanTitle,
        headerSettings,
        pageW,
        innerX,
        innerW,
        titleAtBottom ? bottomTitleBaselineY : topTitleBaselineY,
        scaleFactor,
        titleColor,
        titleFontOpt.pdfFamily
      );
    }

    const startY = !titleAtBottom && cleanTitle
      ? topTitleBaselineY + Math.max(9, titleHApprox * 0.45) * scaleFactor
      : margin + 8 * scaleFactor;
    const bottomReserve = brandReserve + (titleAtBottom && cleanTitle ? titleBlockReserve + 8 * scaleFactor : 0) + 14 * scaleFactor;
    const availH = pageH - margin - bottomReserve - startY;
    const gap = 8 * scaleFactor;
    const cols = grid.cols;
    const rows = grid.rows;
    const ticketW = (innerW - gap * (cols - 1)) / cols;
    const ticketH = (availH - gap * (rows - 1)) / rows;

    movies.slice(0, 4).forEach((movie, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const tx = innerX + col * (ticketW + gap);
      const ty = startY + row * (ticketH + gap);

      const custom = customizations[movie.id];
      const title = custom?.title || movie.title;
      const year = custom?.year || movie.year;
      const director = custom?.director || movie.director;
      const runtime = custom?.runtimeMin || movie.runtimeMin;
      const quote = custom?.quote || movie.quote;
      const rating = custom?.rating || 0;

      doc.setFillColor(...surface);
      doc.setDrawColor(...border);
      doc.setLineWidth(0.6 * scaleFactor);
      doc.rect(tx, ty, ticketW, ticketH, 'FD');

      doc.setFillColor(...bg);
      doc.circle(tx, ty + ticketH / 2, 4 * scaleFactor, 'F');
      doc.circle(tx + ticketW, ty + ticketH / 2, 4 * scaleFactor, 'F');

      const pad = ticketH * 0.1;
      const slotH = ticketH - pad * 2;
      const slotW = slotH * (3 / 4);
      const slotX = tx + pad + 2 * scaleFactor;
      const slotY = ty + pad;

      doc.setFillColor(...slotBg);
      doc.setDrawColor(...slotBorder);
      doc.setLineWidth(0.4 * scaleFactor);
      doc.rect(slotX, slotY, slotW, slotH, 'FD');

      if (slotMode === 'custom-art' && custom?.imageDataUrl) {
        safeAddImage(doc, custom.imageDataUrl, slotX + 0.25, slotY + 0.25, slotW - 0.5, slotH - 0.5);
      }

      const infoX = slotX + slotW + 9 * scaleFactor;
      const stubW = ticketW * 0.18;
      const perfX = tx + ticketW - stubW;

      doc.setDrawColor(...slotBorder);
      doc.setLineDashPattern([2.2 * scaleFactor, 1.8 * scaleFactor], 0);
      doc.line(perfX, ty + 2, perfX, ty + ticketH - 2);
      doc.setLineDashPattern([], 0);

      doc.setTextColor(...accent);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9 * scaleFactor);
      doc.text(`ADMIT ONE · FEATURE NO. 0${idx + 1}`, infoX, slotY + 8 * scaleFactor);

      doc.setTextColor(...textPrimary);
      doc.setFont('times', 'bold');
      doc.setFontSize((cols === 2 ? 14 : 18) * scaleFactor);
      doc.text(title.toUpperCase(), infoX, slotY + 19 * scaleFactor, {
        maxWidth: perfX - infoX - 8 * scaleFactor,
      });

      doc.setTextColor(...textMuted);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10 * scaleFactor);
      doc.text(
        `DIR. ${director.toUpperCase()}  ·  ${year}  ·  ${runtime} MIN`,
        infoX,
        slotY + 28 * scaleFactor,
        { maxWidth: perfX - infoX - 8 * scaleFactor }
      );

      doc.setFont('times', 'italic');
      doc.setFontSize(10.5 * scaleFactor);
      doc.text(`"${quote}"`, infoX, slotY + 38 * scaleFactor, {
        maxWidth: perfX - infoX - 8 * scaleFactor,
      });

      draw5StarsPdf(
        doc,
        infoX + 20 * scaleFactor,
        ty + ticketH - pad - 5 * scaleFactor,
        2.6 * scaleFactor,
        1.6 * scaleFactor,
        rating,
        starStroke,
        starFill
      );

      drawBarcodePdf(
        doc,
        perfX + 7 * scaleFactor,
        ty + pad + 5 * scaleFactor,
        stubW - 14 * scaleFactor,
        ticketH - pad * 2 - 18 * scaleFactor,
        textPrimary,
        idx + 3
      );
      doc.setTextColor(...textMuted);
      doc.setFont('courier', 'bold');
      doc.setFontSize(8 * scaleFactor);
      doc.text(`ROW A · 0${idx + 1}`, perfX + stubW / 2, ty + ticketH - pad - 2 * scaleFactor, {
        align: 'center',
      });
    });

    doc.setTextColor(...textMuted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9 * scaleFactor);
    doc.text(cleanFooterQuote, pageW / 2, pageH - margin - brandReserve - 5 * scaleFactor, {
      align: 'center',
    });
    drawBrandFooterPdf(doc, headerSettings, pageW, pageH, margin, innerX, innerW, scaleFactor, resolvedTheme);
    return doc;
  }

  // #8 Custom Top 4 Minimalist Receipt
  if (template.id === 'top4-receipt') {
    const bottomTitleBaselineY = pageH - margin - brandReserve - 3 * scaleFactor;
    if (cleanTitle) {
      drawPosterTitlePdf(
        doc,
        cleanTitle,
        headerSettings,
        pageW,
        innerX,
        innerW,
        titleAtBottom ? bottomTitleBaselineY : topTitleBaselineY,
        scaleFactor,
        titleColor,
        titleFontOpt.pdfFamily
      );
    }

    const dividerY = !titleAtBottom && cleanTitle
      ? topTitleBaselineY + Math.max(6, titleHApprox * 0.35) * scaleFactor
      : margin + 8 * scaleFactor;
    doc.setDrawColor(...border);
    doc.setLineDashPattern([2.5 * scaleFactor, 2 * scaleFactor], 0);
    doc.line(innerX, dividerY, innerX + innerW, dividerY);
    doc.setLineDashPattern([], 0);

    const startY = dividerY + 7 * scaleFactor;
    const bottomReserve = 36 * scaleFactor + brandReserve + (titleAtBottom && cleanTitle ? titleBlockReserve : 0);
    const availH = pageH - margin - bottomReserve - startY;
    const cols = grid.cols;
    const rows = grid.rows;
    const colGap = 12 * scaleFactor;
    const cellW = (innerW - colGap * (cols - 1)) / cols;
    const rowH = availH / rows;
    let totalMin = 0;

    movies.slice(0, 4).forEach((movie, idx) => {
      const custom = customizations[movie.id];
      const title = custom?.title || movie.title;
      const year = custom?.year || movie.year;
      const director = custom?.director || movie.director;
      const runtime = custom?.runtimeMin || movie.runtimeMin;
      const quote = custom?.quote || movie.quote;
      const rating = custom?.rating || 0;
      totalMin += runtime;

      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const rx = innerX + col * (cellW + colGap);
      const ry = startY + row * rowH;
      const slotH = rowH * 0.78;
      const slotW = slotH * (3 / 4);

      doc.setFillColor(...slotBg);
      doc.setDrawColor(...slotBorder);
      doc.rect(rx, ry, slotW, slotH, 'FD');

      if (slotMode === 'custom-art' && custom?.imageDataUrl) {
        safeAddImage(doc, custom.imageDataUrl, rx + 0.25, ry + 0.25, slotW - 0.5, slotH - 0.5);
      }

      const tx = rx + slotW + 9 * scaleFactor;
      doc.setTextColor(...textPrimary);
      doc.setFont('courier', 'bold');
      doc.setFontSize((cols === 2 ? 12 : 14) * scaleFactor);
      doc.text(`0${idx + 1}  ${title.toUpperCase()}`, tx, ry + 9 * scaleFactor, {
        maxWidth: cellW - slotW - 38 * scaleFactor,
      });

      doc.text(`${runtime}m`, rx + cellW, ry + 9 * scaleFactor, { align: 'right' });

      doc.setTextColor(...textMuted);
      doc.setFont('courier', 'normal');
      doc.setFontSize(9.5 * scaleFactor);
      doc.text(`DIR. ${director.toUpperCase()} (${year})`, tx, ry + 18 * scaleFactor);
      doc.text(`NOTE: ${quote}`, tx, ry + 26 * scaleFactor, {
        maxWidth: cellW - slotW - 14 * scaleFactor,
      });

      draw5StarsPdf(
        doc,
        tx + 18 * scaleFactor,
        ry + slotH - 5 * scaleFactor,
        2.3 * scaleFactor,
        1.5 * scaleFactor,
        rating,
        starStroke,
        starFill
      );
    });

    const footerTop = pageH - margin - 28 * scaleFactor - brandReserve - (titleAtBottom && cleanTitle ? titleBlockReserve : 0);
    doc.setDrawColor(...border);
    doc.setLineDashPattern([2.5 * scaleFactor, 2 * scaleFactor], 0);
    doc.line(innerX, footerTop, innerX + innerW, footerTop);
    doc.setLineDashPattern([], 0);

    doc.setTextColor(...textPrimary);
    doc.setFont('courier', 'bold');
    doc.setFontSize(11.5 * scaleFactor);
    doc.text('TOTAL SCREENING RUNTIME', innerX, footerTop + 8 * scaleFactor);
    doc.text(`${totalMin} MIN (${(totalMin / 60).toFixed(1)} HRS)`, innerX + innerW, footerTop + 8 * scaleFactor, {
      align: 'right',
    });

    drawBarcodePdf(doc, pageW / 2 - 48 * scaleFactor, footerTop + 13 * scaleFactor, 96 * scaleFactor, 11 * scaleFactor, textPrimary, 17);
    drawBrandFooterPdf(doc, headerSettings, pageW, pageH, margin, innerX, innerW, scaleFactor, resolvedTheme);
    return doc;
  }

  // #9 Custom Top 4 Pantone Color Grid
  if (template.id === 'top4-pantone') {
    const bottomTitleBaselineY = pageH - margin - brandReserve - 3 * scaleFactor;
    if (cleanTitle) {
      drawPosterTitlePdf(
        doc,
        cleanTitle,
        headerSettings,
        pageW,
        innerX,
        innerW,
        titleAtBottom ? bottomTitleBaselineY : topTitleBaselineY,
        scaleFactor,
        titleColor,
        titleFontOpt.pdfFamily
      );
    }

    const gridTop = !titleAtBottom && cleanTitle
      ? topTitleBaselineY + Math.max(8, titleHApprox * 0.45) * scaleFactor
      : margin + 8 * scaleFactor;
    const bottomReserve = 12 * scaleFactor + brandReserve + (titleAtBottom && cleanTitle ? titleBlockReserve : 0);
    const gridH = pageH - margin - bottomReserve - gridTop;
    const gap = 9 * scaleFactor;
    const cols = grid.cols;
    const rows = grid.rows;
    const cardW = (innerW - gap * (cols - 1)) / cols;
    const cardH = (gridH - gap * (rows - 1)) / rows;

    movies.slice(0, 4).forEach((movie, idx) => {
      const custom = customizations[movie.id];
      const title = custom?.title || movie.title;
      const year = custom?.year || movie.year;
      const director = custom?.director || movie.director;
      const palette = custom?.palette || movie.palette;
      const rating = custom?.rating || 0;

      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = innerX + col * (cardW + gap);
      const cy = gridTop + row * (cardH + gap);

      doc.setFillColor(...surface);
      doc.setDrawColor(...border);
      doc.setLineWidth(0.4 * scaleFactor);
      doc.rect(cx, cy, cardW, cardH, 'FD');

      const pad = 7 * scaleFactor;
      const metaH = 40 * scaleFactor;
      let slotH = cardH - pad * 2 - metaH;
      let slotW = slotH * (3 / 4);
      if (slotW > cardW - pad * 2) {
        slotW = cardW - pad * 2;
        slotH = slotW * (4 / 3);
      }
      const slotX = cx + (cardW - slotW) / 2;
      const slotY = cy + pad;

      doc.setFillColor(...slotBg);
      doc.setDrawColor(...slotBorder);
      doc.rect(slotX, slotY, slotW, slotH, 'FD');

      if (slotMode === 'custom-art' && custom?.imageDataUrl) {
        safeAddImage(doc, custom.imageDataUrl, slotX + 0.25, slotY + 0.25, slotW - 0.5, slotH - 0.5);
      }

      const swatchY = slotY + slotH + 5 * scaleFactor;
      const swatchW = (cardW - pad * 2 - 4 * scaleFactor) / 3;
      palette.forEach((hex, sIdx) => {
        const sx = cx + pad + sIdx * (swatchW + 2 * scaleFactor);
        doc.setFillColor(...hexToRgb(hex));
        doc.rect(sx, swatchY, swatchW, 8 * scaleFactor, 'F');
        doc.setTextColor(...textMuted);
        doc.setFont('courier', 'normal');
        doc.setFontSize(7 * scaleFactor);
        doc.text(hex.toUpperCase(), sx + swatchW / 2, swatchY + 12.5 * scaleFactor, {
          align: 'center',
        });
      });

      doc.setTextColor(...textPrimary);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11 * scaleFactor);
      doc.text(title.toUpperCase(), cx + pad, swatchY + 20 * scaleFactor, {
        maxWidth: cardW - pad * 2,
      });

      doc.setTextColor(...textMuted);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5 * scaleFactor);
      doc.text(`${director} · ${year}`, cx + pad, swatchY + 26 * scaleFactor, {
        maxWidth: cardW - pad * 2,
      });

      draw5StarsPdf(
        doc,
        cx + pad + 18 * scaleFactor,
        swatchY + 32 * scaleFactor,
        2.1 * scaleFactor,
        1.3 * scaleFactor,
        rating,
        starStroke,
        starFill
      );
    });
    drawBrandFooterPdf(doc, headerSettings, pageW, pageH, margin, innerX, innerW, scaleFactor, resolvedTheme);
    return doc;
  }

  // #10 Custom Top 10 35mm Film Strip Poster
  if (template.id === 'top10-filmstrip') {
    const watchedH = showWatchedFooter ? 12 * scaleFactor : 0;
    const bottomTitleBaselineY = pageH - margin - brandReserve - watchedH - 2 * scaleFactor;
    if (cleanTitle) {
      drawPosterTitlePdf(
        doc,
        cleanTitle,
        headerSettings,
        pageW,
        innerX,
        innerW,
        titleAtBottom ? bottomTitleBaselineY : topTitleBaselineY,
        scaleFactor,
        titleColor,
        titleFontOpt.pdfFamily
      );
    }

    const stripTop = !titleAtBottom && cleanTitle
      ? topTitleBaselineY + Math.max(8, titleHApprox * 0.45) * scaleFactor
      : margin + 8 * scaleFactor;
    const stripRows = grid.rows;
    const framesPerStrip = grid.cols;
    const stripGap = (stripRows > 2 ? 6 : 14) * scaleFactor;
    const bottomReserve = 10 * scaleFactor + watchedH + brandReserve + (titleAtBottom && cleanTitle ? titleBlockReserve : 0);
    const stripH = (pageH - margin - bottomReserve - stripTop - stripGap * (stripRows - 1)) / stripRows;

    for (let stripIdx = 0; stripIdx < stripRows; stripIdx++) {
      const sy = stripTop + stripIdx * (stripH + stripGap);
      doc.setFillColor(...surface);
      doc.setDrawColor(...border);
      doc.setLineWidth(0.55 * scaleFactor);
      doc.rect(innerX, sy, innerW, stripH, 'FD');

      const sprocketCount = framesPerStrip === 2 ? 22 : 34;
      const sprocketGap = innerW / sprocketCount;
      const spH = (framesPerStrip === 2 ? 3.2 : 5.2) * scaleFactor;
      doc.setFillColor(...bg);
      for (let sp = 0; sp < sprocketCount; sp++) {
        const spx = innerX + sp * sprocketGap + sprocketGap * 0.28;
        doc.roundedRect(spx, sy + 2.5 * scaleFactor, sprocketGap * 0.44, spH, 0.8, 0.8, 'F');
        doc.roundedRect(
          spx,
          sy + stripH - 2.5 * scaleFactor - spH,
          sprocketGap * 0.44,
          spH,
          0.8,
          0.8,
          'F'
        );
      }

      const frameAreaY = sy + spH + 5 * scaleFactor;
      const frameAreaH = stripH - (spH + 5 * scaleFactor) * 2;
      const colGap = 8 * scaleFactor;
      const colW = (innerW - 14 * scaleFactor - colGap * (framesPerStrip - 1)) / framesPerStrip;
      let slotH = frameAreaH - 16 * scaleFactor;
      let slotW = slotH * (3 / 4);
      if (slotW > colW) {
        slotW = colW;
        slotH = slotW * (4 / 3);
      }

      for (let c = 0; c < framesPerStrip; c++) {
        const movie = movies[stripIdx * framesPerStrip + c];
        if (!movie) continue;
        const custom = customizations[movie.id];
        const title = custom?.title || movie.title;
        const year = custom?.year || movie.year;
        const rating = custom?.rating || 0;

        const fx = innerX + 7 * scaleFactor + c * (colW + colGap) + (colW - slotW) / 2;
        const fy = frameAreaY;

        doc.setFillColor(...slotBg);
        doc.setDrawColor(...slotBorder);
        doc.rect(fx, fy, slotW, slotH, 'FD');

        if (slotMode === 'custom-art' && custom?.imageDataUrl) {
          safeAddImage(doc, custom.imageDataUrl, fx + 0.25, fy + 0.25, slotW - 0.5, slotH - 0.5);
        }

        const baseTitlePt = 7.6 * scaleFactor;
        const fitted = fitTwoLineMovieLabel(
          title,
          year,
          colW * 0.96,
          baseTitlePt,
          (txt, sz) => {
            doc.setFont(bodyFontOpt.pdfFamily, 'bold');
            doc.setFontSize(sz);
            return doc.getTextWidth(txt);
          }
        );

        const lineStep = baseTitlePt * 0.44;
        const tY = fy + slotH + 4.4 * scaleFactor;

        doc.setTextColor(...textPrimary);
        doc.setFont(bodyFontOpt.pdfFamily, 'bold');
        doc.setFontSize(fitted.fontSize);
        doc.text(fitted.lines[0], fx + slotW / 2, tY, { align: 'center' });

        if (fitted.lines[1]) {
          doc.setTextColor(...(fitted.hasInlineYearOnLine2 ? textPrimary : textMuted));
          doc.setFont(bodyFontOpt.pdfFamily, fitted.hasInlineYearOnLine2 ? 'bold' : 'normal');
          doc.setFontSize(fitted.hasInlineYearOnLine2 ? fitted.fontSize : baseTitlePt * 0.88);
          doc.text(fitted.lines[1], fx + slotW / 2, tY + lineStep, { align: 'center' });
        }

        draw5StarsPdf(
          doc,
          fx + slotW / 2,
          tY + lineStep * 2 + 2.2 * scaleFactor,
          1.7 * scaleFactor,
          1.1 * scaleFactor,
          rating,
          starStroke,
          starFill
        );
      }
    }

    if (showWatchedFooter) {
      const ratedCount = movies.slice(0, effectiveSlotCount).filter((m) => (customizations[m.id]?.rating || 0) > 0).length;
      doc.setTextColor(...accent);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5 * scaleFactor);
      doc.text(`${cleanFooterQuote.toUpperCase()} · ${ratedCount} / ${effectiveSlotCount}`, pageW / 2, pageH - margin - brandReserve - 5 * scaleFactor, {
        align: 'center',
      });
    }
    drawBrandFooterPdf(doc, headerSettings, pageW, pageH, margin, innerX, innerW, scaleFactor, resolvedTheme);
    return doc;
  }

  // #11 Printable Movie Review Log Sheet
  if (template.id === 'review-log-a4') {
    const bottomTitleBaselineY = pageH - margin - brandReserve - 3 * scaleFactor;
    if (cleanTitle) {
      drawPosterTitlePdf(
        doc,
        cleanTitle,
        headerSettings,
        pageW,
        innerX,
        innerW,
        titleAtBottom ? bottomTitleBaselineY : topTitleBaselineY,
        scaleFactor,
        titleColor,
        titleFontOpt.pdfFamily
      );
    }

    const tableTop = !titleAtBottom && cleanTitle
      ? topTitleBaselineY + Math.max(8, titleHApprox * 0.45) * scaleFactor
      : margin + 8 * scaleFactor;
    const bottomReserve = 10 * scaleFactor + brandReserve + (titleAtBottom && cleanTitle ? titleBlockReserve : 0);
    const availH = pageH - margin - bottomReserve - tableTop;
    const cols = grid.cols;
    const rows = grid.rows;
    const colGap = 10 * scaleFactor;
    const cellW = (innerW - colGap * (cols - 1)) / cols;
    const rowH = availH / rows;

    movies.slice(0, 12).forEach((movie, idx) => {
      const custom = customizations[movie.id];
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const rx = innerX + col * (cellW + colGap);
      const ry = tableTop + row * rowH;

      doc.setFillColor(...slotBg);
      doc.setDrawColor(...slotBorder);
      doc.setLineWidth(0.3 * scaleFactor);
      doc.rect(rx, ry, cellW, rowH - 2 * scaleFactor, 'FD');

      doc.setTextColor(...accent);
      doc.setFont('courier', 'bold');
      doc.setFontSize(9.5 * scaleFactor);
      doc.text(String(idx + 1).padStart(2, '0'), rx + 4 * scaleFactor, ry + 7 * scaleFactor);

      const hasEntry = slotMode === 'custom-art' || custom?.title || (custom?.rating || 0) > 0;
      const title = custom?.title || (hasEntry ? movie.title : '');
      const year = custom?.year || (hasEntry ? movie.year : '');
      const director = custom?.director || (hasEntry ? movie.director : '');
      const watchDate = custom?.watchDate || '';
      const quote = custom?.quote || (hasEntry ? movie.quote : '');
      const rating = custom?.rating || 0;

      doc.setTextColor(...textPrimary);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10 * scaleFactor);
      doc.text(
        title ? title : 'FILM TITLE: ______________________________',
        rx + 14 * scaleFactor,
        ry + 7 * scaleFactor,
        { maxWidth: cellW - 60 * scaleFactor }
      );

      doc.setTextColor(...textMuted);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8 * scaleFactor);
      doc.text(
        director
          ? `${year}  ·  Dir. ${director}  ·  ${watchDate || 'Date: ________'}  ·  ${quote}`
          : 'YEAR / DIRECTOR / DATE / FAVORITE SCENE: __________________________',
        rx + 14 * scaleFactor,
        ry + 14 * scaleFactor,
        { maxWidth: cellW - 60 * scaleFactor }
      );

      draw5StarsPdf(
        doc,
        rx + cellW - 24 * scaleFactor,
        ry + (rowH - 2 * scaleFactor) / 2,
        2.1 * scaleFactor,
        1.3 * scaleFactor,
        rating,
        starStroke,
        starFill
      );
    });
    drawBrandFooterPdf(doc, headerSettings, pageW, pageH, margin, innerX, innerW, scaleFactor, resolvedTheme);
    return doc;
  }

  // #12 Printable Movie Night Ticket Set (4 Cut-Out VIP Passes)
  const bottomTitleBaselineY = pageH - margin - brandReserve - 3 * scaleFactor;
  if (cleanTitle) {
    drawPosterTitlePdf(
      doc,
      cleanTitle,
      headerSettings,
      pageW,
      innerX,
      innerW,
      titleAtBottom ? bottomTitleBaselineY : topTitleBaselineY,
      scaleFactor,
      titleColor,
      titleFontOpt.pdfFamily
    );
  }

  const passTop = !titleAtBottom && cleanTitle
    ? topTitleBaselineY + Math.max(8, titleHApprox * 0.45) * scaleFactor
    : margin + 8 * scaleFactor;
  const passGap = 7 * scaleFactor;
  const cols = grid.cols;
  const rows = grid.rows;
  const passW = (innerW - passGap * (cols - 1)) / cols;
  const bottomReserve = 10 * scaleFactor + brandReserve + (titleAtBottom && cleanTitle ? titleBlockReserve : 0);
  const passH = (pageH - margin - bottomReserve - passTop - passGap * (rows - 1)) / rows;

  passes.forEach((pass, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const px = innerX + col * (passW + passGap);
    const py = passTop + row * (passH + passGap);

    doc.setFillColor(...slotBg);
    doc.setDrawColor(...border);
    doc.setLineDashPattern([3 * scaleFactor, 2.2 * scaleFactor], 0);
    doc.setLineWidth(0.55 * scaleFactor);
    doc.rect(px, py, passW, passH, 'FD');
    doc.setLineDashPattern([], 0);

    const stubW = passW * 0.25;
    const perfX = px + passW - stubW;
    doc.setDrawColor(...slotBorder);
    doc.setLineDashPattern([1.8 * scaleFactor, 1.8 * scaleFactor], 0);
    doc.line(perfX, py + 2, perfX, py + passH - 2);
    doc.setLineDashPattern([], 0);

    doc.setTextColor(...accent);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5 * scaleFactor);
    doc.text(pass.admitLabel, px + 7 * scaleFactor, py + 9 * scaleFactor);

    doc.setTextColor(...textPrimary);
    doc.setFont('times', 'bold');
    doc.setFontSize(16 * scaleFactor);
    doc.text(pass.passType, px + 7 * scaleFactor, py + 19 * scaleFactor);

    doc.setTextColor(...textMuted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5 * scaleFactor);
    doc.text(`FILM: ${pass.film}   ·   DATE: ${pass.date}`, px + 7 * scaleFactor, py + 28 * scaleFactor, {
      maxWidth: perfX - px - 12 * scaleFactor,
    });
    doc.text(`SNACKS: ${pass.snacks}`, px + 7 * scaleFactor, py + 35 * scaleFactor, {
      maxWidth: perfX - px - 12 * scaleFactor,
    });

    draw5StarsPdf(
      doc,
      px + 28 * scaleFactor,
      py + passH - 8 * scaleFactor,
      2.2 * scaleFactor,
      1.4 * scaleFactor,
      pass.rating,
      starStroke,
      starFill
    );
    drawBarcodePdf(
      doc,
      perfX + 6 * scaleFactor,
      py + 7 * scaleFactor,
      stubW - 12 * scaleFactor,
      passH - 22 * scaleFactor,
      textPrimary,
      idx + 11
    );

    doc.setTextColor(...textMuted);
    doc.setFont('courier', 'bold');
    doc.setFontSize(8 * scaleFactor);
    doc.text(pass.code, perfX + stubW / 2, py + passH - 5.5 * scaleFactor, { align: 'center' });
  });

  drawBrandFooterPdf(doc, headerSettings, pageW, pageH, margin, innerX, innerW, scaleFactor, resolvedTheme);
  return doc;
}

// =========================================================================
// UNIFIED RASTER PAINTER (Exact match to PDF geometry at any DPI: 300 PNG / 72 JPG)
// =========================================================================

function drawStarCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  strokeColor: string,
  fillColor: string,
  filled: boolean,
  lineW: number
) {
  const innerR = outerR * 0.42;
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const r = k % 2 === 0 ? outerR : innerR;
    const a = (Math.PI / 5) * k - Math.PI / 2;
    const px = cx + r * Math.cos(a);
    const py = cy + r * Math.sin(a);
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  if (filled) {
    ctx.fillStyle = fillColor;
    ctx.fill();
  }
  ctx.strokeStyle = filled ? fillColor : strokeColor;
  ctx.lineWidth = lineW;
  ctx.stroke();
}

function draw5StarsCanvas(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  starRadius: number,
  gap: number,
  rating: number,
  strokeColor: string,
  fillColor: string,
  lineW: number
) {
  const totalWidth = 5 * (starRadius * 2) + 4 * gap;
  let x = centerX - totalWidth / 2 + starRadius;
  for (let s = 1; s <= 5; s++) {
    drawStarCanvas(ctx, x, centerY, starRadius, strokeColor, fillColor, s <= rating, lineW);
    x += starRadius * 2 + gap;
  }
}

function drawBarcodeCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
  seed: number,
  mmPx: number
) {
  ctx.fillStyle = color;
  let cx = x;
  let i = 0;
  while (cx < x + width - 1) {
    const wMm = (seed + i * 7) % 3 === 0 ? 1.2 : (seed + i) % 2 === 0 ? 0.75 : 0.45;
    const gapMm = (seed + i * 5) % 2 === 0 ? 0.85 : 0.6;
    const wPx = wMm * mmPx;
    const gapPx = gapMm * mmPx;
    if (cx + wPx <= x + width) {
      ctx.fillRect(cx, y, wPx, height);
    }
    cx += wPx + gapPx;
    i++;
  }
}

function drawWrappedSingleText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.split(/\s+/).filter(Boolean);
  let line = '';
  let curY = y;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = words[i];
      curY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, curY);
}

function drawTrackedTextCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: 'left' | 'center' | 'right',
  trackingPx: number
) {
  if (Math.abs(trackingPx) < 0.25) {
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
    return;
  }
  const chars = Array.from(text);
  const widths = chars.map((c) => ctx.measureText(c).width);
  const totalW = widths.reduce((a, b) => a + b, 0) + trackingPx * Math.max(0, chars.length - 1);
  let curX = align === 'center' ? x - totalW / 2 : align === 'right' ? x - totalW : x;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], curX, y);
    curX += widths[i] + trackingPx;
  }
}

function drawPosterTitleCanvas(
  ctx: CanvasRenderingContext2D,
  cleanTitle: string,
  headerSettings: CustomHeaderSettings,
  pageW: number,
  innerX: number,
  innerW: number,
  baselineY: number,
  scaleFactor: number,
  mm: (val: number) => number,
  ptPx: (pt: number) => number,
  titleFontFamily: string,
  titleColor: string
) {
  if (!cleanTitle) return;
  const align = headerSettings.titleAlign || 'center';
  const titlePt = (headerSettings.titleFontSizePt || 26) * scaleFactor;
  const fontPx = ptPx(titlePt);
  const txMm = resolveTitleAnchorX(align, headerSettings.titleOffsetX || 0, pageW, innerX, innerW);
  const tyMm = baselineY + (headerSettings.titleOffsetY || 0) * scaleFactor;
  const trackingPx = (headerSettings.titleLetterSpacingEm || 0) * fontPx;

  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = titleColor;
  ctx.font = `700 ${fontPx}px ${titleFontFamily}`;
  drawTrackedTextCanvas(ctx, cleanTitle, mm(txMm), mm(tyMm), align, trackingPx);
  ctx.restore();
}

function drawBrandFooterCanvas(
  ctx: CanvasRenderingContext2D,
  headerSettings: CustomHeaderSettings,
  pageW: number,
  pageH: number,
  marginMm: number,
  innerX: number,
  innerW: number,
  scaleFactor: number,
  mm: (val: number) => number,
  ptPx: (pt: number) => number,
  resolvedTheme: EditablePosterTheme
) {
  const raw = (headerSettings.brandFooterText || '').trim();
  if (headerSettings.brandFooterVisible === false || !raw) return;
  const text = headerSettings.brandFooterUppercase ? raw.toUpperCase() : raw;
  const fontOpt = getFontOption(headerSettings.brandFooterFont);
  const pt = (headerSettings.brandFooterSizePt || 9) * scaleFactor;
  const fontPx = ptPx(pt);
  const align = headerSettings.brandFooterAlign || 'center';
  const txMm = resolveTitleAnchorX(
    align,
    headerSettings.brandFooterOffsetX || 0,
    pageW,
    innerX,
    innerW
  );
  const tyMm =
    pageH -
    marginMm -
    3.5 * scaleFactor +
    (headerSettings.brandFooterOffsetY || 0) * scaleFactor;
  const trackingPx = (headerSettings.brandFooterTrackingEm ?? 0.14) * fontPx;
  const color = (headerSettings.brandFooterColor || '').trim() || resolvedTheme.textMuted;
  const weight = headerSettings.brandFooterWeight || '600';
  const italic = headerSettings.brandFooterItalic ? 'italic ' : '';

  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = Math.max(0.2, Math.min(1, headerSettings.brandFooterOpacity ?? 0.85));
  ctx.fillStyle = color;
  ctx.font = `${italic}${weight} ${fontPx}px ${fontOpt.family}`;
  drawTrackedTextCanvas(ctx, text, mm(txMm), mm(tyMm), align, trackingPx);
  ctx.restore();
}

function drawFittedPosterBitmap(
  ctx: CanvasRenderingContext2D,
  bmp: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  fallbackBg: string
) {
  const natW = Math.max(1, bmp.naturalWidth || bmp.width || 1);
  const natH = Math.max(1, bmp.naturalHeight || bmp.height || 1);
  ctx.fillStyle = sampleBitmapBorderCss(bmp, fallbackBg);
  ctx.fillRect(x, y, w, h);
  const scale = Math.min(w / natW, h / natH);
  const dw = natW * scale;
  const dh = natH * scale;
  ctx.drawImage(bmp, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function paintPosterSceneMm(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  stripOffsetY: number,
  stripH: number,
  pageW: number,
  pageH: number,
  template: ProductTemplate,
  orientationMode: OrientationMode,
  slotMode: SlotDisplayMode,
  resolvedCustomizations: Record<string, UserSlotCustomization>,
  bitmaps: Record<string, HTMLImageElement | null>,
  headerSettings: CustomHeaderSettings,
  passes: MovieNightPass[],
  movies: MovieItem[],
  themeOverride?: EditablePosterTheme
) {
  const theme = themeOverride || resolveEffectiveTheme(template, {});
  const mmPx = canvasW / pageW;
  const ptPx = (pt: number) => pt * PT_TO_MM * mmPx;
  const mm = (val: number) => val * mmPx;
  const cleanFooterQuote = sanitizeFooterQuote(headerSettings.footerQuote);
  const titleFontOpt = getFontOption(headerSettings.titleFont);
  const bodyFontOpt = getFontOption(headerSettings.bodyFont);
  const titlePtBase = headerSettings.titleFontSizePt || 26;
  const cleanTitle = (headerSettings.customTitle || '').trim();

  ctx.save();
  ctx.translate(0, -stripOffsetY);

  // Full background (clear full strip)
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, stripOffsetY, canvasW, stripH);

  const scaleFactor = Math.min(pageW, pageH) / 594;
  const effectiveSlotCount =
    template.group === 'A' || template.id === 'top10-filmstrip'
      ? movies.length
      : template.slotCount;
  const grid = resolveAdaptiveGrid(template.id, effectiveSlotCount, orientationMode);
  const showWatchedFooter = headerSettings.showWatchedFooter === true;
  const titleAtBottom = headerSettings.titlePlacement === 'bottom';
  const brandReserve = resolveBrandFooterReserveMm(headerSettings, scaleFactor);

  // Exact double editorial frame matching PDF
  const marginMm = Math.min(pageW, pageH) * 0.03;
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = mm(0.6 * scaleFactor);
  ctx.strokeRect(mm(marginMm), mm(marginMm), mm(pageW - marginMm * 2), mm(pageH - marginMm * 2));
  ctx.lineWidth = mm(0.25 * scaleFactor);
  const innerFrameInset = marginMm + 2.2 * scaleFactor;
  ctx.strokeRect(
    mm(innerFrameInset),
    mm(innerFrameInset),
    mm(pageW - innerFrameInset * 2),
    mm(pageH - innerFrameInset * 2)
  );

  const innerX = marginMm + 6 * scaleFactor;
  const innerW = pageW - (marginMm + 6 * scaleFactor) * 2;
  const titleHApprox = cleanTitle ? titlePtBase * PT_TO_MM * scaleFactor : 0;
  const topTitleBaselineY = marginMm + 10 * scaleFactor + titleHApprox * 0.78;
  const titleBlockReserve = cleanTitle ? Math.max(11 * scaleFactor, titleHApprox * 1.4) : 0;

  const TITLE_FONT = titleFontOpt.family;
  const SANS = bodyFontOpt.family;
  const SERIF = titleFontOpt.family;
  const MONO = '"JetBrains Mono", "Courier New", monospace';

  // Group A (#1–#6) + Top 50/100 override on Filmstrip
  if (template.group === 'A' || (template.id === 'top10-filmstrip' && effectiveSlotCount >= 50)) {
    const isTop10 = effectiveSlotCount <= 10;
    const isTop20 = effectiveSlotCount > 10 && effectiveSlotCount <= 20;

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'center';

    const watchedH = showWatchedFooter ? 14 * scaleFactor : 0;
    const bottomTitleBaselineY = pageH - marginMm - brandReserve - watchedH - 2 * scaleFactor;

    if (cleanTitle) {
      drawPosterTitleCanvas(
        ctx,
        cleanTitle,
        headerSettings,
        pageW,
        innerX,
        innerW,
        titleAtBottom ? bottomTitleBaselineY : topTitleBaselineY,
        scaleFactor,
        mm,
        ptPx,
        TITLE_FONT,
        theme.titleColor
      );
    }

    const gridTop = !titleAtBottom && cleanTitle
      ? topTitleBaselineY + Math.max(8, titleHApprox * 0.45) * scaleFactor
      : marginMm + 8 * scaleFactor;
    const bottomTitleGap = titleAtBottom && cleanTitle ? titleBlockReserve + 3 * scaleFactor : 0;
    const footerH = watchedH + brandReserve + bottomTitleGap + 2 * scaleFactor;
    const gridH = pageH - marginMm - footerH - gridTop;
    const cols = grid.cols;
    const rows = grid.rows;
    const colGap = innerW * (cols >= 20 ? 0.008 : cols >= 10 ? 0.015 : isTop10 ? 0.032 : isTop20 ? 0.022 : 0.015);
    const rowGap = gridH * (isTop10 ? 0.028 : isTop20 ? 0.022 : 0.018);
    const cellW = (innerW - colGap * (cols - 1)) / cols;
    const maxCellH = (gridH - rowGap * (rows - 1)) / rows;
    const textAndStarsH = Math.max((isTop10 ? 18 : isTop20 ? 14 : 9.8) * scaleFactor, maxCellH * 0.22);

    let slotW = cellW;
    let slotH = slotW * (4 / 3);
    if (slotH + textAndStarsH > maxCellH) {
      slotH = maxCellH - textAndStarsH;
      slotW = slotH * (3 / 4);
    }

    const totalGridW = cols * cellW + (cols - 1) * colGap;
    const startX = (pageW - totalGridW) / 2;

    movies.forEach((movie, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cellX = startX + col * (cellW + colGap);
      const cellY = gridTop + row * (maxCellH + rowGap);
      const boxX = cellX + (cellW - slotW) / 2;
      const boxY = cellY;

      const custom = resolvedCustomizations[movie.id];
      const title = custom?.title || movie.title;
      const year = custom?.year || movie.year;
      const rating = custom?.rating || 0;

      ctx.fillStyle = theme.slotBg;
      ctx.fillRect(mm(boxX), mm(boxY), mm(slotW), mm(slotH));
      ctx.strokeStyle = theme.slotBorder;
      ctx.lineWidth = mm(0.35 * scaleFactor);
      ctx.strokeRect(mm(boxX), mm(boxY), mm(slotW), mm(slotH));

      const bmp = bitmaps[movie.id];
      if (slotMode === 'custom-art' && bmp) {
        drawFittedPosterBitmap(
          ctx,
          bmp,
          mm(boxX + 0.25),
          mm(boxY + 0.25),
          mm(slotW - 0.5),
          mm(slotH - 0.5),
          theme.slotBg
        );
      } else {
        ctx.fillStyle = theme.textMuted;
        ctx.textAlign = 'left';
        ctx.font = `400 ${ptPx((isTop10 ? 7.5 : 5.5) * scaleFactor)}px ${SANS}`;
        ctx.fillText(
          String(movie.index).padStart(2, '0'),
          mm(boxX + 1.5 * scaleFactor),
          mm(boxY + 3.5 * scaleFactor)
        );
      }

      const baseTitlePt = (cols >= 20 ? 4.3 : cols >= 10 ? 5.2 : isTop10 ? 9.6 : isTop20 ? 7.8 : 6.5) * scaleFactor;
      const fitted = fitTwoLineMovieLabel(
        title,
        year,
        mm(cellW * 0.96),
        ptPx(baseTitlePt),
        (txt, pxSz) => {
          ctx.font = `700 ${pxSz}px ${SANS}`;
          return ctx.measureText(txt).width;
        }
      );

      const lineStepMm = baseTitlePt * 0.44;
      const line1Y = boxY + slotH + (isTop10 ? 4.2 : 2.8) * scaleFactor;

      ctx.textAlign = 'center';
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `700 ${fitted.fontSize}px ${SANS}`;
      ctx.fillText(fitted.lines[0], mm(cellX + cellW / 2), mm(line1Y));

      if (fitted.lines[1]) {
        ctx.fillStyle = fitted.hasInlineYearOnLine2
          ? theme.textPrimary
          : theme.textMuted;
        ctx.font = `${fitted.hasInlineYearOnLine2 ? 700 : 400} ${
          fitted.hasInlineYearOnLine2 ? fitted.fontSize : ptPx(baseTitlePt * 0.88)
        }px ${SANS}`;
        ctx.fillText(fitted.lines[1], mm(cellX + cellW / 2), mm(line1Y + lineStepMm));
      }

      const starR = mm((cols >= 20 ? 1.0 : cols >= 10 ? 1.25 : isTop10 ? 2.5 : isTop20 ? 2.0 : 1.55) * scaleFactor);
      const starsY = mm(line1Y + lineStepMm * 2 + (isTop10 ? 2.2 : 1.2) * scaleFactor);
      draw5StarsCanvas(
        ctx,
        mm(cellX + cellW / 2),
        starsY,
        starR,
        mm((isTop10 ? 1.3 : 0.85) * scaleFactor),
        rating,
        theme.starStroke,
        theme.starFill,
        mm(0.32)
      );
    });

    if (showWatchedFooter) {
      const ratedCount = movies.filter((m) => (resolvedCustomizations[m.id]?.rating || 0) > 0).length;
      const counterText =
        ratedCount > 0
          ? `${template.counterLabel}:  ${ratedCount}  /  ${effectiveSlotCount}`
          : `${template.counterLabel}:  _____  /  ${effectiveSlotCount}`;
      ctx.fillStyle = theme.accent;
      ctx.textAlign = 'center';
      ctx.font = `700 ${ptPx(11 * scaleFactor)}px ${SANS}`;
      ctx.fillText(counterText, mm(pageW / 2), mm(pageH - marginMm - brandReserve - 5.5 * scaleFactor));
    }
    drawBrandFooterCanvas(ctx, headerSettings, pageW, pageH, marginMm, innerX, innerW, scaleFactor, mm, ptPx, theme);

    ctx.restore();
    return;
  }

  // #7 Custom Top 4 Cinema Ticket
  if (template.id === 'top4-ticket') {
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'center';
    const bottomTitleBaselineY = pageH - marginMm - brandReserve - 10 * scaleFactor;
    if (cleanTitle) {
      drawPosterTitleCanvas(
        ctx,
        cleanTitle,
        headerSettings,
        pageW,
        innerX,
        innerW,
        titleAtBottom ? bottomTitleBaselineY : topTitleBaselineY,
        scaleFactor,
        mm,
        ptPx,
        TITLE_FONT,
        theme.titleColor
      );
    }

    const startY = !titleAtBottom && cleanTitle
      ? topTitleBaselineY + Math.max(9, titleHApprox * 0.45) * scaleFactor
      : marginMm + 8 * scaleFactor;
    const bottomReserve = brandReserve + (titleAtBottom && cleanTitle ? titleBlockReserve + 8 * scaleFactor : 0) + 14 * scaleFactor;
    const availH = pageH - marginMm - bottomReserve - startY;
    const gap = 8 * scaleFactor;
    const cols = grid.cols;
    const rows = grid.rows;
    const ticketW = (innerW - gap * (cols - 1)) / cols;
    const ticketH = (availH - gap * (rows - 1)) / rows;

    movies.slice(0, 4).forEach((movie, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const tx = innerX + col * (ticketW + gap);
      const ty = startY + row * (ticketH + gap);

      const custom = resolvedCustomizations[movie.id];
      const title = custom?.title || movie.title;
      const year = custom?.year || movie.year;
      const director = custom?.director || movie.director;
      const runtime = custom?.runtimeMin || movie.runtimeMin;
      const quote = custom?.quote || movie.quote;
      const rating = custom?.rating || 0;

      ctx.fillStyle = theme.surface;
      ctx.fillRect(mm(tx), mm(ty), mm(ticketW), mm(ticketH));
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = mm(0.6 * scaleFactor);
      ctx.strokeRect(mm(tx), mm(ty), mm(ticketW), mm(ticketH));

      // Side notches
      ctx.fillStyle = theme.bg;
      ctx.beginPath();
      ctx.arc(mm(tx), mm(ty + ticketH / 2), mm(4 * scaleFactor), 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(mm(tx + ticketW), mm(ty + ticketH / 2), mm(4 * scaleFactor), 0, Math.PI * 2);
      ctx.fill();

      const pad = ticketH * 0.1;
      const slotH = ticketH - pad * 2;
      const slotW = slotH * (3 / 4);
      const slotX = tx + pad + 2 * scaleFactor;
      const slotY = ty + pad;

      ctx.fillStyle = theme.slotBg;
      ctx.fillRect(mm(slotX), mm(slotY), mm(slotW), mm(slotH));
      ctx.strokeStyle = theme.slotBorder;
      ctx.lineWidth = mm(0.4 * scaleFactor);
      ctx.strokeRect(mm(slotX), mm(slotY), mm(slotW), mm(slotH));

      const bmp = bitmaps[movie.id];
      if (slotMode === 'custom-art' && bmp) {
        drawFittedPosterBitmap(
          ctx,
          bmp,
          mm(slotX + 0.25),
          mm(slotY + 0.25),
          mm(slotW - 0.5),
          mm(slotH - 0.5),
          theme.slotBg
        );
      }

      const infoX = slotX + slotW + 9 * scaleFactor;
      const stubW = ticketW * 0.18;
      const perfX = tx + ticketW - stubW;

      ctx.save();
      ctx.strokeStyle = theme.slotBorder;
      ctx.setLineDash([mm(2.2 * scaleFactor), mm(1.8 * scaleFactor)]);
      ctx.beginPath();
      ctx.moveTo(mm(perfX), mm(ty + 2));
      ctx.lineTo(mm(perfX), mm(ty + ticketH - 2));
      ctx.stroke();
      ctx.restore();

      ctx.textAlign = 'left';
      ctx.fillStyle = theme.accent;
      ctx.font = `700 ${ptPx(9 * scaleFactor)}px ${SANS}`;
      ctx.fillText(`ADMIT ONE · FEATURE NO. 0${idx + 1}`, mm(infoX), mm(slotY + 8 * scaleFactor));

      ctx.fillStyle = theme.textPrimary;
      ctx.font = `700 ${ptPx((cols === 2 ? 14 : 18) * scaleFactor)}px ${SERIF}`;
      drawWrappedSingleText(
        ctx,
        title.toUpperCase(),
        mm(infoX),
        mm(slotY + 19 * scaleFactor),
        mm(perfX - infoX - 8 * scaleFactor),
        mm(7 * scaleFactor)
      );

      ctx.fillStyle = theme.textMuted;
      ctx.font = `400 ${ptPx(10 * scaleFactor)}px ${SANS}`;
      ctx.fillText(
        `DIR. ${director.toUpperCase()}  ·  ${year}  ·  ${runtime} MIN`,
        mm(infoX),
        mm(slotY + 28 * scaleFactor)
      );

      ctx.font = `italic ${ptPx(10.5 * scaleFactor)}px ${SERIF}`;
      drawWrappedSingleText(
        ctx,
        `"${quote}"`,
        mm(infoX),
        mm(slotY + 38 * scaleFactor),
        mm(perfX - infoX - 8 * scaleFactor),
        mm(5 * scaleFactor)
      );

      draw5StarsCanvas(
        ctx,
        mm(infoX + 20 * scaleFactor),
        mm(ty + ticketH - pad - 5 * scaleFactor),
        mm(2.6 * scaleFactor),
        mm(1.6 * scaleFactor),
        rating,
        theme.starStroke,
        theme.starFill,
        mm(0.32)
      );

      drawBarcodeCanvas(
        ctx,
        mm(perfX + 7 * scaleFactor),
        mm(ty + pad + 5 * scaleFactor),
        mm(stubW - 14 * scaleFactor),
        mm(ticketH - pad * 2 - 18 * scaleFactor),
        theme.textPrimary,
        idx + 3,
        mmPx
      );

      ctx.fillStyle = theme.textMuted;
      ctx.textAlign = 'center';
      ctx.font = `700 ${ptPx(8 * scaleFactor)}px ${MONO}`;
      ctx.fillText(
        `ROW A · 0${idx + 1}`,
        mm(perfX + stubW / 2),
        mm(ty + ticketH - pad - 2 * scaleFactor)
      );
    });

    ctx.fillStyle = theme.textMuted;
    ctx.textAlign = 'center';
    ctx.font = `400 ${ptPx(9 * scaleFactor)}px ${SANS}`;
    ctx.fillText(cleanFooterQuote, mm(pageW / 2), mm(pageH - marginMm - brandReserve - 5 * scaleFactor));
    drawBrandFooterCanvas(ctx, headerSettings, pageW, pageH, marginMm, innerX, innerW, scaleFactor, mm, ptPx, theme);
    ctx.restore();
    return;
  }

  // #8 Custom Top 4 Receipt
  if (template.id === 'top4-receipt') {
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'center';
    const bottomTitleBaselineY = pageH - marginMm - brandReserve - 3 * scaleFactor;
    if (cleanTitle) {
      drawPosterTitleCanvas(
        ctx,
        cleanTitle,
        headerSettings,
        pageW,
        innerX,
        innerW,
        titleAtBottom ? bottomTitleBaselineY : topTitleBaselineY,
        scaleFactor,
        mm,
        ptPx,
        TITLE_FONT,
        theme.titleColor
      );
    }

    const dividerY = !titleAtBottom && cleanTitle
      ? topTitleBaselineY + Math.max(6, titleHApprox * 0.35) * scaleFactor
      : marginMm + 8 * scaleFactor;
    ctx.save();
    ctx.strokeStyle = theme.border;
    ctx.setLineDash([mm(2.5 * scaleFactor), mm(2 * scaleFactor)]);
    ctx.beginPath();
    ctx.moveTo(mm(innerX), mm(dividerY));
    ctx.lineTo(mm(innerX + innerW), mm(dividerY));
    ctx.stroke();
    ctx.restore();

    const startY = dividerY + 7 * scaleFactor;
    const bottomReserve = 36 * scaleFactor + brandReserve + (titleAtBottom && cleanTitle ? titleBlockReserve : 0);
    const availH = pageH - marginMm - bottomReserve - startY;
    const cols = grid.cols;
    const rows = grid.rows;
    const colGap = 12 * scaleFactor;
    const cellW = (innerW - colGap * (cols - 1)) / cols;
    const rowH = availH / rows;
    let totalMin = 0;

    movies.slice(0, 4).forEach((movie, idx) => {
      const custom = resolvedCustomizations[movie.id];
      const title = custom?.title || movie.title;
      const year = custom?.year || movie.year;
      const director = custom?.director || movie.director;
      const runtime = custom?.runtimeMin || movie.runtimeMin;
      const quote = custom?.quote || movie.quote;
      const rating = custom?.rating || 0;
      totalMin += runtime;

      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const rx = innerX + col * (cellW + colGap);
      const ry = startY + row * rowH;
      const slotH = rowH * 0.78;
      const slotW = slotH * (3 / 4);

      ctx.fillStyle = theme.slotBg;
      ctx.fillRect(mm(rx), mm(ry), mm(slotW), mm(slotH));
      ctx.strokeStyle = theme.slotBorder;
      ctx.strokeRect(mm(rx), mm(ry), mm(slotW), mm(slotH));

      const bmp = bitmaps[movie.id];
      if (slotMode === 'custom-art' && bmp) {
        drawFittedPosterBitmap(
          ctx,
          bmp,
          mm(rx + 0.25),
          mm(ry + 0.25),
          mm(slotW - 0.5),
          mm(slotH - 0.5),
          theme.slotBg
        );
      }

      const tx = rx + slotW + 9 * scaleFactor;
      ctx.textAlign = 'left';
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `700 ${ptPx((cols === 2 ? 12 : 14) * scaleFactor)}px ${MONO}`;
      ctx.fillText(`0${idx + 1}  ${title.toUpperCase()}`, mm(tx), mm(ry + 9 * scaleFactor));

      ctx.textAlign = 'right';
      ctx.fillText(`${runtime}m`, mm(rx + cellW), mm(ry + 9 * scaleFactor));

      ctx.textAlign = 'left';
      ctx.fillStyle = theme.textMuted;
      ctx.font = `400 ${ptPx(9.5 * scaleFactor)}px ${MONO}`;
      ctx.fillText(`DIR. ${director.toUpperCase()} (${year})`, mm(tx), mm(ry + 18 * scaleFactor));
      ctx.fillText(`NOTE: ${quote}`, mm(tx), mm(ry + 26 * scaleFactor));

      draw5StarsCanvas(
        ctx,
        mm(tx + 18 * scaleFactor),
        mm(ry + slotH - 5 * scaleFactor),
        mm(2.3 * scaleFactor),
        mm(1.5 * scaleFactor),
        rating,
        theme.starStroke,
        theme.starFill,
        mm(0.32)
      );
    });

    const footerTop = pageH - marginMm - 28 * scaleFactor - brandReserve - (titleAtBottom && cleanTitle ? titleBlockReserve : 0);
    ctx.save();
    ctx.strokeStyle = theme.border;
    ctx.setLineDash([mm(2.5 * scaleFactor), mm(2 * scaleFactor)]);
    ctx.beginPath();
    ctx.moveTo(mm(innerX), mm(footerTop));
    ctx.lineTo(mm(innerX + innerW), mm(footerTop));
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = theme.textPrimary;
    ctx.font = `700 ${ptPx(11.5 * scaleFactor)}px ${MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText('TOTAL SCREENING RUNTIME', mm(innerX), mm(footerTop + 8 * scaleFactor));
    ctx.textAlign = 'right';
    ctx.fillText(
      `${totalMin} MIN (${(totalMin / 60).toFixed(1)} HRS)`,
      mm(innerX + innerW),
      mm(footerTop + 8 * scaleFactor)
    );

    drawBarcodeCanvas(
      ctx,
      mm(pageW / 2 - 48 * scaleFactor),
      mm(footerTop + 13 * scaleFactor),
      mm(96 * scaleFactor),
      mm(11 * scaleFactor),
      theme.textPrimary,
      17,
      mmPx
    );
    drawBrandFooterCanvas(ctx, headerSettings, pageW, pageH, marginMm, innerX, innerW, scaleFactor, mm, ptPx, theme);
    ctx.restore();
    return;
  }

  // #9 Custom Top 4 Pantone Grid
  if (template.id === 'top4-pantone') {
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'center';
    const bottomTitleBaselineY = pageH - marginMm - brandReserve - 3 * scaleFactor;
    if (cleanTitle) {
      drawPosterTitleCanvas(
        ctx,
        cleanTitle,
        headerSettings,
        pageW,
        innerX,
        innerW,
        titleAtBottom ? bottomTitleBaselineY : topTitleBaselineY,
        scaleFactor,
        mm,
        ptPx,
        TITLE_FONT,
        theme.titleColor
      );
    }

    const gridTop = !titleAtBottom && cleanTitle
      ? topTitleBaselineY + Math.max(8, titleHApprox * 0.45) * scaleFactor
      : marginMm + 8 * scaleFactor;
    const bottomReserve = 12 * scaleFactor + brandReserve + (titleAtBottom && cleanTitle ? titleBlockReserve : 0);
    const gridH = pageH - marginMm - bottomReserve - gridTop;
    const gap = 9 * scaleFactor;
    const cols = grid.cols;
    const rows = grid.rows;
    const cardW = (innerW - gap * (cols - 1)) / cols;
    const cardH = (gridH - gap * (rows - 1)) / rows;

    movies.slice(0, 4).forEach((movie, idx) => {
      const custom = resolvedCustomizations[movie.id];
      const title = custom?.title || movie.title;
      const year = custom?.year || movie.year;
      const director = custom?.director || movie.director;
      const palette = custom?.palette || movie.palette;
      const rating = custom?.rating || 0;

      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = innerX + col * (cardW + gap);
      const cy = gridTop + row * (cardH + gap);

      ctx.fillStyle = theme.surface;
      ctx.fillRect(mm(cx), mm(cy), mm(cardW), mm(cardH));
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = mm(0.4 * scaleFactor);
      ctx.strokeRect(mm(cx), mm(cy), mm(cardW), mm(cardH));

      const pad = 7 * scaleFactor;
      const metaH = 40 * scaleFactor;
      let slotH = cardH - pad * 2 - metaH;
      let slotW = slotH * (3 / 4);
      if (slotW > cardW - pad * 2) {
        slotW = cardW - pad * 2;
        slotH = slotW * (4 / 3);
      }
      const slotX = cx + (cardW - slotW) / 2;
      const slotY = cy + pad;

      ctx.fillStyle = theme.slotBg;
      ctx.fillRect(mm(slotX), mm(slotY), mm(slotW), mm(slotH));
      ctx.strokeStyle = theme.slotBorder;
      ctx.strokeRect(mm(slotX), mm(slotY), mm(slotW), mm(slotH));

      const bmp = bitmaps[movie.id];
      if (slotMode === 'custom-art' && bmp) {
        drawFittedPosterBitmap(
          ctx,
          bmp,
          mm(slotX + 0.25),
          mm(slotY + 0.25),
          mm(slotW - 0.5),
          mm(slotH - 0.5),
          theme.slotBg
        );
      }

      const swatchY = slotY + slotH + 5 * scaleFactor;
      const swatchW = (cardW - pad * 2 - 4 * scaleFactor) / 3;
      palette.forEach((hex, sIdx) => {
        const sx = cx + pad + sIdx * (swatchW + 2 * scaleFactor);
        ctx.fillStyle = hex;
        ctx.fillRect(mm(sx), mm(swatchY), mm(swatchW), mm(8 * scaleFactor));
        ctx.fillStyle = theme.textMuted;
        ctx.textAlign = 'center';
        ctx.font = `400 ${ptPx(7 * scaleFactor)}px ${MONO}`;
        ctx.fillText(hex.toUpperCase(), mm(sx + swatchW / 2), mm(swatchY + 12.5 * scaleFactor));
      });

      ctx.textAlign = 'left';
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `700 ${ptPx(11 * scaleFactor)}px ${SANS}`;
      ctx.fillText(title.toUpperCase(), mm(cx + pad), mm(swatchY + 20 * scaleFactor));

      ctx.fillStyle = theme.textMuted;
      ctx.font = `400 ${ptPx(8.5 * scaleFactor)}px ${SANS}`;
      ctx.fillText(`${director} · ${year}`, mm(cx + pad), mm(swatchY + 26 * scaleFactor));

      draw5StarsCanvas(
        ctx,
        mm(cx + pad + 18 * scaleFactor),
        mm(swatchY + 32 * scaleFactor),
        mm(2.1 * scaleFactor),
        mm(1.3 * scaleFactor),
        rating,
        theme.starStroke,
        theme.starFill,
        mm(0.32)
      );
    });
    drawBrandFooterCanvas(ctx, headerSettings, pageW, pageH, marginMm, innerX, innerW, scaleFactor, mm, ptPx, theme);
    ctx.restore();
    return;
  }

  // #10 Custom Top 10 35mm Film Strip Poster
  if (template.id === 'top10-filmstrip') {
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'center';
    const watchedH = showWatchedFooter ? 12 * scaleFactor : 0;
    const bottomTitleBaselineY = pageH - marginMm - brandReserve - watchedH - 2 * scaleFactor;
    if (cleanTitle) {
      drawPosterTitleCanvas(
        ctx,
        cleanTitle,
        headerSettings,
        pageW,
        innerX,
        innerW,
        titleAtBottom ? bottomTitleBaselineY : topTitleBaselineY,
        scaleFactor,
        mm,
        ptPx,
        TITLE_FONT,
        theme.titleColor
      );
    }

    const stripTop = !titleAtBottom && cleanTitle
      ? topTitleBaselineY + Math.max(8, titleHApprox * 0.45) * scaleFactor
      : marginMm + 8 * scaleFactor;
    const stripRows = grid.rows;
    const framesPerStrip = grid.cols;
    const stripGap = (stripRows > 2 ? 6 : 14) * scaleFactor;
    const bottomReserve = 10 * scaleFactor + watchedH + brandReserve + (titleAtBottom && cleanTitle ? titleBlockReserve : 0);
    const stripH = (pageH - marginMm - bottomReserve - stripTop - stripGap * (stripRows - 1)) / stripRows;

    for (let stripIdx = 0; stripIdx < stripRows; stripIdx++) {
      const sy = stripTop + stripIdx * (stripH + stripGap);
      ctx.fillStyle = theme.surface;
      ctx.fillRect(mm(innerX), mm(sy), mm(innerW), mm(stripH));
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = mm(0.55 * scaleFactor);
      ctx.strokeRect(mm(innerX), mm(sy), mm(innerW), mm(stripH));

      const sprocketCount = framesPerStrip === 2 ? 22 : 34;
      const sprocketGap = innerW / sprocketCount;
      const spH = (framesPerStrip === 2 ? 3.2 : 5.2) * scaleFactor;
      ctx.fillStyle = theme.bg;
      for (let sp = 0; sp < sprocketCount; sp++) {
        const spx = innerX + sp * sprocketGap + sprocketGap * 0.28;
        ctx.fillRect(mm(spx), mm(sy + 2.5 * scaleFactor), mm(sprocketGap * 0.44), mm(spH));
        ctx.fillRect(mm(spx), mm(sy + stripH - 2.5 * scaleFactor - spH), mm(sprocketGap * 0.44), mm(spH));
      }

      const frameAreaY = sy + spH + 5 * scaleFactor;
      const frameAreaH = stripH - (spH + 5 * scaleFactor) * 2;
      const colGap = 8 * scaleFactor;
      const colW = (innerW - 14 * scaleFactor - colGap * (framesPerStrip - 1)) / framesPerStrip;
      let slotH = frameAreaH - 16 * scaleFactor;
      let slotW = slotH * (3 / 4);
      if (slotW > colW) {
        slotW = colW;
        slotH = slotW * (4 / 3);
      }

      for (let c = 0; c < framesPerStrip; c++) {
        const movie = movies[stripIdx * framesPerStrip + c];
        if (!movie) continue;
        const custom = resolvedCustomizations[movie.id];
        const title = custom?.title || movie.title;
        const year = custom?.year || movie.year;
        const rating = custom?.rating || 0;

        const fx = innerX + 7 * scaleFactor + c * (colW + colGap) + (colW - slotW) / 2;
        const fy = frameAreaY;

        ctx.fillStyle = theme.slotBg;
        ctx.fillRect(mm(fx), mm(fy), mm(slotW), mm(slotH));
        ctx.strokeStyle = theme.slotBorder;
        ctx.strokeRect(mm(fx), mm(fy), mm(slotW), mm(slotH));

        const bmp = bitmaps[movie.id];
        if (slotMode === 'custom-art' && bmp) {
          drawFittedPosterBitmap(
            ctx,
            bmp,
            mm(fx + 0.25),
            mm(fy + 0.25),
            mm(slotW - 0.5),
            mm(slotH - 0.5),
            theme.slotBg
          );
        }

        const baseTitlePt = 7.6 * scaleFactor;
        const fitted = fitTwoLineMovieLabel(
          title,
          year,
          mm(colW * 0.96),
          ptPx(baseTitlePt),
          (txt, pxSz) => {
            ctx.font = `700 ${pxSz}px ${SANS}`;
            return ctx.measureText(txt).width;
          }
        );

        const lineStepMm = baseTitlePt * 0.44;
        const tY = fy + slotH + 4.4 * scaleFactor;

        ctx.textAlign = 'center';
        ctx.fillStyle = theme.textPrimary;
        ctx.font = `700 ${fitted.fontSize}px ${SANS}`;
        ctx.fillText(fitted.lines[0], mm(fx + slotW / 2), mm(tY));

        if (fitted.lines[1]) {
          ctx.fillStyle = fitted.hasInlineYearOnLine2
            ? theme.textPrimary
            : theme.textMuted;
          ctx.font = `${fitted.hasInlineYearOnLine2 ? 700 : 400} ${
            fitted.hasInlineYearOnLine2 ? fitted.fontSize : ptPx(baseTitlePt * 0.88)
          }px ${SANS}`;
          ctx.fillText(fitted.lines[1], mm(fx + slotW / 2), mm(tY + lineStepMm));
        }

        draw5StarsCanvas(
          ctx,
          mm(fx + slotW / 2),
          mm(tY + lineStepMm * 2 + 2.2 * scaleFactor),
          mm(1.7 * scaleFactor),
          mm(1.1 * scaleFactor),
          rating,
          theme.starStroke,
          theme.starFill,
          mm(0.32)
        );
      }
    }

    if (showWatchedFooter) {
      const ratedCount = movies.slice(0, effectiveSlotCount).filter((m) => (resolvedCustomizations[m.id]?.rating || 0) > 0).length;
      ctx.fillStyle = theme.accent;
      ctx.textAlign = 'center';
      ctx.font = `700 ${ptPx(9.5 * scaleFactor)}px ${SANS}`;
      ctx.fillText(
        `${cleanFooterQuote.toUpperCase()} · ${ratedCount} / ${effectiveSlotCount}`,
        mm(pageW / 2),
        mm(pageH - marginMm - brandReserve - 5 * scaleFactor)
      );
    }
    drawBrandFooterCanvas(ctx, headerSettings, pageW, pageH, marginMm, innerX, innerW, scaleFactor, mm, ptPx, theme);
    ctx.restore();
    return;
  }

  // #11 Movie Review Log Sheet
  if (template.id === 'review-log-a4') {
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'center';
    const bottomTitleBaselineY = pageH - marginMm - brandReserve - 3 * scaleFactor;
    if (cleanTitle) {
      drawPosterTitleCanvas(
        ctx,
        cleanTitle,
        headerSettings,
        pageW,
        innerX,
        innerW,
        titleAtBottom ? bottomTitleBaselineY : topTitleBaselineY,
        scaleFactor,
        mm,
        ptPx,
        TITLE_FONT,
        theme.titleColor
      );
    }

    const tableTop = !titleAtBottom && cleanTitle
      ? topTitleBaselineY + Math.max(8, titleHApprox * 0.45) * scaleFactor
      : marginMm + 8 * scaleFactor;
    const bottomReserve = 10 * scaleFactor + brandReserve + (titleAtBottom && cleanTitle ? titleBlockReserve : 0);
    const availH = pageH - marginMm - bottomReserve - tableTop;
    const cols = grid.cols;
    const rows = grid.rows;
    const colGap = 10 * scaleFactor;
    const cellW = (innerW - colGap * (cols - 1)) / cols;
    const rowH = availH / rows;

    movies.slice(0, 12).forEach((movie, idx) => {
      const custom = resolvedCustomizations[movie.id];
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const rx = innerX + col * (cellW + colGap);
      const ry = tableTop + row * rowH;

      ctx.fillStyle = theme.slotBg;
      ctx.fillRect(mm(rx), mm(ry), mm(cellW), mm(rowH - 2 * scaleFactor));
      ctx.strokeStyle = theme.slotBorder;
      ctx.lineWidth = mm(0.3 * scaleFactor);
      ctx.strokeRect(mm(rx), mm(ry), mm(cellW), mm(rowH - 2 * scaleFactor));

      ctx.textAlign = 'left';
      ctx.fillStyle = theme.accent;
      ctx.font = `700 ${ptPx(9.5 * scaleFactor)}px ${MONO}`;
      ctx.fillText(String(idx + 1).padStart(2, '0'), mm(rx + 4 * scaleFactor), mm(ry + 7 * scaleFactor));

      const hasEntry = slotMode === 'custom-art' || custom?.title || (custom?.rating || 0) > 0;
      const title = custom?.title || (hasEntry ? movie.title : '');
      const year = custom?.year || (hasEntry ? movie.year : '');
      const director = custom?.director || (hasEntry ? movie.director : '');
      const watchDate = custom?.watchDate || '';
      const quote = custom?.quote || (hasEntry ? movie.quote : '');
      const rating = custom?.rating || 0;

      ctx.fillStyle = theme.textPrimary;
      ctx.font = `700 ${ptPx(10 * scaleFactor)}px ${SANS}`;
      ctx.fillText(
        title ? title : 'FILM TITLE: ______________________________',
        mm(rx + 14 * scaleFactor),
        mm(ry + 7 * scaleFactor)
      );

      ctx.fillStyle = theme.textMuted;
      ctx.font = `400 ${ptPx(8 * scaleFactor)}px ${SANS}`;
      ctx.fillText(
        director
          ? `${year}  ·  Dir. ${director}  ·  ${watchDate || 'Date: ________'}  ·  ${quote}`
          : 'YEAR / DIRECTOR / DATE / FAVORITE SCENE: __________________________',
        mm(rx + 14 * scaleFactor),
        mm(ry + 14 * scaleFactor)
      );

      draw5StarsCanvas(
        ctx,
        mm(rx + cellW - 24 * scaleFactor),
        mm(ry + (rowH - 2 * scaleFactor) / 2),
        mm(2.1 * scaleFactor),
        mm(1.3 * scaleFactor),
        rating,
        theme.starStroke,
        theme.starFill,
        mm(0.32)
      );
    });
    drawBrandFooterCanvas(ctx, headerSettings, pageW, pageH, marginMm, innerX, innerW, scaleFactor, mm, ptPx, theme);
    ctx.restore();
    return;
  }

  // #12 VIP Movie Night Passes
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  const bottomTitleBaselineY = pageH - marginMm - brandReserve - 3 * scaleFactor;
  if (cleanTitle) {
    drawPosterTitleCanvas(
      ctx,
      cleanTitle,
      headerSettings,
      pageW,
      innerX,
      innerW,
      titleAtBottom ? bottomTitleBaselineY : topTitleBaselineY,
      scaleFactor,
      mm,
      ptPx,
      TITLE_FONT,
      theme.titleColor
    );
  }

  const passTop = !titleAtBottom && cleanTitle
    ? topTitleBaselineY + Math.max(8, titleHApprox * 0.45) * scaleFactor
    : marginMm + 8 * scaleFactor;
  const passGap = 7 * scaleFactor;
  const cols = grid.cols;
  const rows = grid.rows;
  const passW = (innerW - passGap * (cols - 1)) / cols;
  const bottomReserve = 10 * scaleFactor + brandReserve + (titleAtBottom && cleanTitle ? titleBlockReserve : 0);
  const passH = (pageH - marginMm - bottomReserve - passTop - passGap * (rows - 1)) / rows;

  passes.forEach((pass, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const px = innerX + col * (passW + passGap);
    const py = passTop + row * (passH + passGap);

    ctx.fillStyle = theme.slotBg;
    ctx.fillRect(mm(px), mm(py), mm(passW), mm(passH));
    ctx.save();
    ctx.strokeStyle = theme.border;
    ctx.setLineDash([mm(3 * scaleFactor), mm(2.2 * scaleFactor)]);
    ctx.lineWidth = mm(0.55 * scaleFactor);
    ctx.strokeRect(mm(px), mm(py), mm(passW), mm(passH));
    ctx.restore();

    const stubW = passW * 0.25;
    const perfX = px + passW - stubW;
    ctx.save();
    ctx.strokeStyle = theme.slotBorder;
    ctx.setLineDash([mm(1.8 * scaleFactor), mm(1.8 * scaleFactor)]);
    ctx.beginPath();
    ctx.moveTo(mm(perfX), mm(py + 2));
    ctx.lineTo(mm(perfX), mm(py + passH - 2));
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.fillStyle = theme.accent;
    ctx.font = `700 ${ptPx(8.5 * scaleFactor)}px ${SANS}`;
    ctx.fillText(pass.admitLabel, mm(px + 7 * scaleFactor), mm(py + 9 * scaleFactor));

    ctx.fillStyle = theme.textPrimary;
    ctx.font = `700 ${ptPx(16 * scaleFactor)}px ${SERIF}`;
    ctx.fillText(pass.passType, mm(px + 7 * scaleFactor), mm(py + 19 * scaleFactor));

    ctx.fillStyle = theme.textMuted;
    ctx.font = `400 ${ptPx(8.5 * scaleFactor)}px ${SANS}`;
    ctx.fillText(`FILM: ${pass.film}   ·   DATE: ${pass.date}`, mm(px + 7 * scaleFactor), mm(py + 28 * scaleFactor));
    ctx.fillText(`SNACKS: ${pass.snacks}`, mm(px + 7 * scaleFactor), mm(py + 35 * scaleFactor));

    draw5StarsCanvas(
      ctx,
      mm(px + 28 * scaleFactor),
      mm(py + passH - 8 * scaleFactor),
      mm(2.2 * scaleFactor),
      mm(1.4 * scaleFactor),
      pass.rating,
      theme.starStroke,
      theme.starFill,
      mm(0.32)
    );
    drawBarcodeCanvas(
      ctx,
      mm(perfX + 6 * scaleFactor),
      mm(py + 7 * scaleFactor),
      mm(stubW - 12 * scaleFactor),
      mm(passH - 22 * scaleFactor),
      theme.textPrimary,
      idx + 11,
      mmPx
    );

    ctx.fillStyle = theme.textMuted;
    ctx.textAlign = 'center';
    ctx.font = `700 ${ptPx(8 * scaleFactor)}px ${MONO}`;
    ctx.fillText(pass.code, mm(perfX + stubW / 2), mm(py + passH - 5.5 * scaleFactor));
  });

  drawBrandFooterCanvas(ctx, headerSettings, pageW, pageH, marginMm, innerX, innerW, scaleFactor, mm, ptPx, theme);
  ctx.restore();
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function renderPosterAssetFromBitmaps(
  template: ProductTemplate,
  ratioKey: PrintRatioKey,
  orientationMode: OrientationMode,
  slotMode: SlotDisplayMode,
  resolvedCustomizations: Record<string, UserSlotCustomization>,
  bitmaps: Record<string, HTMLImageElement | null>,
  headerSettings: CustomHeaderSettings,
  passes: MovieNightPass[],
  movies: MovieItem[],
  sourceFormat: 'PNG' | 'PDF',
  themeOverride?: EditablePosterTheme
): ExportedPosterAsset {
  const pageSpec = resolvePageSpec(ratioKey, orientationMode);
  const pageW = pageSpec.widthMm;
  const pageH = pageSpec.heightMm;
  const aspectRatio = pageW / pageH;
  const baseLong = 2200;
  const previewW =
    pageW >= pageH ? baseLong : Math.round(baseLong * (pageW / pageH));
  const previewH =
    pageH >= pageW ? baseLong : Math.round(baseLong * (pageH / pageW));

  const cvs = document.createElement('canvas');
  cvs.width = previewW;
  cvs.height = previewH;
  const ctx = cvs.getContext('2d');
  if (ctx) {
    paintPosterSceneMm(
      ctx,
      previewW,
      previewH,
      0,
      previewH,
      pageW,
      pageH,
      template,
      orientationMode,
      slotMode,
      resolvedCustomizations,
      bitmaps,
      headerSettings,
      passes,
      movies,
      themeOverride
    );
  }
  return {
    dataUrl: cvs.toDataURL('image/png'),
    widthPx: previewW,
    heightPx: previewH,
    aspectRatio,
    sourceFormat,
    templateId: template.id,
    templateName: template.shortName,
    ratioKey,
    orientationMode,
    createdAt: Date.now(),
  };
}

export async function downloadTemplatePdf(
  template: ProductTemplate,
  ratioKey: PrintRatioKey,
  orientationMode: OrientationMode,
  slotMode: SlotDisplayMode,
  customizations: Record<string, UserSlotCustomization>,
  headerSettings: CustomHeaderSettings,
  passes: MovieNightPass[],
  moviesOverride?: MovieItem[],
  themeOverride?: EditablePosterTheme
): Promise<ExportedPosterAsset> {
  await ensureCanvasFontsLoaded([headerSettings.titleFont, headerSettings.bodyFont]);
  const movies = moviesOverride || DEFAULT_MOVIES_BY_TEMPLATE[template.id];
  const resolvedCustomizations = await resolveCustomizationsForExport(movies, customizations, slotMode);
  const bitmaps = await loadBitmapMap(movies, resolvedCustomizations, slotMode);
  const doc = buildTemplatePdf(
    template,
    ratioKey,
    orientationMode,
    slotMode,
    resolvedCustomizations,
    headerSettings,
    passes,
    moviesOverride,
    themeOverride
  );
  const suffix = slotMode === 'blank' ? 'blank' : 'custom';
  const ratioSlug = ratioKey.replace(':', 'x');
  const filename = `${template.id}_${ratioSlug}_${orientationMode}_${suffix}_300dpi.pdf`;
  doc.save(filename);

  return renderPosterAssetFromBitmaps(
    template,
    ratioKey,
    orientationMode,
    slotMode,
    resolvedCustomizations,
    bitmaps,
    headerSettings,
    passes,
    movies,
    'PDF',
    themeOverride
  );
}

export async function downloadAll12TemplatesZip(
  ratioKey: PrintRatioKey,
  orientationMode: OrientationMode,
  slotMode: SlotDisplayMode,
  customizations: Record<string, UserSlotCustomization>,
  headerSettings: CustomHeaderSettings,
  passes: MovieNightPass[],
  themeOverrides?: Partial<EditablePosterTheme>
) {
  const zip = new JSZip();
  const folder = zip.folder('all_12_etsy_print_templates_3x4');
  if (!folder) return;

  for (const tpl of PRODUCT_TEMPLATES) {
    const movies = DEFAULT_MOVIES_BY_TEMPLATE[tpl.id];
    const resolvedCustomizations = await resolveCustomizationsForExport(movies, customizations, slotMode);
    const effectiveTheme =
      themeOverrides && Object.keys(themeOverrides).length > 0
        ? resolveEffectiveTheme(tpl, themeOverrides)
        : undefined;
    const doc = buildTemplatePdf(
      tpl,
      ratioKey,
      orientationMode,
      slotMode,
      resolvedCustomizations,
      headerSettings,
      passes,
      undefined,
      effectiveTheme
    );
    const pdfBlob = doc.output('arraybuffer');
    folder.file(tpl.templateFilename, pdfBlob);
  }

  const seoMarkdown = PRODUCT_TEMPLATES.map((tpl) => {
    return `# #${tpl.number} — ${tpl.name} (${tpl.price}${tpl.bundlePrice ? ` / ${tpl.bundlePrice}` : ''})

**Template File:** \`${tpl.templateFilename}\`  
**Delivery:** ${tpl.deliveryType}  
**Title:** ${tpl.etsy.title}  
**Category:** ${tpl.etsy.categoryPath}  
**Attributes:** ${tpl.etsy.attributes}  
**Materials:** ${tpl.etsy.materials.join(', ')}  
**Tags (13):** ${tpl.etsy.tags.join(', ')}  

## Description
${tpl.etsy.description}
`;
  }).join('\n---\n\n');

  folder.file('etsy_12_product_complete_seo_pack.md', seoMarkdown);

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, 'all_12_etsy_print_templates_A1_40in.zip');
}

/**
 * Exports print-ready 300 DPI PNG at exact physical pixel dimensions (e.g. A1 = 7016×9933 px).
 * Uses multi-strip lossless PNG streaming when width or height exceeds browser single-canvas limits (e.g. 40×60" = 12000×18000 px).
 */
export async function downloadTemplatePng(
  template: ProductTemplate,
  ratioKey: PrintRatioKey,
  orientationMode: OrientationMode,
  slotMode: SlotDisplayMode,
  customizations: Record<string, UserSlotCustomization>,
  headerSettings: CustomHeaderSettings,
  passes: MovieNightPass[] = DEFAULT_MOVIE_NIGHT_PASSES,
  moviesOverride?: MovieItem[],
  themeOverride?: EditablePosterTheme
): Promise<ExportedPosterAsset> {
  await ensureCanvasFontsLoaded([headerSettings.titleFont, headerSettings.bodyFont]);
  const pageSpec = resolvePageSpec(ratioKey, orientationMode);
  const pageW = pageSpec.widthMm;
  const pageH = pageSpec.heightMm;
  const dpi = 300;
  const targetW = Math.round((pageW / 25.4) * dpi);
  const targetH = Math.round((pageH / 25.4) * dpi);

  const movies = moviesOverride || DEFAULT_MOVIES_BY_TEMPLATE[template.id];
  const resolvedCustomizations = await resolveCustomizationsForExport(movies, customizations, slotMode);
  const bitmaps = await loadBitmapMap(movies, resolvedCustomizations, slotMode);
  const filename = `${template.id}_${ratioKey.replace(':', 'x')}_${orientationMode}_${slotMode}_300dpi.png`;

  const mockupAsset = renderPosterAssetFromBitmaps(
    template,
    ratioKey,
    orientationMode,
    slotMode,
    resolvedCustomizations,
    bitmaps,
    headerSettings,
    passes,
    movies,
    'PNG',
    themeOverride
  );

  // Single-canvas fast path when safely inside GPU limits (e.g. A1 7016×9933 = 69M px)
  if (targetW <= 14000 && targetH <= 14000 && targetW * targetH <= 150_000_000) {
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      paintPosterSceneMm(
        ctx,
        targetW,
        targetH,
        0,
        targetH,
        pageW,
        pageH,
        template,
        orientationMode,
        slotMode,
        resolvedCustomizations,
        bitmaps,
        headerSettings,
        passes,
        movies,
        themeOverride
      );
      const rawBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
      if (rawBlob && rawBlob.size > 1000) {
        const dpiBlob = await injectPngDpi(rawBlob, dpi);
        triggerBlobDownload(dpiBlob, filename);
        return mockupAsset;
      }
    }
  }

  // Strip-rendered PNG encoder for huge 40"+ canvases (up to 12000×18000 px @ true 300 DPI)
  const stripCanvas = document.createElement('canvas');
  stripCanvas.width = targetW;
  stripCanvas.height = Math.min(targetH, 1024);
  const stripCtx = stripCanvas.getContext('2d', { willReadFrequently: true });
  if (!stripCtx) return mockupAsset;

  const pngBlob = await encodeStrippedPng(targetW, targetH, dpi, (stripY, curH) => {
    if (stripCanvas.height !== curH) {
      stripCanvas.height = curH;
    }
    paintPosterSceneMm(
      stripCtx,
      targetW,
      targetH,
      stripY,
      curH,
      pageW,
      pageH,
      template,
      orientationMode,
      slotMode,
      resolvedCustomizations,
      bitmaps,
      headerSettings,
      passes,
      movies,
      themeOverride
    );
    return stripCtx.getImageData(0, 0, targetW, curH);
  });

  triggerBlobDownload(pngBlob, filename);
  return mockupAsset;
}

/**
 * Exports 72 DPI JPEG preview at true physical scale (e.g. A1 = 1684×2384 px) with matching layout.
 */
export async function downloadTemplateJpgPreview(
  template: ProductTemplate,
  ratioKey: PrintRatioKey,
  orientationMode: OrientationMode,
  slotMode: SlotDisplayMode,
  customizations: Record<string, UserSlotCustomization>,
  headerSettings: CustomHeaderSettings,
  passes: MovieNightPass[] = DEFAULT_MOVIE_NIGHT_PASSES,
  moviesOverride?: MovieItem[],
  themeOverride?: EditablePosterTheme
) {
  await ensureCanvasFontsLoaded([headerSettings.titleFont, headerSettings.bodyFont]);
  const pageSpec = resolvePageSpec(ratioKey, orientationMode);
  const pageW = pageSpec.widthMm;
  const pageH = pageSpec.heightMm;
  const dpi = 72;
  const w = Math.round((pageW / 25.4) * dpi);
  const h = Math.round((pageH / 25.4) * dpi);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const movies = moviesOverride || DEFAULT_MOVIES_BY_TEMPLATE[template.id];
  const resolvedCustomizations = await resolveCustomizationsForExport(movies, customizations, slotMode);
  const bitmaps = await loadBitmapMap(movies, resolvedCustomizations, slotMode);

  paintPosterSceneMm(
    ctx,
    w,
    h,
    0,
    h,
    pageW,
    pageH,
    template,
    orientationMode,
    slotMode,
    resolvedCustomizations,
    bitmaps,
    headerSettings,
    passes,
    movies,
    themeOverride
  );

  const rawBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.9));
  if (!rawBlob) return;
  const dpiBlob = await injectJpegDpi(rawBlob, dpi);
  const filename = `${template.id}_${ratioKey.replace(':', 'x')}_${orientationMode}_${slotMode}_preview_72dpi.jpg`;
  triggerBlobDownload(dpiBlob, filename);
}
