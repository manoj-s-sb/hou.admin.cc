import { useState } from 'react';

import { toast } from 'react-hot-toast';
import { useDispatch } from 'react-redux';

import { isSuperAdmin } from '../../../rbac/permissions';
import { AppDispatch } from '../../../store/store';
import { setMemberViolationLimit } from '../../../store/tailgate/api';
import { TailgateSettings } from '../../../store/tailgate/types';
import { limitState, windowPhrase } from '../violationLimit';

interface Props {
  userId: string;
  /** Violations counted inside the reset window (what the limit is checked against). */
  current: number;
  /** The limit that applies to this member (custom or default); null = no limit. */
  limit: number | null;
  /** True when `limit` is this member's own custom limit rather than the default. */
  isCustom: boolean;
  settings: TailgateSettings | null;
  /** Called after a save so the parent refetches. */
  onChanged: () => void;
}

const inputCls =
  'w-24 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] text-gray-700 outline-none transition focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10';

/**
 * This member's violation limit — the default unless a super admin gave them their own.
 * Everyone with Tailgate access sees it; only a super admin can change it.
 */
const MemberLimitStrip = ({ userId, current, limit, isCustom, settings, onChanged }: Props) => {
  const dispatch = useDispatch<AppDispatch>();
  const canEdit = isSuperAdmin();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const state = limitState(current, limit);
  const tone =
    state === 'reached'
      ? 'border-red-200 bg-red-50 text-red-700'
      : state === 'near'
        ? 'border-amber-200 bg-amber-50 text-amber-700'
        : 'border-gray-100 bg-gray-50 text-gray-600';

  const save = async (next: number | null) => {
    setError('');
    setSaving(true);
    try {
      await dispatch(setMemberViolationLimit({ memberId: userId, maxViolations: next })).unwrap();
      toast.success(next === null ? 'Using the default limit' : 'Limit saved for this member');
      setEditing(false);
      onChanged();
    } catch (e) {
      setError(typeof e === 'string' ? e : 'Could not save the limit.');
    } finally {
      setSaving(false);
    }
  };

  const submit = () => {
    const n = Number(value.trim());
    if (!Number.isInteger(n) || n < 1 || n > 1000) {
      setError('Enter a whole number from 1 to 1000.');
      return;
    }
    save(n);
  };

  return (
    <div className={`mb-4 rounded-xl border px-4 py-3 ${tone}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-[13px]">
          {limit ? (
            <>
              <span className="font-semibold">
                Limit for this member: {limit}
                {isCustom ? ' (custom)' : ' (default)'}
              </span>
              <span className="opacity-80">
                {' '}
                · {current} counted {settings ? windowPhrase(settings.window) : ''}
                {state === 'reached' ? ' · limit reached' : ''}
              </span>
            </>
          ) : (
            <span className="font-semibold">No violation limit for this member</span>
          )}
        </div>
        {canEdit && !editing && (
          <div className="flex gap-2">
            <button
              className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-[#21295A] transition-colors hover:bg-gray-50"
              type="button"
              onClick={() => {
                setValue(limit ? String(limit) : '');
                setError('');
                setEditing(true);
              }}
            >
              {isCustom ? 'Change limit' : 'Set custom limit'}
            </button>
            {isCustom && (
              <button
                className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-60"
                disabled={saving}
                type="button"
                onClick={() => save(null)}
              >
                Use default
              </button>
            )}
          </div>
        )}
      </div>

      {editing && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/5 pt-3">
          <input
            aria-label="Limit for this member"
            className={inputCls}
            inputMode="numeric"
            placeholder="e.g. 5"
            type="text"
            value={value}
            onChange={e => setValue(e.target.value.replace(/[^0-9]/g, ''))}
          />
          <button
            className="rounded-lg bg-[#21295A] px-4 py-1.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#1a2147] disabled:opacity-60"
            disabled={saving}
            type="button"
            onClick={submit}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            className="rounded-lg border border-gray-200 bg-white px-4 py-1.5 text-[13px] font-semibold text-gray-600 transition-colors hover:bg-gray-50"
            disabled={saving}
            type="button"
            onClick={() => setEditing(false)}
          >
            Cancel
          </button>
          {error && <p className="w-full text-[12px] text-red-600">{error}</p>}
        </div>
      )}
    </div>
  );
};

export default MemberLimitStrip;
