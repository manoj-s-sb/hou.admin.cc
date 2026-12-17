import { useCallback, useEffect, useState } from 'react';

import endpoints from '../constants/endpoints';
import api from '../services';

import { LoaderSpinner } from './Loader';

export interface InboxLink {
  /** Portal route to open, e.g. /centres/BLR01/wallet */
  path?: string;
  /** Tab of the bell panel to open, e.g. "approvals" */
  tab?: string;
}

interface InboxItem {
  id: string;
  title: string;
  body: string;
  category: string;
  link?: InboxLink | null;
  createdAt: string;
  readAt?: string | null;
}

interface InboxPanelProps {
  /** Called after anything is marked read so the bell badge can refresh. */
  onChanged?: () => void;
  /** Called when an item with a link is clicked. */
  onOpenLink?: (link: InboxLink) => void;
}

const timeAgo = (iso: string) => {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  return new Date(iso).toLocaleDateString();
};

/** The signed-in user's own notifications — anything the portal wants them to see. */
const InboxPanel = ({ onChanged, onOpenLink }: InboxPanelProps) => {
  const [items, setItems] = useState<InboxItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

  const load = useCallback(() => {
    setIsLoading(true);
    api
      .post(endpoints.inbox.list, { limit: 50 })
      .then(res => {
        setItems((res.data?.data?.notifications as InboxItem[]) ?? []);
        setUnread(Number(res.data?.data?.unreadCount) || 0);
      })
      .catch(() => setItems([]))
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = (payload: { ids?: string[]; markAll?: boolean }) =>
    api
      .post(endpoints.inbox.markRead, payload)
      .then(() => {
        load();
        onChanged?.();
      })
      .catch(() => undefined);

  const open = (item: InboxItem) => {
    if (!item.readAt) markRead({ ids: [item.id] });
    if (item.link && (item.link.path || item.link.tab)) onOpenLink?.(item.link);
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[12px] font-medium text-gray-500">{unread > 0 ? `${unread} unread` : 'All caught up'}</p>
        {unread > 0 && (
          <button
            className="text-[12px] font-semibold text-[#21295A] hover:underline"
            type="button"
            onClick={() => markRead({ markAll: true })}
          >
            Mark all read
          </button>
        )}
      </div>

      {isLoading && items.length === 0 && (
        <div className="flex justify-center py-10">
          <LoaderSpinner size="sm" />
        </div>
      )}

      {!isLoading && items.length === 0 && (
        <div className="rounded-xl border border-gray-100 bg-white px-6 py-10 text-center shadow-sm">
          <p className="text-[14px] font-semibold text-[#21295A]">No notifications yet</p>
          <p className="mt-1 text-[12px] text-gray-500">Updates for you will show up here for 30 days.</p>
        </div>
      )}

      <div className="space-y-2">
        {items.map(item => (
          <button
            key={item.id}
            className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition hover:border-[#21295A]/40 ${
              item.readAt ? 'border-gray-100 bg-white' : 'border-[#21295A]/20 bg-[#21295A]/[0.04]'
            }`}
            type="button"
            onClick={() => open(item)}
          >
            <span
              className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${item.readAt ? 'bg-transparent' : 'bg-red-500'}`}
            />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-[#21295A]">{item.title}</span>
              {item.body && <span className="mt-0.5 block text-[12px] text-gray-600">{item.body}</span>}
              <span className="mt-1 block text-[11px] text-gray-400">{timeAgo(item.createdAt)}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};

export default InboxPanel;
