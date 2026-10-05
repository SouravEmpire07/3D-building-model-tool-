/**
 * The map view's own two colours — the ones MapLibre paint needs as literals
 * and CSS cannot supply.
 *
 * SELECT_COLOR is a SELECTION accent, not an inventory state. The five status
 * colours (`STATUS_COLOR` in types/db) are locked and mean availability; using
 * one of them for "you picked this" would make a highlighted unit read as sold.
 * Azure is the choice because nothing in that palette is blue, so the two
 * languages can never be confused. Mirrored as `--color-accent` inside
 * `.map-cinema` (map-chrome.css) — change both or neither.
 */
export const SELECT_COLOR = '#38b6ff';

/** The mass of a tower below the section plane: quieter than the standing shell. */
export const SECTION_MASS = '#7a8494';
