'use client'

import dynamic from 'next/dynamic'
import type { ComponentProps } from 'react'
import type PolygonEditor from './PolygonEditor'

const PolygonEditorDynamic = dynamic(() => import('./PolygonEditor'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-full text-sm text-gray-400 bg-gray-50">
      Loading editor…
    </div>
  ),
})

type Props = ComponentProps<typeof PolygonEditor>

export default function PolygonEditorWrapper(props: Props) {
  return <PolygonEditorDynamic {...props} />
}
