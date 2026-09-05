import './project-pin.css'
import { attachPinHoverCard } from './pin-hover-card'
import type { MapProject } from './MaplibreMap'

function shortPrice(n: number) {
  if (n >= 10000000) return `₹${(n / 10000000).toFixed(1)} Cr`
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)} L`
  return `₹${n.toLocaleString('en-IN')}`
}

export function createProjectPinElement(project: MapProject, logoWhite: string | null = null): HTMLElement {
  const wrapper = document.createElement('div')
  wrapper.className = `project-pin-wrapper${project.available_count === 0 ? ' zero' : ''}`

  wrapper.innerHTML = `
    <div class="project-pin">
      <div class="project-pin__head">
        ${logoWhite ? `<img class="project-pin__logo" src="${logoWhite}" alt="">` : ''}
      </div>
      ${project.available_count > 0
        ? `<div class="project-pin__badge">${project.available_count}</div>`
        : ''}
    </div>
  `

  const bits = [project.available_count > 0 ? `${project.available_count} plots available` : 'Sold out']
  if (project.starting_price) bits.push(`from ${shortPrice(project.starting_price)}`)
  attachPinHoverCard(wrapper, {
    imageUrl: project.thumbnail_url,
    title: project.name,
    subtitle: bits.join(' · '),
  })

  return wrapper
}
