import './project-pin.css'
import type { MapProject } from './MaplibreMap'

export function createProjectPinElement(project: MapProject, logoWhite = '/logo-white.png'): HTMLElement {
  const wrapper = document.createElement('div')
  wrapper.className = `project-pin-wrapper${project.available_count === 0 ? ' zero' : ''}`

  wrapper.innerHTML = `
    <div class="project-pin">
      <div class="project-pin__head">
        <img class="project-pin__logo" src="${logoWhite}" alt="">
      </div>
      ${project.available_count > 0
        ? `<div class="project-pin__badge">${project.available_count}</div>`
        : ''}
    </div>
  `

  return wrapper
}
