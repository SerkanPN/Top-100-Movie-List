import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileArchive,
  Image as ImageIcon,
  Layers,
  Move,
  RotateCcw,
  Sparkles,
  Type,
} from 'lucide-react';
import {
  DEFAULT_MOCKUP_ADJUSTMENT,
  MOCKUP_OUTPUT_HEIGHT,
  MOCKUP_OUTPUT_WIDTH,
  MOCKUP_SCENES,
} from '../data/mockups';
import { ExportedPosterAsset, MockupAdjustment, MockupScenePreset } from '../types/studio';
import {
  downloadAll10MockupsZip,
  downloadSingleMockup,
  renderMockupPreviewDataUrl,
} from '../utils/mockupExporter';

interface MockupStudioViewProps {
  posterAsset: ExportedPosterAsset | null;
  adjustmentsById: Record<string, MockupAdjustment>;
  onUpdateAdjustment: (sceneId: string, patch: Partial<MockupAdjustment>) => void;
  onApplyToAllScenes: (adj: MockupAdjustment) => void;
  onResetSceneAdjustment: (sceneId: string) => void;
  onGoToStudio: () => void;
}

export const MockupStudioView: React.FC<MockupStudioViewProps> = ({
  posterAsset,
  adjustmentsById,
  onUpdateAdjustment,
  onApplyToAllScenes,
  onResetSceneAdjustment,
  onGoToStudio,
}) => {
  const [selectedSceneId, setSelectedSceneId] = useState<string>(MOCKUP_SCENES[0].id);
  const [exportFormat, setExportFormat] = useState<'png' | 'jpg'>('png');
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [activePreviewUrl, setActivePreviewUrl] = useState<string | null>(null);
  const [isGeneratingAll, setIsGeneratingAll] = useState(false);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState<{ done: number; total: number } | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [appliedAllNotice, setAppliedAllNotice] = useState(false);

  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    initOffsetX: number;
    initOffsetY: number;
  } | null>(null);

  const selectedScene: MockupScenePreset =
    MOCKUP_SCENES.find((s) => s.id === selectedSceneId) || MOCKUP_SCENES[0];
  const activeAdjustment: MockupAdjustment =
    adjustmentsById[selectedScene.id] || DEFAULT_MOCKUP_ADJUSTMENT;

  // Render high-res live preview of the currently edited mockup scene
  useEffect(() => {
    let cancelled = false;
    renderMockupPreviewDataUrl(selectedScene, posterAsset, activeAdjustment, 960, 1200)
      .then((url) => {
        if (!cancelled) {
          setActivePreviewUrl(url);
          setThumbUrls((prev) => ({ ...prev, [selectedScene.id]: url }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedScene, posterAsset, activeAdjustment]);

  // Auto-generate all 10 mockup thumbnails whenever posterAsset changes (e.g. from PNG 300 DPI or PDF 300 DPI export)
  useEffect(() => {
    let cancelled = false;
    const generateThumbs = async () => {
      setIsGeneratingAll(true);
      try {
        for (const scene of MOCKUP_SCENES) {
          if (cancelled) return;
          const adj = adjustmentsById[scene.id] || DEFAULT_MOCKUP_ADJUSTMENT;
          const url = await renderMockupPreviewDataUrl(scene, posterAsset, adj, 480, 600);
          if (!cancelled) {
            setThumbUrls((prev) => ({ ...prev, [scene.id]: url }));
          }
        }
      } finally {
        if (!cancelled) setIsGeneratingAll(false);
      }
    };
    generateThumbs();
    return () => {
      cancelled = true;
    };
    // Intentionally re-run full batch when posterAsset updates (single-scene edits update via active effect)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posterAsset]);

  const handleDownloadOne = async (scene: MockupScenePreset) => {
    if (!posterAsset) return;
    setDownloadingId(scene.id);
    try {
      const adj = adjustmentsById[scene.id] || DEFAULT_MOCKUP_ADJUSTMENT;
      await downloadSingleMockup(scene, posterAsset, adj, exportFormat);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadAllZip = async () => {
    if (!posterAsset) return;
    setIsDownloadingZip(true);
    setZipProgress({ done: 0, total: MOCKUP_SCENES.length });
    try {
      await downloadAll10MockupsZip(
        MOCKUP_SCENES,
        posterAsset,
        adjustmentsById,
        exportFormat,
        (done, total) => setZipProgress({ done, total })
      );
    } finally {
      setIsDownloadingZip(false);
      setZipProgress(null);
    }
  };

  const handlePreviewPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!posterAsset) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initOffsetX: activeAdjustment.offsetX,
      initOffsetY: activeAdjustment.offsetY,
    };
  };

  const handlePreviewPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const dx = ((e.clientX - drag.startX) / 360) * 100;
    const dy = ((e.clientY - drag.startY) / 450) * 100;
    onUpdateAdjustment(selectedScene.id, {
      offsetX: Math.max(-35, Math.min(35, Math.round((drag.initOffsetX + dx) * 10) / 10)),
      offsetY: Math.max(-35, Math.min(35, Math.round((drag.initOffsetY + dy) * 10) / 10)),
    });
  };

  const handlePreviewPointerUp = () => {
    dragStateRef.current = null;
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-8 space-y-6">
      {/* Header Status & Batch Actions Bar */}
      <div className="bg-white border border-[#E2DDD3] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#636059]">
            <span className="font-mono-tabular font-semibold text-[#8C6A1B]">
              10 ETSY SCENES · {MOCKUP_OUTPUT_WIDTH} × {MOCKUP_OUTPUT_HEIGHT} PX (4:5)
            </span>
            <span aria-hidden="true">·</span>
            {posterAsset ? (
              <span className="font-medium text-[#141416]">
                Auto-synced from your <strong className="font-semibold">{posterAsset.sourceFormat} 300 DPI</strong> export ({posterAsset.templateName} · {posterAsset.ratioKey})
              </span>
            ) : (
              <span className="text-[#8C6A1B] font-medium">
                Waiting for PNG 300 DPI or PDF 300 DPI export (JPG previews are excluded)
              </span>
            )}
          </div>
          <h1 className="font-display text-2xl font-bold text-[#141416]">
            Mockup Studio (2000 × 2500 px)
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center p-1 bg-[#EAE5DB] rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setExportFormat('png')}
              className={`px-3 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                exportFormat === 'png'
                  ? 'bg-white text-[#141416] shadow-xs'
                  : 'text-[#57534E]'
              }`}
            >
              PNG (Lossless)
            </button>
            <button
              type="button"
              onClick={() => setExportFormat('jpg')}
              className={`px-3 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                exportFormat === 'jpg'
                  ? 'bg-white text-[#141416] shadow-xs'
                  : 'text-[#57534E]'
              }`}
            >
              JPG (Etsy Ready)
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadAllZip}
            disabled={!posterAsset || isDownloadingZip}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#141416] text-white rounded-lg hover:bg-[#2C2C30] transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
          >
            <FileArchive size={14} />
            {isDownloadingZip && zipProgress
              ? `Rendering ${zipProgress.done}/${zipProgress.total} (2000×2500)...`
              : `Download All 10 Mockups (2000×2500 ZIP)`}
          </button>
        </div>
      </div>

      {/* Empty Notice Banner if PNG/PDF has not been exported yet */}
      {!posterAsset && (
        <div className="bg-[#FAF6EA] border border-[#D4AF37] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Sparkles size={18} className="text-[#8C6A1B] mt-0.5 shrink-0" />
            <div className="text-xs space-y-1">
              <div className="font-semibold text-[#141416] text-sm">
                Export PNG 300 DPI or PDF 300 DPI in Poster Studio to auto-fill all 10 mockups
              </div>
              <p className="text-[#57534E]">
                Finish your poster design and click <strong>PNG 300 DPI</strong> or{' '}
                <strong>PDF 300 DPI</strong> (JPG 72 DPI previews are intentionally ignored). All 10
                scenes below—including your custom cleaned hands photo—will automatically place your
                exported print at 2000 × 2500 px.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToStudio}
            className="px-4 py-2 bg-[#141416] text-white text-xs font-semibold rounded-lg hover:bg-[#2B2B30] cursor-pointer whitespace-nowrap"
          >
            Return to Poster Studio
          </button>
        </div>
      )}

      {/* Main Split Workspace: Left = Selected Scene Live Interactive Editor, Right = All 10 Mockups Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[440px_minmax(0,1fr)] gap-6 items-start">
        {/* Live Selected Mockup Interactive Editor */}
        <section className="bg-white border border-[#E2DDD3] rounded-xl p-4 space-y-4 lg:sticky lg:top-22">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-mono-tabular text-[#8C6A1B] font-semibold">
                SCENE #{String(selectedScene.number).padStart(2, '0')} · {selectedScene.category}
              </div>
              <h2 className="text-base font-semibold text-[#141416]">{selectedScene.title}</h2>
            </div>
            <button
              type="button"
              onClick={() => onResetSceneAdjustment(selectedScene.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] border border-[#DDD7CC] rounded hover:bg-[#FAF8F4] text-[#57534E] hover:text-[#141416] cursor-pointer"
            >
              <RotateCcw size={11} />
              Reset
            </button>
          </div>

          {/* Interactive Drag Canvas Preview */}
          <div
            onPointerDown={handlePreviewPointerDown}
            onPointerMove={handlePreviewPointerMove}
            onPointerUp={handlePreviewPointerUp}
            onPointerCancel={handlePreviewPointerUp}
            title={posterAsset ? 'Drag inside preview to nudge poster position' : 'Export PNG/PDF first'}
            className={`relative w-full overflow-hidden rounded-lg border border-[#E2DDD3] bg-[#EAE5DB] select-none ${
              posterAsset ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
            style={{ aspectRatio: '4 / 5' }}
          >
            {activePreviewUrl ? (
              <img
                src={activePreviewUrl}
                alt={selectedScene.title}
                draggable={false}
                className="w-full h-full object-cover"
              />
            ) : (
              <img
                src={selectedScene.imageSrc}
                alt={selectedScene.title}
                draggable={false}
                className="w-full h-full object-cover"
              />
            )}
            {posterAsset && (
              <div className="absolute bottom-2 left-2 px-2 py-1 rounded bg-[#141416]/80 text-white text-[10px] font-medium flex items-center gap-1 pointer-events-none">
                <Move size={11} />
                Drag to adjust poster placement
              </div>
            )}
          </div>

          {/* Editing Controls for This Mockup */}
          <div className="space-y-3 text-xs pt-1">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex justify-between text-[11px] text-[#57534E] mb-1">
                  <span>Poster Scale</span>
                  <span className="font-mono-tabular font-semibold text-[#141416]">
                    {Math.round(activeAdjustment.scale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.65}
                  max={1.35}
                  step={0.01}
                  value={activeAdjustment.scale}
                  onChange={(e) =>
                    onUpdateAdjustment(selectedScene.id, { scale: Number(e.target.value) })
                  }
                  className="w-full accent-[#141416] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-[#57534E] mb-1">
                  <span>Tilt / Rotation</span>
                  <span className="font-mono-tabular font-semibold text-[#141416]">
                    {activeAdjustment.rotationDeg.toFixed(1)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-6}
                  max={6}
                  step={0.2}
                  value={activeAdjustment.rotationDeg}
                  onChange={(e) =>
                    onUpdateAdjustment(selectedScene.id, { rotationDeg: Number(e.target.value) })
                  }
                  className="w-full accent-[#141416] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-[#57534E] mb-1">
                  <span>Horizontal Offset</span>
                  <span className="font-mono-tabular font-semibold text-[#141416]">
                    {activeAdjustment.offsetX.toFixed(0)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={-25}
                  max={25}
                  step={0.5}
                  value={activeAdjustment.offsetX}
                  onChange={(e) =>
                    onUpdateAdjustment(selectedScene.id, { offsetX: Number(e.target.value) })
                  }
                  className="w-full accent-[#141416] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-[#57534E] mb-1">
                  <span>Vertical Offset</span>
                  <span className="font-mono-tabular font-semibold text-[#141416]">
                    {activeAdjustment.offsetY.toFixed(0)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={-25}
                  max={25}
                  step={0.5}
                  value={activeAdjustment.offsetY}
                  onChange={(e) =>
                    onUpdateAdjustment(selectedScene.id, { offsetY: Number(e.target.value) })
                  }
                  className="w-full accent-[#141416] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-[#57534E] mb-1">
                  <span>Inner Mat Padding</span>
                  <span className="font-mono-tabular font-semibold text-[#141416]">
                    {activeAdjustment.matPaddingPct}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={14}
                  step={1}
                  value={activeAdjustment.matPaddingPct}
                  onChange={(e) =>
                    onUpdateAdjustment(selectedScene.id, { matPaddingPct: Number(e.target.value) })
                  }
                  className="w-full accent-[#141416] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-[#57534E] mb-1">
                  <span>Lighting Blend</span>
                  <span className="font-mono-tabular font-semibold text-[#141416]">
                    {Math.round(activeAdjustment.paperBlend * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.35}
                  step={0.02}
                  value={activeAdjustment.paperBlend}
                  onChange={(e) =>
                    onUpdateAdjustment(selectedScene.id, { paperBlend: Number(e.target.value) })
                  }
                  className="w-full accent-[#141416] cursor-pointer"
                />
              </div>
            </div>

            {/* Fit Mode + Mat Color */}
            <div className="grid grid-cols-[1fr_auto] gap-2 items-center pt-1">
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#EAE5DB] rounded-lg">
                <button
                  type="button"
                  onClick={() => onUpdateAdjustment(selectedScene.id, { fitMode: 'cover' })}
                  className={`py-1 rounded text-[11px] font-medium cursor-pointer ${
                    activeAdjustment.fitMode === 'cover'
                      ? 'bg-white text-[#141416] shadow-xs'
                      : 'text-[#57534E]'
                  }`}
                >
                  Fill Frame (Cover)
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateAdjustment(selectedScene.id, { fitMode: 'contain' })}
                  className={`py-1 rounded text-[11px] font-medium cursor-pointer ${
                    activeAdjustment.fitMode === 'contain'
                      ? 'bg-white text-[#141416] shadow-xs'
                      : 'text-[#57534E]'
                  }`}
                >
                  Full Poster (Contain)
                </button>
              </div>
              <label className="flex items-center gap-1.5 text-[11px] text-[#57534E]">
                <span>Mat</span>
                <input
                  type="color"
                  value={activeAdjustment.matColor}
                  onChange={(e) =>
                    onUpdateAdjustment(selectedScene.id, { matColor: e.target.value.toUpperCase() })
                  }
                  className="w-6 h-6 border border-[#DDD7CC] rounded cursor-pointer"
                />
              </label>
            </div>

            {/* Optional On-Mockup Promo Badge / Text Overlay */}
            <div className="pt-2.5 border-t border-[#EEEAE1] space-y-2">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="font-semibold text-[#141416] inline-flex items-center gap-1.5">
                  <Type size={13} className="text-[#8C6A1B]" />
                  Add Editable Text Badge on Mockup
                </span>
                <input
                  type="checkbox"
                  checked={activeAdjustment.showOverlay}
                  onChange={(e) =>
                    onUpdateAdjustment(selectedScene.id, {
                      showOverlay: e.target.checked,
                      overlayText: activeAdjustment.overlayText || 'INSTANT DOWNLOAD · A1 & 40"',
                    })
                  }
                  className="w-4 h-4 accent-[#141416] cursor-pointer"
                />
              </label>

              {activeAdjustment.showOverlay && (
                <div className="space-y-2 bg-[#FAF8F4] p-2.5 rounded-lg border border-[#E6E0D4]">
                  <input
                    type="text"
                    value={activeAdjustment.overlayText}
                    onChange={(e) =>
                      onUpdateAdjustment(selectedScene.id, { overlayText: e.target.value })
                    }
                    placeholder="e.g. INSTANT DOWNLOAD · A1"
                    className="w-full px-2 py-1 border border-[#DDD7CC] rounded bg-white text-[#141416] text-xs"
                  />
                  <div className="grid grid-cols-3 gap-2 items-center">
                    <label className="text-[10px] text-[#57534E]">
                      Size ({activeAdjustment.overlayFontSize}px)
                      <input
                        type="range"
                        min={24}
                        max={76}
                        value={activeAdjustment.overlayFontSize}
                        onChange={(e) =>
                          onUpdateAdjustment(selectedScene.id, {
                            overlayFontSize: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#141416]"
                      />
                    </label>
                    <label className="text-[10px] text-[#57534E]">
                      X ({activeAdjustment.overlayX}%)
                      <input
                        type="range"
                        min={8}
                        max={92}
                        value={activeAdjustment.overlayX}
                        onChange={(e) =>
                          onUpdateAdjustment(selectedScene.id, { overlayX: Number(e.target.value) })
                        }
                        className="w-full accent-[#141416]"
                      />
                    </label>
                    <label className="text-[10px] text-[#57534E]">
                      Y ({activeAdjustment.overlayY}%)
                      <input
                        type="range"
                        min={8}
                        max={94}
                        value={activeAdjustment.overlayY}
                        onChange={(e) =>
                          onUpdateAdjustment(selectedScene.id, { overlayY: Number(e.target.value) })
                        }
                        className="w-full accent-[#141416]"
                      />
                    </label>
                  </div>
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <label className="flex items-center gap-1.5 text-[11px] text-[#57534E]">
                      <span>Text</span>
                      <input
                        type="color"
                        value={activeAdjustment.overlayColor}
                        onChange={(e) =>
                          onUpdateAdjustment(selectedScene.id, {
                            overlayColor: e.target.value.toUpperCase(),
                          })
                        }
                        className="w-6 h-5 border border-[#DDD7CC] rounded cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-[#57534E]">
                      <span>Badge Bg</span>
                      <input
                        type="color"
                        value={activeAdjustment.overlayBgColor}
                        onChange={(e) =>
                          onUpdateAdjustment(selectedScene.id, {
                            overlayBgColor: e.target.value.toUpperCase(),
                          })
                        }
                        className="w-6 h-5 border border-[#DDD7CC] rounded cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Editor Footer Actions */}
            <div className="pt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onApplyToAllScenes(activeAdjustment);
                  setAppliedAllNotice(true);
                  setTimeout(() => setAppliedAllNotice(false), 1800);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#DDD7CC] rounded-lg hover:bg-[#FAF8F4] text-[#141416] cursor-pointer flex-1 whitespace-nowrap"
              >
                {appliedAllNotice ? <Check size={13} /> : <Copy size={13} />}
                {appliedAllNotice ? 'Applied to All 10' : 'Apply Style to All 10'}
              </button>

              <button
                type="button"
                disabled={!posterAsset || downloadingId === selectedScene.id}
                onClick={() => handleDownloadOne(selectedScene)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#141416] text-white rounded-lg hover:bg-[#2C2C30] cursor-pointer disabled:opacity-45 flex-1 whitespace-nowrap"
              >
                <Download size={13} />
                {downloadingId === selectedScene.id
                  ? 'Exporting...'
                  : `Download 2000×2500 ${exportFormat.toUpperCase()}`}
              </button>
            </div>
          </div>
        </section>

        {/* All 10 Mockup Gallery Grid (2000x2500 cards) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between text-xs text-[#636059]">
            <span className="font-semibold text-[#141416] flex items-center gap-1.5">
              <Layers size={14} className="text-[#8C6A1B]" />
              All 10 Generated Mockups (2000 × 2500 px)
            </span>
            <span>
              {isGeneratingAll
                ? 'Rendering all 10 mockups with your exported poster...'
                : 'Click any mockup to edit placement or download individually'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {MOCKUP_SCENES.map((scene) => {
              const active = scene.id === selectedScene.id;
              const previewSrc = thumbUrls[scene.id] || scene.imageSrc;
              return (
                <div
                  key={scene.id}
                  onClick={() => setSelectedSceneId(scene.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedSceneId(scene.id);
                    }
                  }}
                  className={`bg-white rounded-xl overflow-hidden border transition-all cursor-pointer flex flex-col ${
                    active
                      ? 'border-[#141416] ring-2 ring-[#B8860B]/60 shadow-sm'
                      : 'border-[#E2DDD3] hover:border-[#B8860B]'
                  }`}
                >
                  <div className="relative w-full bg-[#EAE5DB]" style={{ aspectRatio: '4 / 5' }}>
                    <img
                      src={previewSrc}
                      alt={scene.title}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-[#141416]/85 text-white font-mono-tabular text-[10px] font-semibold">
                      #{String(scene.number).padStart(2, '0')} · 2000×2500
                    </span>
                    {scene.number === 1 && (
                      <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-[#FAF6EA]/95 text-[#8C6A1B] border border-[#D4AF37] text-[10px] font-semibold">
                        Your Custom Photo
                      </span>
                    )}
                  </div>

                  <div className="p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#141416] truncate">
                        {scene.title}
                      </div>
                      <div className="text-[11px] text-[#636059] truncate">{scene.subtitle}</div>
                    </div>
                    <button
                      type="button"
                      disabled={!posterAsset || downloadingId === scene.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownloadOne(scene);
                      }}
                      title={`Download ${scene.title} (2000×2500 ${exportFormat.toUpperCase()})`}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#DDD7CC] bg-[#FAF8F4] hover:bg-[#141416] hover:text-white hover:border-[#141416] text-[11px] font-medium text-[#141416] transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <ImageIcon size={12} />
                      {downloadingId === scene.id ? '...' : exportFormat.toUpperCase()}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
