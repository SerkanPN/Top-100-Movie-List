import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpToLine,
  Crosshair,
  Download,
  FileArchive,
  FileImage,
  Film,
  Layers,
  Palette,
  RefreshCw,
  RotateCcw,
  Ruler,
  Sliders,
  Tag,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CatalogAndMockupsView } from './components/CatalogAndMockupsView';
import { EtsySeoLaunchView } from './components/EtsySeoLaunchView';
import { MarketResearchView } from './components/MarketResearchView';
import { MockupStudioView } from './components/MockupStudioView';
import { PosterCanvas } from './components/PosterCanvas';
import { SlotEditorDrawer } from './components/SlotEditorDrawer';
import { ThemeAndTypographyPanel } from './components/ThemeAndTypographyPanel';
import { getPresetPosterForMovie } from './data/imdbPresetPosters';
import { DEFAULT_MOCKUP_ADJUSTMENT, MOCKUP_SCENES } from './data/mockups';
import { DEFAULT_MOVIES_BY_TEMPLATE, DEFAULT_MOVIE_NIGHT_PASSES } from './data/movies';
import {
  ALL_DEFAULT_TEMPLATE_TITLES,
  getDefaultTemplateTitle,
  PRINT_RATIOS,
  PRODUCT_TEMPLATES,
  resolvePageSpec,
} from './data/templates';
import { resolveEffectiveTheme } from './data/themes';
import {
  CustomHeaderSettings,
  EditableColorKey,
  EditablePosterTheme,
  ExportedPosterAsset,
  EyedropperTarget,
  FrameMockupMode,
  ImdbSearchResult,
  MockupAdjustment,
  MovieItem,
  MovieNightPass,
  OrientationMode,
  PosterThemePreset,
  PrintRatioKey,
  ProductTemplate,
  SlotDisplayMode,
  TemplateId,
  UserSlotCustomization,
  WatchlistCountOption,
} from './types/studio';
import {
  downloadAll12TemplatesZip,
  downloadTemplateJpgPreview,
  downloadTemplatePdf,
  downloadTemplatePng,
} from './utils/pdfExporter';

type AppTab = 'studio' | 'mockups' | 'catalog' | 'seo' | 'research';
type LeftStudioTab = 'templates' | 'format';
type RightInspectorTab = 'movies' | 'theme' | 'title' | 'brand';

const STORAGE_KEYS = {
  customizations: 'framestar_customizations_v2',
  header: 'framestar_header_v2',
  themeOverrides: 'framestar_theme_overrides_v1',
  passes: 'framestar_passes_v1',
  tasks: 'framestar_launch_tasks_v1',
  mockupAdjustments: 'framestar_mockup_adjustments_v1',
};

const DEFAULT_HEADER: CustomHeaderSettings = {
  customTitle: getDefaultTemplateTitle(PRODUCT_TEMPLATES[0]),
  titleFont: 'Playfair Display',
  titleFontSizePt: 26,
  titleAlign: 'center',
  titlePlacement: 'top',
  titleOffsetX: 0,
  titleOffsetY: 0,
  titleLetterSpacingEm: 0,
  bodyFont: 'Plus Jakarta Sans',
  showWatchedFooter: false,
  brandFooterVisible: true,
  brandFooterText: 'musicposter.shop',
  brandFooterFont: 'Plus Jakarta Sans',
  brandFooterSizePt: 9,
  brandFooterWeight: '600',
  brandFooterItalic: false,
  brandFooterUppercase: false,
  brandFooterTrackingEm: 0.14,
  brandFooterColor: '',
  brandFooterOpacity: 0.85,
  brandFooterAlign: 'center',
  brandFooterOffsetX: 0,
  brandFooterOffsetY: 0,
  customSubtitle: 'Curated Cinema Collection',
  coupleNames: 'Alex & Jordan',
  footerQuote: 'Every Screening Leaves a Mark',
};

