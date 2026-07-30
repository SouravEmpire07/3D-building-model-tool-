// Hover preview card attached to map pin elements (projects + landmarks).
// Styled by .pin-card rules in project-pin.css. The card is a positioned CHILD
// of the marker element — the marker wrapper itself must never be transformed
// (that shifts the MapLibre geo-anchor); only the card animates on :hover.
//
// Placement is DYNAMIC: on every hover the card measures the pin against the
// map container and (a) flips below the pin when there is no room above,
// (b) shifts horizontally (arrow stays on the pin via --shift) so it never
// leaves the visible map area.

interface PinCardOptions {
  /** Photo shown in the card. Lazily loaded on first hover. */
  imageUrl?: string | null
  title: string
  subtitle?: string | null
}

const EDGE_MARGIN = 8
/** Pin-to-card gap (12px) + arrow height, used in the vertical space check. */
const GAP = 20

export function attachPinHoverCard(pinEl: HTMLElement, opts: PinCardOptions) {
  const card = document.createElement('div')
  card.className = 'pin-card'
  card.setAttribute('aria-hidden', 'true')

  const box = document.createElement('div')
  box.className = 'pin-card__box'

  let img: HTMLImageElement | null = null
  if (opts.imageUrl) {
    const media = document.createElement('div')
    media.className = 'pin-card__media'
    img = document.createElement('img')
    img.alt = ''
    img.draggable = false
    img.dataset.src = opts.imageUrl
    media.appendChild(img)
    box.appendChild(media)
  }

  const caption = document.createElement('div')
  caption.className = 'pin-card__caption'
  const title = document.createElement('div')
  title.className = 'pin-card__title'
  title.textContent = opts.title
  caption.appendChild(title)
  if (opts.subtitle) {
    const sub = document.createElement('div')
    sub.className = 'pin-card__sub'
    sub.textContent = opts.subtitle
    caption.appendChild(sub)
  }
  box.appendChild(caption)

  card.appendChild(box)
  pinEl.appendChild(card)

  pinEl.addEventListener('mouseenter', () => {
    // Fetch the photo only when the pin is first hovered — with many pins on
    // screen this avoids downloading every card image upfront.
    if (img && !img.src && img.dataset.src) img.src = img.dataset.src

    // The map container is the real clipping boundary (its wrapper is
    // overflow:hidden), so measure against it rather than the window.
    const mapEl = pinEl.closest('.maplibregl-map') as HTMLElement | null
    const b = mapEl
      ? mapEl.getBoundingClientRect()
      : new DOMRect(0, 0, window.innerWidth, window.innerHeight)
    const pr = pinEl.getBoundingClientRect()
    // visibility:hidden keeps layout, so the hidden card still measures.
    const cardH = card.offsetHeight || 200
    const cardW = card.offsetWidth || 210

    const spaceAbove = pr.top - b.top
    const spaceBelow = b.bottom - pr.bottom
    const below = spaceAbove < cardH + GAP && spaceBelow >= spaceAbove
    card.classList.toggle('pin-card--below', below)

    const centerX = pr.left + pr.width / 2
    const half = cardW / 2
    let shift = 0
    if (centerX - half < b.left + EDGE_MARGIN) {
      shift = b.left + EDGE_MARGIN - (centerX - half)
    } else if (centerX + half > b.right - EDGE_MARGIN) {
      shift = b.right - EDGE_MARGIN - (centerX + half)
    }
    card.style.setProperty('--shift', `${Math.round(shift)}px`)
  })
}
