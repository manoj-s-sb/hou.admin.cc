/**
 * Centre Management — async thunks for the doc-bundle endpoints.
 *
 * Thin wrappers over the shared axios instance (`src/services`) that unwrap the
 * Each thunk rejects (via `handleApiError`) on failure so the slice/UI can show
 * a message — there is no seed/mock fallback.
 */
import { createAsyncThunk } from '@reduxjs/toolkit';

import endpoints from '../../constants/endpoints';
import { getLocalUser } from '../../constants/user';
import api from '../../services';
import { handleApiError } from '../../utils/errorUtils';

import type {
  CentreApiStatus,
  CentreBundle,
  CentreCreateRequest,
  CentreListRequest,
  CentreListResponse,
  ContactStatus,
  FacilitiesPatchRequest,
  FacilitySummary,
  LeadEntry,
  WaitlistEntry,
  WaitlistImportResult,
  WaitlistImportRow,
} from './types';

const actorName = (): string | undefined => getLocalUser().name || undefined;

/**
 * Unwrap the API envelope. Most endpoints return `{ data: T }`; a few return `T`
 * directly, so fall back to the raw body. Kept local to this slice (NOT in the
 * axios response interceptor) so it never changes the response shape the app's
 * other ~20 `api` consumers expect.
 */
const unwrap = <T>(res: { data: unknown }): T => {
  const body = res.data as { data?: T } | null;
  return (body?.data ?? (res.data as T)) as T;
};

/**
 * The waitlist/leads endpoints return the standard envelope, but `data` may be
 * either a bare array or a `{ <listKey>, total }` wrapper depending on backend
 * version — unwrap both shapes the same defensive way the other thunks do.
 */
const unwrapList = <T>(data: unknown, keys: string[]): { entries: T[]; total: number } => {
  if (Array.isArray(data)) return { entries: data as T[], total: data.length };
  const obj = (data ?? {}) as Record<string, unknown>;
  const listKey = keys.find(k => Array.isArray(obj[k]));
  const entries = (listKey ? (obj[listKey] as T[]) : []) as T[];
  const total = typeof obj.total === 'number' ? obj.total : entries.length;
  return { entries, total };
};

/** POST /admin/centres/list — paginated facility rows (skip + limit). */
export const getCentres = createAsyncThunk<
  { facilities: FacilitySummary[]; total: number },
  { status?: CentreApiStatus; search?: string; skip: number; limit: number },
  { rejectValue: string }
>('centres/getCentres', async ({ status, search, skip, limit }, { rejectWithValue }) => {
  try {
    const body: CentreListRequest = {
      sort: 'createdAtTs',
      order: 'desc',
      status,
      search: search?.trim() || undefined,
      skip,
      limit,
    };
    const res = await api.post<{ data: CentreListResponse }>(endpoints.centres.centresList, body);
    const data = unwrap<CentreListResponse>(res);
    // Map the API's `stats` rollup onto the `kpi` shape the card reads.
    const facilities = (data.facilities ?? []).map(f => ({
      ...f,
      kpi: f.kpi ?? {
        totalMembers: f.stats?.totalMembers,
        activeMembers: f.stats?.activeMembers,
        bookings30d: f.stats?.totalBookingsLast30Days,
        noShowPct: f.stats?.noShowRatePercent,
        plans: f.stats?.membersByPlan,
        activePlans: f.stats?.activeMembersByPlan,
        tailgates: f.stats?.tailgates,
        openTasks: f.stats?.openTasks,
        // null (not yet configured) is left as-is → card renders "—", not "0%".
        utilisationPct: f.stats?.utilisationPct,
        utilisationStatus: f.stats?.utilisationStatus,
      },
    }));
    return { facilities, total: data.total ?? facilities.length };
  } catch (error) {
    return rejectWithValue(handleApiError(error, 'Failed to fetch centres'));
  }
});

