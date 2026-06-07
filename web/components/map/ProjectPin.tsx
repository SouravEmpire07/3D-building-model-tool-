import type { MapProject } from './MaplibreMap'

export function createProjectPinElement(project: MapProject): HTMLElement {
  const wrapper = document.createElement('div')
  wrapper.className = 'project-pin-wrapper'
  wrapper.style.cssText = 'cursor: pointer; position: relative;'

  const isZero = project.available_count === 0

  wrapper.innerHTML = `
    <div class="project-pin" style="
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      opacity: ${isZero ? '0.5' : '1'};
      transition: transform 0.15s ease, opacity 0.15s ease;
    ">
      <div class="project-pin__bubble" style="
        background: ${isZero ? '#9ca3af' : '#18181b'};
        color: white;
        font-size: 11px;
        font-family: system-ui, sans-serif;
        font-weight: 500;
        letter-spacing: 0.02em;
        padding: 4px 10px;
        border-radius: 20px;
        white-space: nowrap;
        box-shadow: 0 2px 8px rgba(0,0,0,0.25);
        line-height: 1.4;
      ">
        ${project.name}
        ${
          project.available_count > 0
            ? `<span style="
                display: inline-block;
                margin-left: 6px;
                background: #22c55e;
                color: white;
                font-size: 10px;
                padding: 1px 5px;
                border-radius: 10px;
              ">${project.available_count}</span>`
            : ''
        }
      </div>
      <div class="project-pin__stem" style="
        width: 2px;
        height: 8px;
        background: ${isZero ? '#9ca3af' : '#18181b'};
        border-radius: 1px;
      "></div>
      <div class="project-pin__dot" style="
        width: 8px;
        height: 8px;
        background: ${isZero ? '#9ca3af' : '#18181b'};
        border-radius: 50%;
        box-shadow: 0 0 0 3px rgba(24,24,27,0.15);
      "></div>
    </div>
  `

  wrapper.addEventListener('mouseenter', () => {
    const pin = wrapper.querySelector('.project-pin') as HTMLElement
    if (pin) pin.style.transform = 'translateY(-3px) scale(1.05)'
  })
  wrapper.addEventListener('mouseleave', () => {
    const pin = wrapper.querySelector('.project-pin') as HTMLElement
    if (pin) pin.style.transform = ''
  })

  return wrapper
}
