import React from 'react';

/** Facility icon artwork exported from the Figma mobile-app design (public/assets/facilities/). */
export const GYM_ICON = '/assets/facilities/gym.svg';
export const PODCAST_ICON = '/assets/facilities/podcast.svg';
export const MEETING_ICON = '/assets/facilities/meeting.svg';
export const BATTING_ICON = '/assets/facilities/batting.png';
export const HYBRID_ICON = '/assets/facilities/hybrid.png';

/**
 * A facility's icon: either an image path under /public (artwork exported from Figma) or,
 * for facility types that don't have artwork yet, an emoji. `size` is the displayed square in px.
 */
const FacilityIcon: React.FC<{ icon: string; size: number }> = ({ icon, size }) =>
  icon.startsWith('/') ? (
    <img alt="" height={size} src={icon} style={{ display: 'block' }} width={size} />
  ) : (
    <>{icon}</>
  );

export default FacilityIcon;