/** POST /admin/centres/details — full doc bundle for one centre. */
export const getCentreDetails = createAsyncThunk<CentreBundle, string, { rejectValue: string }>(
  'centres/getCentreDetails',
  async (code, { rejectWithValue }) => {
    try {
      const res = await api.post<{ data: CentreBundle }>(endpoints.centres.centreDetails, { code });
      return unwrap<CentreBundle>(res);
    } catch (error) {
      return rejectWithValue(
        handleApiError(error, 'Could not load this centre. The details API may not be reachable yet.')
      );
    }
  }
);

/** POST /admin/centres/create — create a centre from the assembled bundle. */
export const createCentre = createAsyncThunk<CentreBundle, CentreCreateRequest, { rejectValue: string }>(
  'centres/createCentre',
  async (payload, { rejectWithValue }) => {
    try {
      const res = await api.post<{ data: CentreBundle }>(endpoints.centres.centreCreate, payload);
      return unwrap<CentreBundle>(res);
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Could not save the centre. Please try again.'));
    }
  }
);

/**
 * POST /admin/centres/update — edit an existing centre (change capacity/plans,
 * flip status, etc).
 *
 * The endpoint keys on `centreId` (accepted as an alias for `code`) and takes the
 * SAME optional bundle parts as /create — `facility` (partial patch, carries
 * `status`), plus `lanes[]`, `memberships[]` and `membershipSalesFlow`, all
 * upserted by deterministic id (matched by code, so nothing duplicates). We send
 * the full payload so capacity (which lives in the sales-flow doc), plan and lane
 * edits all persist — not just the facility fields.
 */
export const updateCentre = createAsyncThunk<
  CentreBundle,
  { payload: CentreCreateRequest; centreId: string },
  { rejectValue: string }
>('centres/updateCentre', async ({ payload, centreId }, { rejectWithValue }) => {
  try {
    const body = { centreId, ...payload };
    const res = await api.post<{ data: CentreBundle }>(endpoints.centres.centreUpdate, body);
    return unwrap<CentreBundle>(res);
  } catch (error) {
    return rejectWithValue(handleApiError(error, 'Could not save the centre. Please try again.'));
  }
});

/**
 * POST /admin/centres/update — the Facilities page's own, narrower edits
 * (General Amenities, add/edit a bookable facility). Same endpoint `updateCentre`
 * uses, but this page never touches lanes/memberships/sales-flow, so it sends
 * only the parts it actually changed rather than the full wizard bundle shape.
 */
export const updateCentreFacilities = createAsyncThunk<CentreBundle, FacilitiesPatchRequest, { rejectValue: string }>(
  'centres/updateCentreFacilities',
  async (payload, { rejectWithValue }) => {
    try {
      const res = await api.post<{ data: CentreBundle }>(endpoints.centres.centreUpdate, payload);
      return unwrap<CentreBundle>(res);
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Could not save. Please try again.'));
    }
  }
);

/**
 * POST /admin/centres/delete — soft-delete a Draft centre: marks the facility
 * doc status="deleted" (deletedAt/deletedBy set) rather than removing
 * anything — the backend already enforces Draft-only, superadmin-only, and
 * excludes a deleted centre from the unfiltered list from here on.
 */
export const deleteCentre = createAsyncThunk<{ centreId: string }, string, { rejectValue: string }>(
  'centres/deleteCentre',
  async (centreId, { rejectWithValue }) => {
    try {
      const res = await api.post<{ data: { centreId: string; deleted: boolean } }>(endpoints.centres.centreDelete, {
        centreId,
      });
      return unwrap<{ centreId: string; deleted: boolean }>(res);
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Could not delete the centre. Please try again.'));
    }
  }
);

/**
 * Upload raw file bytes to a blob write-SAS URL. Same PUT contract the
 * maintenance module uses (see store/maintenance/api.ts's uploadFileToBlob) —
 * duplicated here rather than imported to keep this slice free of a
 * cross-module dependency for one function.
 */
