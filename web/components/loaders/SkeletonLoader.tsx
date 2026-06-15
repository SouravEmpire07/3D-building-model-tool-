'use client'

import React from 'react'

interface Props {
  width?: string | number
  height?: string | number
  borderRadius?: number
  className?: string
  count?: number
  style?: React.CSSProperties
}

export function Skeleton({ width = '100%', height = 16, borderRadius = 4, className = '', style = {} }: Props) {
  return (
    <div
      className={className}
      style={{
        width,
        height,
        borderRadius,
        background: 'var(--n-100)',
        animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        ...style,
      }}
    />
  )
}

export function SkeletonGallery() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <Skeleton width="100%" height={200} borderRadius={8} />
    </div>
  )
}

export function SkeletonSpecs() {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
      {[1, 2, 3, 4].map((i) => (
        <div key={i} style={{ background: 'var(--n-50)', borderRadius: 8, padding: 10 }}>
          <Skeleton width="60%" height={10} borderRadius={4} />
          <Skeleton width="80%" height={14} borderRadius={4} style={{ marginTop: 8 }} />
        </div>
      ))}
    </div>
  )
}

export function SkeletonPricingBreakdown() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {[1, 2, 3].map((i) => (
        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Skeleton width="40%" height={12} borderRadius={4} />
          <Skeleton width="20%" height={12} borderRadius={4} />
        </div>
      ))}
    </div>
  )
}

export function SkeletonDimensions() {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
      {[1, 2, 3, 4].map((i) => (
        <div key={i} style={{ background: 'var(--n-50)', borderRadius: 8, padding: 10 }}>
          <Skeleton width="60%" height={10} borderRadius={4} />
          <Skeleton width="80%" height={14} borderRadius={4} style={{ marginTop: 6 }} />
        </div>
      ))}
    </div>
  )
}

// Inject pulse animation globally
export function SkeletonStyleProvider() {
  return (
    <style>{`
      @keyframes pulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.5; }
      }
    `}</style>
  )
}
