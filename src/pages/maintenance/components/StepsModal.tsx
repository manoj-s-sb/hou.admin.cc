import React, { useEffect, useState } from 'react';

import type { TemplateStep } from '../../../store/maintenance/types';

interface Props {
  title: string;
  steps: TemplateStep[];
  videoUrl?: string | null;
  onClose: () => void;
}

/** Read-only step-by-step guide + optional explainer video for a template. */
const StepsModal: React.FC<Props> = ({ title, steps, videoUrl, onClose }) => {
  const ordered = [...steps].sort((a, b) => a.order - b.order);
  // A clicked step image opens full-size in this page (not a new tab), closed by the X.
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!zoomUrl) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setZoomUrl(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomUrl]);
  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[650] flex items-center justify-center bg-black/50 p-4"
      role="dialog"
    >
      <div className="flex max-h-[90vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between bg-[#1a2340] px-6 py-4">
          <div className="min-w-0">
            <div className="truncate text-[16px] font-bold text-white">{title}</div>
            <div className="mt-0.5 text-[12px] text-white/60">
              {ordered.length} step{ordered.length === 1 ? '' : 's'}
              {videoUrl ? ' · Video available' : ''}
            </div>
          </div>
          <button
            aria-label="Close"
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
            type="button"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {videoUrl && (
            <video controls className="w-full rounded-xl bg-black" src={videoUrl}>
              <track kind="captions" />
            </video>
          )}
          {ordered.length === 0 ? (
            <p className="text-[13px] italic text-gray-400">No steps defined for this task.</p>
          ) : (
            ordered.map((step, i) => (
              <div key={step.stepId || i} className="rounded-xl border border-gray-100 bg-gray-50 p-3.5">
                <div className="flex items-start gap-3">
                  <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-[#21295A] text-[12px] font-bold text-white">
                    {i + 1}
                  </div>
                  <p className="min-w-0 flex-1 whitespace-pre-wrap pt-1 text-[13px] font-medium leading-relaxed text-gray-800">
                    {step.title}
                  </p>
                </div>
                {step.imageUrl && (
                  <button
                    className="mt-2.5 block pl-10 text-left"
                    title="Click to enlarge"
                    type="button"
                    onClick={() => setZoomUrl(step.imageUrl)}
                  >
                    <img
                      alt={`Step ${i + 1}`}
                      className="max-h-56 w-auto cursor-zoom-in rounded-lg border border-gray-200 object-cover hover:opacity-90"
                      src={step.imageUrl ?? undefined}
                    />
                  </button>
                )}
                {step.videoUrl && (
                  <div className="mt-2.5 pl-10">
                    <video controls className="max-h-56 w-full rounded-lg bg-black" src={step.videoUrl}>
                      <track kind="captions" />
                    </video>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <div className="flex justify-end border-t border-gray-100 px-6 py-3">
          <button
            className="rounded-lg border border-gray-200 px-4 py-2 text-[12px] font-semibold text-gray-600 transition hover:bg-gray-50"
            type="button"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
      {zoomUrl && (
        <div
          aria-modal="true"
          className="fixed inset-0 z-[700] flex items-center justify-center bg-black/85 p-6"
          role="dialog"
        >
          {/* Click anywhere outside the picture to close; Escape works too. */}
          <button
            aria-label="Close image"
            className="absolute inset-0 h-full w-full cursor-default"
            type="button"
            onClick={() => setZoomUrl(null)}
          />
          <button
            aria-label="Close image"
            className="absolute right-5 top-5 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-[20px] font-bold text-white transition hover:bg-white/30"
            type="button"
            onClick={() => setZoomUrl(null)}
          >
            ×
          </button>
          <img
            alt="Step"
            className="relative max-h-[90vh] max-w-[90vw] rounded-lg object-contain shadow-2xl"
            src={zoomUrl}
          />
        </div>
      )}
    </div>
  );
};

export default StepsModal;
