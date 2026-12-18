/**
 * Screens at least this wide (px) show the sidebar permanently. Narrower screens — phones and
 * tablets — get the slide-out menu opened from the top bar's menu button.
 *
 * Keep in step with the custom Tailwind `nav` screen (1366px, tailwind.config.js): the
 * sidebar/top-bar classes switch on `nav:`, and the JS in Layout/Sidebar uses this value to auto-close the drawer.
 */
export const SIDEBAR_FIXED_MIN_WIDTH = 1366;
