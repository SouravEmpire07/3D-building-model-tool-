'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createBrowserClient } from '@/lib/supabase/client'
import AdminPlanViewer from '@/components/admin/AdminPlanViewer'
import { nextLandlordColor } from '@/lib/landlords'
import type { SitePlanPlot } from '@/components/site-plan/types'
import type { Tables } from '@/types/database'

type Landlord = Tables<'landlords'>

export interface SiteViewProject {
  id: string
  name: string
  slug: string
  company_id: string
  company_name: string | null
  site_plan_image_url: string | null
  site_plan_width: number | null
  site_plan_height: number | null
}

// Internal "what the clients see" view: pick a project, see its site plan with
// polygons coloured by landlord ownership and the status written on each plot.

export default function SiteViewClient({ projects }: { projects: SiteViewProject[] }) {
  const [selectedId, setSelectedId] = useState(projects[0]?.id ?? '')
  const [plots, setPlots] = useState<SitePlanPlot[]>([])
  const [ownersByPlot, setOwnersByPlot] = useState<Record<string, string[]>>({})
  const [landlords, setLandlords] = useState<Landlord[]>([])
  const [loading, setLoading] = useState(true)
  const [manageOpen, setManageOpen] = useState(false)

  const project = projects.find((p) => p.id === selectedId) ?? null

  // Group the selector by company when a super admin sees several companies.
  const companiesInList = useMemo(() => {
    const m = new Map<string, string>()
    for (const p of projects) m.set(p.company_id, p.company_name ?? 'Company')
    return m
  }, [projects])

  useEffect(() => {
    if (!project) return
    let cancelled = false
    const supabase = createBrowserClient()

    async function load() {
      setLoading(true)
      const [{ data: plotRows }, { data: landlordRows }] = await Promise.all([
        supabase
          .from('plots')
          .select(
            'id, plot_identifier, status, phase_name, polygon_coordinates, width_ft, depth_ft, area_sqft, facing, site_dimension, total_price, cost_per_sqft, survey_number, boundaries_description, tour_360_url'
          )
          .eq('project_id', project!.id),
        supabase.from('landlords').select('*').eq('company_id', project!.company_id).order('name'),
      ])

      const ids = (plotRows ?? []).map((p) => p.id)
      let assignments: { plot_id: string; landlord_id: string }[] = []
      if (ids.length > 0) {
        const { data } = await supabase
          .from('plot_landlords')
          .select('plot_id, landlord_id')
          .in('plot_id', ids)
        assignments = data ?? []
      }

      if (cancelled) return
      const owners: Record<string, string[]> = {}
      for (const a of assignments) (owners[a.plot_id] ??= []).push(a.landlord_id)
      setPlots((plotRows ?? []) as unknown as SitePlanPlot[])
      setLandlords(landlordRows ?? [])
      setOwnersByPlot(owners)
      setLoading(false)
    }

    load()
    return () => { cancelled = true }
  }, [project])

  const mappedCount = useMemo(
    () => plots.filter((p) => Array.isArray(p.polygon_coordinates) && p.polygon_coordinates.length >= 3).length,
    [plots],
  )

  if (projects.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-gray-400">
        <p className="text-sm">No projects yet — create one first.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Top bar: project selector */}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold text-gray-900">Site View</h1>
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="px-3 py-2 border border-gray-300 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-gray-900"
        >
          {companiesInList.size > 1
            ? [...companiesInList.entries()].map(([companyId, companyName]) => (
                <optgroup key={companyId} label={companyName}>
                  {projects
                    .filter((p) => p.company_id === companyId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                </optgroup>
              ))
            : projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
        </select>
        {!loading && (
          <span className="text-xs text-gray-400">
            {plots.length} plots · {mappedCount} mapped
          </span>
        )}
        <div className="flex-1" />
        <button
          onClick={() => setManageOpen((o) => !o)}
          className="px-3 py-2 text-sm font-medium text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
        >
          {manageOpen ? 'Close landlords' : 'Manage landlords'}
        </button>
      </div>

      <p className="text-xs text-gray-400 -mt-2">
        Internal view — plots are coloured by landlord ownership (striped = multiple owners), status is
        written on each plot. Ownership is never shown on the public site.
      </p>

      {manageOpen && project && (
        <LandlordManager
          companyId={project.company_id}
          landlords={landlords}
          onChange={setLandlords}
          onDeleted={(id) =>
            setOwnersByPlot((prev) => {
              const next: Record<string, string[]> = {}
              for (const [plotId, ids] of Object.entries(prev)) {
                const kept = ids.filter((x) => x !== id)
                if (kept.length > 0) next[plotId] = kept
              }
              return next
            })
          }
        />
      )}

      {/* Viewer */}
      <div className="h-[calc(100dvh-230px)] min-h-[480px]">
        {loading ? (
          <div className="w-full h-full flex items-center justify-center rounded-lg border border-gray-200 bg-gray-100 text-sm text-gray-400">
            Loading site plan…
          </div>
        ) : !project?.site_plan_image_url ? (
          <div className="w-full h-full flex flex-col items-center justify-center rounded-lg border border-gray-200 bg-gray-100 text-gray-400">
            <p className="text-sm">This project has no site plan image yet.</p>
            <p className="text-xs mt-1">Upload one from the project settings to use the site view.</p>
          </div>
        ) : mappedCount === 0 ? (
          <div className="w-full h-full flex flex-col items-center justify-center rounded-lg border border-gray-200 bg-gray-100 text-gray-400">
            <p className="text-sm">No plots are mapped onto this site plan yet.</p>
            <p className="text-xs mt-1">Draw plot polygons in the project&apos;s Mapping tool first.</p>
          </div>
        ) : (
          <AdminPlanViewer
            key={project.id}
            projectId={project.id}
            imageUrl={project.site_plan_image_url}
            imgW={project.site_plan_width ?? 1280}
            imgH={project.site_plan_height ?? 840}
            plots={plots}
            ownersByPlot={ownersByPlot}
            landlords={landlords}
          />
        )}
      </div>
    </div>
  )
}

// Inline CRUD for the company's landlords (name + colour). Colour edits are
// debounced so dragging the native colour picker doesn't spam the DB.
function LandlordManager({
  companyId,
  landlords,
  onChange,
  onDeleted,
}: {
  companyId: string
  landlords: Landlord[]
  onChange: (next: Landlord[]) => void
  onDeleted: (id: string) => void
}) {
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const colorTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})

  useEffect(() => {
    const timers = colorTimers.current
    return () => { for (const t of Object.values(timers)) clearTimeout(t) }
  }, [])

  async function addLandlord() {
    const name = newName.trim()
    if (!name) return
    setBusy(true)
    setError(null)
    const supabase = createBrowserClient()
    const { data, error: insertError } = await supabase
      .from('landlords')
      .insert({ company_id: companyId, name, color: nextLandlordColor(landlords) })
      .select()
      .single()
    setBusy(false)
    if (insertError || !data) {
      setError(insertError?.message ?? 'Could not add landlord.')
      return
    }
    onChange([...landlords, data].sort((a, b) => a.name.localeCompare(b.name)))
    setNewName('')
  }

  function setColor(id: string, color: string) {
    onChange(landlords.map((l) => (l.id === id ? { ...l, color } : l)))
    clearTimeout(colorTimers.current[id])
    colorTimers.current[id] = setTimeout(() => {
      const supabase = createBrowserClient()
      supabase.from('landlords').update({ color }).eq('id', id).then(({ error: e }) => {
        if (e) setError(e.message)
      })
    }, 400)
  }

  async function rename(id: string, name: string) {
    const trimmed = name.trim()
    const current = landlords.find((l) => l.id === id)
    if (!current || !trimmed || trimmed === current.name) return
    const supabase = createBrowserClient()
    const { error: e } = await supabase.from('landlords').update({ name: trimmed }).eq('id', id)
    if (e) {
      setError(e.message)
      return
    }
    onChange(
      landlords
        .map((l) => (l.id === id ? { ...l, name: trimmed } : l))
        .sort((a, b) => a.name.localeCompare(b.name)),
    )
  }

  async function remove(id: string) {
    const l = landlords.find((x) => x.id === id)
    if (!l) return
    if (!confirm(`Delete landlord "${l.name}"? Their plot assignments will be removed.`)) return
    const supabase = createBrowserClient()
    const { error: e } = await supabase.from('landlords').delete().eq('id', id)
    if (e) {
      setError(e.message)
      return
    }
    onChange(landlords.filter((x) => x.id !== id))
    onDeleted(id)
  }

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4 space-y-3">
      <p className="text-sm font-semibold text-gray-900">Landlords</p>

      {landlords.length === 0 ? (
        <p className="text-sm text-gray-400">No landlords yet — add the first one below.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {landlords.map((l) => (
            <div
              key={l.id}
              className="flex items-center gap-2 px-3 py-2 border border-gray-200 rounded-md"
            >
              <input
                type="color"
                value={l.color}
                onChange={(e) => setColor(l.id, e.target.value)}
                aria-label={`Colour for ${l.name}`}
                className="w-7 h-7 p-0 border-0 rounded cursor-pointer bg-transparent shrink-0"
              />
              <input
                type="text"
                defaultValue={l.name}
                onBlur={(e) => rename(l.id, e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                className="flex-1 min-w-0 px-2 py-1 text-sm border border-transparent rounded hover:border-gray-200 focus:border-gray-300 focus:outline-none"
              />
              <button
                onClick={() => remove(l.id)}
                aria-label={`Delete ${l.name}`}
                className="text-gray-300 hover:text-red-600 transition-colors text-sm shrink-0"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-2 items-center border-t border-gray-100 pt-3">
        <input
          type="text"
          placeholder="New landlord name"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') addLandlord() }}
          className="flex-1 max-w-xs px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
        />
        <button
          onClick={addLandlord}
          disabled={!newName.trim() || busy}
          className="px-4 py-2 text-sm font-medium text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors disabled:opacity-50"
        >
          {busy ? 'Adding…' : '+ Add'}
        </button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <p className="text-xs text-gray-400">
        Assign landlords to individual plots from each plot&apos;s edit page (Ownership section).
      </p>
    </div>
  )
}
