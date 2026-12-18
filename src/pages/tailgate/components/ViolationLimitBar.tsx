import { useEffect, useState } from 'react';

import { toast } from 'react-hot-toast';
import { useDispatch } from 'react-redux';

import { isSuperAdmin } from '../../../rbac/permissions';
import { AppDispatch } from '../../../store/store';
import { fetchTailgateSettings, updateTailgateSettings } from '../../../store/tailgate/api';
import { TailgateSettings, ViolationWindowType } from '../../../store/tailgate/types';
import { WINDOW_OPTIONS, windowPhrase } from '../violationLimit';

interface Props {
  /** Called after a successful save so lists that depend on the limit can refetch. */
  onSaved: () => void;
}

const inputCls =
  'rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700 outline-none transition focus:border-[#21295A] focus:bg-white focus:ring-2 focus:ring-[#21295A]/10';

/**
 * The violation limit and the rule for when counts reset. Everyone with Tailgate access
 * sees it; only a super admin gets the Edit button (the server enforces that too).
 */
const ViolationLimitBar = ({ onSaved }: Props) => {
  const dispatch = useDispatch<AppDispatch>();
  const canEdit = isSuperAdmin();
  const [settings, setSettings] = useState<TailgateSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [limit, setLimit] = useState('');
  const [windowType, setWindowType] = useState<ViolationWindowType>('all_time');
  const [days, setDays] = useState('90');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    dispatch(fetchTailgateSettings())
      .unwrap()
      .then(s => {
        if (!cancelled) setSettings(s);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [dispatch]);

  const openEditor = () => {
    setLimit(settings?.maxViolations ? String(settings.maxViolations) : '');
    setWindowType(settings?.window.type ?? 'all_time');
    setDays(settings?.window.days ? String(settings.window.days) : '90');
    setError('');
    setEditing(true);
  };

  const save = async () => {
    const trimmed = limit.trim();
    const max = trimmed === '' ? null : Number(trimmed);
    if (max !== null && (!Number.isInteger(max) || max < 1 || max > 1000)) {
      setError('Limit must be a whole number from 1 to 1000 (or empty for no limit).');
      return;
    }
    const dayCount = Number(days);
    if (windowType === 'rolling_days' && (!Number.isInteger(dayCount) || dayCount < 1 || dayCount > 3650)) {
      setError('Days must be a whole number from 1 to 3650.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const saved = await dispatch(
        updateTailgateSettings({
          maxViolations: max,
          window: { type: windowType, days: windowType === 'rolling_days' ? dayCount : null },
        })
      ).unwrap();
      setSettings(saved);
      setEditing(false);
      toast.success('Violation limit saved');
      onSaved();
    } catch (e) {
      setError(typeof e === 'string' ? e : 'Could not save the violation limit.');
    } finally {
      setSaving(false);
    }
  };

  if (failed) return null; // never block the page on a settings hiccup

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
      <div className="text-[13px] text-gray-600">
        {settings === null ? (
          <span className="text-gray-400">Loading violation limit…</span>
        ) : settings.maxViolations ? (
          <>
            <span className="font-semibold text-[#21295A]">Violation limit: {settings.maxViolations}</span>
            <span className="text-gray-400"> · counts {windowPhrase(settings.window)}</span>
          </>
        ) : (
          <>
            <span className="font-semibold text-[#21295A]">No violation limit set</span>
            <span className="text-gray-400"> · counts {windowPhrase(settings.window)}</span>
          </>
        )}
      </div>
      {canEdit && settings && !editing && (
        <button
          className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-[#21295A] transition-colors hover:bg-gray-50"
          type="button"
          onClick={openEditor}
        >
          Edit limit
        </button>
      )}

      {editing && (
        <div className="flex w-full flex-wrap items-end gap-3 border-t border-gray-200 pt-3">
          <div>
            <label
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-400"
              htmlFor="vl-max"
            >
              Limit
            </label>
            <input
              className={`${inputCls} w-28`}
              id="vl-max"
              inputMode="numeric"
              placeholder="No limit"
              type="text"
              value={limit}
              onChange={e => setLimit(e.target.value.replace(/[^0-9]/g, ''))}
            />
          </div>
          <div>
            <label
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-400"
              htmlFor="vl-window"
            >
              Count resets
            </label>
            <select
              className={inputCls}
              id="vl-window"
              value={windowType}
              onChange={e => setWindowType(e.target.value as ViolationWindowType)}
            >
              {WINDOW_OPTIONS.map(o => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          {windowType === 'rolling_days' && (
            <div>
              <label
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-400"
                htmlFor="vl-days"
              >
                Days
              </label>
              <input
                className={`${inputCls} w-24`}
                id="vl-days"
                inputMode="numeric"
                type="text"
                value={days}
                onChange={e => setDays(e.target.value.replace(/[^0-9]/g, ''))}
              />
            </div>
          )}
          <div className="flex gap-2">
            <button
              className="rounded-lg bg-[#21295A] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#1a2147] disabled:opacity-60"
              disabled={saving}
              type="button"
              onClick={save}
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-[13px] font-semibold text-gray-600 transition-colors hover:bg-gray-50"
              disabled={saving}
              type="button"
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
          {error && <p className="w-full text-[12px] text-red-600">{error}</p>}
        </div>
      )}
    </div>
  );
};

export default ViolationLimitBar;
