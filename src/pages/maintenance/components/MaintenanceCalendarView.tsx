/* eslint-disable import/no-duplicates -- date-fns v2's type declarations resolve
   'date-fns' and 'date-fns/locale' to the same typings.d.ts file, which trips the
   resolver's duplicate-import check even though these are two distinct runtime modules. */
import { useMemo, useState } from 'react';

import { format, getDay, parse, startOfWeek } from 'date-fns';
import { enUS } from 'date-fns/locale';
/* eslint-enable import/no-duplicates */
import { Calendar, dateFnsLocalizer, View, Views } from 'react-big-calendar';
import 'react-big-calendar/lib/css/react-big-calendar.css';

import CalendarToolbar from '../../calendar/components/CalendarToolbar';
import { CATEGORY_ORDER, WORK_CATEGORIES, categoryOf } from '../constants';

import type { ScheduleStatus, TaskSchedule } from '../../../store/maintenance/types';

/**
 * Same react-big-calendar + toolbar this app's unified Calendar page uses (see
 * src/pages/calendar/index.tsx) — reused here for visual consistency. Unlike that
 * page, there's no fetch-by-range: "My Schedule" already bulk-loads every schedule
 * for this centre (see loadSchedules in maintenance/index.tsx), so this component
 * is purely a client-side re-bucketing of already-loaded data by scheduledDate —
 * no new API calls, no backend changes.
 */
const locales = { 'en-US': enUS };
const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek: () => startOfWeek(new Date(), { weekStartsOn: 0 }),
  getDay,
  locales,
});

interface RBCEvent {
  id: string;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  resource: TaskSchedule;
}

const STATUS_META: Record<ScheduleStatus, { label: string; color: string }> = {
  pending: { label: 'Pending', color: '#d97706' },
  done: { label: 'Done', color: '#16a34a' },
  overdue: { label: 'Overdue', color: '#dc2626' },
  cleared: { label: 'Missed · cleared', color: '#9ca3af' },
};

interface Props {
  schedules: TaskSchedule[];
  onSelectSchedule: (schedule: TaskSchedule) => void;
}

const MaintenanceCalendarView: React.FC<Props> = ({ schedules, onSelectSchedule }) => {
  const [view, setView] = useState<View>(Views.MONTH);

  const events: RBCEvent[] = useMemo(
    () =>
      schedules
        .filter(s => Boolean(s.scheduledDate))
        .map(s => {
          const start = new Date(`${s.scheduledDate}T00:00:00`);
          // "Any day" tasks span their whole window as a strip.
          const end = s.dueEnd && s.dueEnd > s.scheduledDate ? new Date(`${s.dueEnd}T00:00:00`) : start;
          const mark = s.status === 'done' ? '✓ ' : '';
          return { id: s.id, title: `${mark}${s.template.title}`, start, end, allDay: end > start, resource: s };
        }),
    [schedules]
  );

  const eventPropGetter = (event: RBCEvent) => {
    const r = event.resource;
    // Colour = category. Status: done = tick + faded, overdue = red outline.
    const { color } = WORK_CATEGORIES[categoryOf(r.template)];
    return {
      style: {
        backgroundColor: color,
        borderColor: r.status === 'overdue' ? STATUS_META.overdue.color : color,
        borderWidth: r.status === 'overdue' ? 2 : 1,
        opacity: r.status === 'done' || r.status === 'cleared' ? 0.55 : 1,
      },
    };
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-[12px] font-medium text-gray-600">
        {CATEGORY_ORDER.map(c => (
          <span key={c} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: WORK_CATEGORIES[c].color }}
            />
            {WORK_CATEGORIES[c].label}
          </span>
        ))}
        <span className="text-gray-400">· ✓ done · red outline = overdue</span>
      </div>
      <div className="relative overflow-hidden rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
        <Calendar<RBCEvent>
          popup
          components={{ toolbar: CalendarToolbar }}
          endAccessor="end"
          eventPropGetter={eventPropGetter}
          events={events}
          localizer={localizer}
          startAccessor="start"
          style={{ height: 650 }}
          view={view}
          views={[Views.MONTH, Views.WEEK, Views.DAY]}
          onSelectEvent={event => onSelectSchedule(event.resource)}
          onView={setView}
        />
      </div>
    </div>
  );
};

export default MaintenanceCalendarView;
