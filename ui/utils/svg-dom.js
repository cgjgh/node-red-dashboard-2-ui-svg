import { sanitizeHtmlFragment } from './svg-sanitize.js'

const SVG_NS = 'http://www.w3.org/2000/svg'
const XLINK_NS = 'http://www.w3.org/1999/xlink'
const XML_NS = 'http://www.w3.org/XML/1998/namespace'

const PRESENTATION_PROPS = new Set([
    'fill',
    'fill-opacity',
    'stroke',
    'stroke-width',
    'stroke-opacity',
    'stroke-dasharray',
    'stroke-dashoffset',
    'opacity',
    'visibility',
    'display',
    'color',
    'font-size',
    'font-weight',
    'font-family'
])

const ANIM_PRESET_CLASSES = [
    'ui-svg-anim-pulse',
    'ui-svg-anim-blink',
    'ui-svg-anim-spin',
    'ui-svg-anim-spin-reverse',
    'ui-svg-anim-flow',
    'ui-svg-anim-flow-reverse',
    'ui-svg-anim-glow',
    'ui-svg-anim-shake'
]

const mdiGlyphCache = new Map()

export function safeQueryAll (rootEl, selector) {
    if (!rootEl || !selector || typeof selector !== 'string') return []
    const trimmed = selector.trim()
    if (!trimmed) return []
    try {
        return Array.from(rootEl.querySelectorAll(trimmed))
    } catch (_err) {
        // Fallback for IDs containing dots/colons when CSS.escape is available
        if (trimmed.startsWith('#') && typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
            try {
                return Array.from(rootEl.querySelectorAll(`#${CSS.escape(trimmed.slice(1))}`))
            } catch (_err2) {
                return []
            }
        }
        return []
    }
}

