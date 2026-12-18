import JSZip from 'jszip';
import {
  DEFAULT_MOCKUP_ADJUSTMENT,
  MOCKUP_OUTPUT_HEIGHT,
  MOCKUP_OUTPUT_WIDTH,
} from '../data/mockups';
import { ExportedPosterAsset, MockupAdjustment, MockupScenePreset } from '../types/studio';

const sceneBitmapCache = new Map<string, HTMLImageElement>();
const posterBitmapCache = new Map<string, HTMLImageElement>();

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

async function getSceneImage(src: string): Promise<HTMLImageElement> {
  const cached = sceneBitmapCache.get(src);
  if (cached && cached.complete) return cached;
  const img = await loadImage(src);
  sceneBitmapCache.set(src, img);
  return img;
}

async function getPosterImage(dataUrl: string): Promise<HTMLImageElement> {
  const cached = posterBitmapCache.get(dataUrl);
  if (cached && cached.complete) return cached;
  const img = await loadImage(dataUrl);
  posterBitmapCache.set(dataUrl, img);
  return img;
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

/**
 * Composites posterAsset + adjustments cleanly onto a mockup scene at requested output dimensions (default 2000x2500).
 */
export async function renderMockupCanvas(
  scene: MockupScenePreset,
  posterAsset: ExportedPosterAsset | null,
  adjustment: MockupAdjustment = DEFAULT_MOCKUP_ADJUSTMENT,
  outW: number = MOCKUP_OUTPUT_WIDTH,
  outH: number = MOCKUP_OUTPUT_HEIGHT
): Promise<HTMLCanvasElement> {
  const bgImg = await getSceneImage(scene.imageSrc);
  const cvs = document.createElement('canvas');
  cvs.width = outW;
  cvs.height = outH;
  const ctx = cvs.getContext('2d', { willReadFrequently: true });
  if (!ctx) return cvs;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Draw base background covering 2000x2500 cleanly
  const bgAspect = bgImg.naturalWidth / Math.max(1, bgImg.naturalHeight);
  const outAspect = outW / outH;
  let drawBgW = outW;
  let drawBgH = outH;
  let drawBgX = 0;
  let drawBgY = 0;
  if (Math.abs(bgAspect - outAspect) > 0.01) {
    if (bgAspect > outAspect) {
      drawBgH = outH;
      drawBgW = outH * bgAspect;
      drawBgX = (outW - drawBgW) / 2;
    } else {
      drawBgW = outW;
      drawBgH = outW / bgAspect;
      drawBgY = (outH - drawBgH) / 2;
    }
  }
  ctx.drawImage(bgImg, drawBgX, drawBgY, drawBgW, drawBgH);

  // Capture base pixels BEFORE compositing so we can apply realistic paper lighting blend & preserve hands/branches
  const bgSnapshot =
    posterAsset &&
    (adjustment.paperBlend > 0 ||
      scene.foregroundPreserveMode === 'hands-top-corners' ||
      scene.foregroundPreserveMode === 'botanical-bottom-left')
      ? ctx.getImageData(0, 0, outW, outH)
      : null;

  const rx = drawBgX + scene.slot.xPct * drawBgW;
  const ry = drawBgY + scene.slot.yPct * drawBgH;
  const rw = scene.slot.wPct * drawBgW;
  const rh = scene.slot.hPct * drawBgH;
  const cx = rx + rw / 2;
  const cy = ry + rh / 2;

  if (posterAsset) {
    const posterImg = await getPosterImage(posterAsset.dataUrl);

    ctx.save();
    // Transform relative to slot center
    ctx.translate(cx + (adjustment.offsetX / 100) * rw, cy + (adjustment.offsetY / 100) * rh);
    if (adjustment.rotationDeg !== 0) {
      ctx.rotate((adjustment.rotationDeg * Math.PI) / 180);
    }

    // Clip cleanly to the mockup frame / sheet opening
    ctx.beginPath();
    ctx.rect(-rw / 2, -rh / 2, rw, rh);
    ctx.clip();

    // Optional mat fill behind poster (or seamless poster background edge color when mat=0)
    const matPx = (adjustment.matPaddingPct / 100) * Math.min(rw, rh);
    if (matPx > 0) {
      ctx.fillStyle = adjustment.matColor || '#F6F4EF';
      ctx.fillRect(-rw / 2, -rh / 2, rw, rh);
    } else {
      let edgeColor = '#F7F5F0';
      try {
        const sc = document.createElement('canvas');
        sc.width = 1;
        sc.height = 1;
        const sctx = sc.getContext('2d');
        if (sctx) {
          sctx.drawImage(posterImg, 2, 2, 1, 1, 0, 0, 1, 1);
          const [er, eg, eb, ea] = sctx.getImageData(0, 0, 1, 1).data;
          if (ea > 20) {
            edgeColor = `rgb(${er}, ${eg}, ${eb})`;
          }
        }
      } catch {
        // Keep fallback
      }
      ctx.fillStyle = edgeColor;
      ctx.fillRect(-rw / 2, -rh / 2, rw, rh);
    }

    const innerW = Math.max(10, rw - matPx * 2);
    const innerH = Math.max(10, rh - matPx * 2);
    const pAspect = posterImg.naturalWidth / Math.max(1, posterImg.naturalHeight);
    const slotInnerAspect = innerW / innerH;

    let pDrawW = innerW;
    let pDrawH = innerH;
    if (adjustment.fitMode === 'cover') {
      if (pAspect > slotInnerAspect) {
        pDrawH = innerH;
        pDrawW = innerH * pAspect;
      } else {
        pDrawW = innerW;
        pDrawH = innerW / pAspect;
      }
    } else {
      if (pAspect > slotInnerAspect) {
        pDrawW = innerW;
        pDrawH = innerW / pAspect;
      } else {
        pDrawH = innerH;
        pDrawW = innerH * pAspect;
      }
    }

    pDrawW *= adjustment.scale;
    pDrawH *= adjustment.scale;

    ctx.drawImage(posterImg, -pDrawW / 2, -pDrawH / 2, pDrawW, pDrawH);
    ctx.restore();

    // Apply subtle paper lighting & preserve overlapping fingers / botanicals cleanly
    if (bgSnapshot) {
      const composited = ctx.getImageData(0, 0, outW, outH);
      const src = bgSnapshot.data;
      const dst = composited.data;

      const x0 = Math.max(0, Math.floor(rx));
      const y0 = Math.max(0, Math.floor(ry));
      const x1 = Math.min(outW - 1, Math.ceil(rx + rw));
      const y1 = Math.min(outH - 1, Math.ceil(ry + rh));
      const blendAmt = Math.max(0, Math.min(0.4, adjustment.paperBlend));

      for (let py = y0; py <= y1; py++) {
        for (let px = x0; px <= x1; px++) {
          const i = (py * outW + px) * 4;
          const sr = src[i];
          const sg = src[i + 1];
          const sb = src[i + 2];
          const lum = 0.299 * sr + 0.587 * sg + 0.114 * sb;

          // Check foreground overlap (fingers gripping corners in #1, olive branches in #9)
          let keepFg = false;
          if (scene.foregroundPreserveMode === 'hands-top-corners') {
            const inTopZone = py < ry + rh * 0.15;
            const inCornerX = px < rx + rw * 0.17 || px > rx + rw * 0.83;
            const isWarmSkin = sr > sg + 7 && sr > sb + 14 && lum < 236;
            if (inTopZone && inCornerX && isWarmSkin) {
              keepFg = true;
            }
          } else if (scene.foregroundPreserveMode === 'botanical-bottom-left') {
            const inBotLeft = py > ry + rh * 0.56 && px < rx + rw * 0.36;
            if (inBotLeft && lum < 185) {
              keepFg = true;
            }
          }

          if (keepFg) {
            dst[i] = sr;
            dst[i + 1] = sg;
            dst[i + 2] = sb;
            continue;
          }

          // Natural ambient shadow / paper tone glazing
          if (blendAmt > 0) {
            const lightFactor = Math.min(1.04, Math.max(0.7, lum / 242));
            const mult = 1 - blendAmt + blendAmt * lightFactor;
            dst[i] = Math.min(255, Math.round(dst[i] * mult));
            dst[i + 1] = Math.min(255, Math.round(dst[i + 1] * mult));
            dst[i + 2] = Math.min(255, Math.round(dst[i + 2] * mult));
          }
        }
      }
      ctx.putImageData(composited, 0, 0);
    }
  }

  // Optional Editable Callout / Badge Overlay
  if (adjustment.showOverlay && adjustment.overlayText.trim()) {
    const label = adjustment.overlayText.trim();
    const scaleFactor = outW / MOCKUP_OUTPUT_WIDTH;
    const fontSize = Math.max(16, adjustment.overlayFontSize * scaleFactor);
    const padX = fontSize * 0.85;
    const padY = fontSize * 0.45;

    ctx.save();
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const metrics = ctx.measureText(label);
    const boxW = metrics.width + padX * 2;
    const boxH = fontSize + padY * 2;
    const ox = Math.max(boxW / 2 + 24, Math.min(outW - boxW / 2 - 24, (adjustment.overlayX / 100) * outW));
    const oy = Math.max(boxH / 2 + 24, Math.min(outH - boxH / 2 - 24, (adjustment.overlayY / 100) * outH));

    ctx.fillStyle = adjustment.overlayBgColor || '#141416';
    ctx.beginPath();
    ctx.roundRect(ox - boxW / 2, oy - boxH / 2, boxW, boxH, 10 * scaleFactor);
    ctx.fill();

    ctx.fillStyle = adjustment.overlayColor || '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, ox, oy + 1 * scaleFactor);
    ctx.restore();
  }

  return cvs;
}

export async function renderMockupPreviewDataUrl(
  scene: MockupScenePreset,
  posterAsset: ExportedPosterAsset | null,
  adjustment: MockupAdjustment,
  previewWidth = 800,
  previewHeight = 1000
): Promise<string> {
  const cvs = await renderMockupCanvas(scene, posterAsset, adjustment, previewWidth, previewHeight);
  return cvs.toDataURL('image/jpeg', 0.9);
}

export async function canvasToMockupBlob(
  cvs: HTMLCanvasElement,
  format: 'png' | 'jpg'
): Promise<Blob> {
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const quality = format === 'png' ? undefined : 0.94;
  return new Promise((resolve, reject) => {
    cvs.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode mockup image'));
      },
      mime,
      quality
    );
  });
}

