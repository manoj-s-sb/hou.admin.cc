import type React from 'react';

import type { OverviewSectionName, OverviewSections } from '../../../store/overview/types';

/** The `data` payload of one section. */
export type SectionData<S extends OverviewSectionName> = Extract<OverviewSections[S], { status: 'ok' }>['data'];

/** What every card needs to know about the page it sits on. */
export interface OverviewCtx {
  facilityCode: string;
  /** The chosen day (YYYY-MM-DD, centre-local). */
  date: string;
  isToday: boolean;
  isPast: boolean;
  /** Week / 30 days / Custom: the headline cards count the whole period. */
  isRange: boolean;
  /** Range view: first / last day shown (equal to `date` in the one-day view). */
  rangeFrom: string;
  rangeTo: string;
  /** `/centres/<code>` — prefix for click-through links. */
  base: string;
  /** Opens a member's page (a card row/cell click). */
  openMember: (userId: string) => void;
}

export type CardSize = 'stat' | 'wide' | 'side' | 'half' | 'major' | 'minor' | 'full';

/** Which page view a card belongs to: one chosen day, or a Week / 30 days / Custom range. */
export type ViewMode = 'day' | 'range';

/** One Overview card, as listed in the registry. Adding a card = one entry + one component. */
export interface RegisteredCard {
  key: string;
  title: (ctx: OverviewCtx) => string;
  /** The backend section that feeds the card. */
  section: OverviewSectionName;
  size: CardSize;
  /** Views the card appears in. */
  modes: readonly ViewMode[];
  /** Frontend permission scope — the card is hidden when the user cannot read any of these modules. */
  scope: readonly string[];
  /** Header link ("Open Calendar →"). */
  link?: (ctx: OverviewCtx) => { label: string; to: string };
  /** Rows of skeleton while loading. */
  skeletonLines?: number;
  /** Extra text beside the title (e.g. the alert count). */
  badge?: (data: unknown) => React.ReactNode;
  /** `sections` = every section on the page, for the rare card that reads a neighbour's data. */
  render: (data: unknown, ctx: OverviewCtx, sections: Partial<OverviewSections>) => React.ReactNode;
}

/** Typed authoring helper: `data` is the section's own payload type; erased to the registry type. */
export interface CardDefinition<S extends OverviewSectionName> extends Omit<
  RegisteredCard,
  'section' | 'render' | 'badge'
> {
  section: S;
  badge?: (data: SectionData<S>) => React.ReactNode;
  render: (data: SectionData<S>, ctx: OverviewCtx, sections: Partial<OverviewSections>) => React.ReactNode;
}

export const defineCard = <S extends OverviewSectionName>(def: CardDefinition<S>): RegisteredCard =>
  def as unknown as RegisteredCard;
