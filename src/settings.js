import { SCHEMA, deviceDefaults, saveConfig } from './config.js'

// Builds the settings panel from SCHEMA. onLive(key) fires on every change; onApply() when
// terrain-affecting settings need a regenerated mountain.
export function buildSettings(root, cfg, { onLive, onApply, onClose }) {
  let dirty = false
  const body = root.querySelector('.panel-body')
  const applyBtn = root.querySelector('#apply')
  const inputs = {}

  const render = () => {
    body.innerHTML = ''
    for (const item of SCHEMA) {
      if (item.group) {
        const h = document.createElement('h3')
        h.textContent = item.group
        body.appendChild(h)
        continue
      }
      const row = document.createElement('label')
      row.className = 'row'
      const name = document.createElement('span')
      name.textContent = item.label
      let input
      if (item.type === 'select') {
        input = document.createElement('select')
        for (const [v, label] of item.options) input.add(new Option(label, v))
      } else {
        input = document.createElement('input')
        input.type = item.type
        if (item.type === 'range') Object.assign(input, { min: item.min, max: item.max, step: item.step })
      }
      input.value = cfg[item.key]
      const out = document.createElement('output')
      out.textContent = item.type === 'range' ? cfg[item.key] : ''
      input.addEventListener(item.type === 'select' ? 'change' : 'input', () => {
        cfg[item.key] = item.type === 'range' ? Number(input.value) : input.value
        out.textContent = item.type === 'range' ? cfg[item.key] : ''
        saveConfig(cfg)
        if (item.restart) {
          dirty = true
          applyBtn.classList.add('hot')
        }
        onLive(item.key)
      })
      row.append(name, input, out)
      body.appendChild(row)
      inputs[item.key] = input
    }
  }
  render()

  const apply = () => {
    if (dirty) onApply()
    dirty = false
    applyBtn.classList.remove('hot')
  }
  applyBtn.addEventListener('click', () => {
    apply()
    onClose()
  })
  root.querySelector('#reset-defaults').addEventListener('click', () => {
    Object.assign(cfg, deviceDefaults())
    saveConfig(cfg)
    render()
    dirty = true
    onLive('*')
    apply()
  })
  return { apply, refresh: render }
}


// Compact controls for the main menu: same schema entries, picked by key, applied live.
export function buildQuick(container, keys, cfg, onChange) {
  container.innerHTML = ''
  for (const key of keys) {
    const item = SCHEMA.find((i) => i.key === key)
    if (!item) continue
    const row = document.createElement('label')
    row.className = 'qrow'
    const name = document.createElement('span')
    name.textContent = item.label
    let input
    if (item.type === 'select') {
      input = document.createElement('select')
      for (const [v, label] of item.options) input.add(new Option(label, v))
    } else {
      input = document.createElement('input')
      input.type = item.type
      if (item.type === 'range') Object.assign(input, { min: item.min, max: item.max, step: item.step })
    }
    input.value = cfg[key]
    input.addEventListener(item.type === 'select' ? 'change' : 'input', () => {
      cfg[key] = item.type === 'range' ? Number(input.value) : input.value
      saveConfig(cfg)
      onChange(key, !!item.restart)
    })
    input.dataset.key = key
    row.append(name, input)
    container.appendChild(row)
  }
  return {
    refresh() {
      container.querySelectorAll('[data-key]').forEach((i) => (i.value = cfg[i.dataset.key]))
    },
  }
}
