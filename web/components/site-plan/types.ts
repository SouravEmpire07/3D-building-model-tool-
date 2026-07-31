// Shared shapes for the dedicated site-plan view + plot popup.

export type PlotStatus = 'available' | 'booked' | 'sold' | 'blocked' | 'negotiation'

export interface SiteDimension {
  north_ft?: number | null
  south_ft?: number | null
  east_ft?: number | null
  west_ft?: number | null
}

export interface SitePlanPlot {
  id: string
  plot_identifier: string
  status: PlotStatus
  phase_name: string | null
  polygon_coordinates: [number, number][] | null
  width_ft: number | null
  depth_ft: number | null
  area_sqft: number | null
  facing: string | null
  site_dimension: SiteDimension | null
  total_price: number | null
  cost_per_sqft: number | null
  survey_number: string | null
  boundaries_description: string | null
  tour_360_url: string | null
}

export interface SitePlanProject {
  id: string
  name: string
  slug: string
  imageUrl: string | null
  imgW: number
  imgH: number
  brochureUrl: string | null
}

export function dimensionKey(w: number | null, d: number | null): string | null {
  if (w == null || d == null) return null
  return `${w}x${d}`
}