const uploadFileToBlob = async (uploadUrl: string, file: File): Promise<void> => {
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    // See store/maintenance/api.ts's uploadFileToBlob for why this header is
    // required — without it the blob is stored as application/octet-stream.
    headers: { 'x-ms-blob-type': 'BlockBlob', ...(file.type ? { 'x-ms-blob-content-type': file.type } : {}) },
    body: file,
  });
  if (!res.ok) {
    throw new Error(`Image upload failed (${res.status})`);
  }
};

/**
 * Mint a write-SAS URL for a product image, upload the file to it, and return
 * the raw blobName to store on the product (`images`). The backend resolves
 * blobNames to temporary SAS read URLs on every read (see
 * CentreService._resolve_product_images).
 */
export const uploadProductImage = async (facilityCode: string, file: File): Promise<string> => {
  const res = await api.post<{ data: { uploadUrl: string; blobName: string } }>(endpoints.centres.uploadImageUrl, {
    facilityCode,
    fileName: file.name,
    contentType: file.type || undefined,
  });
  const { uploadUrl, blobName } = unwrap<{ uploadUrl: string; blobName: string }>(res);
  await uploadFileToBlob(uploadUrl, file);
  return blobName;
};

/**
 * POST /admin/centres/waitlist — paginated waitlist (promo) entries for a centre.
 *
 * Body keys are validated server-side with `extra="forbid"`, so we send only the
 * documented fields; axios drops `undefined` ones (so "All" omits subscriptionSrc).
 * `registerdVia` keeps the backend's source-data spelling verbatim. `all: true`
 * bypasses pagination and returns every matching row — used by both CSV export
 * and the Waitlist tab's Type filter (whose buckets group several raw
 * subscriptionSrc spellings together, see TYPE_FILTER_KEY, so it filters
 * client-side over the full set rather than one exact server-side value).
 */
export const getCentreWaitlist = createAsyncThunk<
  { entries: WaitlistEntry[]; total: number; page: number; limit: number },
  { facilityCode: string; subscriptionSrc?: string; registerdVia?: string; page: number; limit: number; all?: boolean },
  { rejectValue: string }
>(
  'centres/getCentreWaitlist',
  async ({ facilityCode, subscriptionSrc, registerdVia, page, limit, all }, { rejectWithValue }) => {
    try {
      const res = await api.post<{ data: unknown }>(endpoints.centres.waitlist, {
        facilityCode,
        subscriptionSrc,
        registerdVia,
        page,
        limit,
        all,
      });
      const { entries, total } = unwrapList<WaitlistEntry>(res.data?.data ?? res.data, [
        'items',
        'waitlist',
        'entries',
        'results',
      ]);
      return { entries, total, page, limit };
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to fetch waitlist'));
    }
  }
);

/** POST /admin/centres/leads — paginated lead-activity logs for a centre. */
export const getCentreLeads = createAsyncThunk<
  { entries: LeadEntry[]; total: number; page: number; limit: number },
  { facilityCode: string; action?: string; subscriptionCode?: string; page: number; limit: number; all?: boolean },
  { rejectValue: string }
>(
  'centres/getCentreLeads',
  async ({ facilityCode, action, subscriptionCode, page, limit, all }, { rejectWithValue }) => {
    try {
      const res = await api.post<{ data: unknown }>(endpoints.centres.leads, {
        facilityCode,
        action,
        subscription_code: subscriptionCode,
        page,
        limit,
        all,
      });
      const { entries, total } = unwrapList<LeadEntry>(res.data?.data ?? res.data, [
        'items',
        'leads',
        'entries',
        'results',
      ]);
      return { entries, total, page, limit };
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to fetch leads'));
    }
  }
);

/** POST /admin/centres/waitlist/notes/add — append an admin note, returns the updated entry. */
export const addWaitlistNote = createAsyncThunk<
  WaitlistEntry,
  { facilityCode: string; waitlistId: string; text: string },
  { rejectValue: string }
