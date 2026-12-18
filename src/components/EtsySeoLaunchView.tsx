import React, { useState } from 'react';
import { Check, CheckSquare, Copy, Square } from 'lucide-react';
import { KEYWORD_CLUSTERS, LAUNCH_ROADMAP } from '../data/research';
import { PRODUCT_TEMPLATES } from '../data/templates';
import { TemplateId } from '../types/studio';

interface EtsySeoLaunchViewProps {
  selectedTemplateId: TemplateId;
  onSelectTemplateId: (id: TemplateId) => void;
  completedTasks: Record<string, boolean>;
  onToggleTask: (taskId: string) => void;
}

export const EtsySeoLaunchView: React.FC<EtsySeoLaunchViewProps> = ({
  selectedTemplateId,
  onSelectTemplateId,
  completedTasks,
  onToggleTask,
}) => {
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const template = PRODUCT_TEMPLATES.find((t) => t.id === selectedTemplateId) || PRODUCT_TEMPLATES[0];

  const [editableTitles, setEditableTitles] = useState<Record<string, string>>({});
  const currentTitle = editableTitles[template.id] ?? template.etsy.title;
  const wordCount = currentTitle.trim().split(/\s+/).filter(Boolean).length;
  const charCount = currentTitle.length;

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 1600);
  };

  const totalTasks = LAUNCH_ROADMAP.reduce((acc, w) => acc + w.tasks.length, 0);
  const doneTasks = LAUNCH_ROADMAP.reduce(
    (acc, w) => acc + w.tasks.filter((t) => completedTasks[t.id]).length,
    0
  );

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8 space-y-12">
      {/* Header */}
      <section className="pb-6 border-b border-[#E2DDD3] flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono-tabular uppercase tracking-wider text-[#8C6A1B]">
            Etsy Storefront SEO & 4-Week Launch Execution
          </p>
          <h1 className="font-display text-3xl md:text-4xl font-semibold text-[#141416] mt-1.5 text-balance">
            Ready-to-Paste Listings & Launch Checklist
          </h1>
          <p className="text-sm text-[#57534E] mt-2 max-w-2xl">
            Every listing follows the 3-block Etsy SEO formula (Format + Concept + Gift Intent), strict 13-tag character limits (&le; 20 chars), and transparent 300 DPI digital file specs.
          </p>
        </div>
        <div className="text-right font-mono-tabular text-xs text-[#57534E]">
          <div>Launch Progress: {doneTasks} / {totalTasks} tasks</div>
          <div className="text-[#141416] font-semibold mt-0.5">Target Opening Promo: 20% Off ($9.59–$11.99)</div>
        </div>
      </section>

      {/* Product Selector + Listing Inspector */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Product List Sidebar */}
        <div className="lg:col-span-4 bg-white border border-[#E2DDD3] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#EEEAE1] bg-[#FAF8F4]">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
              Select Listing (#1 – #12)
            </h2>
          </div>
          <div className="divide-y divide-[#EEEAE1] max-h-[640px] overflow-y-auto">
            {PRODUCT_TEMPLATES.map((tpl) => {
              const active = tpl.id === template.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onSelectTemplateId(tpl.id)}
                  className={`w-full text-left px-4 py-3 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                    active ? 'bg-[#141416] text-white' : 'hover:bg-[#FAF8F4] text-[#141416]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className={`font-mono-tabular text-[11px] ${active ? 'text-[#D4AF37]' : 'text-[#636059]'}`}>
                      #{String(tpl.number).padStart(2, '0')} · Group {tpl.group}
                    </div>
                    <div className="text-xs font-semibold truncate mt-0.5">{tpl.shortName}</div>
                  </div>
                  <span className="font-mono-tabular text-xs shrink-0">{tpl.price}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Listing SEO Editor */}
        <div className="lg:col-span-8 bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#EEEAE1]">
            <div>
              <div className="text-xs font-mono-tabular text-[#636059]">
                Template File: {template.templateFilename} · {template.deliveryType}
              </div>
              <h2 className="font-display text-2xl font-semibold text-[#141416] mt-1">
                #{template.number} — {template.name}
              </h2>
            </div>
            <span className="font-mono-tabular text-lg font-semibold text-[#141416]">
              {template.price}
            </span>
          </div>

          {/* Etsy Title Field */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="etsy-title-input" className="text-xs font-semibold text-[#141416]">
                Etsy Listing Title
              </label>
              <div className="flex items-center gap-3 font-mono-tabular text-xs">
                <span className={wordCount <= 14 ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                  {wordCount} / 14 words
                </span>
                <span className={charCount <= 140 ? 'text-[#57534E]' : 'text-[#B91C1C]'}>
                  {charCount} / 140 chars
                </span>
                <button
                  type="button"
                  onClick={() => copyText('title', currentTitle)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#141416] hover:underline cursor-pointer"
                >
                  {copiedField === 'title' ? <Check size={12} /> : <Copy size={12} />}
                  {copiedField === 'title' ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            <input
              id="etsy-title-input"
              type="text"
              value={currentTitle}
              onChange={(e) => setEditableTitles((prev) => ({ ...prev, [template.id]: e.target.value }))}
              className="w-full px-3.5 py-2.5 text-sm border border-[#DDD7CC] rounded-lg bg-[#FAF8F4] text-[#141416]"
            />
          </div>

          {/* Category, Attributes, Materials */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 bg-[#FAF8F4] border border-[#EEEAE1] rounded-lg space-y-1">
              <div className="font-semibold text-[#141416]">Category Path</div>
              <div className="text-[#57534E]">{template.etsy.categoryPath}</div>
            </div>
            <div className="p-3.5 bg-[#FAF8F4] border border-[#EEEAE1] rounded-lg space-y-1">
              <div className="font-semibold text-[#141416]">Materials</div>
              <div className="text-[#57534E]">{template.etsy.materials.join(' · ')}</div>
            </div>
          </div>

          <div className="p-3.5 bg-[#FAF8F4] border border-[#EEEAE1] rounded-lg text-xs space-y-1">
            <div className="font-semibold text-[#141416]">Attributes</div>
            <div className="text-[#57534E] leading-relaxed">{template.etsy.attributes}</div>
          </div>

          {/* 13 Etsy Tags Validator */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#141416]">
                13 Etsy Tags (Strict &le; 20 Characters Each)
              </span>
              <button
                type="button"
                onClick={() => copyText('tags', template.etsy.tags.join(', '))}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#141416] hover:underline cursor-pointer"
              >
                {copiedField === 'tags' ? <Check size={12} /> : <Copy size={12} />}
                {copiedField === 'tags' ? 'Copied All 13' : 'Copy All 13 Tags'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {template.etsy.tags.map((tag, i) => {
                const valid = tag.length <= 20;
                return (
                  <div
                    key={i}
                    className="flex items-center justify-between px-3 py-1.5 border border-[#E2DDD3] rounded bg-[#FAF8F4] text-xs"
                  >
                    <span className="text-[#141416] truncate">{tag}</span>
                    <span
                      className={`font-mono-tabular text-[11px] shrink-0 ml-2 ${
                        valid ? 'text-[#57534E]' : 'text-[#B91C1C] font-semibold'
                      }`}
                    >
                      {tag.length}/20
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Full Description */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#141416]">Listing Description</span>
              <button
                type="button"
                onClick={() => copyText('desc', template.etsy.description)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#141416] hover:underline cursor-pointer"
              >
                {copiedField === 'desc' ? <Check size={12} /> : <Copy size={12} />}
                {copiedField === 'desc' ? 'Copied Description' : 'Copy Description'}
              </button>
            </div>
            <pre className="p-4 bg-[#FAF8F4] border border-[#E2DDD3] rounded-lg text-xs text-[#2E2D2A] whitespace-pre-wrap font-sans leading-relaxed max-h-[280px] overflow-y-auto">
              {template.etsy.description}
            </pre>
          </div>
        </div>
      </section>

      {/* Primary & Secondary Keywords */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t border-[#E2DDD3]">
        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-3">
          <h3 className="font-display text-xl font-semibold text-[#141416]">
            Primary Anchor Keywords
          </h3>
          <p className="text-xs text-[#57534E]">
            Front-loaded into the first 35 characters of each listing title.
          </p>
          <ul className="divide-y divide-[#EEEAE1] text-xs font-mono-tabular text-[#141416]">
            {KEYWORD_CLUSTERS.primary.map((kw) => (
              <li key={kw} className="py-2 flex items-center justify-between">
                <span>{kw}</span>
                <button
                  type="button"
                  onClick={() => copyText(kw, kw)}
                  className="text-[#636059] hover:text-[#141416] cursor-pointer"
                >
                  {copiedField === kw ? 'Copied' : 'Copy'}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-3">
          <h3 className="font-display text-xl font-semibold text-[#141416]">
            Secondary Gift & Sub-Niche Keywords
          </h3>
          <p className="text-xs text-[#57534E]">
            Distributed cleanly across the 13 Etsy tags and bullet points without keyword stuffing.
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-[#3F3D38] pt-1">
            {KEYWORD_CLUSTERS.secondary.map((kw) => (
              <div key={kw} className="py-1 border-b border-[#EEEAE1] flex items-center justify-between gap-2">
                <span className="truncate">{kw}</span>
                <span className="font-mono-tabular text-[10px] text-[#636059] shrink-0">
                  {kw.length}c
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4-Week Launch Roadmap */}
      <section className="space-y-5 pt-6 border-t border-[#E2DDD3]">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#141416]">
            4-Week Storefront Launch Roadmap
          </h2>
          <p className="text-xs text-[#57534E] mt-1">
            Track weekly execution milestones—progress saves automatically in your browser.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {LAUNCH_ROADMAP.map((week) => (
            <div key={week.week} className="bg-white border border-[#E2DDD3] rounded-xl p-5 space-y-3">
              <div>
                <div className="font-mono-tabular text-xs font-semibold text-[#8C6A1B] uppercase">
                  {week.week}
                </div>
                <h3 className="text-base font-semibold text-[#141416] mt-0.5">{week.title}</h3>
              </div>
              <div className="space-y-2.5 pt-1">
                {week.tasks.map((task) => {
                  const checked = Boolean(completedTasks[task.id]);
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => onToggleTask(task.id)}
                      className="w-full text-left flex items-start gap-2.5 text-xs leading-relaxed cursor-pointer group"
                    >
                      <span className="mt-0.5 shrink-0 text-[#141416]">
                        {checked ? <CheckSquare size={15} className="text-[#8C6A1B]" /> : <Square size={15} />}
                      </span>
                      <span className={checked ? 'line-through text-[#8E897F]' : 'text-[#2E2D2A] group-hover:text-[#141416]'}>
                        {task.text}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
