import React, { useState } from 'react';
import { Pipette, RotateCcw } from 'lucide-react';
import { PALETTE_SWATCHES, POSTER_THEME_PRESETS } from '../data/themes';
import {
  CustomHeaderSettings,
  EditableColorKey,
  EditablePosterTheme,
  PosterThemePreset,
} from '../types/studio';
import { FontPreviewSelect } from './FontPreviewSelect';

interface ThemeAndTypographyPanelProps {
  headerSettings: CustomHeaderSettings;
  defaultTemplateTitle: string;
  effectiveTheme: EditablePosterTheme;
  activePresetId: string | null;
  activeEyedropperKey: EditableColorKey | null;
  titleInputRef?: React.RefObject<HTMLInputElement | null>;
  onChangeHeader: (patch: Partial<CustomHeaderSettings>) => void;
  onSelectThemePreset: (preset: PosterThemePreset) => void;
  onChangeColor: (key: EditableColorKey, hex: string) => void;
  onToggleEyedropper: (key: EditableColorKey) => void;
  onResetThemeColors: () => void;
}

const COLOR_FIELDS: { key: EditableColorKey; label: string }[] = [
  { key: 'titleColor', label: 'Title Font Color' },
  { key: 'textPrimary', label: 'Movie Font Color' },
  { key: 'textMuted', label: 'Year & Subtext Color' },
  { key: 'starStroke', label: 'Star Border Color' },
  { key: 'starFill', label: 'Star Fill Color' },
  { key: 'border', label: 'Frame Border Color' },
  { key: 'surface', label: 'Card / Strip Surface' },
  { key: 'slotBg', label: 'Poster Box Fill' },
  { key: 'slotBorder', label: 'Poster Box Border' },
  { key: 'accent', label: 'Counter & Accent' },
];

function normalizeHexInput(raw: string): string | null {
  const cleaned = raw.trim().startsWith('#') ? raw.trim() : `#${raw.trim()}`;
  if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  return null;
}