export async function downloadSingleMockup(
  scene: MockupScenePreset,
  posterAsset: ExportedPosterAsset,
  adjustment: MockupAdjustment,
  format: 'png' | 'jpg' = 'png'
) {
  const cvs = await renderMockupCanvas(
    scene,
    posterAsset,
    adjustment,
    MOCKUP_OUTPUT_WIDTH,
    MOCKUP_OUTPUT_HEIGHT
  );
  const blob = await canvasToMockupBlob(cvs, format);
  const ext = format === 'png' ? 'png' : 'jpg';
  const filename = `${String(scene.number).padStart(2, '0')}_${scene.id}_2000x2500.${ext}`;
  triggerBlobDownload(blob, filename);
}

export async function downloadAll10MockupsZip(
  scenes: MockupScenePreset[],
  posterAsset: ExportedPosterAsset,
  adjustmentsById: Record<string, MockupAdjustment>,
  format: 'png' | 'jpg' = 'png',
  onProgress?: (done: number, total: number) => void
) {
  const zip = new JSZip();
  const folder = zip.folder('etsy_mockups_2000x2500');
  if (!folder) return;

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const adj = adjustmentsById[scene.id] || DEFAULT_MOCKUP_ADJUSTMENT;
    const cvs = await renderMockupCanvas(
      scene,
      posterAsset,
      adj,
      MOCKUP_OUTPUT_WIDTH,
      MOCKUP_OUTPUT_HEIGHT
    );
    const blob = await canvasToMockupBlob(cvs, format);
    const buf = await blob.arrayBuffer();
    const ext = format === 'png' ? 'png' : 'jpg';
    const filename = `${String(scene.number).padStart(2, '0')}_${scene.id}_2000x2500.${ext}`;
    folder.file(filename, buf);
    if (onProgress) onProgress(i + 1, scenes.length);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(zipBlob, `all_10_etsy_mockups_2000x2500_${format}.zip`);
}
