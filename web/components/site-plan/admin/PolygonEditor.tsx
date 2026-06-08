'use client'

import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { useEffect, useRef, useState, useCallback } from 'react'
import { createBrowserClient } from '@/lib/supabase/client'
import { toLeafletCoords, fromLeafletCoords, type PixelCoord } from '@/lib/leaflet-coords'
import type { Database } from '@/types/database'

type PlotStatus = Database['public']['Enums']['plot_status']

export interface PlotRecord {
  id: string
  plot_identifier: string
  polygon_coordinates: number[][] | null
  status: PlotStatus
}

interface PolygonEditorProps {
  projectId: string
  sitePlanImageUrl: string
  sitePlanWidth: number
  sitePlanHeight: number
  initialPlots: PlotRecord[]
}

type Mode = 'VIEW' | 'DRAW' | 'CLOSING' | 'EDIT'

const STATUS_COLORS: Record<PlotStatus, string> = {
  available: '#22c55e',
  booked: '#ef4444',
  blocked: '#9ca3af',
}

function polygonStyle(status: PlotStatus, selected = false): L.PathOptions {
  return {
    color: selected ? '#1d4ed8' : STATUS_COLORS[status],
    weight: selected ? 2.5 : 2,
    opacity: 1,
    fillColor: selected ? '#3b82f6' : STATUS_COLORS[status],
    fillOpacity: selected ? 0.45 : 0.3,
  }
}

const IDENTIFIER_RE = /^[a-zA-Z0-9-]+$/

