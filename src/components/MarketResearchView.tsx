import React, { useState } from 'react';
import { CATEGORY_BREAKDOWN, COMPETITOR_SHOPS } from '../data/research';

export const MarketResearchView: React.FC = () => {
  const [selectedShop, setSelectedShop] = useState(COMPETITOR_SHOPS[0].shop);
  const activeShop = COMPETITOR_SHOPS.find((s) => s.shop === selectedShop) || COMPETITOR_SHOPS[0];

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8 space-y-12">
      {/* Header */}
      <section className="pb-6 border-b border-[#E2DDD3]">
        <p className="text-xs font-mono-tabular uppercase tracking-wider text-[#8C6A1B]">
          Competitive Benchmark · 50 Sold Pages · 1,440 Transactions Analyzed
        </p>
        <h1 className="font-display text-3xl md:text-4xl font-semibold text-[#141416] mt-1.5 text-balance">
          Why Single-Hero Digital Stores Outperform Broad Catalogs
        </h1>
        <p className="text-sm text-[#57534E] mt-2 max-w-2xl leading-relaxed">
          Data across five reference Etsy shops proves revenue concentrates heavily on one hero concept: UruCreates generates 92.9% of sales from a single $13.47–$15.85 digital Top 4 print, while TheRaccoonSociety captures 58.3% from its A2 Top 100 poster.
        </p>
      </section>

      {/* 5-Shop Concentration Table */}
      <section className="bg-white border border-[#E2DDD3] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#EEEAE1] flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold text-[#141416]">
            5 Analyzed Etsy Shops Overview
          </h2>
          <span className="text-xs font-mono-tabular text-[#636059]">
            Click any shop row to inspect top listings
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E2DDD3] bg-[#FAF8F4] text-[#57534E]">
                <th className="py-3 px-4 font-semibold">Shop</th>
                <th className="py-3 px-4 font-semibold text-right">Sampled Sales</th>
                <th className="py-3 px-4 font-semibold text-right">Products</th>
                <th className="py-3 px-4 font-semibold">Format Focus</th>
                <th className="py-3 px-4 font-semibold">Price Band</th>
                <th className="py-3 px-4 font-semibold">#1 Hero Listing</th>
                <th className="py-3 px-4 font-semibold text-right">Hero Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEEAE1]">
              {COMPETITOR_SHOPS.map((shop) => {
                const active = shop.shop === activeShop.shop;
                return (
                  <tr
                    key={shop.shop}
                    onClick={() => setSelectedShop(shop.shop)}
                    className={`cursor-pointer transition-colors ${
                      active ? 'bg-[#F4EFE4]' : 'hover:bg-[#FAF8F4]'
                    }`}
                  >
                    <td className="py-3.5 px-4 font-semibold text-[#141416]">{shop.shop}</td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular text-[#3F3D38]">
                      {shop.analyzedSales}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular text-[#3F3D38]">
                      {shop.distinctProducts}
                    </td>
                    <td className="py-3.5 px-4 text-[#3F3D38]">{shop.formatFocus}</td>
                    <td className="py-3.5 px-4 font-mono-tabular text-[#3F3D38]">{shop.priceBand}</td>
                    <td className="py-3.5 px-4 text-[#141416] max-w-xs truncate">{shop.topProduct}</td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-[#8C6A1B]">
                      {shop.topSharePercent.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Selected Shop Drilldown + Category Share */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-5">
          <div className="flex items-baseline justify-between gap-4 border-b border-[#EEEAE1] pb-4">
            <div>
              <span className="text-xs font-mono-tabular text-[#636059]">Shop Drilldown</span>
              <h3 className="font-display text-2xl font-semibold text-[#141416] mt-0.5">
                {activeShop.shop}
              </h3>
            </div>
            <span className="font-mono-tabular text-xs font-semibold text-[#8C6A1B]">
              {activeShop.topProductSales} sales from #1 listing
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <div className="font-semibold text-[#141416]">Core Differentiator</div>
              <p className="text-[#57534E] mt-1 leading-relaxed">{activeShop.differentiator}</p>
            </div>
            <div>
              <div className="font-semibold text-[#141416]">Customer Value</div>
              <p className="text-[#57534E] mt-1 leading-relaxed">{activeShop.customerValue}</p>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
              Top Performing Listings
            </h4>
            <div className="divide-y divide-[#EEEAE1]">
              {activeShop.topListings.map((item) => (
                <div key={item.rank} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                  <div className="flex items-baseline gap-2.5 min-w-0">
                    <span className="font-mono-tabular text-[#636059] shrink-0">#{item.rank}</span>
                    <span className="text-[#141416] truncate">{item.title}</span>
                  </div>
                  <div className="font-mono-tabular text-right shrink-0">
                    <span className="font-semibold text-[#141416]">{item.sales}</span>
                    {item.share && <span className="text-[#636059] ml-1.5">({item.share})</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E2DDD3] rounded-xl p-6 space-y-5">
          <h3 className="font-display text-xl font-semibold text-[#141416]">
            Theme Share Across 1,440 Sales
          </h3>
          <div className="space-y-4">
            {CATEGORY_BREAKDOWN.map((cat) => (
              <div key={cat.category} className="space-y-1.5">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-semibold text-[#141416]">{cat.category}</span>
                  <span className="font-mono-tabular text-[#141416]">
                    {cat.sales} ({cat.share})
                  </span>
                </div>
                <div className="w-full h-1.5 bg-[#EEEAE1] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#B8860B]"
                    style={{ width: cat.share }}
                  />
                </div>
                <p className="text-[11px] text-[#636059]">{cat.note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5 Strategic Rules */}
      <section className="space-y-5 pt-6 border-t border-[#E2DDD3]">
        <h2 className="font-display text-2xl font-semibold text-[#141416]">
          Five Strategic Pillars Derived from Store Data
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {[
            {
              num: '01.',
              title: 'Hero Product First',
              body: 'Focus on 1 core mechanism with 4–5 visual and niche variations rather than 30 unrelated listings.',
            },
            {
              num: '02.',
              title: '$11–$16 Digital Sweet Spot',
              body: 'Avoid $1–$3 Canva price wars and heavy upfront physical stock; unlock POD only at 25+ sales.',
            },
            {
              num: '03.',
              title: 'Sub-Niche Watchlists',
              body: 'Carry the 5-star non-scratch mechanic into Horror, Sci-Fi, Couples Date-Night, and 90s/2000s.',
            },
            {
              num: '04.',
              title: 'Zero Trademark Risk',
              body: 'Avoid IMDb, Letterboxd logos, and copyrighted original posters; use strict 3:4 blank or custom slots.',
            },
            {
              num: '05.',
              title: '3-Block Gift SEO',
              body: 'Combine Format + Concept + Gift Intent with scale proof, ratio charts, and fast 24–48h custom delivery.',
            },
          ].map((rule) => (
            <div key={rule.num} className="bg-white border border-[#E2DDD3] rounded-xl p-4 space-y-2">
              <div className="font-mono-tabular text-xs font-semibold text-[#8C6A1B]">{rule.num}</div>
              <h3 className="text-sm font-semibold text-[#141416]">{rule.title}</h3>
              <p className="text-xs text-[#57534E] leading-relaxed">{rule.body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