export function resolveMdiTokens (text) {
    if (typeof text !== 'string' || !text.includes('{{mdi-')) return text
    if (typeof document === 'undefined' || typeof window === 'undefined') return text

    return text.replace(/\{\{(mdi-[a-z0-9-]+)\}\}/gi, (full, iconName) => {
        const key = iconName.toLowerCase()
        if (mdiGlyphCache.has(key)) {
            return mdiGlyphCache.get(key)
        }
        try {
            const probe = document.createElement('i')
            probe.className = `mdi ${key}`
            probe.style.position = 'fixed'
            probe.style.left = '-9999px'
            probe.style.top = '-9999px'
            probe.style.visibility = 'hidden'
            document.body.appendChild(probe)
            const content = window.getComputedStyle(probe, '::before').content
            document.body.removeChild(probe)
            if (content && content !== 'none' && content !== '""') {
                const glyph = content.replace(/^["']|["']$/g, '')
                mdiGlyphCache.set(key, glyph)
                return glyph
            }
        } catch (_err) {
            // Keep original token if probe fails
        }
        return full
    })
}

function setNamespacedAttr (el, name, value) {
    if (value === null || value === undefined) {
        if (name.startsWith('xlink:')) {
            el.removeAttributeNS(XLINK_NS, name.slice(6))
        } else {
            el.removeAttribute(name)
        }
        return
    }
    const strVal = String(value)
    if (name.startsWith('xlink:')) {
        el.setAttributeNS(XLINK_NS, name, strVal)
    } else if (name.startsWith('xml:')) {
        el.setAttributeNS(XML_NS, name, strVal)
    } else {
        el.setAttribute(name, strVal)
    }
}

function applyTransition (el, transitionMs) {
    if (transitionMs !== undefined && Number.isFinite(Number(transitionMs)) && Number(transitionMs) > 0) {
        el.style.transition = `all ${Number(transitionMs)}ms ease`
    } else if (transitionMs === 0) {
        el.style.transition = 'none'
    }
}

function applyTextContent (el, textVal, mode = 'text', sanitize = true) {
    const resolved = resolveMdiTokens(String(textVal))
    if (mode === 'html') {
        if (el.namespaceURI === SVG_NS && el.tagName.toLowerCase() === 'text') {
            el.innerHTML = sanitizeHtmlFragment(resolved, sanitize)
        } else {
            el.innerHTML = sanitizeHtmlFragment(resolved, sanitize)
        }
        return
    }

    // Preserve Inkscape single nested <tspan> styling when setting plain text
    const tag = el.tagName ? el.tagName.toLowerCase() : ''
    if (tag === 'text') {
        const lines = resolved.split('\n')
        const tspans = Array.from(el.children).filter(c => c.tagName && c.tagName.toLowerCase() === 'tspan')
        if (lines.length === 1) {
            if (tspans.length === 1 && el.childNodes.length === 1) {
                tspans[0].textContent = resolved
            } else if (tspans.length > 0 && Array.from(el.childNodes).every(n => n.nodeType === 1 && n.tagName.toLowerCase() === 'tspan')) {
                tspans[0].textContent = resolved
                for (let i = 1; i < tspans.length; i++) {
                    tspans[i].textContent = ''
                }
            } else {
                el.textContent = resolved
            }
            return
        }
        // Multi-line text using <tspan>
        const x = el.getAttribute('x') || (tspans[0] && tspans[0].getAttribute('x')) || '0'
        while (el.firstChild) el.removeChild(el.firstChild)
        lines.forEach((line, idx) => {
            const ts = document.createElementNS(SVG_NS, 'tspan')
            ts.setAttribute('x', x)
            if (idx > 0) ts.setAttribute('dy', '1.2em')
            ts.textContent = line
            el.appendChild(ts)
        })
        return
    }

    el.textContent = resolved
}

function applyTransform (el, transform) {
    if (!transform || typeof transform !== 'object') return
    const parts = []
    if (transform.translateX !== undefined || transform.translateY !== undefined) {
        const tx = Number.isFinite(Number(transform.translateX)) ? Number(transform.translateX) : 0
        const ty = Number.isFinite(Number(transform.translateY)) ? Number(transform.translateY) : 0
        parts.push(`translate(${tx}px, ${ty}px)`)
    }
    if (transform.rotate !== undefined && Number.isFinite(Number(transform.rotate))) {
        parts.push(`rotate(${Number(transform.rotate)}deg)`)
    }
    if (transform.scale !== undefined && Number.isFinite(Number(transform.scale))) {
        parts.push(`scale(${Number(transform.scale)})`)
    } else if (transform.scaleX !== undefined || transform.scaleY !== undefined) {
        const sx = transform.scaleX !== undefined && Number.isFinite(Number(transform.scaleX)) ? Number(transform.scaleX) : 1
        const sy = transform.scaleY !== undefined && Number.isFinite(Number(transform.scaleY)) ? Number(transform.scaleY) : 1
        parts.push(`scale(${sx}, ${sy})`)
    }

    if (parts.length > 0) {
        el.style.transformBox = 'fill-box'
        el.style.transformOrigin = transform.origin || 'center'
        el.style.transform = parts.join(' ')
    }
}

function ensureDefs (svgRoot) {
    let defs = svgRoot.querySelector('defs')
    if (!defs) {
        defs = document.createElementNS(SVG_NS, 'defs')
        svgRoot.insertBefore(defs, svgRoot.firstChild)
    }
    return defs
}

function sanitizeClipId (raw) {
    return String(raw).replace(/[^A-Za-z0-9_-]/g, '_')
}

function applyFillLevel (el, fillLevel, svgRoot, widgetId) {
    if (!el || !svgRoot || !fillLevel) return
    if (typeof el.getBBox !== 'function') return
    let box
    try {
        box = el.getBBox()
    } catch (_err) {
        return
    }
    if (!box || (box.width === 0 && box.height === 0)) return

    const pct = Math.max(0, Math.min(100, Number(fillLevel.percent) || 0)) / 100
    const dir = fillLevel.direction || 'up'

    const elKey = el.getAttribute('id') || sanitizeClipId(el.dataset.uiSvgFillKey || Math.random().toString(36).slice(2, 9))
    if (!el.dataset.uiSvgFillKey) {
        el.dataset.uiSvgFillKey = elKey
    }
    const clipId = `ui-svg-clip-${sanitizeClipId(widgetId)}-${sanitizeClipId(elKey)}`
    const defs = ensureDefs(svgRoot)
    let clipPath = defs.querySelector(`#${clipId}`)
    let clipRect
    if (!clipPath) {
        clipPath = document.createElementNS(SVG_NS, 'clipPath')
        clipPath.setAttribute('id', clipId)
        clipRect = document.createElementNS(SVG_NS, 'rect')
        clipPath.appendChild(clipRect)
        defs.appendChild(clipPath)
    } else {
        clipRect = clipPath.querySelector('rect')
    }

    let x = box.x
    let y = box.y
    let w = box.width
    let h = box.height
    if (dir === 'up') {
        h = box.height * pct
        y = box.y + (box.height - h)
    } else if (dir === 'down') {
        h = box.height * pct
    } else if (dir === 'right') {
        w = box.width * pct
    } else if (dir === 'left') {
        w = box.width * pct
        x = box.x + (box.width - w)
    }

    if (fillLevel.transitionMs !== undefined && Number(fillLevel.transitionMs) > 0) {
        clipRect.style.transition = `all ${Number(fillLevel.transitionMs)}ms ease`
    }
    clipRect.setAttribute('x', String(x))
    clipRect.setAttribute('y', String(y))
    clipRect.setAttribute('width', String(w))
    clipRect.setAttribute('height', String(h))
    el.setAttribute('clip-path', `url(#${clipId})`)
}

export function applyPatchToElement (el, patch, svgRoot, widgetId, sanitize = true) {
    if (!el || !patch) return

    if (patch.transitionMs !== undefined) {
        applyTransition(el, patch.transitionMs)
    }

    // Attributes (plus inline style mirror for Inkscape presentation overrides)
    if (patch.attrs) {
        for (const [attr, val] of Object.entries(patch.attrs)) {
            setNamespacedAttr(el, attr, val)
            if (PRESENTATION_PROPS.has(attr)) {
                if (val === null || val === undefined) {
                    el.style.removeProperty(attr)
                } else {
                    el.style.setProperty(attr, String(val))
                }
            }
        }
    }

    // Inline styles (plus attribute mirror for core SVG presentation props)
    if (patch.styles) {
        for (const [prop, val] of Object.entries(patch.styles)) {
            if (val === null || val === undefined) {
                el.style.removeProperty(prop)
            } else {
                el.style.setProperty(prop, String(val))
            }
            if (prop === 'fill' || prop === 'stroke' || prop === 'opacity') {
                if (val === null || val === undefined) el.removeAttribute(prop)
                else el.setAttribute(prop, String(val))
            }
        }
    }

    // Text / HTML
    if (patch.text !== null && patch.text !== undefined) {
        applyTextContent(el, patch.text.value, patch.text.mode || 'text', sanitize)
    }

    // Classes
    if (patch.classList !== null && patch.classList !== undefined) {
        el.setAttribute('class', patch.classList)
    }
    if (patch.classes) {
        for (const [cls, enabled] of Object.entries(patch.classes)) {
            if (enabled) el.classList.add(cls)
            else el.classList.remove(cls)
        }
    }

    // Visibility
    if (patch.visibility === 'none') {
        el.style.display = 'none'
    } else if (patch.visibility === 'hidden') {
        el.style.display = ''
        el.style.visibility = 'hidden'
    } else if (patch.visibility === 'visible') {
        el.style.display = ''
        el.style.visibility = 'visible'
    }

    // Transform
    if (patch.transform) {
        applyTransform(el, patch.transform)
    }

    // Fill level
    if (patch.fillLevel) {
        applyFillLevel(el, patch.fillLevel, svgRoot, widgetId)
    }

    // Dynamic tooltip data attributes
    if (patch.tooltip === false) {
        el.removeAttribute('data-tooltip')
        el.removeAttribute('data-tooltip-title')
        el.removeAttribute('data-tooltip-html')
        el.dataset.uiSvgTooltipDisabled = 'true'
    } else if (patch.tooltip && typeof patch.tooltip === 'object') {
        delete el.dataset.uiSvgTooltipDisabled
        if (patch.tooltip.title !== undefined) el.setAttribute('data-tooltip-title', String(patch.tooltip.title))
        if (patch.tooltip.text !== undefined) el.setAttribute('data-tooltip', String(patch.tooltip.text))
        if (patch.tooltip.html !== undefined) el.setAttribute('data-tooltip-html', String(patch.tooltip.html))
    }

    // ForeignObject input value
    if (patch.value !== undefined && 'value' in el) {
        el.value = patch.value
    }
}

export function applyDynamicElement (svgRoot, elDef, sanitize = true) {
    if (!svgRoot || !elDef || !elDef.tag) return
    const parents = elDef.parentSelector ? safeQueryAll(svgRoot, elDef.parentSelector) : [svgRoot]
    if (parents.length === 0) return

    parents.forEach(parent => {
        if (elDef.id) {
            const existing = safeQueryAll(svgRoot, `#${elDef.id}`)[0]
            if (existing && existing.parentNode) {
                existing.parentNode.removeChild(existing)
            }
        }
        const newEl = elDef.foreign
            ? document.createElement(elDef.tag)
            : document.createElementNS(SVG_NS, elDef.tag)

        if (elDef.id) {
            newEl.setAttribute('id', elDef.id)
        }
        if (elDef.attrs && typeof elDef.attrs === 'object') {
            for (const [k, v] of Object.entries(elDef.attrs)) {
                setNamespacedAttr(newEl, k, v)
            }
        }
        if (elDef.style) {
            if (typeof elDef.style === 'string') {
                newEl.setAttribute('style', elDef.style)
            } else if (typeof elDef.style === 'object') {
                for (const [k, v] of Object.entries(elDef.style)) {
                    if (v !== null && v !== undefined) {
                        newEl.style.setProperty(k, String(v))
                    }
                }
            }
        }
        if (elDef.html !== undefined) {
            newEl.innerHTML = sanitizeHtmlFragment(resolveMdiTokens(String(elDef.html)), sanitize)
        } else if (elDef.text !== undefined) {
            newEl.textContent = resolveMdiTokens(String(elDef.text))
        }
        parent.appendChild(newEl)
    })
}

export function removeElements (svgRoot, selector) {
    if (!svgRoot || !selector) return
    safeQueryAll(svgRoot, selector).forEach(el => {
        if (el !== svgRoot && el.parentNode) {
            el.parentNode.removeChild(el)
        }
    })
}

export function applyAnimation (svgRoot, animDef) {
    if (!svgRoot || !animDef || !animDef.selector) return
    const elements = safeQueryAll(svgRoot, animDef.selector)
    const action = animDef.action || 'start'
    const preset = animDef.preset || null

    elements.forEach(el => {
        const tag = el.tagName ? el.tagName.toLowerCase() : ''
        // Native SMIL animation elements
        if (['animate', 'animatetransform', 'animatemotion', 'set'].includes(tag)) {
            try {
                if (action === 'stop' && typeof el.endElement === 'function') {
                    el.endElement()
                } else if (action !== 'stop' && typeof el.beginElement === 'function') {
                    el.beginElement()
                }
            } catch (_err) {
                // SMIL may not be supported in some headless environments
            }
            return
        }

        // Built-in CSS preset animation classes
        if (action === 'stop') {
            if (preset) {
                el.classList.remove(`ui-svg-anim-${preset}`)
            } else {
                ANIM_PRESET_CLASSES.forEach(cls => el.classList.remove(cls))
            }
            el.style.removeProperty('--ui-svg-anim-duration')
            el.style.removeProperty('--ui-svg-anim-iteration')
        } else {
            const cls = preset ? `ui-svg-anim-${preset}` : 'ui-svg-anim-pulse'
            el.style.transformBox = 'fill-box'
            el.style.transformOrigin = 'center'
            if (animDef.duration) {
                el.style.setProperty('--ui-svg-anim-duration', typeof animDef.duration === 'number' ? `${animDef.duration}ms` : String(animDef.duration))
            }
            if (animDef.repeat) {
                el.style.setProperty('--ui-svg-anim-iteration', String(animDef.repeat))
            }
            el.classList.add(cls)
        }
    })
}

export function applySingleOp (svgRoot, op, widgetId, sanitize = true) {
    if (!svgRoot || !op || !op.type) return
    switch (op.type) {
    case 'add_element':
        applyDynamicElement(svgRoot, op, sanitize)
        break
    case 'remove_element':
        removeElements(svgRoot, op.selector)
        break
    case 'animation':
        applyAnimation(svgRoot, op)
        break
    case 'set_attribute':
        safeQueryAll(svgRoot, op.selector).forEach(el => applyPatchToElement(el, { attrs: { [op.attribute]: op.value }, transitionMs: op.transitionMs }, svgRoot, widgetId, sanitize))
        break
    case 'remove_attribute':
        safeQueryAll(svgRoot, op.selector).forEach(el => applyPatchToElement(el, { attrs: { [op.attribute]: null } }, svgRoot, widgetId, sanitize))
        break
    case 'set_style': {
        const styleObj = typeof op.style === 'string'
            ? op.style.split(';').reduce((acc, pair) => {
                const i = pair.indexOf(':')
                if (i !== -1) acc[pair.slice(0, i).trim()] = pair.slice(i + 1).trim()
                return acc
            }, {})
            : op.style
        safeQueryAll(svgRoot, op.selector).forEach(el => applyPatchToElement(el, { styles: styleObj, transitionMs: op.transitionMs }, svgRoot, widgetId, sanitize))
        break
    }
    case 'set_style_attribute':
        safeQueryAll(svgRoot, op.selector).forEach(el => applyPatchToElement(el, { styles: { [op.attribute]: op.value }, transitionMs: op.transitionMs }, svgRoot, widgetId, sanitize))
        break
    case 'remove_style_attribute':
        safeQueryAll(svgRoot, op.selector).forEach(el => applyPatchToElement(el, { styles: { [op.attribute]: null } }, svgRoot, widgetId, sanitize))
        break
    case 'set_text':
        safeQueryAll(svgRoot, op.selector).forEach(el => applyPatchToElement(el, { text: { value: op.value, mode: 'text' } }, svgRoot, widgetId, sanitize))
        break
    case 'set_html':
        safeQueryAll(svgRoot, op.selector).forEach(el => applyPatchToElement(el, { text: { value: op.value, mode: 'html' } }, svgRoot, widgetId, sanitize))
        break
    case 'set_class':
        safeQueryAll(svgRoot, op.selector).forEach(el => applyPatchToElement(el, { classList: op.className }, svgRoot, widgetId, sanitize))
        break
    case 'add_class':
        safeQueryAll(svgRoot, op.selector).forEach(el => {
            String(op.className || '').split(/\s+/).filter(Boolean).forEach(c => el.classList.add(c))
        })
        break
    case 'remove_class':
        safeQueryAll(svgRoot, op.selector).forEach(el => {
            String(op.className || '').split(/\s+/).filter(Boolean).forEach(c => el.classList.remove(c))
        })
        break
    case 'toggle_class':
        safeQueryAll(svgRoot, op.selector).forEach(el => {
            if (Array.isArray(op.states)) {
                op.states.forEach(s => el.classList.toggle(s.className, s.enabled))
            } else {
                String(op.className || '').split(/\s+/).filter(Boolean).forEach(c => el.classList.toggle(c))
            }
        })
        break
    case 'set_visibility':
        safeQueryAll(svgRoot, op.selector).forEach(el => applyPatchToElement(el, { visibility: op.visibility, transitionMs: op.transitionMs }, svgRoot, widgetId, sanitize))
        break
    case 'set_transform':
        safeQueryAll(svgRoot, op.selector).forEach(el => applyPatchToElement(el, { transform: op.transform || op, transitionMs: op.transitionMs }, svgRoot, widgetId, sanitize))
        break
    case 'set_fill_level':
        safeQueryAll(svgRoot, op.selector).forEach(el => applyPatchToElement(el, { fillLevel: op }, svgRoot, widgetId, sanitize))
        break
    case 'set_tooltip':
        safeQueryAll(svgRoot, op.selector).forEach(el => applyPatchToElement(el, { tooltip: op.tooltip }, svgRoot, widgetId, sanitize))
        break
    case 'remove_tooltip':
        safeQueryAll(svgRoot, op.selector).forEach(el => applyPatchToElement(el, { tooltip: false }, svgRoot, widgetId, sanitize))
        break
    case 'set_value':
        safeQueryAll(svgRoot, op.selector).forEach(el => applyPatchToElement(el, { value: op.value }, svgRoot, widgetId, sanitize))
        break
    default:
        break
    }
}

export function applyFullSnapshot (svgRoot, snapshot, widgetId, sanitize = true) {
    if (!svgRoot || !snapshot) return
    if (Array.isArray(snapshot.removedSelectors)) {
        snapshot.removedSelectors.forEach(sel => removeElements(svgRoot, sel))
    }
    if (Array.isArray(snapshot.addedElements)) {
        snapshot.addedElements.forEach(def => applyDynamicElement(svgRoot, def, sanitize))
    }
    if (snapshot.viewport && snapshot.viewport.mode === 'set_viewbox' && snapshot.viewport.viewBox) {
        svgRoot.setAttribute('viewBox', snapshot.viewport.viewBox)
    }
    const order = Array.isArray(snapshot.patchOrder)
        ? snapshot.patchOrder
        : Object.keys(snapshot.patches || {})
    order.forEach(selector => {
        const patch = snapshot.patches && snapshot.patches[selector]
        if (!patch) return
        safeQueryAll(svgRoot, selector).forEach(el => applyPatchToElement(el, patch, svgRoot, widgetId, sanitize))
    })
    if (snapshot.activeAnimations && typeof snapshot.activeAnimations === 'object') {
        Object.values(snapshot.activeAnimations).forEach(anim => applyAnimation(svgRoot, anim))
    }
}