function buildTargetedMovieList(
  primaryList: MovieItem[],
  fallbackPool: MovieItem[],
  targetCount: number,
  idPrefix?: string
): MovieItem[] {
  const result: MovieItem[] = [];
  const seen = new Set<string>();

  for (const item of primaryList) {
    if (result.length >= targetCount) break;
    const key = `${item.title.toLowerCase()}::${item.year}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      ...item,
      id: idPrefix ? `${idPrefix}-${result.length + 1}` : item.id,
      index: result.length + 1,
    });
  }

  if (result.length < targetCount) {
    for (const item of fallbackPool) {
      if (result.length >= targetCount) break;
      const key = `${item.title.toLowerCase()}::${item.year}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({
        ...item,
        id: idPrefix ? `${idPrefix}-${result.length + 1}` : item.id,
        index: result.length + 1,
      });
    }
  }

  return result;
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('studio');
  const [leftTab, setLeftTab] = useState<LeftStudioTab>('templates');
  const [inspectorTab, setInspectorTab] = useState<RightInspectorTab>('theme');
  const [selectedTemplateId, setSelectedTemplateId] = useState<TemplateId>('dark-100');
  const [ratioKey, setRatioKey] = useState<PrintRatioKey>('A1');
  const [orientationMode, setOrientationMode] = useState<OrientationMode>('portrait');
  const [frameMode, setFrameMode] = useState<FrameMockupMode>('flat');
  const [slotMode, setSlotMode] = useState<SlotDisplayMode>('custom-art');
  const [zoomPercent, setZoomPercent] = useState<number>(100);

  const [customizations, setCustomizations] = useState<Record<string, UserSlotCustomization>>(() =>
    loadJson(STORAGE_KEYS.customizations, {})
  );
  const [headerSettings, setHeaderSettings] = useState<CustomHeaderSettings>(() => {
    const loaded = loadJson<Partial<CustomHeaderSettings>>(STORAGE_KEYS.header, DEFAULT_HEADER);
    const sanitizedTitle =
      loaded.customTitle === 'All-Time Favorites'
        ? getDefaultTemplateTitle(PRODUCT_TEMPLATES[0])
        : loaded.customTitle ?? DEFAULT_HEADER.customTitle;
    return {
      ...DEFAULT_HEADER,
      ...loaded,
      customTitle: sanitizedTitle,
      footerQuote: (loaded.footerQuote ?? DEFAULT_HEADER.footerQuote)
        .replace(/\s*·\s*300 DPI Edition/gi, '')
        .trim(),
    };
  });
  const [themeOverrides, setThemeOverrides] = useState<Partial<EditablePosterTheme>>(() =>
    loadJson<Partial<EditablePosterTheme>>(STORAGE_KEYS.themeOverrides, {})
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [activeEyedropperKey, setActiveEyedropperKey] = useState<EyedropperTarget | null>(null);
  const [showAlignmentGuides, setShowAlignmentGuides] = useState<boolean>(false);
  const [passes, setPasses] = useState<MovieNightPass[]>(() =>
    loadJson(STORAGE_KEYS.passes, DEFAULT_MOVIE_NIGHT_PASSES)
  );
  const [completedTasks, setCompletedTasks] = useState<Record<string, boolean>>(() =>
    loadJson(STORAGE_KEYS.tasks, {})
  );

  // Per-template custom IMDb lists (when user pulls another preset or custom tt-IDs/titles)
  const [customTemplateLists, setCustomTemplateLists] = useState<
    Partial<Record<TemplateId, MovieItem[]>>
  >({});
  const [imdbImportText, setImdbImportText] = useState('');
  const [imdbPresetSource, setImdbPresetSource] = useState<string>('auto');
  const [isSyncingImdb, setIsSyncingImdb] = useState(false);

  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [selectedPassId, setSelectedPassId] = useState<string | null>(null);
  const [watchlistCountOption, setWatchlistCountOption] = useState<WatchlistCountOption>('auto');
  const [latestPrintPosterAsset, setLatestPrintPosterAsset] = useState<ExportedPosterAsset | null>(null);
  const [mockupAdjustments, setMockupAdjustments] = useState<Record<string, MockupAdjustment>>(() =>
    loadJson(STORAGE_KEYS.mockupAdjustments, {})
  );
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const autoSyncedTemplatesRef = useRef<Set<string>>(new Set());
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.customizations, JSON.stringify(customizations));
    } catch {
      // Ignore quota errors if many large images are stored
    }
  }, [customizations]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.header, JSON.stringify(headerSettings));
  }, [headerSettings]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.passes, JSON.stringify(passes));
  }, [passes]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(completedTasks));
  }, [completedTasks]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.themeOverrides, JSON.stringify(themeOverrides));
  }, [themeOverrides]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.mockupAdjustments, JSON.stringify(mockupAdjustments));
    } catch {
      // Ignore quota errors
    }
  }, [mockupAdjustments]);

  useEffect(() => {
    if (!activeEyedropperKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveEyedropperKey(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeEyedropperKey]);

  const activeTemplate =
    PRODUCT_TEMPLATES.find((t) => t.id === selectedTemplateId) || PRODUCT_TEMPLATES[0];
  const effectiveTheme = resolveEffectiveTheme(activeTemplate, themeOverrides);
  const supportsCountOptions =
    activeTemplate.group === 'A' || activeTemplate.id === 'top10-filmstrip';

  const baseMovies =
    customTemplateLists[activeTemplate.id] || DEFAULT_MOVIES_BY_TEMPLATE[activeTemplate.id];
  const activeMovies =
    supportsCountOptions && watchlistCountOption !== 'auto'
      ? buildTargetedMovieList(
          baseMovies,
          DEFAULT_MOVIES_BY_TEMPLATE['dark-100'],
          watchlistCountOption
        )
      : baseMovies;
  const effectiveSlotCount = activeMovies.length;

  const selectedMovie = selectedSlotId
    ? activeMovies.find((m) => m.id === selectedSlotId) || null
    : null;
  const selectedPass = selectedPassId
    ? passes.find((p) => p.id === selectedPassId) || null
    : null;

  const pageSpec = resolvePageSpec(ratioKey, orientationMode);

  const notifyExport = (msg: string) => {
    setExportFeedback(msg);
    setTimeout(() => setExportFeedback(null), 3500);
  };

  const getApiBase = () =>
    typeof window !== 'undefined' && window.location.protocol === 'file:'
      ? 'https://ais-pre-njtwl5d532bicuh3ksubbd-410756176573.asia-southeast1.run.app'
      : '';

  // Fetch IMDb metadata + 3:4 posters from Express backend and place into all slots
  const syncTemplateFromImdb = useCallback(
    async (moviesToSync: MovieItem[], forceOverwrite = false) => {
      if (moviesToSync.length === 0) return;
      setIsSyncingImdb(true);
      try {
        const apiBase = getApiBase();
        const res = await fetch(`${apiBase}/api/imdb/sync-list`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: moviesToSync.map((m) => ({
              id: m.id,
              title: m.title,
              year: m.year,
            })),
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          synced?: { slotId: string; imdb: ImdbSearchResult | null }[];
        };
        const synced = data.synced || [];
        let placedCount = 0;

        setCustomizations((prev) => {
          const next = { ...prev };
          synced.forEach(({ slotId, imdb }) => {
            if (!imdb) return;
            const existing = next[slotId];
            if (!forceOverwrite && existing?.posterSource === 'upload' && existing?.imageDataUrl) {
              return;
            }
            if (!forceOverwrite && existing?.imageDataUrl) {
              return;
            }
            const resolvedUrl =
              typeof window !== 'undefined' && window.location.protocol === 'file:'
                ? imdb.posterUrl
                : imdb.proxiedPosterUrl.startsWith('/')
                ? `${apiBase}${imdb.proxiedPosterUrl}`
                : imdb.proxiedPosterUrl;
            placedCount += 1;
            next[slotId] = {
              ...(existing || { rating: 0 }),
              title: imdb.title || existing?.title,
              year: imdb.year || existing?.year,
              imdbId: imdb.imdbId,
              imageDataUrl: resolvedUrl,
              posterSource: 'imdb',
            };
          });
          return next;
        });

        if (placedCount > 0) {
          notifyExport(`IMDb sync complete · Placed ${placedCount} official posters into 3:4 boxes`);
        }
      } catch {
        // Keep clean fallback state if offline
      } finally {
        setIsSyncingImdb(false);
      }
    },
    []
  );

  // Auto-fetch IMDb list & posters into boxes only for slots without a preset or custom poster
  useEffect(() => {
    if (
      (typeof window !== 'undefined' && window.location.protocol === 'file:') ||
      activeTemplate.id === 'review-log-a4' ||
      activeTemplate.id === 'movie-night-tickets-a4' ||
      slotMode !== 'custom-art'
    ) {
      return;
    }

    const syncKey = `${activeTemplate.id}:${activeMovies.length}`;
    if (autoSyncedTemplatesRef.current.has(syncKey)) return;

    const missingPosters = activeMovies.filter(
      (m) =>
        !customizations[m.id]?.imageDataUrl &&
        !getPresetPosterForMovie(customizations[m.id]?.title || m.title, customizations[m.id]?.year || m.year)
    );
    if (missingPosters.length === 0) {
      autoSyncedTemplatesRef.current.add(syncKey);
      return;
    }

    autoSyncedTemplatesRef.current.add(syncKey);
    syncTemplateFromImdb(missingPosters, false);
  }, [activeTemplate.id, activeMovies, slotMode, customizations, syncTemplateFromImdb]);

  const handleSelectTemplate = (id: TemplateId) => {
    const tpl = PRODUCT_TEMPLATES.find((t) => t.id === id) || PRODUCT_TEMPLATES[0];
    setSelectedTemplateId(id);
    setSelectedSlotId(null);
    setSelectedPassId(null);
    setActiveEyedropperKey(null);
    setWatchlistCountOption('auto');
    setImdbPresetSource('auto');

    setHeaderSettings((prev) => {
      const trimmed = prev.customTitle.trim();
      const shouldReplace =
        !trimmed || ALL_DEFAULT_TEMPLATE_TITLES.has(trimmed) || trimmed === 'All-Time Favorites';
      if (!shouldReplace) return prev;
      return {
        ...prev,
        customTitle: getDefaultTemplateTitle(tpl),
      };
    });

    // Switch orientation to template default (user can still toggle Portrait/Landscape/Square anytime)
    setOrientationMode(tpl.defaultOrientation);
    if (tpl.id === 'top4-ticket' || tpl.id === 'top4-receipt' || tpl.id === 'top4-pantone') {
      setRatioKey('3:4');
    } else {
      setRatioKey('A1');
    }
  };

  const handleChangeWatchlistCount = (nextCount: WatchlistCountOption) => {
    setWatchlistCountOption(nextCount);
    setSelectedSlotId(null);
    setHeaderSettings((prev) => {
      const trimmed = prev.customTitle.trim();
      const shouldReplace =
        !trimmed || ALL_DEFAULT_TEMPLATE_TITLES.has(trimmed) || trimmed === 'All-Time Favorites';
      if (!shouldReplace) return prev;
      return {
        ...prev,
        customTitle: getDefaultTemplateTitle(
          activeTemplate,
          nextCount === 'auto' ? undefined : nextCount
        ),
      };
    });
  };

  const handleSelectThemePreset = (preset: PosterThemePreset) => {
    setThemeOverrides({ ...preset.theme });
    setActivePresetId(preset.id);
    setActiveEyedropperKey(null);
    notifyExport(`Applied theme: ${preset.name}`);
  };

  const handleChangeColor = (key: EditableColorKey, hex: string) => {
    setThemeOverrides((prev) => ({
      ...prev,
      [key]: hex.toUpperCase(),
    }));
    setActivePresetId(null);
  };

  const handleToggleEyedropper = (key: EyedropperTarget) => {
    setActiveEyedropperKey((prev) => (prev === key ? null : key));
  };

  const handlePickEyedropperColor = (hex: string) => {
    if (!activeEyedropperKey) return;
    if (activeEyedropperKey === 'brandFooterColor') {
      setHeaderSettings((prev) => ({ ...prev, brandFooterColor: hex.toUpperCase() }));
    } else {
      handleChangeColor(activeEyedropperKey, hex);
    }
    setActiveEyedropperKey(null);
    notifyExport(`Picked color ${hex.toUpperCase()} from poster`);
  };

  const handleResetThemeColors = () => {
    setThemeOverrides({});
    setActivePresetId(null);
    setActiveEyedropperKey(null);
    notifyExport('Reset poster colors to template defaults');
  };

  const handleOrientationChange = (nextOrient: OrientationMode) => {
    setOrientationMode(nextOrient);
    if (nextOrient === 'square' && ratioKey !== 'A1') {
      setRatioKey('1:1');
    } else if (nextOrient !== 'square' && ratioKey === '1:1') {
      setRatioKey('3:4');
    }
  };

  const handleRatioChange = (nextRatio: PrintRatioKey) => {
    setRatioKey(nextRatio);
    if (nextRatio === '1:1') {
      setOrientationMode('square');
    } else if (orientationMode === 'square') {
      setOrientationMode(activeTemplate.defaultOrientation === 'square' ? 'portrait' : activeTemplate.defaultOrientation);
    }
  };

  const handleApplyImdbPreset = async (presetId: string) => {
    setImdbPresetSource(presetId);
    const targetCount =
      supportsCountOptions && watchlistCountOption !== 'auto'
        ? watchlistCountOption
        : activeTemplate.slotCount;
    const isFileProtocol =
      typeof window !== 'undefined' && window.location.protocol === 'file:';

    if (presetId === 'auto') {
      const baseList = buildTargetedMovieList(
        DEFAULT_MOVIES_BY_TEMPLATE[activeTemplate.id],
        DEFAULT_MOVIES_BY_TEMPLATE['dark-100'],
        targetCount
      );
      setCustomTemplateLists((prev) => {
        const next = { ...prev };
        delete next[activeTemplate.id];
        return next;
      });
      if (!isFileProtocol) {
        await syncTemplateFromImdb(baseList, true);
      } else {
        notifyExport(`Loaded ${activeTemplate.name} preset (${baseList.length} films)`);
      }
      return;
    }

    const sourceList = DEFAULT_MOVIES_BY_TEMPLATE[presetId as TemplateId];
    if (!sourceList) return;
    const sliced = buildTargetedMovieList(
      sourceList,
      DEFAULT_MOVIES_BY_TEMPLATE['dark-100'],
      targetCount,
      `${activeTemplate.id}-imdb`
    );
    setCustomTemplateLists((prev) => ({ ...prev, [activeTemplate.id]: sliced }));
    // Clear any stale IMDb artwork from prior presets on matching synthetic IDs
    setCustomizations((prev) => {
      const next = { ...prev };
      sliced.forEach((slot) => {
        if (next[slot.id]?.posterSource === 'imdb') {
          delete next[slot.id];
        }
      });
      return next;
    });
    if (!isFileProtocol) {
      await syncTemplateFromImdb(sliced, true);
    } else {
      notifyExport(`Loaded IMDb curated list (${sliced.length} films)`);
    }
  };

  const handleImportCustomImdbTokens = async (e: React.FormEvent) => {
    e.preventDefault();
    const tokens = imdbImportText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;

    setIsSyncingImdb(true);
    try {
      const isFileProtocol =
        typeof window !== 'undefined' && window.location.protocol === 'file:';
      const apiBase = getApiBase();
      const res = await fetch(`${apiBase}/api/imdb/sync-list`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customTokens: tokens }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { items?: ImdbSearchResult[] };
      const fetched = data.items || [];
      if (fetched.length === 0) {
        notifyExport('No matching IMDb films found.');
        return;
      }

      const targets = activeMovies.slice(0, fetched.length);
      setCustomizations((prev) => {
        const next = { ...prev };
        targets.forEach((slot, idx) => {
          const hit = fetched[idx];
          if (!hit) return;
          const resolvedUrl = isFileProtocol
            ? hit.posterUrl
            : hit.proxiedPosterUrl.startsWith('/')
            ? `${apiBase}${hit.proxiedPosterUrl}`
            : hit.proxiedPosterUrl;
          next[slot.id] = {
            ...(next[slot.id] || { rating: 0 }),
            title: hit.title,
            year: hit.year || slot.year,
            director: hit.stars ? hit.stars.split(',')[0].trim() : slot.director,
            imdbId: hit.imdbId,
            imageDataUrl: resolvedUrl,
            posterSource: 'imdb',
          };
        });
        return next;
      });
      setSlotMode('custom-art');
      setImdbImportText('');
      notifyExport(`Placed ${targets.length} IMDb films & posters into template`);
    } catch {
      notifyExport('IMDb service unavailable offline.');
    } finally {
      setIsSyncingImdb(false);
    }
  };

  const handleRateSlot = (movieId: string, rating: number) => {
    setCustomizations((prev) => ({
      ...prev,
      [movieId]: {
        ...(prev[movieId] || { rating: 0 }),
        rating,
      },
    }));
  };

  const handleUpdateSlot = (movieId: string, patch: Partial<UserSlotCustomization>) => {
    setCustomizations((prev) => ({
      ...prev,
      [movieId]: {
        ...(prev[movieId] || { rating: 0 }),
        ...patch,
      },
    }));
  };

  const handleRatePass = (passId: string, rating: number) => {
    setPasses((prev) => prev.map((p) => (p.id === passId ? { ...p, rating } : p)));
  };

  const handleUpdatePass = (passId: string, patch: Partial<MovieNightPass>) => {
    setPasses((prev) => prev.map((p) => (p.id === passId ? { ...p, ...patch } : p)));
  };

  const handleResetCurrentRatings = () => {
    if (activeTemplate.id === 'movie-night-tickets-a4') {
      setPasses((prev) => prev.map((p) => ({ ...p, rating: 0 })));
      notifyExport('Pass ratings cleared.');
      return;
    }
    const ids = new Set(activeMovies.map((m) => m.id));
    setCustomizations((prev) => {
      const next = { ...prev };
      ids.forEach((id) => {
        if (next[id]) {
          next[id] = { ...next[id], rating: 0 };
        }
      });
      return next;
    });
    notifyExport('Template star ratings cleared.');
  };

  const handleDownloadPdf = async (tpl: ProductTemplate = activeTemplate) => {
    const isCurrent = tpl.id === activeTemplate.id;
    const targetRatio: PrintRatioKey = isCurrent
      ? ratioKey
      : tpl.group === 'B' && tpl.id !== 'top10-filmstrip'
      ? '3:4'
      : 'A1';
    const targetOrient: OrientationMode = isCurrent ? orientationMode : tpl.defaultOrientation;
    const targetTheme = resolveEffectiveTheme(tpl, themeOverrides);

    notifyExport(`Preparing ${tpl.shortName} (${targetRatio} ${targetOrient} PDF)...`);
    const exportedAsset = await downloadTemplatePdf(
      tpl,
      targetRatio,
      targetOrient,
      slotMode,
      customizations,
      headerSettings,
      passes,
      isCurrent ? activeMovies : undefined,
      targetTheme
    );
    if (isCurrent) {
      setLatestPrintPosterAsset(exportedAsset);
      notifyExport(
        `Exported ${tpl.shortName} (${targetRatio} ${targetOrient} PDF) · All 10 mockups (2000×2500) updated`
      );
    } else {
      notifyExport(`Exported ${tpl.shortName} (${targetRatio} ${targetOrient} PDF)`);
    }
  };

  const handleDownloadPng = async () => {
    notifyExport(`Rendering print-ready 300 DPI PNG (${pageSpec.displayLabel})...`);
    const exportedAsset = await downloadTemplatePng(
      activeTemplate,
      ratioKey,
      orientationMode,
      slotMode,
      customizations,
      headerSettings,
      passes,
      activeMovies,
      effectiveTheme
    );
    setLatestPrintPosterAsset(exportedAsset);
    notifyExport(
      `Exported ${activeTemplate.shortName} (${pageSpec.displayLabel} · 300 DPI PNG) · All 10 mockups (2000×2500) ready`
    );
  };

  const handleDownloadJpgPreview = async () => {
    notifyExport(`Rendering 72 DPI JPEG preview (${pageSpec.displayLabel})...`);
    await downloadTemplateJpgPreview(
      activeTemplate,
      ratioKey,
      orientationMode,
      slotMode,
      customizations,
      headerSettings,
      passes,
      activeMovies,
      effectiveTheme
    );
    notifyExport(
      `Exported ${activeTemplate.shortName} (${pageSpec.displayLabel} · 72 DPI JPG preview only)`
    );
  };

  const handleDownloadAllZip = async () => {
    setIsExportingZip(true);
    try {
      await downloadAll12TemplatesZip(
        ratioKey,
        orientationMode,
        slotMode,
        customizations,
        headerSettings,
        passes,
        themeOverrides
      );
      notifyExport('Downloaded all 12 PDFs + Etsy SEO pack (ZIP)');
    } finally {
      setIsExportingZip(false);
    }
  };

  const ratedCount =
    activeTemplate.id === 'movie-night-tickets-a4'
      ? passes.filter((p) => p.rating > 0).length
      : activeMovies.filter((m) => (customizations[m.id]?.rating || 0) > 0).length;

  const syncedPosterCount = activeMovies.filter((m) =>
    Boolean(
      customizations[m.id]?.imageDataUrl ||
        getPresetPosterForMovie(customizations[m.id]?.title || m.title, customizations[m.id]?.year || m.year)
    )
  ).length;

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F4EF] text-[#141416]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#F6F4EF]/95 backdrop-blur-sm border-b border-[#E2DDD3]">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#141416] whitespace-nowrap shrink-0 cursor-pointer"
          >
            PodsyPro Top Movies Poster
          </button>

          {/* Zone 2: Clean Single-Line Text Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {(
              [
                { id: 'studio', label: 'Poster Studio' },
                {
                  id: 'mockups',
                  label: latestPrintPosterAsset ? 'Mockup Studio (10)' : 'Mockup Studio',
                },
                { id: 'catalog', label: '12-Product Catalog' },
                { id: 'seo', label: 'Etsy SEO & Launch' },
                { id: 'research', label: 'Market Research' },
              ] as const
            ).map((nav) => {
              const active = activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setActiveTab(nav.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'text-[#141416] border-[#B8860B]'
                      : 'text-[#57534E] border-transparent hover:text-[#141416]'
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleDownloadAllZip}
              disabled={isExportingZip}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#141416] text-white rounded-lg hover:bg-[#2C2C30] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <FileArchive size={14} />
              {isExportingZip ? 'Exporting...' : 'Export Print Pack'}
            </button>
          </div>
        </div>

        {/* Mobile Nav Strip */}
        <div className="flex md:hidden items-center gap-4 px-6 pb-2.5 overflow-x-auto text-xs font-medium">
          {(
            [
              { id: 'studio', label: 'Poster Studio' },
              {
                id: 'mockups',
                label: latestPrintPosterAsset ? 'Mockup Studio (10)' : 'Mockup Studio',
              },
              { id: 'catalog', label: '12-Product Catalog' },
              { id: 'seo', label: 'Etsy SEO & Launch' },
              { id: 'research', label: 'Market Research' },
            ] as const
          ).map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => setActiveTab(nav.id)}
              className={`pb-1 whitespace-nowrap shrink-0 border-b-2 ${
                activeTab === nav.id
                  ? 'text-[#141416] border-[#B8860B]'
                  : 'text-[#57534E] border-transparent'
              }`}
            >
              {nav.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1">
        {activeTab === 'studio' && (
          <div className="max-w-[1440px] mx-auto px-5 py-5 grid grid-cols-1 lg:grid-cols-[266px_minmax(0,1fr)_316px] gap-5 items-start">
            {/* LEFT PANEL: Clean 2-Tab Switcher (Templates vs Size & Format) */}
            <aside className="bg-white border border-[#E2DDD3] rounded-xl overflow-hidden lg:sticky lg:top-20">
              <div className="p-2 border-b border-[#EEEAE1] bg-[#FAF8F4]">
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#EAE5DB] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setLeftTab('templates')}
                    className={`py-1.5 px-2 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      leftTab === 'templates'
                        ? 'bg-white text-[#141416] shadow-xs'
                        : 'text-[#57534E] hover:text-[#141416]'
                    }`}
                  >
                    <Layers size={13} />
                    Templates
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftTab('format')}
                    className={`py-1.5 px-2 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      leftTab === 'format'
                        ? 'bg-white text-[#141416] shadow-xs'
                        : 'text-[#57534E] hover:text-[#141416]'
                    }`}
                  >
                    <Sliders size={13} />
                    Size &amp; Art
                  </button>
                </div>
              </div>

              {leftTab === 'templates' ? (
                <div className="p-3.5 space-y-3.5">
                  {(['A', 'B', 'C'] as const).map((grp) => {
                    const groupTitle =
                      grp === 'A'
                        ? '5-Star Watchlists'
                        : grp === 'B'
                        ? 'Custom Top 4 & 10'
                        : 'Printable Sheets';
                    return (
                      <div key={grp} className="space-y-1">
                        <div className="text-[11px] font-semibold text-[#8C6A1B] px-1">
                          {groupTitle}
                        </div>
                        <div className="space-y-0.5">
                          {PRODUCT_TEMPLATES.filter((t) => t.group === grp).map((tpl) => {
                            const active = tpl.id === activeTemplate.id;
                            return (
                              <button
                                key={tpl.id}
                                type="button"
                                onClick={() => handleSelectTemplate(tpl.id)}
                                className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                                  active
                                    ? 'bg-[#141416] text-white font-medium'
                                    : 'text-[#2E2D2A] hover:bg-[#FAF8F4]'
                                }`}
                              >
                                <span className="truncate">
                                  <span className="font-mono-tabular opacity-65 mr-1.5">
                                    #{String(tpl.number).padStart(2, '0')}
                                  </span>
                                  {tpl.shortName}
                                </span>
                                <span className="font-mono-tabular text-[10px] opacity-65 shrink-0">
                                  {tpl.slotCount}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}

                  <div className="pt-3 border-t border-[#EEEAE1] flex items-center justify-between gap-2 text-[11px] text-[#57534E]">
                    <span className="font-mono-tabular truncate">
                      {ratioKey} · {orientationMode}
                    </span>
                    <button
                      type="button"
                      onClick={() => setLeftTab('format')}
                      className="text-[#8C6A1B] font-semibold hover:underline cursor-pointer shrink-0"
                    >
                      Change Size
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 space-y-4 text-xs">
                  {supportsCountOptions && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#141416]">Movie List Count</span>
                        <span className="font-mono-tabular text-[11px] text-[#8C6A1B] font-semibold">
                          {effectiveSlotCount} Films
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1 p-1 bg-[#EAE5DB] rounded-lg">
                        {(
                          [
                            { id: 'auto', label: 'Auto' },
                            { id: 10, label: 'Top 10' },
                            { id: 20, label: 'Top 20' },
                            { id: 50, label: 'Top 50' },
                            { id: 100, label: 'Top 100' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={String(opt.id)}
                            type="button"
                            onClick={() => handleChangeWatchlistCount(opt.id)}
                            className={`py-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                              watchlistCountOption === opt.id
                                ? 'bg-white text-[#141416] shadow-xs'
                                : 'text-[#57534E] hover:text-[#141416]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <span className="font-semibold text-[#141416] block">Orientation</span>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-[#EAE5DB] rounded-lg">
                      {(
                        [
                          { id: 'portrait', label: 'Portrait' },
                          { id: 'landscape', label: 'Landscape' },
                          { id: 'square', label: 'Square' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleOrientationChange(opt.id)}
                          className={`py-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                            orientationMode === opt.id
                              ? 'bg-white text-[#141416] shadow-xs'
                              : 'text-[#57534E]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block space-y-1">
                    <span className="font-semibold text-[#141416]">
                      Print Size (A1 &amp; 40&quot; Formats)
                    </span>
                    <select
                      value={ratioKey}
                      onChange={(e) => handleRatioChange(e.target.value as PrintRatioKey)}
                      className="w-full px-2.5 py-2 border border-[#DDD7CC] rounded-md bg-[#FAF8F4] text-[#141416] font-mono-tabular text-xs"
                    >
                      {PRINT_RATIOS.map((r) => (
                        <option key={r.key} value={r.key}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="font-semibold text-[#141416]">Frame Preview</span>
                    <select
                      value={frameMode}
                      onChange={(e) => setFrameMode(e.target.value as FrameMockupMode)}
                      className="w-full px-2.5 py-2 border border-[#DDD7CC] rounded-md bg-[#FAF8F4] text-[#141416] text-xs"
                    >
                      <option value="flat">Flat Print Sheet</option>
                      <option value="matte-black">Matte Black Frame</option>
                      <option value="natural-oak">Natural Oak Frame</option>
                      <option value="gallery-white">Gallery White Frame</option>
                    </select>
                  </label>

                  <div className="space-y-1.5 pt-1 border-t border-[#EEEAE1]">
                    <span className="font-semibold text-[#141416] block">3:4 Slot Artwork</span>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-[#EAE5DB] rounded-lg">
                      <button
                        type="button"
                        onClick={() => setSlotMode('custom-art')}
                        className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          slotMode === 'custom-art'
                            ? 'bg-white text-[#141416] shadow-xs'
                            : 'text-[#57534E]'
                        }`}
                      >
                        IMDb Posters
                      </button>
                      <button
                        type="button"
                        onClick={() => setSlotMode('blank')}
                        className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          slotMode === 'blank'
                            ? 'bg-white text-[#141416] shadow-xs'
                            : 'text-[#57534E]'
                        }`}
                      >
                        Blank 3:4
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </aside>

            {/* CENTER INTERACTIVE CANVAS */}
            <section className="min-w-0 space-y-3.5">
              {/* Unified Action & Alignment Header */}
              <div className="bg-white border border-[#E2DDD3] rounded-xl overflow-hidden">
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h1 className="font-display text-base sm:text-lg font-semibold text-[#141416] truncate">
                      {activeTemplate.name}
                    </h1>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#636059]">
                      <span className="font-mono-tabular">{pageSpec.displayLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular font-medium text-[#141416]">
                        {effectiveSlotCount} Films
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">Rated {ratedCount}/{effectiveSlotCount}</span>
                      {activeTemplate.id !== 'review-log-a4' &&
                        activeTemplate.id !== 'movie-night-tickets-a4' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular text-[#8C6A1B]">
                              Posters {syncedPosterCount}/{activeMovies.length}
                            </span>
                          </>
                        )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeTemplate.id !== 'review-log-a4' &&
                      activeTemplate.id !== 'movie-night-tickets-a4' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSlotMode('custom-art');
                            syncTemplateFromImdb(activeMovies, true);
                          }}
                          disabled={isSyncingImdb}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-[#D4AF37] bg-[#FAF6EA] rounded-md text-[#141416] hover:bg-[#F3EBD2] cursor-pointer whitespace-nowrap disabled:opacity-60"
                          title="Refresh all posters live from IMDb"
                        >
                          <RefreshCw size={12} className={isSyncingImdb ? 'animate-spin' : ''} />
                          {isSyncingImdb ? 'Syncing...' : 'Sync IMDb'}
                        </button>
                      )}

                    <div className="inline-flex items-center border border-[#DDD7CC] rounded-md bg-[#FAF8F4]">
                      <button
                        type="button"
                        onClick={() => setZoomPercent((z) => Math.max(65, z - 15))}
                        className="p-1.5 text-[#57534E] hover:text-[#141416] cursor-pointer"
                        aria-label="Zoom out"
                      >
                        <ZoomOut size={13} />
                      </button>
                      <span className="px-1.5 font-mono-tabular text-[11px] text-[#141416]">
                        {zoomPercent}%
                      </span>
                      <button
                        type="button"
                        onClick={() => setZoomPercent((z) => Math.min(145, z + 15))}
                        className="p-1.5 text-[#57534E] hover:text-[#141416] cursor-pointer"
                        aria-label="Zoom in"
                      >
                        <ZoomIn size={13} />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleResetCurrentRatings}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#DDD7CC] rounded-md text-[#57534E] hover:text-[#141416] hover:bg-[#FAF8F4] cursor-pointer whitespace-nowrap"
                      title="Clear star ratings"
                    >
                      <RotateCcw size={12} />
                      Reset
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadJpgPreview}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#DDD7CC] rounded-md text-[#141416] hover:bg-[#FAF8F4] cursor-pointer whitespace-nowrap"
                      title="Download 72 DPI JPEG shop preview"
                    >
                      <FileImage size={12} />
                      JPG 72
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadPng}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#DDD7CC] rounded-md text-[#141416] hover:bg-[#FAF8F4] cursor-pointer whitespace-nowrap"
                      title="Download print-ready 300 DPI PNG"
                    >
                      <FileImage size={12} />
                      PNG 300
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(activeTemplate)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#141416] text-white rounded-md hover:bg-[#2B2B30] cursor-pointer whitespace-nowrap"
                      title="Download print-ready 300 DPI vector PDF"
                    >
                      <Download size={12} />
                      PDF 300
                    </button>
                  </div>
                </div>

                {/* Slim Alignment Tool Strip */}
                <div className="px-4 py-2 border-t border-[#EEEAE1] bg-[#FAF8F4] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#57534E]">Alignment Tool</span>
                    <div className="inline-flex items-center p-0.5 bg-[#EAE5DB] rounded-md">
                      {(
                        [
                          { id: 'left', icon: AlignLeft, label: 'Left Align Title' },
                          { id: 'center', icon: AlignCenter, label: 'Center Align Title' },
                          { id: 'right', icon: AlignRight, label: 'Right Align Title' },
                        ] as const
                      ).map(({ id, icon: Icon, label }) => (
                        <button
                          key={id}
                          type="button"
                          aria-label={label}
                          title={label}
                          onClick={() =>
                            setHeaderSettings((prev) => ({ ...prev, titleAlign: id }))
                          }
                          className={`p-1 rounded cursor-pointer transition-colors ${
                            headerSettings.titleAlign === id
                              ? 'bg-white text-[#141416] shadow-xs'
                              : 'text-[#57534E] hover:text-[#141416]'
                          }`}
                        >
                          <Icon size={12} />
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex items-center p-0.5 bg-[#EAE5DB] rounded-md">
                      <button
                        type="button"
                        onClick={() =>
                          setHeaderSettings((prev) => ({
                            ...prev,
                            titlePlacement: 'top',
                            titleOffsetY: 0,
                          }))
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                          headerSettings.titlePlacement === 'top'
                            ? 'bg-white text-[#141416] shadow-xs'
                            : 'text-[#57534E] hover:text-[#141416]'
                        }`}
                      >
                        <ArrowUpToLine size={11} />
                        Top
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setHeaderSettings((prev) => ({
                            ...prev,
                            titlePlacement: 'bottom',
                            titleOffsetY: 0,
                          }))
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                          headerSettings.titlePlacement === 'bottom'
                            ? 'bg-white text-[#141416] shadow-xs'
                            : 'text-[#57534E] hover:text-[#141416]'
                        }`}
                      >
                        <ArrowDownToLine size={11} />
                        Bottom
                      </button>
                    </div>

                    <div className="inline-flex items-center border border-[#DDD7CC] rounded-md bg-white">
                      <button
                        type="button"
                        aria-label="Nudge title left"
                        title="Nudge title left"
                        onClick={() =>
                          setHeaderSettings((prev) => ({
                            ...prev,
                            titleOffsetX: Math.max(-40, prev.titleOffsetX - 2),
                          }))
                        }
                        className="p-1 text-[#57534E] hover:text-[#141416] cursor-pointer"
                      >
                        <ArrowLeft size={11} />
                      </button>
                      <button
                        type="button"
                        aria-label="Nudge title up"
                        title="Nudge title up"
                        onClick={() =>
                          setHeaderSettings((prev) => ({
                            ...prev,
                            titleOffsetY: Math.max(-25, prev.titleOffsetY - 1),
                          }))
                        }
                        className="p-1 text-[#57534E] hover:text-[#141416] cursor-pointer"
                      >
                        <ArrowUp size={11} />
                      </button>
                      <button
                        type="button"
                        aria-label="Nudge title down"
                        title="Nudge title down"
                        onClick={() =>
                          setHeaderSettings((prev) => ({
                            ...prev,
                            titleOffsetY: Math.min(25, prev.titleOffsetY + 1),
                          }))
                        }
                        className="p-1 text-[#57534E] hover:text-[#141416] cursor-pointer"
                      >
                        <ArrowDown size={11} />
                      </button>
                      <button
                        type="button"
                        aria-label="Nudge title right"
                        title="Nudge title right"
                        onClick={() =>
                          setHeaderSettings((prev) => ({
                            ...prev,
                            titleOffsetX: Math.min(40, prev.titleOffsetX + 2),
                          }))
                        }
                        className="p-1 text-[#57534E] hover:text-[#141416] cursor-pointer"
                      >
                        <ArrowRight size={11} />
                      </button>
                    </div>

                    <span className="font-mono-tabular text-[11px] text-[#636059]">
                      X:{headerSettings.titleOffsetX}% Y:{headerSettings.titleOffsetY}mm
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setHeaderSettings((prev) => ({
                          ...prev,
                          titleAlign: 'center',
                          titleOffsetX: 0,
                          titleOffsetY: 0,
                        }))
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#DDD7CC] bg-white text-[#141416] hover:bg-[#EFE9DB] text-[11px] font-medium cursor-pointer"
                    >
                      <Crosshair size={11} />
                      Snap Center
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAlignmentGuides((g) => !g)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-medium cursor-pointer transition-colors ${
                        showAlignmentGuides
                          ? 'bg-[#141416] text-white border-[#141416]'
                          : 'bg-white text-[#57534E] border-[#DDD7CC] hover:text-[#141416]'
                      }`}
                    >
                      <Ruler size={11} />
                      Guides
                    </button>
                  </div>
                </div>
              </div>

              {exportFeedback && (
                <div className="px-4 py-2 bg-[#141416] text-white text-xs font-medium rounded-lg flex flex-wrap items-center justify-between gap-2">
                  <span>{exportFeedback}</span>
                  <div className="flex items-center gap-3">
                    {latestPrintPosterAsset && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('mockups')}
                        className="px-2.5 py-1 rounded bg-[#D4AF37] text-[#141416] font-semibold hover:bg-[#E5C158] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Open Mockup Studio (10)
                      </button>
                    )}
                    <span className="font-mono-tabular text-[#D4AF37]">300 DPI Ready</span>
                  </div>
                </div>
              )}

              {/* Canvas Viewport */}
              <div className="bg-[#EAE5DB] border border-[#DDD7CC] rounded-xl min-h-[680px]">
                <PosterCanvas
                  template={activeTemplate}
                  effectiveTheme={effectiveTheme}
                  movies={activeMovies}
                  ratioKey={ratioKey}
                  orientationMode={orientationMode}
                  frameMode={frameMode}
                  slotMode={slotMode}
                  zoomPercent={zoomPercent}
                  selectedSlotId={selectedSlotId}
                  customizations={customizations}
                  headerSettings={headerSettings}
                  passes={passes}
                  isSyncingImdb={isSyncingImdb}
                  showAlignmentGuides={showAlignmentGuides}
                  activeEyedropperKey={activeEyedropperKey}
                  onPickEyedropperColor={handlePickEyedropperColor}
                  onCancelEyedropper={() => setActiveEyedropperKey(null)}
                  onChangeHeader={(patch) =>
                    setHeaderSettings((prev) => ({ ...prev, ...patch }))
                  }
                  onFocusTitleEditor={() => {
                    setInspectorTab('title');
                    setTimeout(() => {
                      titleInputRef.current?.focus();
                      titleInputRef.current?.select();
                    }, 30);
                  }}
                  onFocusBrandEditor={() => setInspectorTab('brand')}
                  onSelectSlot={(m: MovieItem) => {
                    setSelectedPassId(null);
                    setSelectedSlotId(m.id);
                    setInspectorTab('movies');
                  }}
                  onRateSlot={handleRateSlot}
                  onRatePass={handleRatePass}
                  onSelectPass={(p: MovieNightPass) => {
                    setSelectedSlotId(null);
                    setSelectedPassId(p.id);
                    setInspectorTab('movies');
                  }}
                />
              </div>
            </section>

            {/* RIGHT PANEL: Focused 4-Tab Studio Inspector (No Endless Scrolling) */}
            <aside className="bg-white border border-[#E2DDD3] rounded-xl overflow-hidden lg:sticky lg:top-20">
              <div className="p-2 border-b border-[#EEEAE1] bg-[#FAF8F4]">
                <div className="grid grid-cols-4 gap-1 p-1 bg-[#EAE5DB] rounded-lg">
                  {(
                    [
                      { id: 'movies', label: 'Movies', icon: Film },
                      { id: 'theme', label: 'Theme', icon: Palette },
                      { id: 'title', label: 'Title', icon: Type },
                      { id: 'brand', label: 'Brand', icon: Tag },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setInspectorTab(id)}
                      className={`py-1.5 px-1 rounded-md text-[11px] font-medium flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap ${
                        inspectorTab === id
                          ? 'bg-white text-[#141416] shadow-xs'
                          : 'text-[#57534E] hover:text-[#141416]'
                      }`}
                    >
                      <Icon size={13} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 space-y-4">
                {inspectorTab === 'movies' && (
                  <div className="space-y-4 text-xs">
                    <SlotEditorDrawer
                      embedded
                      template={activeTemplate}
                      selectedMovie={selectedMovie}
                      selectedPass={selectedPass}
                      customization={selectedSlotId ? customizations[selectedSlotId] : undefined}
                      onUpdateSlot={handleUpdateSlot}
                      onUpdatePass={handleUpdatePass}
                      onClose={() => {
                        setSelectedSlotId(null);
                        setSelectedPassId(null);
                      }}
                    />

                    {activeTemplate.id !== 'review-log-a4' &&
                      activeTemplate.id !== 'movie-night-tickets-a4' && (
                        <div className="pt-3.5 border-t border-[#EEEAE1] space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-xs font-semibold text-[#141416]">
                              IMDb List &amp; Poster Sync
                            </h3>
                            <span className="font-mono-tabular text-[11px] text-[#636059]">
                              {syncedPosterCount}/{activeMovies.length}
                            </span>
                          </div>

                          <label className="block">
                            <span className="text-[11px] text-[#636059] font-medium">
                              Load IMDb Curated List
                            </span>
                            <select
                              value={imdbPresetSource}
                              onChange={(e) => handleApplyImdbPreset(e.target.value)}
                              className="mt-1 w-full px-2.5 py-1.5 border border-[#DDD7CC] rounded-md bg-[#FAF8F4] text-[#141416] text-xs"
                            >
                              <option value="auto">Template Default IMDb List</option>
                              <option value="dark-100">IMDb Top 100 Classics</option>
                              <option value="couples-50">IMDb Date-Night &amp; Romance 50</option>
                              <option value="horror-50">IMDb Top 50 Horror</option>
                              <option value="scifi-50">IMDb Top 50 Sci-Fi</option>
                              <option value="nostalgia-50">IMDb 90s &amp; 2000s 50</option>
                              <option value="top10-filmstrip">IMDb Top 10 Showcase</option>
                            </select>
                          </label>

                          <form
                            onSubmit={handleImportCustomImdbTokens}
                            className="space-y-1.5 pt-2 border-t border-[#EEEAE1]"
                          >
                            <span className="text-[11px] text-[#636059] font-medium block">
                              Paste IMDb IDs, URLs, or Movie Titles
                            </span>
                            <textarea
                              rows={3}
                              value={imdbImportText}
                              onChange={(e) => setImdbImportText(e.target.value)}
                              placeholder={'tt0111161, tt0068646\nInception, Parasite'}
                              className="w-full px-2.5 py-1.5 border border-[#DDD7CC] rounded-md bg-[#FAF8F4] text-[#141416] text-xs font-mono-tabular"
                            />
                            <button
                              type="submit"
                              disabled={isSyncingImdb || !imdbImportText.trim()}
                              className="w-full py-1.5 px-3 bg-[#141416] text-white font-medium rounded-md hover:bg-[#2C2C30] transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isSyncingImdb ? 'Pulling from IMDb...' : 'Pull from IMDb & Place Posters'}
                            </button>
                          </form>
                        </div>
                      )}
                  </div>
                )}

                {inspectorTab === 'theme' && (
                  <ThemeAndTypographyPanel
                    section="theme"
                    headerSettings={headerSettings}
                    defaultTemplateTitle={getDefaultTemplateTitle(activeTemplate, effectiveSlotCount)}
                    effectiveTheme={effectiveTheme}
                    activePresetId={activePresetId}
                    activeEyedropperKey={activeEyedropperKey}
                    titleInputRef={titleInputRef}
                    onChangeHeader={(patch) =>
                      setHeaderSettings((prev) => ({ ...prev, ...patch }))
                    }
                    onSelectThemePreset={handleSelectThemePreset}
                    onChangeColor={handleChangeColor}
                    onToggleEyedropper={handleToggleEyedropper}
                    onResetThemeColors={handleResetThemeColors}
                  />
                )}

                {inspectorTab === 'title' && (
                  <ThemeAndTypographyPanel
                    section="title"
                    headerSettings={headerSettings}
                    defaultTemplateTitle={getDefaultTemplateTitle(activeTemplate, effectiveSlotCount)}
                    effectiveTheme={effectiveTheme}
                    activePresetId={activePresetId}
                    activeEyedropperKey={activeEyedropperKey}
                    titleInputRef={titleInputRef}
                    onChangeHeader={(patch) =>
                      setHeaderSettings((prev) => ({ ...prev, ...patch }))
                    }
                    onSelectThemePreset={handleSelectThemePreset}
                    onChangeColor={handleChangeColor}
                    onToggleEyedropper={handleToggleEyedropper}
                    onResetThemeColors={handleResetThemeColors}
                  />
                )}

                {inspectorTab === 'brand' && (
                  <div className="space-y-4">
                    <ThemeAndTypographyPanel
                      section="brand"
                      headerSettings={headerSettings}
                      defaultTemplateTitle={getDefaultTemplateTitle(
                        activeTemplate,
                        effectiveSlotCount
                      )}
                      effectiveTheme={effectiveTheme}
                      activePresetId={activePresetId}
                      activeEyedropperKey={activeEyedropperKey}
                      titleInputRef={titleInputRef}
                      onChangeHeader={(patch) =>
                        setHeaderSettings((prev) => ({ ...prev, ...patch }))
                      }
                      onSelectThemePreset={handleSelectThemePreset}
                      onChangeColor={handleChangeColor}
                      onToggleEyedropper={handleToggleEyedropper}
                      onResetThemeColors={handleResetThemeColors}
                    />

                    {activeTemplate.id === 'couples-50' && (
                      <div className="pt-3 border-t border-[#EEEAE1] text-xs">
                        <label className="block">
                          <span className="text-[11px] text-[#636059] font-medium">
                            Couple Footer Names
                          </span>
                          <input
                            type="text"
                            value={headerSettings.coupleNames}
                            onChange={(e) =>
                              setHeaderSettings((prev) => ({
                                ...prev,
                                coupleNames: e.target.value,
                              }))
                            }
                            className="mt-1 w-full px-2.5 py-1.5 border border-[#DDD7CC] rounded-md bg-[#FAF8F4] text-[#141416]"
                          />
                        </label>
                      </div>
                    )}

                    {activeTemplate.group === 'B' && (
                      <div className="pt-3 border-t border-[#EEEAE1] text-xs">
                        <label className="block">
                          <span className="text-[11px] text-[#636059] font-medium">
                            Footer Quote
                          </span>
                          <input
                            type="text"
                            value={headerSettings.footerQuote}
                            onChange={(e) =>
                              setHeaderSettings((prev) => ({
                                ...prev,
                                footerQuote: e.target.value,
                              }))
                            }
                            className="mt-1 w-full px-2.5 py-1.5 border border-[#DDD7CC] rounded-md bg-[#FAF8F4] text-[#141416]"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </aside>
          </div>
        )}

        {activeTab === 'mockups' && (
          <MockupStudioView
            posterAsset={latestPrintPosterAsset}
            adjustmentsById={mockupAdjustments}
            onUpdateAdjustment={(sceneId, patch) =>
              setMockupAdjustments((prev) => ({
                ...prev,
                [sceneId]: {
                  ...(prev[sceneId] || DEFAULT_MOCKUP_ADJUSTMENT),
                  ...patch,
                },
              }))
            }
            onApplyToAllScenes={(adj) =>
              setMockupAdjustments(() => {
                const next: Record<string, MockupAdjustment> = {};
                for (const scene of MOCKUP_SCENES) {
                  next[scene.id] = { ...adj };
                }
                return next;
              })
            }
            onResetSceneAdjustment={(sceneId) =>
              setMockupAdjustments((prev) => {
                const next = { ...prev };
                delete next[sceneId];
                return next;
              })
            }
            onGoToStudio={() => setActiveTab('studio')}
          />
        )}

        {activeTab === 'catalog' && (
          <CatalogAndMockupsView
            onOpenInStudio={(id) => {
              handleSelectTemplate(id);
              setActiveTab('studio');
            }}
            onDownloadPdf={handleDownloadPdf}
            onDownloadAllZip={handleDownloadAllZip}
            isExportingZip={isExportingZip}
          />
        )}

        {activeTab === 'seo' && (
          <EtsySeoLaunchView
            selectedTemplateId={selectedTemplateId}
            onSelectTemplateId={handleSelectTemplate}
            completedTasks={completedTasks}
            onToggleTask={(taskId) =>
              setCompletedTasks((prev) => ({ ...prev, [taskId]: !prev[taskId] }))
            }
          />
        )}

        {activeTab === 'research' && <MarketResearchView />}
      </main>

      {/* Clean Editorial Footer */}
      <footer className="border-t border-[#E2DDD3] bg-[#F6F4EF] mt-12">
        <div className="max-w-[1440px] mx-auto px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-[#636059]">
          <span>PodsyPro Top Movies Poster · IMDb-Synced 5-Star Interactive Poster Studio</span>
          <span className="font-mono-tabular">
            Strict 3:4 Poster Slots · A1 & 40&quot; Formats · musicposter.shop
          </span>
        </div>
      </footer>
    </div>
  );
}
