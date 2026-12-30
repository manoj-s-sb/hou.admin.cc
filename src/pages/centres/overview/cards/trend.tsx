import React, { useMemo } from 'react';

import { EVENT_TYPE_CONFIG } from '../../../../store/calendar/eventTypeConfig';
import BarChart from '../../../reports/components/BarChart';
import { formatDay } from '../utils';

import type { BookingsTrendSection } from '../../../../store/overview/types';

/** Stacked bookings per day — lane slots + tours + inductions in the Calendar's own colours. */
export const BookingsTrendCard: React.FC<{ data: BookingsTrendSection }> = ({ data }) => {
  const rows = useMemo(
    () =>
      data.days.map(d => ({
        label: `${formatDay(d.date).replace(/^\w+, /, '')}${d.date === data.today ? ' (today)' : ''}`,
        [EVENT_TYPE_CONFIG.booking.label]: d.lane,
        [EVENT_TYPE_CONFIG.tour.label]: d.tour,
        [EVENT_TYPE_CONFIG.induction.label]: d.induction,
      })),
    [data]
  );
  const total = data.days.reduce((n, d) => n + d.lane + d.tour + d.induction, 0);
  if (total === 0) return <p className="m-0 py-10 text-center text-[13px] text-muted">No bookings in this period</p>;

  const bars = [
    {
      key: EVENT_TYPE_CONFIG.booking.label,
      name: EVENT_TYPE_CONFIG.booking.label,
      color: EVENT_TYPE_CONFIG.booking.color,
      stackId: 'b',
    },
    ...(data.hasTours
      ? [
          {
            key: EVENT_TYPE_CONFIG.tour.label,
            name: EVENT_TYPE_CONFIG.tour.label,
            color: EVENT_TYPE_CONFIG.tour.color,
            stackId: 'b',
          },
        ]
      : []),
    ...(data.hasInductions
      ? [
          {
            key: EVENT_TYPE_CONFIG.induction.label,
            name: EVENT_TYPE_CONFIG.induction.label,
            color: EVENT_TYPE_CONFIG.induction.color,
            stackId: 'b',
          },
        ]
      : []),
  ];
  return <BarChart hideZeroSeriesInTooltip showLegend bars={bars} data={rows} height={260} xKey="label" />;
};
