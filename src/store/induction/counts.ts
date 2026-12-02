import endpoints from '../../constants/endpoints';
import api from '../../services';

export interface BookingCountsQuery {
  /** 'tourbooking' | 'inductionbooking' */
  type: string;
  /** Exact day (YYYY-MM-DD). Leave empty to use startDate/endDate. */
  date?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  facilityCode?: string;
}

const buildPayload = (q: BookingCountsQuery, status: string, page: number, limit: number) => {
  const payload: Record<string, unknown> = { type: q.type, page, limit };
  if (q.date) {
    payload.date = q.date;
  } else if (q.startDate && q.endDate) {
    payload.startDate = q.startDate;
    payload.endDate = q.endDate;
  }
  if (q.search?.trim()) payload.search = q.search.trim();
  if (status) payload.status = status;
  if (q.facilityCode) payload.facilityCode = q.facilityCode;
  return payload;
};

/** Total bookings matching the query for one backend status ('' = every status).
 * Asks for a single row — only the response's `total` is used. Never touches
 * Redux, so it can't disturb the list the table is showing. */
export const fetchBookingTotal = async (q: BookingCountsQuery, status: string): Promise<number> => {
  const res = await api.post(endpoints.induction.list, buildPayload(q, status, 1, 1));
  return Number(res?.data?.data?.total ?? 0);
};

/** Counts the 'completed' rows that satisfy `predicate` by paging through them
 * (backend caps a page at 100). Used for splits the backend can't filter on
 * itself, e.g. Induction's "Partial Completed". Bounded to `maxPages` pages. */
export const countCompletedWhere = async <T>(
  q: BookingCountsQuery,
  predicate: (row: T) => boolean,
  maxPages = 20
): Promise<number> => {
  let count = 0;
  for (let page = 1; page <= maxPages; page += 1) {
    // eslint-disable-next-line no-await-in-loop
    const res = await api.post(endpoints.induction.list, buildPayload(q, 'completed', page, 100));
    const data = res?.data?.data;
    const rows: T[] = data?.bookings ?? [];
    count += rows.filter(predicate).length;
    if (page * 100 >= Number(data?.total ?? 0) || rows.length === 0) break;
  }
  return count;
};