>('centres/addWaitlistNote', async ({ facilityCode, waitlistId, text }, { rejectWithValue }) => {
  try {
    const res = await api.post<{ data: WaitlistEntry }>(endpoints.centres.waitlistNotesAdd, {
      facilityCode,
      waitlistId,
      text,
      createdByName: actorName(),
    });
    return unwrap<WaitlistEntry>(res);
  } catch (error) {
    return rejectWithValue(handleApiError(error, 'Failed to add note'));
  }
});

/** POST /admin/centres/waitlist/notes/delete — remove an admin note, returns the updated entry. */
export const deleteWaitlistNote = createAsyncThunk<
  WaitlistEntry,
  { facilityCode: string; waitlistId: string; noteId: string },
  { rejectValue: string }
>('centres/deleteWaitlistNote', async ({ facilityCode, waitlistId, noteId }, { rejectWithValue }) => {
  try {
    const res = await api.post<{ data: WaitlistEntry }>(endpoints.centres.waitlistNotesDelete, {
      facilityCode,
      waitlistId,
      noteId,
    });
    return unwrap<WaitlistEntry>(res);
  } catch (error) {
    return rejectWithValue(handleApiError(error, 'Failed to delete note'));
  }
});

/** POST /admin/centres/waitlist/status/update — set the contact status, returns the updated entry. */
export const updateWaitlistStatus = createAsyncThunk<
  WaitlistEntry,
  { facilityCode: string; waitlistId: string; status: ContactStatus; followUpDate?: string },
  { rejectValue: string }
>('centres/updateWaitlistStatus', async ({ facilityCode, waitlistId, status, followUpDate }, { rejectWithValue }) => {
  try {
    const res = await api.post<{ data: WaitlistEntry }>(endpoints.centres.waitlistStatusUpdate, {
      facilityCode,
      waitlistId,
      status,
      // Required by the backend for 'call_back_later'; omitted otherwise.
      ...(followUpDate ? { followUpDate } : {}),
      changedByName: actorName(),
    });
    return unwrap<WaitlistEntry>(res);
  } catch (error) {
    return rejectWithValue(handleApiError(error, 'Failed to update status'));
  }
});

/** POST /admin/centres/waitlist/delete — SOFT delete: the entry stops appearing in
 * /admin/centres/waitlist, but the document itself is untouched in Cosmos. */
export const deleteWaitlistEntry = createAsyncThunk<
  { waitlistId: string },
  { facilityCode: string; waitlistId: string },
  { rejectValue: string }
>('centres/deleteWaitlistEntry', async ({ facilityCode, waitlistId }, { rejectWithValue }) => {
  try {
    await api.post(endpoints.centres.waitlistDelete, { facilityCode, waitlistId, deletedByName: actorName() });
    return { waitlistId };
  } catch (error) {
    return rejectWithValue(handleApiError(error, 'Failed to delete waitlist entry'));
  }
});

/**
 * POST /admin/centres/leads/create — manually add a lead (not backed by the funnel
 * tracker). Backend's CreateLeadRequest (extra="forbid") accepts exactly:
 * facilityCode, name (required), email, phone, planInterest — email and phone are
 * both optional, but the backend rejects a lead with neither.
 */
export const createLead = createAsyncThunk<
  LeadEntry,
  {
    facilityCode: string;
    name: string;
    email?: string;
    phone?: string;
    subscriptionCode?: string;
    /** 'tour' when transferred from the Tour List — shows as "Tour Visitor" in Enquiries. */
    source?: 'tour';
  },
  { rejectValue: string }
>('centres/createLead', async ({ facilityCode, name, email, phone, subscriptionCode, source }, { rejectWithValue }) => {
  try {
    const res = await api.post<{ data: LeadEntry }>(endpoints.centres.leadsCreate, {
      facilityCode,
      name,
      email,
      phone,
      planInterest: subscriptionCode,
      ...(source ? { source } : {}),
    });
    return unwrap<LeadEntry>(res);
  } catch (error) {
    return rejectWithValue(handleApiError(error, 'Failed to add lead'));
  }
});

