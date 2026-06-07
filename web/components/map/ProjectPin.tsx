import './project-pin.css'
import type { MapProject } from './MaplibreMap'

export function createProjectPinElement(project: MapProject): HTMLElement {
  const wrapper = document.createElement('div')
  wrapper.className = 'project-pin-wrapper'

  const isZero = project.available_count === 0
  const unavailableClass = isZero ? ' project-pin--unavailable' : ''

  wrapper.innerHTML = `
    <div class="project-pin${unavailableClass}">
      <div class="project-pin__bubble${isZero ? ' project-pin__bubble--unavailable' : ''}">
        ${project.name}
        ${
          project.available_count > 0
            ? `<span class="project-pin__count-badge">${project.available_count}</span>`
            : ''
        }
      </div>
      <div class="project-pin__stem${isZero ? ' project-pin__stem--unavailable' : ''}"></div>
      <div class="project-pin__dot${isZero ? ' project-pin__dot--unavailable' : ''}"></div>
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