export const ThemeAndTypographyPanel: React.FC<ThemeAndTypographyPanelProps> = ({
  headerSettings,
  defaultTemplateTitle,
  effectiveTheme,
  activePresetId,
  activeEyedropperKey,
  titleInputRef,
  onChangeHeader,
  onSelectThemePreset,
  onChangeColor,
  onToggleEyedropper,
  onResetThemeColors,
}) => {
  const [showAllColors, setShowAllColors] = useState(true);

  return (
    <div className="space-y-4">
      {/* 1. Header Title & Font Studio (50 Previewed Fonts) */}
      <div className="p-4 border border-[#E2DDD3] bg-white rounded-lg space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#141416]">Header Title & Fonts</h3>
          <button
            type="button"
            onClick={() =>
              onChangeHeader({
                customTitle: defaultTemplateTitle,
                titleFontSizePt: 26,
              })
            }
            className="text-[11px] text-[#636059] hover:text-[#141416] inline-flex items-center gap-1 cursor-pointer"
            title="Reset title text & size"
          >
            <RotateCcw size={11} />
            Reset
          </button>
        </div>

        <label className="block">
          <span className="text-[11px] font-medium text-[#57534E]">
            Poster Title Text (Editable)
          </span>
          <input
            ref={titleInputRef}
            type="text"
            value={headerSettings.customTitle}
            onChange={(e) => onChangeHeader({ customTitle: e.target.value })}
            placeholder="Write your custom title..."
            className="mt-1 w-full px-2.5 py-1.5 border border-[#DDD7CC] rounded bg-[#FAF8F4] text-[#141416] text-xs font-medium"
          />
        </label>

        <div>
          <div className="flex items-center justify-between text-[11px] font-medium text-[#57534E]">
            <span>Title Font Size</span>
            <span className="font-mono-tabular text-[#141416] font-semibold">
              {headerSettings.titleFontSizePt} pt
            </span>
          </div>
          <input
            type="range"
            min={14}
            max={44}
            step={1}
            value={headerSettings.titleFontSizePt}
            onChange={(e) => onChangeHeader({ titleFontSizePt: Number(e.target.value) })}
            className="mt-1 w-full accent-[#141416] cursor-pointer"
          />
        </div>

        <FontPreviewSelect
          label="Title Font (50 Fonts)"
          value={headerSettings.titleFont}
          onChange={(fontName) => onChangeHeader({ titleFont: fontName })}
          sampleText={headerSettings.customTitle || 'TOP 100 MOVIES WATCHLIST'}
        />

        <FontPreviewSelect
          label="Poster & Movie Labels Font (50 Fonts)"
          value={headerSettings.bodyFont}
          onChange={(fontName) => onChangeHeader({ bodyFont: fontName })}
          sampleText="The Shawshank Redemption (1994)"
        />

        <label className="pt-2 border-t border-[#EEEAE1] flex items-center justify-between gap-2 cursor-pointer select-none">
          <span className="text-[11px] font-medium text-[#141416]">
            Show Bottom Watched Counter
          </span>
          <input
            type="checkbox"
            checked={headerSettings.showWatchedFooter === true}
            onChange={(e) => onChangeHeader({ showWatchedFooter: e.target.checked })}
            className="w-4 h-4 accent-[#141416] cursor-pointer rounded"
          />
        </label>
      </div>

      {/* 2. 10 Ready-Made Themes */}
      <div className="p-4 border border-[#E2DDD3] bg-white rounded-lg space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#141416]">10 Ready Themes</h3>
          <button
            type="button"
            onClick={onResetThemeColors}
            className="text-[11px] text-[#636059] hover:text-[#141416] inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw size={11} />
            Default
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {POSTER_THEME_PRESETS.map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectThemePreset(preset)}
                className={`px-2 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#141416] bg-[#FAF6EA] ring-1 ring-[#141416]'
                    : 'border-[#E6E0D4] bg-[#FAF8F4] hover:border-[#C99A2E]'
                }`}
              >
                <div className="flex items-center gap-1 mb-1">
                  {[
                    preset.theme.bg,
                    preset.theme.border,
                    preset.theme.textPrimary,
                    preset.theme.starFill,
                  ].map((hex, i) => (
                    <span
                      key={i}
                      className="w-3 h-3 rounded-[2px] border border-black/15 shrink-0"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <div className="text-[11px] font-medium text-[#141416] truncate">
                  {preset.name}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Background Color Palette + Eyedropper + All Custom Colors */}
      <div className="p-4 border border-[#E2DDD3] bg-white rounded-lg space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#141416]">Colors & Eyedropper</h3>
          <button
            type="button"
            onClick={() => setShowAllColors((s) => !s)}
            className="text-[11px] text-[#8C6A1B] font-medium hover:underline cursor-pointer"
          >
            {showAllColors ? 'Hide details' : 'Show all 11 colors'}
          </button>
        </div>

        {/* Dedicated Background Color Palette + Eyedropper */}
        <div className="space-y-2 pb-2.5 border-b border-[#EEEAE1]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#141416]">
              Background Palette
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                aria-label="Background color picker"
                value={effectiveTheme.bg}
                onChange={(e) => onChangeColor('bg', e.target.value.toUpperCase())}
                className="w-6 h-6 p-0 border border-[#D4CEC2] rounded cursor-pointer bg-transparent"
              />
              <input
                type="text"
                aria-label="Background hex color"
                value={effectiveTheme.bg.toUpperCase()}
                onChange={(e) => {
                  const hex = normalizeHexInput(e.target.value);
                  if (hex) onChangeColor('bg', hex);
                }}
                className="w-[68px] px-1.5 py-1 border border-[#DDD7CC] rounded bg-[#FAF8F4] font-mono-tabular text-[11px] text-[#141416]"
              />
              <button
                type="button"
                onClick={() => onToggleEyedropper('bg')}
                title="Eyedropper: Pick background color from poster artwork"
                aria-label="Background eyedropper"
                className={`p-1.5 rounded border cursor-pointer transition-colors ${
                  activeEyedropperKey === 'bg'
                    ? 'bg-[#141416] text-white border-[#141416]'
                    : 'bg-[#FAF8F4] text-[#141416] border-[#DDD7CC] hover:bg-[#EFE9DB]'
                }`}
              >
                <Pipette size={13} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-9 gap-1">
            {PALETTE_SWATCHES.map((hex) => {
              const selected = effectiveTheme.bg.toUpperCase() === hex.toUpperCase();
              return (
                <button
                  key={hex}
                  type="button"
                  onClick={() => onChangeColor('bg', hex)}
                  title={hex}
                  aria-label={`Set background ${hex}`}
                  className={`h-5 rounded-[3px] border cursor-pointer transition-transform hover:scale-110 ${
                    selected ? 'ring-2 ring-[#B8860B] border-white' : 'border-black/15'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              );
            })}
          </div>
        </div>

        {/* All Remaining Editable Poster Colors */}
        {showAllColors && (
          <div className="space-y-2">
            {COLOR_FIELDS.map(({ key, label }) => {
              const val = effectiveTheme[key].toUpperCase();
              const isDropperActive = activeEyedropperKey === key;
              return (
                <div key={key} className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#57534E] truncate">{label}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      type="color"
                      aria-label={label}
                      value={val}
                      onChange={(e) => onChangeColor(key, e.target.value.toUpperCase())}
                      className="w-6 h-5 p-0 border border-[#D4CEC2] rounded cursor-pointer bg-transparent"
                    />
                    <input
                      type="text"
                      aria-label={`${label} hex`}
                      value={val}
                      onChange={(e) => {
                        const hex = normalizeHexInput(e.target.value);
                        if (hex) onChangeColor(key, hex);
                      }}
                      className="w-[64px] px-1.5 py-0.5 border border-[#DDD7CC] rounded bg-[#FAF8F4] font-mono-tabular text-[10px] text-[#141416]"
                    />
                    <button
                      type="button"
                      onClick={() => onToggleEyedropper(key)}
                      title={`Eyedropper for ${label}`}
                      aria-label={`${label} eyedropper`}
                      className={`p-1 rounded border cursor-pointer transition-colors ${
                        isDropperActive
                          ? 'bg-[#141416] text-white border-[#141416]'
                          : 'bg-[#FAF8F4] text-[#57534E] border-[#DDD7CC] hover:text-[#141416]'
                      }`}
                    >
                      <Pipette size={11} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
