'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { createBrowserClient } from '@/lib/supabase/client'
import type { Tables } from '@/types/database'
import { LANDMARK_ICON_SLUGS, LandmarkIcon, landmarkIconLabel } from '@/lib/landmark-icons'

const LandmarkMapPicker = dynamic(() => import('./LandmarkMapPicker'), { ssr: false })

type Landmark = Tables<'landmarks'>

interface LandmarkManagerProps {
  projectId: string
  projectLatitude: number | null
  projectLongitude: number | null
  initialLandmarks: Landmark[]
}

export default function LandmarkManager({
  projectId,
  projectLatitude,
  projectLongitude,
  initialLandmarks,
}: LandmarkManagerProps) {
  const [landmarks, setLandmarks] = useState<Landmark[]>(initialLandmarks)
  const [name, setName] = useState('')
  const [lat, setLat] = useState('')
  const [lng, setLng] = useState('')
  const [icon, setIcon] = useState('poi')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const pendingLat = lat !== '' ? parseFloat(lat) : null
  const pendingLng = lng !== '' ? parseFloat(lng) : null

  async function handleAdd() {
    const latNum = parseFloat(lat)
    const lngNum = parseFloat(lng)

    if (!name.trim()) { setError('Name is required.'); return }
    if (isNaN(latNum) || isNaN(lngNum)) { setError('Valid latitude and longitude are required.'); return }

    setAdding(true)
    setError(null)

    const supabase = createBrowserClient()
    const { data, error: insertError } = await supabase
      .from('landmarks')
      .insert({ project_id: projectId, name: name.trim(), latitude: latNum, longitude: lngNum, icon })
      .select()
      .single()

    setAdding(false)

    if (insertError) {
      setError(insertError.message)
      return
    }

    setLandmarks((prev) => [...prev, data])
    setName('')
    setLat('')
    setLng('')
    setIcon('poi')
  }

  async function handleIconChange(id: string, newIcon: string) {
    setLandmarks((prev) => prev.map((l) => (l.id === id ? { ...l, icon: newIcon } : l)))
    const supabase = createBrowserClient()
    const { error: updateError } = await supabase.from('landmarks').update({ icon: newIcon }).eq('id', id)
    if (updateError) setError(updateError.message)
  }

  async function handleDelete(id: string) {
    setDeletingId(id)
    const supabase = createBrowserClient()
    const { error: deleteError } = await supabase.from('landmarks').delete().eq('id', id)
    setDeletingId(null)

    if (deleteError) {
      setError(deleteError.message)
      return
    }

    setLandmarks((prev) => prev.filter((l) => l.id !== id))
  }

  return (
    <div className="space-y-4">
      {/* Map */}
      <LandmarkMapPicker
        projectLatitude={projectLatitude}
        projectLongitude={projectLongitude}
        landmarks={landmarks}
        pendingLat={pendingLat}
        pendingLng={pendingLng}
        onLocationPick={(pickedLat, pickedLng) => {
          setLat(pickedLat.toFixed(6))
          setLng(pickedLng.toFixed(6))
        }}
      />

      {/* Landmark list */}
      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        {landmarks.length === 0 ? (
          <p className="px-4 py-6 text-sm text-gray-400 text-center">No landmarks added yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="text-left px-4 py-2.5 font-medium text-gray-500">Icon</th>
                <th className="text-left px-4 py-2.5 font-medium text-gray-500">Name</th>
                <th className="text-left px-4 py-2.5 font-medium text-gray-500">Latitude</th>
                <th className="text-left px-4 py-2.5 font-medium text-gray-500">Longitude</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {landmarks.map((lm) => (
                <tr key={lm.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-2.5">
                    <RowIconPicker value={lm.icon} onChange={(v) => handleIconChange(lm.id, v)} />
                  </td>
                  <td className="px-4 py-2.5 text-gray-900">{lm.name}</td>
                  <td className="px-4 py-2.5 text-gray-500 font-mono text-xs">{lm.latitude}</td>
                  <td className="px-4 py-2.5 text-gray-500 font-mono text-xs">{lm.longitude}</td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      onClick={() => handleDelete(lm.id)}
                      disabled={deletingId === lm.id}
                      className="text-xs text-gray-400 hover:text-red-600 transition-colors disabled:opacity-50"
                    >
                      {deletingId === lm.id ? 'Removing…' : 'Remove'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Add form */}
      <div className="bg-gray-50 rounded-lg border border-gray-200 p-4">
        <p className="text-sm font-medium text-gray-700 mb-3">Add Landmark</p>
        <div className="mb-3">
          <p className="text-xs text-gray-500 mb-1.5">Icon — <span className="font-medium text-gray-700">{landmarkIconLabel(icon)}</span></p>
          <IconGrid value={icon} onChange={setIcon} />
        </div>
        <div className="grid grid-cols-3 gap-3 mb-3">
          <input
            type="text"
            placeholder="Name (e.g. ISKCON Temple)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleAdd() }}
            className="col-span-3 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
          />
          <input
            type="number"
            placeholder="Latitude"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
          />
          <input
            type="number"
            placeholder="Longitude"
            value={lng}
            onChange={(e) => setLng(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
          />
          <button
            type="button"
            onClick={handleAdd}
            disabled={adding}
            className="px-4 py-2 text-sm font-medium text-white bg-gray-900 rounded-md hover:bg-gray-800 transition-colors disabled:opacity-50"
          >
            {adding ? 'Adding…' : 'Add'}
          </button>
        </div>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
    </div>
  )
}

function IconGrid({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {LANDMARK_ICON_SLUGS.map((slug) => {
        const active = value === slug
        return (
          <button
            key={slug}
            type="button"
            title={landmarkIconLabel(slug)}
            onClick={() => onChange(slug)}
            className={`flex items-center justify-center w-9 h-9 rounded-md border transition-colors ${
              active ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 bg-white text-gray-500 hover:border-gray-400 hover:text-gray-800'
            }`}
          >
            <LandmarkIcon slug={slug} size={18} />
          </button>
        )
      })}
    </div>
  )
}

function RowIconPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const [positionAbove, setPositionAbove] = useState(false)
  const buttonRef = useState<HTMLButtonElement | null>(null)[0]

  function handleOpen() {
    if (!buttonRef) {
      setOpen(true)
      return
    }
    const rect = buttonRef.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom
    const spaceAbove = rect.top
    const dropdownHeight = 180
    setPositionAbove(spaceBelow < dropdownHeight && spaceAbove > dropdownHeight)
    setOpen(true)
  }

  return (
    <div className="relative">
      <button
        ref={buttonRef as any}
        type="button"
        onClick={handleOpen}
        title={`${landmarkIconLabel(value)} — click to change`}
        className="flex items-center justify-center w-9 h-9 rounded-md border border-gray-200 bg-white text-gray-700 hover:border-gray-400"
      >
        <LandmarkIcon slug={value} size={18} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            className={`absolute z-50 p-2 bg-white border border-gray-200 rounded-lg shadow-2xl w-[200px] ${
              positionAbove ? 'bottom-full mb-1' : 'top-full mt-1'
            }`}
          >
            <IconGrid value={value} onChange={(v) => { onChange(v); setOpen(false) }} />
          </div>
        </>
      )}
    </div>
  )
}
