declare module 'pannellum' {
  interface ViewerConfig {
    type?: 'equirectangular' | 'cubemap' | 'multires'
    panorama?: string
    autoLoad?: boolean
    autoRotate?: number
    compass?: boolean
    showFullscreenCtrl?: boolean
    showZoomCtrl?: boolean
    showControls?: boolean
    hfov?: number
    minHfov?: number
    maxHfov?: number
    pitch?: number
    yaw?: number
    [key: string]: unknown
  }

  interface Viewer {
    destroy(): void
    getPitch(): number
    getYaw(): number
    getHfov(): number
    on(type: string, fn: () => void): Viewer
    off(type: string, fn: () => void): Viewer
  }

  function viewer(container: string | HTMLElement, config: ViewerConfig): Viewer
}