export default function PolygonEditor({
  projectId,
  sitePlanImageUrl,
  sitePlanWidth,
  sitePlanHeight,
  initialPlots,
}: PolygonEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const polygonLayerRef = useRef<Map<string, L.Polygon>>(new Map())
  const drawGroupRef = useRef<L.LayerGroup | null>(null)
  const editGroupRef = useRef<L.LayerGroup | null>(null)
  // live edit coordinates (updated on each vertex drag)
  const editCoordsRef = useRef<[number, number][]>([])
  // ref mirror of plots for use inside stable effects
  const plotsRef = useRef<PlotRecord[]>(initialPlots)
  // tracks which plot's coords were last loaded so we don't reinit on version bumps
  const prevSelectedIdRef = useRef<string | null>(null)
  const selectedHandleIdxRef = useRef<number | null>(null)

  const [plots, setPlots] = useState<PlotRecord[]>(initialPlots)
  const [mode, setMode] = useState<Mode>('VIEW')
  // [x, y] pixel coords added during DRAW mode
  const [drawVertices, setDrawVertices] = useState<[number, number][]>([])
  const [selectedPlotId, setSelectedPlotId] = useState<string | null>(null)
  const [pendingIdentifier, setPendingIdentifier] = useState('')
  const [pendingPhaseName, setPendingPhaseName] = useState('')
  const [editIdentifier, setEditIdentifier] = useState('')
  const [identifierError, setIdentifierError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null)
  const [selectedHandleIdx, setSelectedHandleIdx] = useState<number | null>(null)
  const [movePolygonMode, setMovePolygonMode] = useState(false)
  // bump to rebuild vertex handles after a point is deleted, without reiniting coords from DB
  const [editVersion, setEditVersion] = useState(0)

  // keep plotsRef in sync
  useEffect(() => { plotsRef.current = plots }, [plots])

  const showToast = useCallback((msg: string, type: 'ok' | 'err') => {
    setToast({ msg, type })
    const id = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(id)
  }, [])

  function validateIdentifier(val: string, excludeId?: string): string | null {
    const v = val.trim()
    if (!v) return 'Identifier is required'
    if (!IDENTIFIER_RE.test(v)) return 'Only alphanumeric characters and hyphens'
    const dup = plotsRef.current.find(
      (p) => p.plot_identifier === v && p.id !== excludeId
    )
    if (dup) return 'Identifier already used in this project'
    return null
  }

  // ─── Map init (runs once) ───────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const bounds: L.LatLngBoundsExpression = [[0, 0], [sitePlanHeight, sitePlanWidth]]

    const map = L.map(containerRef.current, {
      crs: L.CRS.Simple,
      minZoom: -3,
      maxZoom: 3,
      zoomSnap: 0.25,
      attributionControl: false,
      zoomControl: true,
    })

    L.imageOverlay(sitePlanImageUrl, bounds).addTo(map)
    map.fitBounds(bounds, { padding: [20, 20] })

    drawGroupRef.current = L.layerGroup().addTo(map)
    editGroupRef.current = L.layerGroup().addTo(map)

    // Render initial polygons
    plotsRef.current.forEach((plot) => {
      if (!plot.polygon_coordinates?.length) return
      addPolygonToMap(map, plot)
    })

    mapRef.current = map

    return () => {
      mapRef.current?.remove()
      mapRef.current = null
      polygonLayerRef.current.clear()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ─── Helper: add a polygon to map + register click ──────────────────────────
  function addPolygonToMap(map: L.Map, plot: PlotRecord) {
    if (!plot.polygon_coordinates?.length) return
    const coords = toLeafletCoords(plot.polygon_coordinates as PixelCoord[])
    const polygon = L.polygon(coords, polygonStyle(plot.status))
      .addTo(map)
      .bindTooltip(plot.plot_identifier, {
        permanent: true,
        direction: 'center',
        className: 'plot-label',
      })

    polygon.on('click', (e: L.LeafletEvent) => {
      L.DomEvent.stopPropagation(e as L.LeafletMouseEvent)
      setSelectedPlotId(plot.id)
      setMode('EDIT')
    })

    polygonLayerRef.current.set(plot.id, polygon)
    return polygon
  }

  // ─── Cursor style for DRAW mode ──────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return
    containerRef.current.style.cursor = mode === 'DRAW' ? 'crosshair' : ''
  }, [mode])

  // ─── Keyboard shortcuts ──────────────────────────────────────────────────────
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (mode === 'DRAW' || mode === 'CLOSING') cancelDraw()
        else if (mode === 'EDIT') exitEdit()
      }
      if (e.key === 'z' && (e.ctrlKey || e.metaKey) && mode === 'DRAW') {
        e.preventDefault()
        setDrawVertices((prev) => prev.slice(0, -1))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  // ─── Map click handler (DRAW mode) ──────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    function onMapClick(e: L.LeafletMouseEvent) {
      if (mode !== 'DRAW') return
      setDrawVertices((prev) => [...prev, fromLeafletCoords([e.latlng])[0] as [number, number]])
    }

    map.on('click', onMapClick)
    return () => { map.off('click', onMapClick) }
  }, [mode])

  // ─── Draw preview layer ──────────────────────────────────────────────────────
  useEffect(() => {
    const group = drawGroupRef.current
    if (!group) return
    group.clearLayers()

    if (drawVertices.length === 0) return

    // Vertex dots
    drawVertices.forEach(([x, y]) => {
      L.circleMarker([y, x], {
        radius: 5,
        color: '#1d4ed8',
        fillColor: '#3b82f6',
        fillOpacity: 1,
        weight: 2,
      }).addTo(group)
    })

    // Connecting line
    const latLngs = drawVertices.map(([x, y]) => L.latLng(y, x))
    L.polyline(latLngs, { color: '#1d4ed8', weight: 2, dashArray: '6 4' }).addTo(group)

    // Ghost closing line (last → first)
    if (drawVertices.length >= 2) {
      const [fx, fy] = drawVertices[0]
      const [lx, ly] = drawVertices[drawVertices.length - 1]
      L.polyline(
        [[ly, lx], [fy, fx]],
        { color: '#1d4ed8', weight: 1.5, dashArray: '3 5', opacity: 0.5 }
      ).addTo(group)
    }

    // In CLOSING mode, render as a closed preview polygon
    if (mode === 'CLOSING' && drawVertices.length >= 3) {
      group.clearLayers()
      L.polygon(latLngs, {
        color: '#1d4ed8',
        fillColor: '#3b82f6',
        fillOpacity: 0.3,
        weight: 2,
      }).addTo(group)
    }
  }, [drawVertices, mode])

  // ─── EDIT mode: vertex handles + move-polygon overlay ───────────────────────
  useEffect(() => {
    const group = editGroupRef.current
    if (!group) return
    group.clearLayers()

    if (mode !== 'EDIT' || !selectedPlotId) return

    const plot = plotsRef.current.find((p) => p.id === selectedPlotId)
    if (!plot?.polygon_coordinates?.length) return

    const currentMap = mapRef.current!

    // Only reinit coords when plot changes — not on editVersion/mode bumps (preserves in-progress edits)
    if (prevSelectedIdRef.current !== selectedPlotId) {
      prevSelectedIdRef.current = selectedPlotId
      editCoordsRef.current = (plot.polygon_coordinates as number[][]).map(
        ([x, y]) => [x, y] as [number, number]
      )
    }

    const plotId = selectedPlotId

    if (!movePolygonMode) {
      // ── Vertex handle mode ────────────────────────────────────────────────
      const dragState = { idx: -1, moved: false }
      const handles: L.CircleMarker[] = []

      editCoordsRef.current.forEach(([x, y], idx) => {
        const isSelected = selectedHandleIdx === idx
        const handle = L.circleMarker(toLeafletCoords([[x, y]])[0] as L.LatLngExpression, {
          radius: isSelected ? 8 : 6,
          color: isSelected ? '#dc2626' : '#1d4ed8',
          fillColor: isSelected ? '#ef4444' : '#3b82f6',
          fillOpacity: 1,
          weight: 2,
          bubblingMouseEvents: false,
        })

        handle.on('mousedown', (e: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e)
          dragState.idx = idx
          dragState.moved = false
          currentMap.dragging.disable()
        })

        handle.addTo(group)
        handles.push(handle)
      })

      function onMouseMove(e: L.LeafletMouseEvent) {
        if (dragState.idx === -1) return
        dragState.moved = true
        handles[dragState.idx].setLatLng(e.latlng)
        editCoordsRef.current[dragState.idx] = fromLeafletCoords([e.latlng])[0] as [number, number]
        const polygon = polygonLayerRef.current.get(plotId)
        if (polygon) {
          polygon.setLatLngs(editCoordsRef.current.map(([cx, cy]) => L.latLng(cy, cx)))
        }
      }

      function onMouseUp() {
        if (dragState.idx === -1) return
        if (!dragState.moved) {
          // Pure click on handle → toggle selection
          const clickedIdx = dragState.idx
          const next = selectedHandleIdxRef.current === clickedIdx ? null : clickedIdx
          setSelectedHandleIdx(next)
          selectedHandleIdxRef.current = next
        }
        dragState.idx = -1
        currentMap.dragging.enable()
      }

      function onMapClick() {
        // Click on map background → deselect handle
        if (selectedHandleIdxRef.current !== null) {
          setSelectedHandleIdx(null)
          selectedHandleIdxRef.current = null
        }
      }

      currentMap.on('mousemove', onMouseMove)
      currentMap.on('mouseup', onMouseUp)
      currentMap.on('click', onMapClick)

      return () => {
        currentMap.off('mousemove', onMouseMove)
        currentMap.off('mouseup', onMouseUp)
        currentMap.off('click', onMapClick)
        currentMap.dragging.enable()
      }
    } else {
      // ── Move polygon mode ─────────────────────────────────────────────────
      const polygonMaybe = polygonLayerRef.current.get(plotId)
      if (!polygonMaybe) return
      const polygon = polygonMaybe

      const moveState = { active: false, lastLatLng: null as L.LatLng | null }

      const overlay = L.polygon(
        editCoordsRef.current.map(([x, y]) => L.latLng(y, x)),
        { color: '#1d4ed8', weight: 3, fillOpacity: 0.05, bubblingMouseEvents: false, interactive: true }
      ).addTo(group)

      requestAnimationFrame(() => {
        const el = overlay.getElement() as SVGElement | null
        if (el) el.style.cursor = 'grab'
      })

      overlay.on('mousedown', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e)
        moveState.active = true
        moveState.lastLatLng = e.latlng
        currentMap.dragging.disable()
        const el = overlay.getElement() as SVGElement | null
        if (el) el.style.cursor = 'grabbing'
      })

      function onMouseMove(e: L.LeafletMouseEvent) {
        if (!moveState.active || !moveState.lastLatLng) return
        const dLat = e.latlng.lat - moveState.lastLatLng.lat
        const dLng = e.latlng.lng - moveState.lastLatLng.lng
        moveState.lastLatLng = e.latlng
        editCoordsRef.current = editCoordsRef.current.map(
          ([x, y]) => [x + dLng, y + dLat] as [number, number]
        )
        const newLatLngs = editCoordsRef.current.map(([cx, cy]) => L.latLng(cy, cx))
        polygon.setLatLngs(newLatLngs)
        overlay.setLatLngs(newLatLngs)
      }

      function onMouseUp() {
        if (!moveState.active) return
        moveState.active = false
        moveState.lastLatLng = null
        currentMap.dragging.enable()
        const el = overlay.getElement() as SVGElement | null
        if (el) el.style.cursor = 'grab'
      }

      currentMap.on('mousemove', onMouseMove)
      currentMap.on('mouseup', onMouseUp)

      return () => {
        currentMap.off('mousemove', onMouseMove)
        currentMap.off('mouseup', onMouseUp)
        currentMap.dragging.enable()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selectedPlotId, editVersion, movePolygonMode, selectedHandleIdx])

  // ─── Highlight selected polygon ───────────────────────────────────────────────
  useEffect(() => {
    polygonLayerRef.current.forEach((polygon, plotId) => {
      const plot = plotsRef.current.find((p) => p.id === plotId)
      if (!plot) return
      polygon.setStyle(polygonStyle(plot.status, plotId === selectedPlotId))
    })
  }, [selectedPlotId])

  // ─── Reset edit state when selection changes ─────────────────────────────────
  useEffect(() => {
    const plot = plotsRef.current.find((p) => p.id === selectedPlotId)
    if (plot) setEditIdentifier(plot.plot_identifier)
    setIdentifierError(null)
    setConfirmDelete(false)
    setSelectedHandleIdx(null)
    selectedHandleIdxRef.current = null
    setMovePolygonMode(false)
  }, [selectedPlotId])

  // ─── Supabase Realtime: concurrent admin sync ────────────────────────────────
  useEffect(() => {
    const supabase = createBrowserClient()
    const map = mapRef.current

    const channel = supabase
      .channel(`polygon-editor-${projectId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'plots', filter: `project_id=eq.${projectId}` },
        (payload) => {
          const currentMap = mapRef.current
          if (!currentMap) return

          if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id: string }).id
            const poly = polygonLayerRef.current.get(deletedId)
            if (poly) { poly.remove(); polygonLayerRef.current.delete(deletedId) }
            setPlots((prev) => prev.filter((p) => p.id !== deletedId))

          } else if (payload.eventType === 'INSERT') {
            const incoming = payload.new as PlotRecord
            if (!incoming.polygon_coordinates?.length) return
            setPlots((prev) => {
              if (prev.some((p) => p.id === incoming.id)) return prev
              return [...prev, incoming]
            })
            if (!polygonLayerRef.current.has(incoming.id)) {
              const poly = addPolygonToMap(currentMap, incoming)
              if (poly) poly.setStyle(polygonStyle(incoming.status))
            }

          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as PlotRecord
            setPlots((prev) => prev.map((p) => p.id === updated.id ? updated : p))
            const poly = polygonLayerRef.current.get(updated.id)
            if (poly) {
              if (updated.polygon_coordinates?.length) {
                poly.setLatLngs(toLeafletCoords(updated.polygon_coordinates as PixelCoord[]))
              }
              poly.setStyle(polygonStyle(updated.status))
              if (updated.plot_identifier) poly.setTooltipContent(updated.plot_identifier)
            }
          }
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId])

  // ─── Actions ─────────────────────────────────────────────────────────────────

  function enterDrawMode() {
    setSelectedPlotId(null)
    editGroupRef.current?.clearLayers()
    setDrawVertices([])
    setPendingIdentifier('')
    setIdentifierError(null)
    setMode('DRAW')
  }

  function cancelDraw() {
    drawGroupRef.current?.clearLayers()
    setDrawVertices([])
    setPendingIdentifier('')
    setPendingPhaseName('')
    setIdentifierError(null)
    setMode('VIEW')
  }

  function closePolygon() {
    if (drawVertices.length < 3) return
    setMode('CLOSING')
  }

  function exitEdit() {
    editGroupRef.current?.clearLayers()
    const prevId = selectedPlotId
    setSelectedPlotId(null)
    setConfirmDelete(false)
    setSelectedHandleIdx(null)
    selectedHandleIdxRef.current = null
    setMovePolygonMode(false)
    prevSelectedIdRef.current = null
    setMode('VIEW')
    if (prevId) {
      const plot = plotsRef.current.find((p) => p.id === prevId)
      const poly = polygonLayerRef.current.get(prevId)
      if (plot && poly) poly.setStyle(polygonStyle(plot.status))
    }
  }

  function deleteSelectedHandle() {
    const idx = selectedHandleIdx
    if (idx === null || editCoordsRef.current.length <= 3) return
    editCoordsRef.current = editCoordsRef.current.filter((_, i) => i !== idx)
    const polygon = polygonLayerRef.current.get(selectedPlotId!)
    if (polygon) {
      polygon.setLatLngs(editCoordsRef.current.map(([x, y]) => L.latLng(y, x)))
    }
    setSelectedHandleIdx(null)
    selectedHandleIdxRef.current = null
    setEditVersion((v) => v + 1)
  }

  async function handleSaveDraw() {
    const err = validateIdentifier(pendingIdentifier)
    if (err) { setIdentifierError(err); return }

    setSaving(true)
    const supabase = createBrowserClient()

    const { data, error } = await supabase
      .from('plots')
      .insert({
        project_id: projectId,
        plot_identifier: pendingIdentifier.trim(),
        phase_name: pendingPhaseName.trim() || null,
        polygon_coordinates: drawVertices as unknown as Database['public']['Tables']['plots']['Insert']['polygon_coordinates'],
        status: 'available',
      })
      .select('id, plot_identifier, polygon_coordinates, status')
      .single()

    setSaving(false)

    if (error) { showToast(error.message, 'err'); return }

    const newPlot: PlotRecord = {
      id: data.id,
      plot_identifier: data.plot_identifier,
      polygon_coordinates: data.polygon_coordinates as number[][] | null,
      status: data.status,
    }

    setPlots((prev) => [...prev, newPlot])

    const currentMap = mapRef.current
    if (currentMap) {
      drawGroupRef.current?.clearLayers()
      addPolygonToMap(currentMap, newPlot)
    }

    setDrawVertices([])
    setPendingIdentifier('')
    setPendingPhaseName('')
    setMode('VIEW')
    showToast(`Plot ${newPlot.plot_identifier} saved`, 'ok')
  }

  async function handleSaveEdit() {
    if (!selectedPlotId) return
    const err = validateIdentifier(editIdentifier, selectedPlotId)
    if (err) { setIdentifierError(err); return }

    setSaving(true)
    const supabase = createBrowserClient()
    const updatedCoords = [...editCoordsRef.current]

    const { error } = await supabase
      .from('plots')
      .update({
        plot_identifier: editIdentifier.trim(),
        polygon_coordinates: updatedCoords as unknown as Database['public']['Tables']['plots']['Update']['polygon_coordinates'],
      })
      .eq('id', selectedPlotId)

    setSaving(false)

    if (error) { showToast(error.message, 'err'); return }

    const plotId = selectedPlotId
    setPlots((prev) =>
      prev.map((p) =>
        p.id === plotId
          ? { ...p, plot_identifier: editIdentifier.trim(), polygon_coordinates: updatedCoords }
          : p
      )
    )

    const poly = polygonLayerRef.current.get(plotId)
    if (poly) poly.setTooltipContent(editIdentifier.trim())

    showToast('Plot updated', 'ok')
    exitEdit()
  }

  async function handleDeletePlot() {
    if (!selectedPlotId) return
    setSaving(true)
    const supabase = createBrowserClient()

    const { error } = await supabase.from('plots').delete().eq('id', selectedPlotId)
    setSaving(false)

    if (error) { showToast(error.message, 'err'); return }

    const plotId = selectedPlotId
    const poly = polygonLayerRef.current.get(plotId)
    if (poly) { poly.remove(); polygonLayerRef.current.delete(plotId) }
    setPlots((prev) => prev.filter((p) => p.id !== plotId))
    showToast('Plot deleted', 'ok')
    exitEdit()
  }

  const selectedPlot = plots.find((p) => p.id === selectedPlotId)

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="flex h-full">
      {/* Map container */}
      <div className="relative flex-1 bg-gray-100">
        <div ref={containerRef} className="absolute inset-0" />

        {/* Mode badge */}
        <div className="absolute top-3 left-3 z-[1000] bg-white/90 backdrop-blur-sm border border-gray-200 rounded-md px-2.5 py-1 text-xs font-medium text-gray-600 shadow-sm select-none">
          {mode === 'VIEW' && 'View — click a polygon to edit'}
          {mode === 'DRAW' && `Drawing — ${drawVertices.length} vertex${drawVertices.length !== 1 ? 'es' : ''}`}
          {mode === 'CLOSING' && 'Name this plot'}
          {mode === 'EDIT' && (movePolygonMode ? `Moving: ${selectedPlot?.plot_identifier ?? ''}` : `Editing: ${selectedPlot?.plot_identifier ?? ''}`)}
        </div>
      </div>

      {/* Sidebar */}
      <div className="w-64 bg-white border-l border-gray-200 flex flex-col shrink-0 overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-gray-200">
          <h2 className="text-sm font-semibold text-gray-900">Polygon Tool</h2>
          <p className="text-xs text-gray-400 mt-0.5">
            {plots.length} plot{plots.length !== 1 ? 's' : ''} in this project
          </p>
        </div>

        {/* Mode-specific controls */}
        <div className="px-4 py-3 border-b border-gray-200 space-y-2">
          {mode === 'VIEW' && (
            <button
              onClick={enterDrawMode}
              className="w-full px-3 py-1.5 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 transition-colors"
            >
              + New Plot
            </button>
          )}

          {mode === 'DRAW' && (
            <>
              <p className="text-xs text-gray-500">
                {drawVertices.length === 0
                  ? 'Click on the map to add vertices'
                  : `${drawVertices.length} vertex${drawVertices.length !== 1 ? 'es' : ''}. Need at least 3.`}
              </p>
              {drawVertices.length > 0 && (
                <button
                  onClick={() => setDrawVertices((prev) => prev.slice(0, -1))}
                  className="w-full px-3 py-1.5 border border-gray-300 text-gray-700 text-sm rounded-md hover:bg-gray-50 transition-colors"
                >
                  ↩ Undo Last Point
                </button>
              )}
              <button
                onClick={closePolygon}
                disabled={drawVertices.length < 3}
                className="w-full px-3 py-1.5 bg-blue-600 text-white text-sm font-medium rounded-md hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Close & Name
              </button>
              <button
                onClick={cancelDraw}
                className="w-full px-3 py-1.5 border border-gray-300 text-gray-700 text-sm rounded-md hover:bg-gray-50 transition-colors"
              >
                Cancel (Esc)
              </button>
            </>
          )}

          {mode === 'CLOSING' && (
            <>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Plot Identifier
                </label>
                <input
                  type="text"
                  value={pendingIdentifier}
                  onChange={(e) => { setPendingIdentifier(e.target.value); setIdentifierError(null) }}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleSaveDraw() }}
                  placeholder="e.g. P1-01"
                  autoFocus
                  className="w-full px-2.5 py-1.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                />
                {identifierError && (
                  <p className="mt-1 text-xs text-red-600">{identifierError}</p>
                )}
                <p className="mt-1 text-xs text-gray-400">Alphanumeric + hyphens only. Unique per project.</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Phase (optional)
                </label>
                <input
                  type="text"
                  value={pendingPhaseName}
                  onChange={(e) => setPendingPhaseName(e.target.value)}
                  placeholder="e.g. Phase 1"
                  className="w-full px-2.5 py-1.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                />
              </div>
              <button
                onClick={handleSaveDraw}
                disabled={saving || !pendingIdentifier.trim()}
                className="w-full px-3 py-1.5 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {saving ? 'Saving…' : 'Save Plot'}
              </button>
              <button
                onClick={cancelDraw}
                className="w-full px-3 py-1.5 border border-gray-300 text-gray-700 text-sm rounded-md hover:bg-gray-50 transition-colors"
              >
                Cancel (Esc)
              </button>
            </>
          )}

          {mode === 'EDIT' && selectedPlot && (
            <>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Plot Identifier
                </label>
                <input
                  type="text"
                  value={editIdentifier}
                  onChange={(e) => { setEditIdentifier(e.target.value); setIdentifierError(null) }}
                  className="w-full px-2.5 py-1.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                />
                {identifierError && (
                  <p className="mt-1 text-xs text-red-600">{identifierError}</p>
                )}
              </div>

              <div className="flex items-center gap-1.5 text-xs text-gray-500">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: STATUS_COLORS[selectedPlot.status] }}
                />
                <span className="capitalize">{selectedPlot.status}</span>
              </div>

              {/* Sub-mode toggle */}
              <div className="flex gap-1.5">
                <button
                  onClick={() => { setMovePolygonMode(false); setSelectedHandleIdx(null); selectedHandleIdxRef.current = null }}
                  className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    !movePolygonMode ? 'bg-gray-900 text-white' : 'border border-gray-300 text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  Edit Points
                </button>
                <button
                  onClick={() => { setMovePolygonMode(true); setSelectedHandleIdx(null); selectedHandleIdxRef.current = null }}
                  className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    movePolygonMode ? 'bg-gray-900 text-white' : 'border border-gray-300 text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  Move All
                </button>
              </div>

              <p className="text-xs text-gray-400">
                {movePolygonMode
                  ? 'Drag the polygon to reposition it.'
                  : selectedHandleIdx !== null
                    ? `Point ${selectedHandleIdx + 1} selected.`
                    : 'Drag a point to reshape. Click to select.'}
              </p>

              {/* Delete selected point — only when ≥4 vertices remain */}
              {!movePolygonMode && selectedHandleIdx !== null && editCoordsRef.current.length > 3 && (
                <button
                  onClick={deleteSelectedHandle}
                  className="w-full px-3 py-1.5 border border-orange-200 text-orange-700 text-sm rounded-md hover:bg-orange-50 transition-colors"
                >
                  Delete Point {selectedHandleIdx + 1}
                </button>
              )}

              <button
                onClick={handleSaveEdit}
                disabled={saving}
                className="w-full px-3 py-1.5 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-40 transition-colors"
              >
                {saving ? 'Saving…' : 'Save Changes'}
              </button>

              {!confirmDelete ? (
                <button
                  onClick={() => setConfirmDelete(true)}
                  className="w-full px-3 py-1.5 border border-red-200 text-red-600 text-sm rounded-md hover:bg-red-50 transition-colors"
                >
                  Delete Plot
                </button>
              ) : (
                <div className="border border-red-200 rounded-md p-2.5 space-y-1.5 bg-red-50">
                  <p className="text-xs text-red-700 font-medium">
                    Delete &ldquo;{selectedPlot.plot_identifier}&rdquo;? This cannot be undone.
                  </p>
                  <button
                    onClick={handleDeletePlot}
                    disabled={saving}
                    className="w-full px-3 py-1 bg-red-600 text-white text-xs font-medium rounded hover:bg-red-700 disabled:opacity-40 transition-colors"
                  >
                    {saving ? 'Deleting…' : 'Yes, Delete'}
                  </button>
                  <button
                    onClick={() => setConfirmDelete(false)}
                    className="w-full px-3 py-1 border border-red-200 text-red-600 text-xs rounded hover:bg-white transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              )}

              <button
                onClick={exitEdit}
                className="w-full px-3 py-1.5 border border-gray-300 text-gray-700 text-sm rounded-md hover:bg-gray-50 transition-colors"
              >
                Done (Esc)
              </button>
            </>
          )}
        </div>

        {/* Plot list */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">
            Plots
          </p>
          {plots.length === 0 && (
            <p className="text-xs text-gray-400">No plots yet. Draw one!</p>
          )}
          {plots.map((plot) => (
            <button
              key={plot.id}
              onClick={() => {
                setSelectedPlotId(plot.id)
                setMode('EDIT')
                // Pan map to polygon
                const poly = polygonLayerRef.current.get(plot.id)
                if (poly && mapRef.current) mapRef.current.fitBounds(poly.getBounds(), { maxZoom: 2 })
              }}
              className={`w-full text-left px-2.5 py-2 rounded-md mb-0.5 text-sm transition-colors flex items-center gap-2 ${
                selectedPlotId === plot.id
                  ? 'bg-gray-100 font-medium text-gray-900'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: STATUS_COLORS[plot.status] }}
              />
              <span className="truncate">{plot.plot_identifier}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-[9999] px-4 py-2 rounded-md text-sm font-medium text-white shadow-lg ${
            toast.type === 'ok' ? 'bg-gray-900' : 'bg-red-600'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  )
}
