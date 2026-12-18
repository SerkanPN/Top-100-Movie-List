import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, FileArchive } from 'lucide-react';
import { STUDIO_MOCKUP_IMAGES, VISUAL_MOCKUP_PROMPTS } from '../data/research';
import { PRINT_RATIOS, PRODUCT_TEMPLATES } from '../data/templates';
import { ProductGroup, ProductTemplate, TemplateId } from '../types/studio';

interface CatalogAndMockupsViewProps {
  onOpenInStudio: (id: TemplateId) => void;
  onDownloadPdf: (template: ProductTemplate) => void;
  onDownloadAllZip: () => void;
  isExportingZip: boolean;
}

export const CatalogAndMockupsView: React.FC<CatalogAndMockupsViewProps> = ({
  onOpenInStudio,
  onDownloadPdf,
  onDownloadAllZip,
  isExportingZip,
}) => {
  const [groupFilter, setGroupFilter] = useState<'ALL' | ProductGroup>('ALL');
  const [promptFilter, setPromptFilter] = useState<'ALL' | 'Hero' | 'Product & Lifestyle' | 'Infographic'>('ALL');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const filteredProducts =
    groupFilter === 'ALL'
      ? PRODUCT_TEMPLATES
      : PRODUCT_TEMPLATES.filter((t) => t.group === groupFilter);

  const filteredPrompts =
    promptFilter === 'ALL'
      ? VISUAL_MOCKUP_PROMPTS
      : VISUAL_MOCKUP_PROMPTS.filter((p) => p.category === promptFilter);

  const handleCopyPrompt = (id: number, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8 space-y-12">
      {/* Header & Batch ZIP CTA */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-[#E2DDD3]">
        <div className="max-w-2xl">
          <p className="text-xs font-mono-tabular uppercase tracking-wider text-[#8C6A1B]">
            12-Product Launch Catalog · 100% Digital Print Strategy
          </p>
          <h1 className="font-display text-3xl md:text-4xl font-semibold text-[#141416] mt-1.5 text-balance">
            Three Product Groups Built for Zero-Inventory Margins
          </h1>
          <p className="text-sm text-[#57534E] mt-2 leading-relaxed">
            Every template enforces strict 3:4 portrait film poster slots with five hollow rating stars underneath—eliminating scratch-off foil dust while supporting blank designer exports or custom artwork placement.
          </p>
        </div>

        <button
          type="button"
          onClick={onDownloadAllZip}
          disabled={isExportingZip}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#141416] text-white rounded-lg hover:bg-[#2B2B30] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <FileArchive size={16} />
          {isExportingZip ? 'Generating 12 PDFs...' : 'Download All 12 PDFs + SEO (ZIP)'}
        </button>
      </section>

      {/* Group Filter Tabs + 12-Product Grid */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex items-center gap-1 p-1 bg-[#EAE5DB] rounded-lg">
            {(
              [
                { id: 'ALL', label: 'All 12 Products' },
                { id: 'A', label: 'Group A · Watchlists ($11.99)' },
                { id: 'B', label: 'Group B · Custom Top 4/10 ($13.99–$15.99)' },
                { id: 'C', label: 'Group C · Companions ($4.99–$16.99)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGroupFilter(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  groupFilter === tab.id
                    ? 'bg-white text-[#141416] shadow-xs'
                    : 'text-[#57534E] hover:text-[#141416]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="text-xs font-mono-tabular text-[#636059]">
            Showing {filteredProducts.length} of 12 templates
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProducts.map((tpl) => (
            <article
              key={tpl.id}
              className="flex flex-col justify-between bg-white border border-[#E2DDD3] rounded-xl overflow-hidden transition-transform duration-150 hover:-translate-y-0.5"
            >
              {/* Visual Template Swatch Preview */}
              <div
                className="p-5 flex items-center justify-center border-b border-[#EEEAE1]"
                style={{ backgroundColor: '#F3EFE6' }}
              >
                <div
                  className="w-full max-w-[210px] p-3 flex flex-col justify-between shadow-sm"
                  style={{
                    aspectRatio: tpl.defaultOrientation === 'landscape' ? '4 / 3' : '3 / 4',
                    backgroundColor: tpl.theme.bg,
                    border: `1.5px solid ${tpl.theme.border}`,
                    color: tpl.theme.textPrimary,
                  }}
                >
                  <div className="text-center">
                    <div
                      className="font-mono-tabular text-[7px] tracking-widest uppercase truncate"
                      style={{ color: tpl.theme.accent }}
                    >
                      Group {tpl.group} · #{String(tpl.number).padStart(2, '0')}
                    </div>
                    <div className="font-display text-[11px] font-bold leading-tight mt-0.5 line-clamp-2">
                      {tpl.shortName}
                    </div>
                  </div>

                  {/* Mini 3:4 Grid Representation */}
                  <div
                    className="grid gap-1 my-auto py-2"
                    style={{
                      gridTemplateColumns:
                        tpl.group === 'A'
                          ? 'repeat(5, minmax(0, 1fr))'
                          : tpl.id === 'top10-filmstrip'
                          ? 'repeat(5, minmax(0, 1fr))'
                          : tpl.id === 'top4-pantone'
                          ? 'repeat(2, minmax(0, 1fr))'
                          : 'repeat(4, minmax(0, 1fr))',
                    }}
                  >
                    {Array.from({
                      length: tpl.group === 'A' ? 10 : tpl.id === 'top10-filmstrip' ? 10 : 4,
                    }).map((_, i) => (
                      <div key={i} className="flex flex-col items-center gap-0.5">
                        <div
                          className="w-full aspect-[3/4]"
                          style={{
                            backgroundColor: tpl.theme.slotBg,
                            border: `0.75px solid ${tpl.theme.slotBorder}`,
                          }}
                        />
                        <div className="flex gap-[1px]">
                          {[0, 1, 2, 3, 4].map((s) => (
                            <span
                              key={s}
                              className="w-1 h-1 rounded-full border"
                              style={{ borderColor: tpl.theme.starStroke }}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div
                    className="text-center font-mono-tabular text-[7px] tracking-wider uppercase"
                    style={{ color: tpl.theme.textMuted }}
                  >
                    {tpl.defaultFormatLabel}
                  </div>
                </div>
              </div>

              {/* Product Details (Zero-Pill Metadata) */}
              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#636059]">
                    <span className="font-mono-tabular">#{String(tpl.number).padStart(2, '0')}</span>
                    <span aria-hidden="true">·</span>
                    <span>{tpl.deliveryType}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{tpl.slotCount} slots</span>
                  </div>
                  <h2 className="text-base font-semibold text-[#141416] mt-1.5 leading-snug">
                    {tpl.name}
                  </h2>
                  <p className="text-xs text-[#57534E] mt-1">{tpl.subtitle}</p>
                </div>

                <div className="pt-3 border-t border-[#EEEAE1] flex items-center justify-between gap-3">
                  <div className="font-mono-tabular">
                    <span className="text-base font-semibold text-[#141416]">{tpl.price}</span>
                    {tpl.bundlePrice && (
                      <span className="text-xs text-[#636059] ml-1.5">/ {tpl.bundlePrice}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onDownloadPdf(tpl)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#DDD7CC] text-[#141416] rounded-md hover:bg-[#FAF8F4] transition-colors cursor-pointer whitespace-nowrap"
                      title={`Download ${tpl.templateFilename}`}
                    >
                      <Download size={13} />
                      PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenInStudio(tpl.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#141416] text-white rounded-md hover:bg-[#2B2B30] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ExternalLink size={13} />
                      Open Studio
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Editorial Lifestyle Mockups Gallery */}
      <section className="space-y-6 pt-6 border-t border-[#E2DDD3]">
        <div>
          <p className="text-xs font-mono-tabular uppercase tracking-wider text-[#8C6A1B]">
            Conversion Photography & Scale Proof
          </p>
          <h2 className="font-display text-2xl font-semibold text-[#141416] mt-1">
            Studio Mockup Photography Direction
          </h2>
          <p className="text-sm text-[#57534E] mt-1 max-w-2xl">
            Proven Etsy visual hierarchy: sunlit hero frame, physical A1 scale held in hands, metallic gold pen macro detailing, and crisp flat-lay presentation.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              src: STUDIO_MOCKUP_IMAGES.darkCinemaWall,
              aspect: 'aspect-[3/4]',
              title: 'Hero Wall Scale (4:5 / 3:4)',
              caption: 'Matte black frame on sunlit plaster wall above walnut console.',
            },
            {
              src: STUDIO_MOCKUP_IMAGES.handsScaleA2,
              aspect: 'aspect-[3/4]',
              title: 'Hands-On A1 Scale Proof',
              caption: 'Shows unframed A1 (594 × 841 mm) size so buyers trust readability.',
            },
            {
              src: STUDIO_MOCKUP_IMAGES.goldPenStars,
              aspect: 'aspect-[4/3]',
              title: 'Metallic Gold Pen Coloring',
              caption: 'Highlights the mess-free hollow 5-star interactive ritual.',
            },
            {
              src: STUDIO_MOCKUP_IMAGES.cinemaTicketsFlatlay,
              aspect: 'aspect-[4/3]',
              title: 'Top 4 Cinema Tickets Flat-Lay',
              caption: 'Travertine stone flat-lay showing crisp paper grain and brass ruler.',
            },
          ].map((item, idx) => (
            <div key={idx} className="bg-white border border-[#E2DDD3] rounded-xl overflow-hidden flex flex-col">
              <div className={`${item.aspect} bg-[#EAE5DB] overflow-hidden`}>
                <img
                  src={item.src}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4">
                <h3 className="text-sm font-semibold text-[#141416]">{item.title}</h3>
                <p className="text-xs text-[#57534E] mt-1">{item.caption}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 5-Star vs Scratch-Off Comparison + 5 Print Ratios */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-6 border-t border-[#E2DDD3]">
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
          <h3 className="font-display text-xl font-semibold text-[#141416]">
            5-Star Rating Poster vs. Scratch-Off Foil
          </h3>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E2DDD3] text-[#636059]">
                <th className="py-2 font-medium">Dimension</th>
                <th className="py-2 font-medium">Scratch-Off Posters</th>
                <th className="py-2 font-medium text-[#141416]">5-Star Interactive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEEAE1] text-[#3F3D38]">
              <tr>
                <td className="py-2.5 font-medium">Cleanliness</td>
                <td className="py-2.5 text-[#636059]">Sheds silver foil dust</td>
                <td className="py-2.5 font-medium text-[#141416]">Zero mess · gel pen or stickers</td>
              </tr>
              <tr>
                <td className="py-2.5 font-medium">Expression</td>
                <td className="py-2.5 text-[#636059]">Binary watched / unwatched</td>
                <td className="py-2.5 font-medium text-[#141416]">1 to 5 star personal opinion</td>
              </tr>
              <tr>
                <td className="py-2.5 font-medium">Artwork</td>
                <td className="py-2.5 text-[#636059]">Hidden behind foil</td>
                <td className="py-2.5 font-medium text-[#141416]">3:4 slots visible or customizable</td>
              </tr>
              <tr>
                <td className="py-2.5 font-medium">Fulfillment</td>
                <td className="py-2.5 text-[#636059]">Shipping, tubes & inventory</td>
                <td className="py-2.5 font-medium text-[#141416]">Instant 300 DPI digital file</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-4">
          <h3 className="font-display text-xl font-semibold text-[#141416]">
            Included 300 DPI Print Ratios (A1 & 40" Shortest Edge)
          </h3>
          <div className="divide-y divide-[#EEEAE1] text-xs">
            {PRINT_RATIOS.map((r) => (
              <div key={r.key} className="py-2.5 flex items-baseline justify-between gap-4">
                <span className="font-mono-tabular font-semibold text-[#141416] shrink-0">
                  {r.label}
                </span>
                <span className="text-[#57534E] text-right">{r.sizesNote}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 20 Listing Mockup & Infographic Prompts */}
      <section className="space-y-5 pt-6 border-t border-[#E2DDD3]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#141416]">
              20 Etsy Listing Image & Infographic Prompts
            </h2>
            <p className="text-xs text-[#57534E] mt-1">
              Ready-to-copy visual prompts and WCAG alt texts from the storefront plan.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-[#EAE5DB] rounded-lg">
            {(['ALL', 'Hero', 'Product & Lifestyle', 'Infographic'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setPromptFilter(cat)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  promptFilter === cat ? 'bg-white text-[#141416] shadow-xs' : 'text-[#57534E] hover:text-[#141416]'
                }`}
              >
                {cat === 'ALL' ? 'All 20' : cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredPrompts.map((item) => (
            <div
              key={item.id}
              className="p-4 bg-white border border-[#E2DDD3] rounded-lg flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-[#636059]">
                  <span className="font-semibold text-[#141416]">{item.label}</span>
                  <span className="font-mono-tabular">
                    {item.category} · {item.aspectRatio}
                  </span>
                </div>
                <p className="text-xs text-[#3F3D38] mt-2 leading-relaxed">{item.prompt}</p>
                <p className="text-[11px] text-[#636059] mt-2">
                  <strong className="text-[#141416]">Alt Text:</strong> {item.altText}
                </p>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => handleCopyPrompt(item.id, item.prompt)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium border border-[#DDD7CC] rounded hover:bg-[#FAF8F4] text-[#141416] cursor-pointer"
                >
                  {copiedId === item.id ? <Check size={12} /> : <Copy size={12} />}
                  {copiedId === item.id ? 'Copied' : 'Copy Prompt'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