/**
 * POST /admin/centres/waitlist/import — admin bulk-imports waitlist signups from
 * an external sheet (Waitlist tab "Import from Excel"). Rows whose email already
 * exists (on this centre, or earlier in the same upload) are skipped, not
 * rejected — the response reports what was created vs skipped.
 */
export const bulkImportWaitlist = createAsyncThunk<
  WaitlistImportResult,
  { facilityCode: string; subscriptionSrc: string; eventName?: string; entries: WaitlistImportRow[] },
  { rejectValue: string }
>('centres/bulkImportWaitlist', async ({ facilityCode, subscriptionSrc, eventName, entries }, { rejectWithValue }) => {
  try {
    const res = await api.post<{ data: WaitlistImportResult }>(endpoints.centres.waitlistImport, {
      facilityCode,
      subscriptionSrc,
      eventName,
      entries,
    });
    return unwrap<WaitlistImportResult>(res);
  } catch (error) {
    return rejectWithValue(handleApiError(error, 'Failed to import waitlist entries'));
  }
});

/** POST /admin/centres/leads/notes/add — append an admin note, returns the updated entry. */
export const addLeadNote = createAsyncThunk<
  LeadEntry,
  { facilityCode: string; leadId: string; text: string },
  { rejectValue: string }
>('centres/addLeadNote', async ({ facilityCode, leadId, text }, { rejectWithValue }) => {
  try {
    const res = await api.post<{ data: LeadEntry }>(endpoints.centres.leadsNotesAdd, {
      facilityCode,
      leadId,
      text,
      createdByName: actorName(),
    });
    return unwrap<LeadEntry>(res);
  } catch (error) {
    return rejectWithValue(handleApiError(error, 'Failed to add note'));
  }
});

/** POST /admin/centres/leads/notes/delete — remove an admin note, returns the updated entry. */
export const deleteLeadNote = createAsyncThunk<
  LeadEntry,
  { facilityCode: string; leadId: string; noteId: string },
  { rejectValue: string }
>('centres/deleteLeadNote', async ({ facilityCode, leadId, noteId }, { rejectWithValue }) => {
  try {
    const res = await api.post<{ data: LeadEntry }>(endpoints.centres.leadsNotesDelete, {
      facilityCode,
      leadId,
      noteId,
    });
    return unwrap<LeadEntry>(res);
  } catch (error) {
    return rejectWithValue(handleApiError(error, 'Failed to delete note'));
  }
});

/**
 * POST /admin/centres/leads/delete — permanently remove a manually-added lead.
 * Only manual leads are deletable; funnel-derived ones 404.
 */
export const deleteLead = createAsyncThunk<
  { leadId: string },
  { facilityCode: string; leadId: string },
  { rejectValue: string }
>('centres/deleteLead', async ({ facilityCode, leadId }, { rejectWithValue }) => {
  try {
    await api.post(endpoints.centres.leadsDelete, { facilityCode, leadId });
    return { leadId };
  } catch (error) {
    return rejectWithValue(handleApiError(error, 'Failed to delete lead'));
  }
});

/** POST /admin/centres/leads/status/update — set the contact status, returns the updated entry. */
export const updateLeadStatus = createAsyncThunk<
  LeadEntry,
  { facilityCode: string; leadId: string; status: ContactStatus; followUpDate?: string },
  { rejectValue: string }
>('centres/updateLeadStatus', async ({ facilityCode, leadId, status, followUpDate }, { rejectWithValue }) => {
  try {
    const res = await api.post<{ data: LeadEntry }>(endpoints.centres.leadsStatusUpdate, {
      facilityCode,
      leadId,
      status,
      // Required by the backend for 'call_back_later'; omitted otherwise.
      ...(followUpDate ? { followUpDate } : {}),
      changedByName: actorName(),
    });
    return unwrap<LeadEntry>(res);
  } catch (error) {
    return rejectWithValue(handleApiError(error, 'Failed to update status'));
  }
});
