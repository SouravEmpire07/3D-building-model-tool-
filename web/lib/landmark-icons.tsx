// Shared landmark icon set — used by the admin picker, the public map pins, and
// the site-plan/plot popups. Icons are inline stroke SVGs (no deps, no emoji);
// each entry stores the inner markup so the same paths render both in React
// (<LandmarkIcon>) and as a raw DOM string (createLandmarkPinElement).

import { attachPinHoverCard } from '@/components/map/pin-hover-card'

export type LandmarkIconSlug =
  | 'hospital'
  | 'school'
  | 'shopping'
  | 'airport'
  | 'hill'
  | 'restaurant'
  | 'park'
  | 'worship'
  | 'bank'
  | 'transit'
  | 'fuel'
  | 'poi'

interface IconDef {
  label: string
  paths: string
}

export const LANDMARK_ICONS: Record<LandmarkIconSlug, IconDef> = {
  hospital: {
    label: 'Hospital',
    paths:
      '<path d="M4 21V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13"/><path d="M2 21h20"/><path d="M12 9v6"/><path d="M9 12h6"/>',
  },
  school: {
    label: 'School',
    paths:
      '<path d="M22 10 12 5 2 10l10 5 10-5Z"/><path d="M6 12v5c0 1 2.7 3 6 3s6-2 6-3v-5"/>',
  },
  shopping: {
    label: 'Shopping',
    paths:
      '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  },
  airport: {
    label: 'Airport',
    paths:
      '<path d="M17.8 19.2 16 11l3.5-3.5a2.1 2.1 0 0 0-3-3L13 8 4.8 6.2a1 1 0 0 0-.9 1.6l3.4 4-2.1 2.1-1.9-.5a.8.8 0 0 0-.8 1.3l3.6 3.6a.8.8 0 0 0 1.3-.8l-.5-1.9 2.1-2.1 4 3.4a1 1 0 0 0 1.6-.9Z"/>',
  },
  hill: {
    label: 'Hill / Viewpoint',
    paths: '<path d="m8 3 4 8 5-5 5 14H2L8 3z"/>',
  },
  restaurant: {
    label: 'Restaurant / Food',
    paths:
      '<path d="M4 3v7a2 2 0 0 0 4 0V3"/><path d="M6 11v10"/><path d="M16 3c-1.5 0-3 1.5-3 5s1.5 4 3 4v9"/>',
  },
  park: {
    label: 'Park / Nature',
    paths:
      '<path d="M12 2 7 9h3l-4 6h5v5h2v-5h5l-4-6h3L12 2Z"/>',
  },
  worship: {
    label: 'Temple / Worship',
    paths:
      '<path d="M12 2c1 2 3 3 3 5a3 3 0 0 1-6 0c0-2 2-3 3-5Z"/><path d="M5 22V11l7-3 7 3v11"/><path d="M3 22h18"/>',
  },
  bank: {
    label: 'Bank / ATM',
    paths:
      '<path d="M3 10 12 4l9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8"/><path d="M2 21h20"/>',
  },
  transit: {
    label: 'Transit / Bus',
    paths:
      '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9H4Z"/><path d="M4 15h16v2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z"/><path d="M4 9h16"/><path d="M7.5 18.5h.01"/><path d="M16.5 18.5h.01"/>',
  },
  fuel: {
    label: 'Fuel',
    paths:
      '<path d="M3 22V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v17"/><path d="M2 22h13"/><path d="M5 10h6"/><path d="M14 8l3 3v6a2 2 0 0 0 4 0V9l-3-3"/>',
  },
  poi: {
    label: 'Point of Interest',
    paths:
      '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  },
}

export const LANDMARK_ICON_SLUGS = Object.keys(LANDMARK_ICONS) as LandmarkIconSlug[]

export function isLandmarkIcon(value: string | null | undefined): value is LandmarkIconSlug {
  return !!value && value in LANDMARK_ICONS
}

export function normalizeIcon(value: string | null | undefined): LandmarkIconSlug {
  return isLandmarkIcon(value) ? value : 'poi'
}

export function landmarkIconLabel(value: string | null | undefined): string {
  return LANDMARK_ICONS[normalizeIcon(value)].label
}

/** React icon — inherits color via `currentColor`. */
export function LandmarkIcon({
  slug,
  size = 18,
  strokeWidth = 1.8,
  className,
}: {
  slug: string | null | undefined
  size?: number
  strokeWidth?: number
  className?: string
}) {
  const def = LANDMARK_ICONS[normalizeIcon(slug)]
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: def.paths }}
    />
  )
}

/**
 * Build a styled teardrop marker element for a maplibregl.Marker.
 * Styled via .landmark-pin CSS classes in project-pin.css (same file that
 * styles .project-pin-wrapper). The outer wrapper never transforms so the
 * MapLibre anchor stays fixed at the pin tip; only the inner assembly scales
 * on hover via CSS — identical pattern to the project pin.
 *
 * opts.customIconUrl replaces the built-in stroke SVG with an uploaded
 * favicon-style image; opts.imageUrl attaches a hover preview card.
 */
export function createLandmarkPinElement(
  slug: string | null | undefined,
  label: string,
  opts?: { customIconUrl?: string | null; imageUrl?: string | null }
): HTMLElement {
  const def = LANDMARK_ICONS[normalizeIcon(slug)]
  const el = document.createElement('div')
  el.className = 'landmark-pin'
  el.title = label
  el.setAttribute('role', 'img')
  el.setAttribute('aria-label', label)
  el.innerHTML = `
    <div class="landmark-pin__inner">
      <div class="landmark-pin__head">
        <span class="landmark-pin__icon">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round">${def.paths}</svg>
        </span>
      </div>
    </div>`

  // Custom uploaded icon — swap it in via DOM (not innerHTML interpolation) so
  // the stored URL can never break out of the markup. The __icon span already
  // counter-rotates its content, so the img itself carries no transform.
  if (opts?.customIconUrl) {
    const iconSpan = el.querySelector('.landmark-pin__icon')
    if (iconSpan) {
      iconSpan.innerHTML = ''
      const img = document.createElement('img')
      img.className = 'landmark-pin__custom'
      img.src = opts.customIconUrl
      img.alt = ''
      img.draggable = false
      iconSpan.appendChild(img)
    }
  }

  if (opts?.imageUrl) {
    attachPinHoverCard(el, { imageUrl: opts.imageUrl, title: label })
  }

  return el
}
