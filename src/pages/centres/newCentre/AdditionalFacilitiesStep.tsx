import React, { useEffect, useRef, useState } from 'react';

import NumberInput from '../../../components/NumberInput';
import { uploadProductImage } from '../../../store/centres/api';
import FacilityIcon, { GYM_ICON, MEETING_ICON, PODCAST_ICON } from '../facilities/FacilityIcon';
import { GYM_MODEL_OPTIONS } from '../gymProduct';

import type {
  AdditionalFacility,
  AdditionalFacilityType,
  ApiGymModel,
  WizardFacilityImage,
  WizardPlanRow,
} from '../../../store/centres/types';

const PANELS: {
  type: AdditionalFacilityType;
  icon: string;
  iconBg: string;
  title: string;
  desc: string;
  multi: boolean;
}[] = [
  {
    type: 'gym',
    icon: GYM_ICON,
    iconBg: '#fef9c3',
    title: 'Gym / Fitness area',
    desc: 'Bookable fitness space — capacity, pricing & guest access',
    multi: false,
  },
  {
    type: 'podcast',
    icon: PODCAST_ICON,
    iconBg: '#ecedf4',
    title: 'Podcast rooms',
    desc: 'Recording spaces — add one or more rooms with individual configs',
    multi: true,
  },
  {
    type: 'meeting',
    icon: MEETING_ICON,
    iconBg: '#d0f0f0',
    title: 'Meeting rooms',
    desc: 'Conference spaces — add one or more rooms with individual configs',
    multi: true,
  },
  {
    type: 'gaming',
    icon: MEETING_ICON,
    iconBg: '#eeedfe',
    title: 'Gaming area',
    desc: 'PlayStation consoles — instant availability via app',
    multi: false,
  },
];

const SLOT_OPTIONS = [
  '30 minutes',
  '45 minutes',
  '60 minutes',
  '90 minutes',
  '120 minutes',
  'No fixed slots (open access)',
];

const SLOT_START_INTERVAL_OPTIONS = [15, 30, 60];
const FREE_TRIAL_OPTIONS = [0, 1, 2] as const;

const FF_INPUT =
  'w-full rounded-[7px] border border-cmx-border bg-white px-2.5 py-2 text-[13px] text-cmx-text outline-none focus:border-cmx-blue focus:shadow-[0_0_0_2px_rgba(37,99,235,0.1)] disabled:bg-gray-50 disabled:text-muted';
const FIELD_LABEL = 'text-[11px] font-semibold uppercase tracking-[0.04em] text-sub';
const FIELD_ERROR = 'text-[11px] text-red-600';
const HELPER_TEXT = 'text-[11px] text-sub';

