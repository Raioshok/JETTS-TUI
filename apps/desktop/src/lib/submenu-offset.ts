/**
 * A submenu opens beside its menu, where a phone has no room left. Lay it over
 * the menu instead.
 */
export const submenuOffset = (beside = 0): number => (document.documentElement.hasAttribute('data-phone') ? -200 : beside)
