/**
 * Glyphs for the landmark categories the admin can choose from.
 *
 * The keys MUST match `LANDMARK_ICONS` in `components/admin/LandmarkManager.tsx`
 * — that list is what gets written to `landmarks.icon`, and this is what reads
 * it back. An unknown or null icon degrades to `poi` rather than rendering an
 * empty pin.
 *
 * Each entry stores the inner SVG markup so the same paths can be rendered both
 * through React (<LandmarkIcon>) and as a raw string into an imperative MapLibre
 * marker element. Stroke icons on `currentColor`, 24×24 box, no dependencies.
 */

export type LandmarkIconKey =
  | 'school' | 'college' | 'hospital' | 'metro' | 'railway' | 'airport'
  | 'mall' | 'market' | 'park' | 'tech_park' | 'office' | 'highway'
  | 'temple' | 'hotel' | 'bank' | 'poi';

interface Glyph { label: string; paths: string }

export const LANDMARK_GLYPHS: Record<LandmarkIconKey, Glyph> = {
  school: {
    label: 'School',
    paths: '<path d="M22 10 12 5 2 10l10 5 10-5Z"/><path d="M6 12v5c0 1 2.7 3 6 3s6-2 6-3v-5"/>',
  },
  college: {
    label: 'College',
    paths: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/><path d="M9 7h7"/>',
  },
  hospital: {
    label: 'Hospital',
    paths: '<path d="M4 21V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13"/><path d="M2 21h20"/><path d="M12 9v6"/><path d="M9 12h6"/>',
  },
  metro: {
    label: 'Metro',
    paths: '<rect x="5" y="3" width="14" height="13" rx="3"/><path d="M5 10h14"/><path d="M8.5 13.5h.01"/><path d="M15.5 13.5h.01"/><path d="M8 16l-2.5 5"/><path d="M16 16l2.5 5"/><path d="M9 21h6"/>',
  },
  railway: {
    label: 'Railway',
    paths: '<path d="M6 3v18"/><path d="M18 3v18"/><path d="M6 7h12"/><path d="M6 12h12"/><path d="M6 17h12"/><path d="M2 21h20"/>',
  },
  airport: {
    label: 'Airport',
    paths: '<path d="M17.8 19.2 16 11l3.5-3.5a2.1 2.1 0 0 0-3-3L13 8 4.8 6.2a1 1 0 0 0-.9 1.6l3.4 4-2.1 2.1-1.9-.5a.8.8 0 0 0-.8 1.3l3.6 3.6a.8.8 0 0 0 1.3-.8l-.5-1.9 2.1-2.1 4 3.4a1 1 0 0 0 1.6-.9Z"/>',
  },
  mall: {
    label: 'Mall',
    paths: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  },
  market: {
    label: 'Market',
    paths: '<path d="m3 9 1.5-5h15L21 9"/><path d="M4 9v11a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9"/><path d="M3 9h18"/><path d="M9 21v-6h6v6"/>',
  },
  park: {
    label: 'Park',
    paths: '<path d="M12 2 7 9h3l-4 6h5v5h2v-5h5l-4-6h3L12 2Z"/>',
  },
  tech_park: {
    label: 'Tech park',
    paths: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  },
  office: {
    label: 'Office',
    paths: '<path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17"/><path d="M2 21h20"/><path d="M9 7h.01M15 7h.01M9 11h.01M15 11h.01M9 15h.01M15 15h.01"/>',
  },
  highway: {
    label: 'Highway',
    paths: '<path d="M7 22 10 2"/><path d="M17 22 14 2"/><path d="M12 5v3M12 11v3M12 17v3"/>',
  },
  temple: {
    label: 'Place of worship',
    paths: '<path d="M12 2c1 2 3 3 3 5a3 3 0 0 1-6 0c0-2 2-3 3-5Z"/><path d="M5 22V11l7-3 7 3v11"/><path d="M3 22h18"/>',
  },
  hotel: {
    label: 'Hotel',
    paths: '<path d="M2 20v-9a1 1 0 0 1 1-1h13a5 5 0 0 1 5 5v5"/><path d="M2 16h20"/><path d="M2 10V6"/><circle cx="7" cy="13" r="2"/>',
  },
  bank: {
    label: 'Bank',
    paths: '<path d="M3 10 12 4l9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8"/><path d="M2 21h20"/>',
  },
  poi: {
    label: 'Landmark',
    paths: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  },
};

export function normalizeLandmarkIcon(value: string | null | undefined): LandmarkIconKey {
  return value && value in LANDMARK_GLYPHS ? (value as LandmarkIconKey) : 'poi';
}

export function landmarkIconLabel(value: string | null | undefined): string {
  return LANDMARK_GLYPHS[normalizeLandmarkIcon(value)].label;
}

/** Inherits colour through `currentColor`. */
export function LandmarkIcon({
  icon, size = 16, strokeWidth = 1.7, className,
}: {
  icon: string | null | undefined;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  const glyph = LANDMARK_GLYPHS[normalizeLandmarkIcon(icon)];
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
      dangerouslySetInnerHTML={{ __html: glyph.paths }}
    />
  );
}