const money = (n: number, symbol = '$'): string =>
  `${symbol}${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

let seq = 0;
const uid = (type: string) => {
  seq += 1;
  return `${type}-${seq}-${Math.random().toString(36).slice(2, 7)}`;
};

export const makeAdditionalFacility = (type: AdditionalFacilityType, index = 1): AdditionalFacility => ({
  id: uid(type),
  type,
  enabled: true,
  name:
    type === 'gym'
      ? 'Gym / Fitness Area'
      : type === 'gaming'
        ? 'Gaming Area'
        : type === 'custom'
          ? `New Facility ${index}`
          : `${type === 'podcast' ? 'Podcast' : 'Meeting'} Room ${index}`,
  fortnightlyPrice: type === 'gym' ? 19.95 : 0,
  annualDiscountPct: 0,
  totalCapacity: type === 'gym' ? 200 : 12,
  concurrentCapacity: type === 'gym' ? 30 : 1,
  seatingCapacity: type === 'meeting' ? 12 : type === 'podcast' ? 4 : undefined,
  slotDuration: '60 minutes',
  guestSessionPrice: 0,
  freeGuestVisits: type === 'gym' ? 1 : 0,
  openTime: type === 'gaming' ? '10:00' : type === 'gym' ? '05:00' : '08:00',
  closeTime: type === 'gaming' ? '22:00' : type === 'gym' ? '22:00' : '20:00',
  psUnits: type === 'gaming' ? 4 : undefined,
  chargePerHour: type === 'gaming' ? 0 : undefined,
  minSession: type === 'gaming' ? '60 minutes' : undefined,
  maxSession: type === 'gaming' ? '120 minutes' : undefined,
  // Gym-specific — same defaults as the Facilities page's Add/Edit form. Also
  // defaulted for 'custom' so they're ready the moment an admin flips a custom
  // facility's type to "Membership Add-On" (see bookingModel below).
  slotStartIntervalMinutes: type === 'gym' || type === 'custom' ? 15 : undefined,
  maxMembersPerSlot: type === 'gym' || type === 'custom' ? 10 : undefined,
  gapHoursByPlan: type === 'gym' || type === 'custom' ? {} : undefined,
  // Gym / membership add-on price blocks: individual (default), bundled or both.
  gymModel: type === 'gym' || type === 'custom' ? 'individual' : undefined,
  // Pay-per-booking facilities: slot length defaults to 60 min (limits stay blank = null).
  sessionDurationMinutes: type !== 'gym' ? 60 : undefined,
  bundledFortnightlyPrice: type === 'gym' || type === 'custom' ? 10 : undefined,
  bundledMinMembers: type === 'gym' || type === 'custom' ? 2 : undefined,
  bundledMaxMembers: type === 'gym' || type === 'custom' ? 4 : undefined,
  freeGymEntryWithLaneBooking: type === 'gym' || type === 'custom' ? true : undefined,
  freeTrialSlots: type === 'gym' || type === 'custom' ? 1 : undefined,
  minimumAge: type === 'gym' || type === 'custom' ? 13 : undefined,
  parentPresentFrom: type === 'gym' || type === 'custom' ? 13 : undefined,
  parentPresentTo: type === 'gym' || type === 'custom' ? 14 : undefined,
  consentFrom: type === 'gym' || type === 'custom' ? 15 : undefined,
  consentTo: type === 'gym' || type === 'custom' ? 17 : undefined,
  gymPinBefore: type === 'gym' || type === 'custom' ? 15 : undefined,
  facilityPinBefore: type === 'gym' || type === 'custom' ? 15 : undefined,
  inductionRequired: type === 'gym' || type === 'custom' ? true : undefined,
  description: '',
  images: [],
  // Custom facilities default to "Pay Per Booking" — the Facility type selector
  // lets the admin flip to "Membership Add-On" (reusing the gym-style fields
  // above) right in the panel.
  bookingModel: type === 'custom' ? 'pay_per_slot' : undefined,
  // Pay-per-slot hourly booking range — podcast/meeting/custom (gaming keeps
  // its own minSession/maxSession; gym keeps its fixed slotDuration). No
  // separate "min", it's always 1 hour.
  maxBookableHours: type === 'podcast' || type === 'meeting' || type === 'custom' ? 2 : undefined,
  // Door PIN windows — every non-gym type (gym has its own gymPinBefore/
  // facilityPinBefore pair already).
  doorPinBefore: type !== 'gym' ? 15 : undefined,
  roomFacilityPinBefore: type !== 'gym' ? 15 : undefined,
});

interface Props {
  facilities: AdditionalFacility[];
  onChange: (next: AdditionalFacility[]) => void;
  /** This centre's short code (Step 1) — used to key the image-upload SAS URL;
   * works before the centre doc itself exists (see WizardImageUpload). */
  facilityCode: string;
  /** Enabled plan rows from Step 4 (Plans & Pricing) — drives the per-plan
   * "minimum gap between sessions" rows (Gym only), same data Step 4 edits.
   * Empty until the admin has visited that step, same as Form B's own
   * "no membership plans assigned yet" fallback. */
  plans: WizardPlanRow[];
  /** Symbol of the centre's currency (e.g. '₹') for the price labels. Defaults to '$'. */
  currencySymbol?: string;
}

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div
    style={{
      fontSize: 11,
      fontWeight: 600,
      color: 'var(--sub)',
      textTransform: 'uppercase',
      letterSpacing: '.05em',
      margin: '14px 0 10px',
    }}
  >
    {children}
  </div>
);

const MAX_IMAGES = 4;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/**
 * Real upload via a write-SAS URL (same uploadProductImage flow as the
 * Facilities page's Edit modal, ImageUpload in FacilityProductModal.tsx) —
 * keyed by the centre's short code, which is already known at this step
 * (Step 1 collects it) even though the centre doc itself doesn't exist yet.
 * Unlike the old wizard PhotoUpload, these blobNames are actually submitted
 * in the create payload (see buildCreatePayload.ts's buildProducts).
 */
const WizardImageUpload: React.FC<{
  facilityCode: string;
  images?: WizardFacilityImage[];
  onChange: (images: WizardFacilityImage[]) => void;
}> = ({ facilityCode, images = [], onChange }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const urls = images.map(i => i.previewUrl).filter(u => u.startsWith('blob:'));
    return () => urls.forEach(url => URL.revokeObjectURL(url));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isUploading = images.some(i => i.uploading);

  const pickFiles = async (files: File[]) => {
    setError(null);
    if (isUploading) {
      setError('Please wait for the current upload to finish.');
      return;
    }
    if (images.length + files.length > MAX_IMAGES) {
      setError(`You can upload at most ${MAX_IMAGES} images.`);
      return;
    }
    const oversized = files.find(f => f.size > MAX_PHOTO_BYTES);
    if (oversized) {
      setError('Image too large — must be 5 MB or less.');
      return;
    }

    const startIdx = images.length;
    const placeholders: WizardFacilityImage[] = files.map(f => ({
      blobName: '',
      previewUrl: URL.createObjectURL(f),
      uploading: true,
    }));
    const withPlaceholders = [...images, ...placeholders];
    onChange(withPlaceholders);

    const results = await Promise.allSettled(files.map(file => uploadProductImage(facilityCode, file)));
    const next = [...withPlaceholders];
    let anyFailed = false;
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        next[startIdx + i] = { blobName: r.value, previewUrl: placeholders[i].previewUrl, uploading: false };
      } else {
        anyFailed = true;
      }
    });
    if (anyFailed) {
      onChange(next.filter((img, idx) => !(idx >= startIdx && img.uploading)));
      setError('Some images failed to upload — please try again.');
    } else {
      onChange(next);
    }
  };

  const removeAt = (index: number) => {
    const url = images[index].previewUrl;
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    onChange(images.filter((_, i) => i !== index));
  };

  const inputEl = (
    <input
      ref={inputRef}
      multiple
      accept="image/png,image/jpeg"
      disabled={isUploading}
      style={{ display: 'none' }}
      type="file"
      onChange={e => {
        const files = Array.from(e.target.files ?? []);
        // Reset immediately so re-picking the same file (e.g. after Remove) still fires onChange.
        e.target.value = '';
        if (files.length) void pickFiles(files);
      }}
    />
  );

  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">Photo</span>
      <div
        style={{
          border: '1.5px dashed var(--border)',
          borderRadius: 8,
          minHeight: 64,
          padding: '8px 12px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-start',
          justifyContent: images.length ? 'flex-start' : 'center',
          gap: 12,
          background: '#fff',
        }}
      >
        {images.length === 0 && (
          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 4,
              cursor: 'pointer',
              width: '100%',
            }}
          >
            <svg fill="none" height={16} stroke="var(--muted)" strokeWidth={2} viewBox="0 0 24 24" width={16}>
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" x2="12" y1="3" y2="15" />
            </svg>
            <span style={{ fontSize: 11, color: 'var(--sub)' }}>Upload image (JPG, PNG · max 5MB)</span>
            {inputEl}
          </label>
        )}
        {images.map((img, i) => (
          <div
            key={img.previewUrl}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, width: 84 }}
          >
            <button
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                cursor: img.uploading ? 'default' : 'zoom-in',
              }}
              title={img.uploading ? 'Uploading…' : 'Click to preview'}
              type="button"
              onClick={() => !img.uploading && setLightboxUrl(img.previewUrl)}
            >
              <img
                alt="Preview"
                src={img.previewUrl}
                style={{ height: 40, borderRadius: 4, objectFit: 'cover', opacity: img.uploading ? 0.5 : 1 }}
              />
            </button>
            <span style={{ fontSize: 11, color: 'var(--sub)' }}>{img.uploading ? 'Uploading…' : 'Image'}</span>
            <button
              style={{ background: 'none', border: 'none', color: 'var(--blue)', fontSize: 11, cursor: 'pointer' }}
              type="button"
              onClick={() => removeAt(i)}
            >
              Remove
            </button>
          </div>
        ))}
        {images.length > 0 && images.length < MAX_IMAGES && (
          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              width: 84,
              height: 64,
              border: '1.5px dashed var(--border)',
              borderRadius: 8,
              cursor: 'pointer',
              color: 'var(--blue)',
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            Add
            {inputEl}
          </label>
        )}
      </div>
      {error && <span className={FIELD_ERROR}>{error}</span>}
      {lightboxUrl && (
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.8)',
            padding: 24,
            cursor: 'zoom-out',
          }}
          onClick={() => setLightboxUrl(null)}
        >
          <img
            alt="Preview"
            src={lightboxUrl}
            style={{ maxHeight: '100%', maxWidth: '100%', borderRadius: 8, objectFit: 'contain' }}
          />
        </div>
      )}
    </div>
  );
};

const AdditionalFacilitiesStep: React.FC<Props> = ({
  facilities,
  onChange,
  facilityCode,
  plans,
  currencySymbol = '$',
}) => {
  const patch = (id: string, p: Partial<AdditionalFacility>) =>
    onChange(facilities.map(f => (f.id === id ? { ...f, ...p } : f)));

  const toggleType = (type: AdditionalFacilityType, multi: boolean, on: boolean) => {
    if (on) {
      if (facilities.some(f => f.type === type)) return;
      onChange([...facilities, makeAdditionalFacility(type)]);
    } else {
      onChange(facilities.filter(f => f.type !== type));
    }
  };

  const addRoom = (type: AdditionalFacilityType) => {
    const count = facilities.filter(f => f.type === type).length + 1;
    onChange([...facilities, makeAdditionalFacility(type, count)]);
  };

  const removeRoom = (id: string) => onChange(facilities.filter(f => f.id !== id));

  const customFacilities = facilities.filter(f => f.type === 'custom');

  // ── per-facility config form ──
  const renderConfig = (f: AdditionalFacility, roomLabel?: string) => {
    /** Pay-per-booking: slot length + the two booking limits (podcast / meeting / gaming / custom). */
    const bookingLimitFields = (f: AdditionalFacility) => (
      <>
        <label className="flex flex-col gap-1">
          <span className={FIELD_LABEL}>Session duration (minutes)</span>
          <NumberInput
            className={FF_INPUT}
            min={1}
            value={f.sessionDurationMinutes ?? null}
            onValueChange={v => patch(f.id, { sessionDurationMinutes: v ?? undefined })}
          />
          <span className={HELPER_TEXT}>Length of one booking slot, e.g. 60.</span>
        </label>
        <label className="flex flex-col gap-1">
          <span className={FIELD_LABEL}>Max active bookings per member</span>
          <NumberInput
            className={FF_INPUT}
            min={0}
            value={f.maxActiveBookings ?? null}
            onValueChange={v => patch(f.id, { maxActiveBookings: v ?? undefined })}
          />
          <span className={HELPER_TEXT}>Upcoming bookings one member can hold at once. Blank = no limit.</span>
        </label>
        <label className="flex flex-col gap-1">
          <span className={FIELD_LABEL}>Edit / cancel cut-off (minutes before start)</span>
          <NumberInput
            className={FF_INPUT}
            min={0}
            value={f.editCancelCutoffMinutes ?? null}
            onValueChange={v => patch(f.id, { editCancelCutoffMinutes: v ?? undefined })}
          />
          <span className={HELPER_TEXT}>Members can&apos;t edit or cancel inside this window. Blank = none.</span>
        </label>
      </>
    );

    // Custom facilities can be either facility type the Facilities page
    // offers — this selector drives which config form (below) renders.
    const facilityTypeSelector = f.type === 'custom' && (
      <label className="flex flex-col gap-1" style={{ marginBottom: 12 }}>
        <span className={FIELD_LABEL}>Booking Model</span>
        <select
          className={FF_INPUT}
          value={f.bookingModel ?? 'pay_per_slot'}
          onChange={e => patch(f.id, { bookingModel: e.target.value as 'pay_per_slot' | 'membership_addon' })}
        >
          <option value="pay_per_slot">Pay Per Booking</option>
          <option value="membership_addon">Membership Add-On</option>
        </select>
      </label>
    );
    const isAddonConfig = f.type === 'gym' || (f.type === 'custom' && f.bookingModel === 'membership_addon');
    const addonLabel = f.type === 'gym' ? 'Gym' : 'Add-on';

    if (isAddonConfig) {
      const minAge = f.minimumAge ?? 0;
      const pFrom = f.parentPresentFrom ?? 0;
      const pTo = f.parentPresentTo ?? 0;
      const cFrom = f.consentFrom ?? 0;
      const cTo = f.consentTo ?? 0;
      const ageErrors: Record<string, string> = {};
      if (minAge > pFrom) ageErrors.minimumAge = 'Minimum age must be at or below the start of the next age range.';
      if (pFrom > pTo) ageErrors.parentPresent = '"From" must not be after "To".';
      if (cFrom > cTo) ageErrors.parentalConsent = '"From" must not be after "To".';
      if (pFrom <= pTo && cFrom <= cTo && pTo >= cFrom) {
        ageErrors.ageOverlap =
          'Age ranges overlap — the "parental consent" range must start after the "parent present" range ends.';
      }
      const annualGymPrice = f.fortnightlyPrice * 26 * (1 - (f.annualDiscountPct ?? 0) / 100);
      const gymModel = f.gymModel ?? 'individual';
      const showIndividual = gymModel !== 'bundled';
      const showBundled = gymModel !== 'individual';
      const annualBundledPrice = (f.bundledFortnightlyPrice ?? 0) * 26 * (1 - (f.annualDiscountPct ?? 0) / 100);
      // Under Booking Model → Membership Add-On: which price blocks to create.
      const modelSelector = (
        <label className="flex flex-col gap-1" style={{ marginBottom: 12 }}>
          <span className={FIELD_LABEL}>Model</span>
          <select
            className={FF_INPUT}
            value={gymModel}
            onChange={e => patch(f.id, { gymModel: e.target.value as ApiGymModel })}
          >
            {GYM_MODEL_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <span className={HELPER_TEXT}>
            Individual = one member&apos;s price · Bundled = a group price · Both = offer both.
          </span>
        </label>
      );

      return (
        <>
          {facilityTypeSelector}
          {modelSelector}
          {/* Same order as the Facilities page's Add form: Booking Model → Model → Display Name. */}
          <label className="flex flex-col gap-1" style={{ marginBottom: 12 }}>
            <span className={FIELD_LABEL}>
              Display Name <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
            </span>
            <input
              className={FF_INPUT}
              placeholder="e.g. Gym Access, Pool Access"
              type="text"
              value={f.name}
              onChange={e => patch(f.id, { name: e.target.value })}
            />
            {!f.name.trim() && <span className={FIELD_ERROR}>Display name is required.</span>}
          </label>
          <label className="flex flex-col gap-1" style={{ marginBottom: 12 }}>
            <span className={FIELD_LABEL}>Rules and Guidelines</span>
            <textarea
              className={FF_INPUT}
              placeholder="Cancellation policy, room rules, usage guidelines shown to members and guests…"
              rows={3}
              style={{ resize: 'vertical' }}
              value={f.description ?? ''}
              onChange={e => patch(f.id, { description: e.target.value })}
            />
          </label>
          <SectionLabel>{addonLabel} Pricing</SectionLabel>
          {showIndividual && (
            <>
              {showBundled && <div className={HELPER_TEXT}>Individual</div>}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                <label className="flex flex-col gap-1">
                  <span className={FIELD_LABEL}>
                    Every 2 Weeks {addonLabel.toLowerCase()} price ({currencySymbol}){' '}
                    <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                  </span>
                  <NumberInput
                    className={FF_INPUT}
                    min={0}
                    step={0.01}
                    value={f.fortnightlyPrice}
                    onValueChange={v => patch(f.id, { fortnightlyPrice: v })}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className={FIELD_LABEL}>Annual price ({currencySymbol})</span>
                  <NumberInput
                    className={FF_INPUT}
                    min={0}
                    placeholder={money(annualGymPrice, currencySymbol)}
                    step={0.01}
                    value={f.annualPrice ?? null}
                    onValueChange={v => patch(f.id, { annualPrice: v })}
                  />
                  <span className={HELPER_TEXT}>
                    Leave blank to use the calculated price ({money(annualGymPrice, currencySymbol)}).
                  </span>
                </label>
              </div>
            </>
          )}
          {showBundled && (
            <>
              {showIndividual && <div className={HELPER_TEXT}>Bundled</div>}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                <label className="flex flex-col gap-1">
                  <span className={FIELD_LABEL}>
                    Every 2 Weeks bundled price per member ({currencySymbol}){' '}
                    <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                  </span>
                  <NumberInput
                    className={FF_INPUT}
                    min={0}
                    step={0.01}
                    value={f.bundledFortnightlyPrice ?? null}
                    onValueChange={v => patch(f.id, { bundledFortnightlyPrice: v })}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className={FIELD_LABEL}>Bundled annual price ({currencySymbol})</span>
                  <NumberInput
                    className={FF_INPUT}
                    min={0}
                    placeholder={money(annualBundledPrice, currencySymbol)}
                    step={0.01}
                    value={f.bundledAnnualPrice ?? null}
                    onValueChange={v => patch(f.id, { bundledAnnualPrice: v })}
                  />
                  <span className={HELPER_TEXT}>
                    Leave blank to use the calculated price ({money(annualBundledPrice, currencySymbol)}).
                  </span>
                </label>
                <label className="flex flex-col gap-1">
                  <span className={FIELD_LABEL}>Minimum members</span>
                  <NumberInput
                    className={FF_INPUT}
                    min={1}
                    step={1}
                    value={f.bundledMinMembers ?? null}
                    onValueChange={v => patch(f.id, { bundledMinMembers: v })}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className={FIELD_LABEL}>Maximum members</span>
                  <NumberInput
                    className={FF_INPUT}
                    min={1}
                    step={1}
                    value={f.bundledMaxMembers ?? null}
                    onValueChange={v => patch(f.id, { bundledMaxMembers: v })}
                  />
                  {(f.bundledMaxMembers ?? 0) < (f.bundledMinMembers ?? 0) && (
                    <span className={FIELD_ERROR}>Maximum must not be below the minimum.</span>
                  )}
                </label>
              </div>
            </>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Annual discount (%)</span>
              <NumberInput
                className={FF_INPUT}
                max={100}
                min={0}
                value={f.annualDiscountPct}
                onValueChange={v => patch(f.id, { annualDiscountPct: v })}
              />
            </label>
          </div>

          <SectionLabel>Capacity &amp; Booking</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 12 }}>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Session duration</span>
              <select
                className={FF_INPUT}
                value={f.slotDuration}
                onChange={e => patch(f.id, { slotDuration: e.target.value })}
              >
                {SLOT_OPTIONS.filter(o => o !== 'No fixed slots (open access)').map(o => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Slot start interval</span>
              <select
                className={FF_INPUT}
                value={f.slotStartIntervalMinutes ?? 15}
                onChange={e => patch(f.id, { slotStartIntervalMinutes: Number(e.target.value) })}
              >
                {SLOT_START_INTERVAL_OPTIONS.map(m => (
                  <option key={m} value={m}>
                    {m} minutes
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>
                Max members per slot <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
              </span>
              <NumberInput
                className={FF_INPUT}
                min={1}
                value={f.maxMembersPerSlot ?? 10}
                onValueChange={v => patch(f.id, { maxMembersPerSlot: v })}
              />
            </label>
          </div>

          <SectionLabel>Guest Access</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Extra guest price ({currencySymbol})</span>
              <NumberInput
                className={FF_INPUT}
                min={0}
                step={0.01}
                value={f.guestSessionPrice}
                onValueChange={v => patch(f.id, { guestSessionPrice: v })}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Free guests per billing cycle</span>
              <NumberInput
                className={FF_INPUT}
                min={0}
                value={f.freeGuestVisits}
                onValueChange={v => patch(f.id, { freeGuestVisits: v })}
              />
              <span className={HELPER_TEXT}>Billing cycle is every 2 weeks.</span>
            </label>
          </div>
          <label className="flex items-center gap-1.5 text-[12px] font-medium" style={{ marginBottom: 12 }}>
            <input
              checked={f.freeGymEntryWithLaneBooking ?? true}
              type="checkbox"
              onChange={e => patch(f.id, { freeGymEntryWithLaneBooking: e.target.checked })}
            />
            Free gym entry for guests on the same day&apos;s lane booking
          </label>

          <SectionLabel>Free Trial</SectionLabel>
          <div style={{ marginBottom: 12 }}>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Free trial gym slots per member</span>
              <select
                className={FF_INPUT}
                value={f.freeTrialSlots ?? 1}
                onChange={e => patch(f.id, { freeTrialSlots: Number(e.target.value) as 0 | 1 | 2 })}
              >
                {FREE_TRIAL_OPTIONS.map(n => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <span className={HELPER_TEXT}>Once per member lifetime. Not available for guests.</span>
            </label>
          </div>

          <SectionLabel>Age Rules</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 4 }}>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Minimum age</span>
              <NumberInput
                className={FF_INPUT}
                min={0}
                value={f.minimumAge ?? 0}
                onValueChange={v => patch(f.id, { minimumAge: v })}
              />
              {ageErrors.minimumAge && <span className={FIELD_ERROR}>{ageErrors.minimumAge}</span>}
            </label>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Parent must be present (from — to)</span>
              <div className="flex items-center gap-2">
                <NumberInput
                  className={FF_INPUT}
                  min={0}
                  value={f.parentPresentFrom ?? 0}
                  onValueChange={v => patch(f.id, { parentPresentFrom: v })}
                />
                <span>–</span>
                <NumberInput
                  className={FF_INPUT}
                  min={0}
                  value={f.parentPresentTo ?? 0}
                  onValueChange={v => patch(f.id, { parentPresentTo: v })}
                />
              </div>
              {ageErrors.parentPresent && <span className={FIELD_ERROR}>{ageErrors.parentPresent}</span>}
            </label>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Parental consent required (from — to)</span>
              <div className="flex items-center gap-2">
                <NumberInput
                  className={FF_INPUT}
                  min={0}
                  value={f.consentFrom ?? 0}
                  onValueChange={v => patch(f.id, { consentFrom: v })}
                />
                <span>–</span>
                <NumberInput
                  className={FF_INPUT}
                  min={0}
                  value={f.consentTo ?? 0}
                  onValueChange={v => patch(f.id, { consentTo: v })}
                />
              </div>
              {ageErrors.parentalConsent && <span className={FIELD_ERROR}>{ageErrors.parentalConsent}</span>}
            </label>
          </div>
          {ageErrors.ageOverlap && (
            <div className={FIELD_ERROR} style={{ marginBottom: 8 }}>
              {ageErrors.ageOverlap}
            </div>
          )}
          <p className={HELPER_TEXT} style={{ marginBottom: 12 }}>
            Age limits for non-US centres are not yet decided — review before launch outside the US.
          </p>

          <SectionLabel>Booking Rules</SectionLabel>
          <div style={{ marginBottom: 12 }}>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Advance booking (days)</span>
              <NumberInput
                className={FF_INPUT}
                min={0}
                value={f.advanceBookingDays ?? null}
                onValueChange={v => patch(f.id, { advanceBookingDays: v ?? undefined })}
              />
            </label>
          </div>
          <span className={FIELD_LABEL}>Minimum gap between sessions (hours) — per membership plan</span>
          <p className={HELPER_TEXT} style={{ marginTop: 2, marginBottom: 8 }}>
            How long a member on each plan must wait before their next {addonLabel.toLowerCase()} session that same day.
          </p>
          {plans.length === 0 ? (
            <p className={HELPER_TEXT} style={{ marginBottom: 12 }}>
              No membership plans are enabled yet — enable one in the Plans &amp; Pricing step, then come back here.
            </p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              {plans.map(pl => (
                <label key={pl.planId} className="flex flex-col gap-1">
                  <span className={FIELD_LABEL}>{pl.planId.charAt(0).toUpperCase() + pl.planId.slice(1)}</span>
                  <NumberInput
                    className={FF_INPUT}
                    min={0}
                    value={f.gapHoursByPlan?.[pl.planId] ?? 0}
                    onValueChange={v => patch(f.id, { gapHoursByPlan: { ...f.gapHoursByPlan, [pl.planId]: v ?? 0 } })}
                  />
                </label>
              ))}
            </div>
          )}

          <SectionLabel>Access &amp; PINs</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>{addonLabel} PIN active — minutes before slot start</span>
              <NumberInput
                className={FF_INPUT}
                min={0}
                value={f.gymPinBefore ?? 15}
                onValueChange={v => patch(f.id, { gymPinBefore: v })}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Facility PIN (gym-only bookings) — minutes before</span>
              <NumberInput
                className={FF_INPUT}
                min={0}
                value={f.facilityPinBefore ?? 15}
                onValueChange={v => patch(f.id, { facilityPinBefore: v })}
              />
            </label>
          </div>

          <SectionLabel>Induction</SectionLabel>
          <label className="flex items-center gap-1.5 text-[12px] font-medium" style={{ marginBottom: 12 }}>
            <input
              checked={f.inductionRequired ?? true}
              type="checkbox"
              onChange={e => patch(f.id, { inductionRequired: e.target.checked })}
            />
            Induction required before first booking
          </label>

          <SectionLabel>Operating Hours</SectionLabel>
          <OperatingHours f={f} patch={patch} />
          <WizardImageUpload
            facilityCode={facilityCode}
            images={f.images}
            onChange={images => patch(f.id, { images })}
          />
        </>
      );
    }

    if (f.type === 'gaming') {
      const minMins = Number(/^\d+/.exec(f.minSession ?? '')?.[0] ?? 0);
      const maxMins = f.maxSession === 'No limit' ? Infinity : Number(/^\d+/.exec(f.maxSession ?? '')?.[0] ?? 0);
      const sessionInvalid = minMins > 0 && maxMins > 0 && minMins > maxMins;
      return (
        <>
          <SectionLabel>PlayStation setup</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">Number of PS units</span>
              <NumberInput
                className={FF_INPUT}
                min={1}
                value={f.psUnits ?? 0}
                onValueChange={v => patch(f.id, { psUnits: v })}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">
                Charge per hour ({currencySymbol})
              </span>
              <NumberInput
                className={FF_INPUT}
                min={0}
                step={0.01}
                value={f.chargePerHour ?? 0}
                onValueChange={v => patch(f.id, { chargePerHour: v })}
              />
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">Min session</span>
              <select
                className={FF_INPUT}
                value={f.minSession}
                onChange={e => patch(f.id, { minSession: e.target.value })}
              >
                {['30 minutes', '60 minutes', '90 minutes'].map(o => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">Max session</span>
              <select
                className={FF_INPUT}
                value={f.maxSession}
                onChange={e => patch(f.id, { maxSession: e.target.value })}
              >
                {['60 minutes', '120 minutes', '180 minutes', 'No limit'].map(o => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
          </div>
          {sessionInvalid && (
            <div style={{ fontSize: 11, color: '#dc2626', marginTop: -6, marginBottom: 12 }}>
              Min session must be ≤ Max session.
            </div>
          )}

          <SectionLabel>Booking Rules</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            {bookingLimitFields(f)}
          </div>

          <SectionLabel>Access &amp; PINs</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Door PIN active — minutes before slot start</span>
              <NumberInput
                className={FF_INPUT}
                min={0}
                value={f.doorPinBefore ?? 15}
                onValueChange={v => patch(f.id, { doorPinBefore: v })}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Facility PIN (main entrance) — minutes before</span>
              <NumberInput
                className={FF_INPUT}
                min={0}
                value={f.roomFacilityPinBefore ?? 15}
                onValueChange={v => patch(f.id, { roomFacilityPinBefore: v })}
              />
            </label>
          </div>

          <OperatingHours f={f} patch={patch} />
          <WizardImageUpload
            facilityCode={facilityCode}
            images={f.images}
            onChange={images => patch(f.id, { images })}
          />
        </>
      );
    }

    // podcast / meeting / custom-pay-per-slot (addon config and gaming are handled above)
    return (
      <>
        {facilityTypeSelector}
        {roomLabel && (
          <label className="flex flex-col gap-1" style={{ marginBottom: 12 }}>
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">Room name</span>
            <input
              className={FF_INPUT}
              type="text"
              value={f.name}
              onChange={e => patch(f.id, { name: e.target.value })}
            />
          </label>
        )}
        <label className="flex flex-col gap-1" style={{ marginBottom: 12 }}>
          <span className={FIELD_LABEL}>Rules and Guidelines</span>
          <textarea
            className={FF_INPUT}
            placeholder="Cancellation policy, room rules, usage guidelines shown to members and guests…"
            rows={3}
            style={{ resize: 'vertical' }}
            value={f.description ?? ''}
            onChange={e => patch(f.id, { description: e.target.value })}
          />
        </label>
        <SectionLabel>Pricing</SectionLabel>
        <div style={{ marginBottom: 12 }}>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">
              Price per hour ({currencySymbol})
            </span>
            <NumberInput
              className={FF_INPUT}
              min={0}
              placeholder="e.g. 29.95"
              step={0.01}
              value={f.fortnightlyPrice}
              onValueChange={v => patch(f.id, { fortnightlyPrice: v })}
            />
            <span className={HELPER_TEXT}>Charged per hour — a 3-hour booking costs 3 × this price.</span>
          </label>
        </div>

        <SectionLabel>Capacity &amp; Access</SectionLabel>
        <div style={{ marginBottom: 12 }}>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">
              Max hours per booking
            </span>
            <NumberInput
              className={FF_INPUT}
              min={1}
              value={f.maxBookableHours ?? 2}
              onValueChange={v => patch(f.id, { maxBookableHours: v })}
            />
            <span className={HELPER_TEXT}>Longest single booking a member can make. They pick 1 hour up to this.</span>
          </label>
        </div>
        <div style={{ marginBottom: 12 }}>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">Total capacity</span>
            <NumberInput
              className={FF_INPUT}
              min={0}
              value={f.totalCapacity}
              onValueChange={v => patch(f.id, { totalCapacity: v ?? 0 })}
            />
          </label>
        </div>

        <SectionLabel>Guest Access</SectionLabel>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
          <label className="flex flex-col gap-1">
            <span className={FIELD_LABEL}>Extra guest price ({currencySymbol})</span>
            <NumberInput
              className={FF_INPUT}
              min={0}
              step={0.01}
              value={f.guestSessionPrice}
              onValueChange={v => patch(f.id, { guestSessionPrice: v })}
            />
          </label>
        </div>

        <SectionLabel>Booking Rules</SectionLabel>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
          <label className="flex flex-col gap-1">
            <span className={FIELD_LABEL}>Max bookings / day</span>
            <NumberInput
              className={FF_INPUT}
              min={0}
              value={f.maxBookingsPerDay ?? null}
              onValueChange={v => patch(f.id, { maxBookingsPerDay: v ?? undefined })}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={FIELD_LABEL}>Advance booking (days)</span>
            <NumberInput
              className={FF_INPUT}
              min={0}
              value={f.advanceBookingDays ?? null}
              onValueChange={v => patch(f.id, { advanceBookingDays: v ?? undefined })}
            />
          </label>
          {bookingLimitFields(f)}
        </div>

        <SectionLabel>Access &amp; PINs</SectionLabel>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">
              Door PIN active — minutes before slot start
            </span>
            <NumberInput
              className={FF_INPUT}
              min={0}
              value={f.doorPinBefore ?? 15}
              onValueChange={v => patch(f.id, { doorPinBefore: v })}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">
              Facility PIN (main entrance) — minutes before
            </span>
            <NumberInput
              className={FF_INPUT}
              min={0}
              value={f.roomFacilityPinBefore ?? 15}
              onValueChange={v => patch(f.id, { roomFacilityPinBefore: v })}
            />
          </label>
        </div>

        <SectionLabel>Operating Hours</SectionLabel>
        <OperatingHours f={f} patch={patch} />
        <WizardImageUpload facilityCode={facilityCode} images={f.images} onChange={images => patch(f.id, { images })} />
      </>
    );
  };

  return (
    <div>
      <div
        className="rounded-lg border border-[#b3b7d4] bg-[#ecedf4] px-3.5 py-3 text-xs text-[#21295a]"
        style={{ marginBottom: 16 }}
      >
        Enable additional spaces members can book via the app. Each facility shows real-time availability. These are
        optional — you can also configure them after the centre is created.
      </div>

      {PANELS.map(panel => {
        const instances = facilities.filter(f => f.type === panel.type);
        const enabled = instances.length > 0;
        return (
          <div
            key={panel.type}
            style={{ border: '1px solid var(--border)', borderRadius: 10, marginBottom: 10, overflow: 'hidden' }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '13px 16px',
                background: '#fff',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    background: panel.iconBg,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 16,
                    flexShrink: 0,
                  }}
                >
                  <FacilityIcon icon={panel.icon} size={28} />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--navy)' }}>{panel.title}</span>
                    {panel.multi && enabled && (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          background: 'var(--blue-light)',
                          color: 'var(--blue)',
                          borderRadius: 10,
                          padding: '1px 7px',
                        }}
                      >
                        {instances.length} room{instances.length === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--sub)', marginTop: 1 }}>{panel.desc}</div>
                </div>
              </div>
              <label className="relative inline-block h-[22px] w-10 flex-shrink-0 cursor-pointer">
                <input
                  aria-label={`Enable ${panel.title}`}
                  checked={enabled}
                  className="peer sr-only"
                  type="checkbox"
                  onChange={e => toggleType(panel.type, panel.multi, e.target.checked)}
                />
                <span className="absolute inset-0 rounded-full bg-gray-300 transition-colors peer-checked:bg-navy" />
                <span className="absolute left-[3px] top-[3px] h-4 w-4 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)] transition-transform peer-checked:translate-x-[18px]" />
              </label>
            </div>

            {enabled && (
              <div style={{ borderTop: '1px solid var(--border)', background: '#f9fafb' }}>
                {panel.multi ? (
                  <>
                    {instances.map((f, i) => (
                      <div
                        key={f.id}
                        style={{
                          padding: 16,
                          borderTop: i === 0 ? 'none' : '1px solid var(--border)',
                          position: 'relative',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: 8,
                          }}
                        >
                          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--navy)' }}>
                            {panel.title.replace(/s$/, '')} {i + 1}
                          </div>
                          {instances.length > 1 && (
                            <button
                              style={{
                                background: 'none',
                                border: 'none',
                                cursor: 'pointer',
                                color: 'var(--muted)',
                                fontSize: 16,
                              }}
                              type="button"
                              onClick={() => removeRoom(f.id)}
                            >
                              ×
                            </button>
                          )}
                        </div>
                        {renderConfig(f, panel.title)}
                      </div>
                    ))}
                    <div style={{ padding: '10px 16px' }}>
                      <button
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '7px 14px',
                          border: '1.5px dashed var(--border)',
                          borderRadius: 8,
                          background: '#fff',
                          color: 'var(--blue)',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                          width: '100%',
                          justifyContent: 'center',
                        }}
                        type="button"
                        onClick={() => addRoom(panel.type)}
                      >
                        Add another {panel.title.replace(/s$/, '').toLowerCase()}
                      </button>
                    </div>
                  </>
                ) : (
                  <div style={{ padding: 16 }}>{renderConfig(instances[0])}</div>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Custom facilities — anything not covered by the fixed types above. Each one
          is independently added/removed rather than toggled, since there's no single
          fixed slot for them. */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 10, marginBottom: 10, overflow: 'hidden' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '13px 16px',
            background: '#fff',
          }}
        >
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 8,
              background: '#f3f4f6',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
              flexShrink: 0,
            }}
          >
            ✨
          </div>
          <div>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--navy)' }}>Custom Facilities</span>
            <div style={{ fontSize: 11, color: 'var(--sub)', marginTop: 1 }}>
              Anything not covered above — add your own bookable space with its own pricing, capacity & hours.
            </div>
          </div>
        </div>

        {customFacilities.length > 0 && (
          <div style={{ borderTop: '1px solid var(--border)', background: '#f9fafb' }}>
            {customFacilities.map((f, i) => (
              <div
                key={f.id}
                style={{ padding: 16, borderTop: i === 0 ? 'none' : '1px solid var(--border)', position: 'relative' }}
              >
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: -4 }}>
                  <button
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--muted)',
                      fontSize: 16,
                    }}
                    type="button"
                    onClick={() => removeRoom(f.id)}
                  >
                    ×
                  </button>
                </div>
                {renderConfig(f, 'Custom Facility')}
              </div>
            ))}
          </div>
        )}

        <div
          style={{ padding: '10px 16px', borderTop: customFacilities.length > 0 ? 'none' : '1px solid var(--border)' }}
        >
          <button
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              border: '1.5px dashed var(--border)',
              borderRadius: 8,
              background: '#fff',
              color: 'var(--blue)',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              width: '100%',
              justifyContent: 'center',
            }}
            type="button"
            onClick={() => addRoom('custom')}
          >
            Add custom facility
          </button>
        </div>
      </div>
    </div>
  );
};

const OperatingHours: React.FC<{
  f: AdditionalFacility;
  patch: (id: string, p: Partial<AdditionalFacility>) => void;
}> = ({ f, patch }) => (
  <div className="flex flex-col gap-1" style={{ marginBottom: 12 }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">Operating hours</span>
      <label className="flex cursor-pointer items-center gap-1.5">
        <span className="text-[11px] font-medium text-sub">24 Hours</span>
        <span className="relative inline-block h-[18px] w-8 flex-shrink-0">
          <input
            aria-label="Open 24 hours"
            checked={Boolean(f.is24Hours)}
            className="peer sr-only"
            type="checkbox"
            onChange={e =>
              patch(f.id, {
                is24Hours: e.target.checked,
                ...(e.target.checked ? { openTime: '00:00', closeTime: '23:59' } : {}),
              })
            }
          />
          <span className="absolute inset-0 rounded-full bg-gray-300 transition-colors peer-checked:bg-navy" />
          <span className="absolute left-[2px] top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)] transition-transform peer-checked:translate-x-[14px]" />
        </span>
      </label>
    </div>
    {f.is24Hours ? (
      <div style={{ fontSize: 12, color: 'var(--sub)' }}>Open around the clock — no closing hours.</div>
    ) : (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input
          className={FF_INPUT}
          style={{ width: 130 }}
          type="time"
          value={f.openTime}
          onChange={e => patch(f.id, { openTime: e.target.value })}
        />
        <span style={{ fontSize: 12, color: 'var(--sub)' }}>to</span>
        <input
          className={FF_INPUT}
          style={{ width: 130 }}
          type="time"
          value={f.closeTime}
          onChange={e => patch(f.id, { closeTime: e.target.value })}
        />
      </div>
    )}
  </div>
);

export default AdditionalFacilitiesStep;
