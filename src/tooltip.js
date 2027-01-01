// Leaflet inserts string tooltip content as HTML. Build DOM nodes so names from OpenStreetMap stay plain text.
export function textTooltip(text) {
  const span = document.createElement('span')
  span.textContent = text == null ? '' : String(text)
  return span
}

export function placeTooltip(p) {
  const span = document.createElement('span')
  const title = document.createElement('b')
  title.textContent = p.name
  span.appendChild(title)
  if (p.parks) {
    span.appendChild(document.createElement('br'))
    span.appendChild(document.createTextNode(`${p.parks.length > 1 ? 'Terrain parks' : 'Terrain park'}: ${p.parks.map((k) => k.name).join(', ')}`))
  }
  return span
}
