import React from 'react';

import ChartCard from '../components/ChartCard';

import type { PdfMembershipData } from './reportPdfData';

const rateCls = (r: number) =>
  r >= 75 ? 'bg-emerald-50 text-emerald-600' : r >= 60 ? 'bg-amber-50 text-amber-600' : 'bg-red-50 text-red-600';

/**
 * HTML twin of the PDF's "Centre Membership Summary" block (status split, per-centre
 * table, insights). The Membership tab has no equivalent on screen, so the export
 * builder shows this to let it be selected like every other block.
 */
const CentreMembershipPreview: React.FC<{ data: PdfMembershipData }> = ({ data }) => (
  <ChartCard subtitle="Status split and per-centre breakdown" title="Centre Membership Summary">
    <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
      {data.summaryKpis.map(k => (
        <div key={k.label} className="rounded-xl border border-gray-200 px-4 py-3">
          <p className="text-[12px] font-semibold text-gray-500">{k.label}</p>
          <p className="text-[24px] font-bold leading-tight text-gray-900">{k.value}</p>
        </div>
      ))}
    </div>

    <div className="overflow-x-auto">
      <table className="w-full text-left text-[13px]">
        <thead>
          <tr className="border-b border-gray-200 text-[11px] uppercase tracking-wider text-gray-400">
            <th className="py-2 pr-3 font-semibold">Centre</th>
            <th className="px-3 py-2 text-right font-semibold">Total</th>
            <th className="px-3 py-2 text-right font-semibold">Active</th>
            <th className="px-3 py-2 text-right font-semibold">Inactive</th>
            <th className="px-3 py-2 text-right font-semibold">Active rate</th>
            <th className="py-2 pl-3 font-semibold">Top plan</th>
          </tr>
        </thead>
        <tbody>
          {data.centres.map(c => (
            <tr key={c.code} className="border-b border-gray-100">
              <td className="py-2 pr-3 font-semibold text-gray-900">{c.name}</td>
              <td className="px-3 py-2 text-right">{c.total.toLocaleString()}</td>
              <td className="px-3 py-2 text-right">{c.active.toLocaleString()}</td>
              <td className="px-3 py-2 text-right">{c.inactive.toLocaleString()}</td>
              <td className="px-3 py-2 text-right">
                <span
                  className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${rateCls(c.activeRate)}`}
                >
                  {c.activeRate}%
                </span>
              </td>
              <td className="py-2 pl-3 text-gray-600">{c.planMix.label}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>

    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
      <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[12.5px] text-gray-700">
        <b className="text-emerald-600">Strong performers · </b>
        {data.insights.top}
      </p>
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] text-gray-700">
        <b className="text-amber-600">Needs attention · </b>
        {data.insights.warn}
      </p>
    </div>
  </ChartCard>
);

export default CentreMembershipPreview;
