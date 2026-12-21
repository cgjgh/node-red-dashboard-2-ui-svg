'use strict'

const { SMART_HOME_FLOORPLAN } = require('./templates.js')

const VOID_SVG_TAGS = new Set([
    'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon',
    'image', 'use', 'stop', 'animate', 'animateTransform', 'animateMotion', 'set', 'mpath', 'feDropShadow'
])

function createEmptyPatch () {
    return {
        attrs: {},
        styles: {},
        text: null,
        classes: {},
        classList: null,
        visibility: null,
        transform: null,
        fillLevel: null,
        tooltip: null,
        value: undefined,
        transitionMs: undefined
    }
}

function escapeRegExp (str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function escapeXml (str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
}

function escapeXmlAttr (str) {
    return escapeXml(str).replace(/"/g, '&quot;')
}

function parseStyleString (styleStr) {
    const out = {}
    if (!styleStr || typeof styleStr !== 'string') return out
    styleStr.split(';').forEach(pair => {
        const idx = pair.indexOf(':')
        if (idx === -1) return
        const key = pair.slice(0, idx).trim()
        const val = pair.slice(idx + 1).trim()
        if (key) {
            out[key] = val
        }
    })
    return out
}

function stringifyStyleObject (styleObj) {
    return Object.entries(styleObj)
        .filter(([, v]) => v !== null && v !== undefined && v !== '')
        .map(([k, v]) => `${k}:${v}`)
        .join(';')
}

function findElementBoundsById (svgStr, id) {
    if (!svgStr || !id) return null
    const idRe = new RegExp(`\\bid\\s*=\\s*(?:"${escapeRegExp(id)}"|'${escapeRegExp(id)}')`)
    const tagRe = /<([A-Za-z_][\w:-]*)(\s[^>]*?)?(\/?)>/g
    let match
    while ((match = tagRe.exec(svgStr)) !== null) {
        const tagName = match[1]
        const attrText = match[2] || ''
        const selfClosing = match[3] === '/'
        if (!idRe.test(attrText)) continue

        const openStart = match.index
        const openEnd = match.index + match[0].length
        if (selfClosing) {
            return { tagName, attrText, openStart, openEnd, closeStart: openEnd, closeEnd: openEnd, selfClosing: true }
        }

        // Find matching closing tag accounting for nesting of the same tagName
        const nestedRe = new RegExp(`<(\\/?)${escapeRegExp(tagName)}(?=[\\s>/])[^>]*?(\\/?)>`, 'g')
        nestedRe.lastIndex = openEnd
        let depth = 1
        let innerMatch
        while ((innerMatch = nestedRe.exec(svgStr)) !== null) {
            const isClose = innerMatch[1] === '/'
            const isSelf = innerMatch[2] === '/'
            if (isClose) {
                depth--
                if (depth === 0) {
                    return {
                        tagName,
                        attrText,
                        openStart,
                        openEnd,
                        closeStart: innerMatch.index,
                        closeEnd: innerMatch.index + innerMatch[0].length,
                        selfClosing: false
                    }
                }
            } else if (!isSelf) {
                depth++
            }
        }
        return { tagName, attrText, openStart, openEnd, closeStart: openEnd, closeEnd: openEnd, selfClosing: VOID_SVG_TAGS.has(tagName) }
    }
    return null
}

function getAttrFromText (attrText, attrName) {
    if (!attrText) return undefined
    const re = new RegExp(`(?:^|\\s)${escapeRegExp(attrName)}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)
    const m = attrText.match(re)
    if (!m) return undefined
    return m[1] !== undefined ? m[1] : m[2]
}

function setAttrInText (attrText, attrName, value) {
    const re = new RegExp(`(^|\\s)${escapeRegExp(attrName)}\\s*=\\s*(?:"[^"]*"|'[^']*')`)
    if (value === null || value === undefined) {
        return attrText.replace(re, '')
    }
    const replacement = `$1${attrName}="${escapeXmlAttr(value)}"`
    if (re.test(attrText)) {
        return attrText.replace(re, replacement)
    }
    return `${attrText} ${attrName}="${escapeXmlAttr(value)}"`
}

function stripTags (html) {
    return String(html || '').replace(/<[^>]*>/g, '')
}

function normalizeIdSelector (selector) {
    if (!selector || typeof selector !== 'string') return null
    const trimmed = selector.trim()
    const match = trimmed.match(/^#([A-Za-z_][\w:-]*)$/)
    return match ? match[1] : null
}

function buildDynamicElementMarkup (elDef) {
    const tag = elDef.tag || 'g'
    const attrs = { ...(elDef.attrs || {}) }
    if (elDef.id) attrs.id = elDef.id
    if (elDef.style && typeof elDef.style === 'object') {
        attrs.style = stringifyStyleObject({ ...parseStyleString(attrs.style), ...elDef.style })
    } else if (typeof elDef.style === 'string' && elDef.style) {
        attrs.style = elDef.style
    }
    const attrStr = Object.entries(attrs)
        .filter(([, v]) => v !== null && v !== undefined)
        .map(([k, v]) => ` ${k}="${escapeXmlAttr(v)}"`)
        .join('')
    const content = elDef.html !== undefined
        ? String(elDef.html)
        : (elDef.text !== undefined ? escapeXml(elDef.text) : '')
    if (!content && VOID_SVG_TAGS.has(tag)) {
        return `<${tag}${attrStr}/>`
    }
    return `<${tag}${attrStr}>${content}</${tag}>`
}

class SvgStateStore {
    constructor (initialSvg = '') {
        this.initialSvg = typeof initialSvg === 'string' && initialSvg.trim()
            ? initialSvg
            : SMART_HOME_FLOORPLAN
        this.baseSvg = this.initialSvg
        this.revision = 0
        this.patches = {}
        this.patchOrder = []
        this.addedElements = []
        this.removedSelectors = []
        this.dynamicEvents = []
        this.removedEvents = []
        this.activeAnimations = {}
        this.viewport = null
        this.bindingValues = {}
    }

    _ensurePatch (selector) {
        if (!this.patches[selector]) {
            this.patches[selector] = createEmptyPatch()
            this.patchOrder.push(selector)
        }
        return this.patches[selector]
    }

    setSvg (svgString) {
        this.baseSvg = String(svgString)
        this.patches = {}
        this.patchOrder = []
        this.addedElements = []
        this.removedSelectors = []
        this.dynamicEvents = []
        this.removedEvents = []
        this.activeAnimations = {}
        this.viewport = null
        this.bindingValues = {}
        this.revision += 1
        return this.revision
    }

    updateSvg (svgString) {
        this.baseSvg = String(svgString)
        this.revision += 1
        return this.revision
    }

    resetSvg () {
        return this.setSvg(this.initialSvg)
    }

    clearState () {
        this.patches = {}
        this.patchOrder = []
        this.addedElements = []
        this.removedSelectors = []
        this.dynamicEvents = []
        this.removedEvents = []
        this.activeAnimations = {}
        this.viewport = null
        this.bindingValues = {}
        this.revision += 1
        return this.revision
    }

    applyOps (ops = []) {
        const prevRevision = this.revision
        const appliedOps = []
        let requiresFullHydrate = false

        for (const op of ops) {
            if (!op || typeof op !== 'object' || !op.type) continue
            switch (op.type) {
            case 'set_svg': {
                this.setSvg(op.svg)
                requiresFullHydrate = true
                appliedOps.push(op)
                break
            }
            case 'update_svg': {
                this.updateSvg(op.svg)
                requiresFullHydrate = true
                appliedOps.push(op)
                break
            }
            case 'reset_svg': {
                this.resetSvg()
                requiresFullHydrate = true
                appliedOps.push(op)
                break
            }
            case 'clear_state': {
                this.clearState()
                requiresFullHydrate = true
                appliedOps.push(op)
                break
            }
            case 'set_attribute': {
                const patch = this._ensurePatch(op.selector)
                patch.attrs[op.attribute] = op.value === undefined ? null : String(op.value)
                if (op.transitionMs !== undefined) patch.transitionMs = Number(op.transitionMs)
                appliedOps.push(op)
                break
            }
            case 'remove_attribute': {
                const patch = this._ensurePatch(op.selector)
                patch.attrs[op.attribute] = null
                appliedOps.push(op)
                break
            }
            case 'replace_attribute': {
                const current = this.queryAttribute(op.selector, op.attribute)
                const baseVal = Array.isArray(current) ? (current[0] || '') : (current || '')
                let regex
                try {
                    regex = new RegExp(op.regex, op.flags || '')
                } catch (_err) {
                    throw new Error(`Invalid regex '${op.regex}' for replace_attribute`)
                }
                const nextVal = String(baseVal).replace(regex, String(op.value))
                const patch = this._ensurePatch(op.selector)
                patch.attrs[op.attribute] = nextVal
                appliedOps.push({
                    type: 'set_attribute',
                    selector: op.selector,
                    attribute: op.attribute,
                    value: nextVal
                })
                break
            }
            case 'set_style': {
                const patch = this._ensurePatch(op.selector)
                if (typeof op.style === 'string') {
                    const parsed = parseStyleString(op.style)
                    patch.styles = { ...patch.styles, ...parsed }
                } else if (op.style && typeof op.style === 'object') {
                    for (const [k, v] of Object.entries(op.style)) {
                        patch.styles[k] = v === null || v === undefined ? null : String(v)
                    }
                }
                if (op.transitionMs !== undefined) patch.transitionMs = Number(op.transitionMs)
                appliedOps.push(op)
                break
            }
            case 'set_style_attribute': {
                const patch = this._ensurePatch(op.selector)
                patch.styles[op.attribute] = op.value === null || op.value === undefined ? null : String(op.value)
                if (op.transitionMs !== undefined) patch.transitionMs = Number(op.transitionMs)
                appliedOps.push(op)
                break
            }
            case 'remove_style_attribute': {
                const patch = this._ensurePatch(op.selector)
                patch.styles[op.attribute] = null
                appliedOps.push(op)
                break
            }
            case 'set_text': {
                const patch = this._ensurePatch(op.selector)
                patch.text = { value: op.value === undefined || op.value === null ? '' : String(op.value), mode: 'text' }
                appliedOps.push(op)
                break
            }
            case 'set_html': {
                const patch = this._ensurePatch(op.selector)
                patch.text = { value: op.value === undefined || op.value === null ? '' : String(op.value), mode: 'html' }
                appliedOps.push(op)
                break
            }
            case 'set_class': {
                const patch = this._ensurePatch(op.selector)
                patch.classList = op.className === null || op.className === undefined ? '' : String(op.className)
                patch.classes = {}
                appliedOps.push(op)
                break
            }
            case 'add_class': {
                const patch = this._ensurePatch(op.selector)
                String(op.className || '').split(/\s+/).filter(Boolean).forEach(cls => {
                    patch.classes[cls] = true
                })
                appliedOps.push(op)
                break
            }
            case 'remove_class': {
                const patch = this._ensurePatch(op.selector)
                String(op.className || '').split(/\s+/).filter(Boolean).forEach(cls => {
                    patch.classes[cls] = false
                })
                appliedOps.push(op)
                break
            }
            case 'toggle_class': {
                const patch = this._ensurePatch(op.selector)
                const nextList = []
                String(op.className || '').split(/\s+/).filter(Boolean).forEach(cls => {
                    const prev = patch.classes[cls]
                    if (prev === true) {
                        patch.classes[cls] = false
                        nextList.push({ className: cls, enabled: false })
                    } else if (prev === false) {
                        patch.classes[cls] = true
                        nextList.push({ className: cls, enabled: true })
                    } else {
                        // Flip explicitly from unknown baseline -> true on first toggle
                        patch.classes[cls] = true
                        nextList.push({ className: cls, enabled: true })
                    }
                })
                appliedOps.push({
                    type: 'toggle_class',
                    selector: op.selector,
                    className: op.className,
                    states: nextList
                })
                break
            }
            case 'set_visibility': {
                const patch = this._ensurePatch(op.selector)
                patch.visibility = op.visibility
                if (op.transitionMs !== undefined) patch.transitionMs = Number(op.transitionMs)
                appliedOps.push(op)
                break
            }
            case 'set_transform': {
                const patch = this._ensurePatch(op.selector)
                const prevTransform = patch.transform || {}
                const nextTransform = { ...prevTransform }
                const keys = ['rotate', 'translateX', 'translateY', 'scale', 'scaleX', 'scaleY', 'origin', 'transitionMs']
                for (const key of keys) {
                    if (op[key] !== undefined) {
                        nextTransform[key] = op[key]
                    }
                }
                patch.transform = nextTransform
                if (op.transitionMs !== undefined) patch.transitionMs = Number(op.transitionMs)
                appliedOps.push({ ...op, transform: nextTransform })
                break
            }
            case 'set_fill_level': {
                const patch = this._ensurePatch(op.selector)
                const rawPct = Number(op.percent)
                const percent = Number.isFinite(rawPct) ? Math.max(0, Math.min(100, rawPct)) : 0
                patch.fillLevel = {
                    percent,
                    direction: op.direction || 'up',
                    transitionMs: op.transitionMs !== undefined ? Number(op.transitionMs) : undefined
                }
                appliedOps.push({ type: 'set_fill_level', selector: op.selector, ...patch.fillLevel })
                break
            }
            case 'set_tooltip': {
                const patch = this._ensurePatch(op.selector)
                if (op.tooltip === false || op.tooltip === null) {
                    patch.tooltip = false
                } else if (typeof op.tooltip === 'string') {
                    patch.tooltip = { text: op.tooltip }
                } else {
                    patch.tooltip = {
                        title: op.tooltip.title !== undefined ? String(op.tooltip.title) : undefined,
                        text: op.tooltip.text !== undefined ? String(op.tooltip.text) : undefined,
                        html: op.tooltip.html !== undefined ? String(op.tooltip.html) : undefined
                    }
                }
                appliedOps.push(op)
                break
            }
            case 'remove_tooltip': {
                const patch = this._ensurePatch(op.selector)
                patch.tooltip = false
                appliedOps.push(op)
                break
            }
            case 'set_value': {
                const patch = this._ensurePatch(op.selector)
                patch.value = op.value
                appliedOps.push(op)
                break
            }
            case 'add_element': {
                const key = op.id || `${op.parentSelector || 'svg'}:${op.tag}:${Date.now()}:${this.addedElements.length}`
                const entry = {
                    key,
                    parentSelector: op.parentSelector || null,
                    tag: op.tag,
                    id: op.id || null,
                    foreign: !!op.foreign,
                    attrs: op.attrs && typeof op.attrs === 'object' ? { ...op.attrs } : {},
                    style: op.style && typeof op.style === 'object' ? { ...op.style } : (typeof op.style === 'string' ? op.style : null),
                    text: op.text !== undefined ? String(op.text) : undefined,
                    html: op.html !== undefined ? String(op.html) : undefined
                }
                const existingIdx = this.addedElements.findIndex(e => (op.id && e.id === op.id) || e.key === key)
                if (existingIdx !== -1) {
                    this.addedElements.splice(existingIdx, 1, entry)
                } else {
                    this.addedElements.push(entry)
                }
                if (op.id) {
                    this.removedSelectors = this.removedSelectors.filter(s => s !== `#${op.id}`)
                }
                appliedOps.push({ ...op, key })
                break
            }
            case 'remove_element': {
                if (!this.removedSelectors.includes(op.selector)) {
                    this.removedSelectors.push(op.selector)
                }
                const id = normalizeIdSelector(op.selector)
                if (id) {
                    this.addedElements = this.addedElements.filter(e => e.id !== id)
                }
                delete this.patches[op.selector]
                this.patchOrder = this.patchOrder.filter(s => s !== op.selector)
                appliedOps.push(op)
                break
            }
            case 'add_event': {
                const eventEntry = {
                    selector: op.selector,
                    event: op.event,
                    topic: op.topic !== undefined ? op.topic : (op.message && op.message.topic !== undefined ? op.message.topic : ''),
                    payload: op.payload !== undefined ? op.payload : (op.message && op.message.payload !== undefined ? op.message.payload : undefined),
                    payloadType: op.payloadType || 'auto',
                    message: op.message || null,
                    preventDefault: !!op.preventDefault,
                    longPressMs: op.longPressMs !== undefined ? Number(op.longPressMs) : undefined
                }
                this.removedEvents = this.removedEvents.filter(e => !(e.selector === op.selector && e.event === op.event))
                const existingIdx = this.dynamicEvents.findIndex(e => e.selector === op.selector && e.event === op.event)
                if (existingIdx !== -1) {
                    this.dynamicEvents.splice(existingIdx, 1, eventEntry)
                } else {
                    this.dynamicEvents.push(eventEntry)
                }
                appliedOps.push({ type: 'add_event', ...eventEntry })
                break
            }
            case 'remove_event': {
                this.dynamicEvents = this.dynamicEvents.filter(e => !(e.selector === op.selector && e.event === op.event))
                if (!this.removedEvents.some(e => e.selector === op.selector && e.event === op.event)) {
                    this.removedEvents.push({ selector: op.selector, event: op.event })
                }
                appliedOps.push(op)
                break
            }
            case 'animation': {
                const animKey = `${op.selector}::${op.preset || 'smil'}`
                if (op.action === 'stop') {
                    delete this.activeAnimations[animKey]
                } else {
                    this.activeAnimations[animKey] = {
                        selector: op.selector,
                        action: op.action || 'start',
                        preset: op.preset || null,
                        duration: op.duration || null,
                        repeat: op.repeat || null,
                        startedAt: Date.now()
                    }
                }
                appliedOps.push(op)
                break
            }
            case 'viewport': {
                if (op.mode === 'set_viewbox') {
                    this.viewport = { mode: 'set_viewbox', viewBox: op.viewBox }
                } else if (op.mode === 'reset') {
                    this.viewport = null
                } else {
                    this.viewport = { ...op }
                }
                appliedOps.push(op)
                break
            }
            case 'record_binding_value': {
                this.bindingValues[op.key] = op.value
                break
            }
            default:
                break
            }
        }

        if (appliedOps.length > 0 && !requiresFullHydrate) {
            this.revision += 1
        }

        return {
            revision: this.revision,
            prevRevision,
            ops: appliedOps,
            requiresFullHydrate
        }
    }

    getDelta () {
        return {
            patches: JSON.parse(JSON.stringify(this.patches)),
            patchOrder: [...this.patchOrder],
            addedElements: JSON.parse(JSON.stringify(this.addedElements)),
            removedSelectors: [...this.removedSelectors],
            dynamicEvents: JSON.parse(JSON.stringify(this.dynamicEvents)),
            removedEvents: JSON.parse(JSON.stringify(this.removedEvents)),
            activeAnimations: JSON.parse(JSON.stringify(this.activeAnimations)),
            viewport: this.viewport ? JSON.parse(JSON.stringify(this.viewport)) : null
        }
    }

    getSnapshot () {
        return {
            revision: this.revision,
            baseSvg: this.baseSvg,
            ...this.getDelta()
        }
    }

    loadSnapshot (snapshot) {
        if (!snapshot || typeof snapshot !== 'object') return false
        if (typeof snapshot.baseSvg === 'string' && snapshot.baseSvg.trim()) {
            this.baseSvg = snapshot.baseSvg
        }
        this.revision = Number.isInteger(snapshot.revision) ? snapshot.revision : 0
        this.patches = snapshot.patches && typeof snapshot.patches === 'object' ? JSON.parse(JSON.stringify(snapshot.patches)) : {}
        this.patchOrder = Array.isArray(snapshot.patchOrder) ? [...snapshot.patchOrder] : Object.keys(this.patches)
        this.addedElements = Array.isArray(snapshot.addedElements) ? JSON.parse(JSON.stringify(snapshot.addedElements)) : []
        this.removedSelectors = Array.isArray(snapshot.removedSelectors) ? [...snapshot.removedSelectors] : []
        this.dynamicEvents = Array.isArray(snapshot.dynamicEvents) ? JSON.parse(JSON.stringify(snapshot.dynamicEvents)) : []
        this.removedEvents = Array.isArray(snapshot.removedEvents) ? JSON.parse(JSON.stringify(snapshot.removedEvents)) : []
        this.activeAnimations = snapshot.activeAnimations && typeof snapshot.activeAnimations === 'object' ? JSON.parse(JSON.stringify(snapshot.activeAnimations)) : {}
        this.viewport = snapshot.viewport ? JSON.parse(JSON.stringify(snapshot.viewport)) : null
        return true
    }

    queryAttribute (selector, attrName) {
        const patch = this.patches[selector]
        if (patch && Object.prototype.hasOwnProperty.call(patch.attrs, attrName)) {
            return patch.attrs[attrName]
        }
        if (patch && attrName === 'style' && Object.keys(patch.styles).length > 0) {
            return stringifyStyleObject(patch.styles)
        }
        const id = normalizeIdSelector(selector)
        if (!id) return null

        const added = this.addedElements.find(e => e.id === id)
        if (added) {
            if (added.attrs && Object.prototype.hasOwnProperty.call(added.attrs, attrName)) {
                return added.attrs[attrName]
            }
            return null
        }

        const bounds = findElementBoundsById(this.baseSvg, id)
        if (!bounds) return null
        const val = getAttrFromText(bounds.attrText, attrName)
        return val !== undefined ? val : null
    }

    queryText (selector) {
        const patch = this.patches[selector]
        if (patch && patch.text !== null && patch.text !== undefined) {
            return patch.text.value
        }
        const id = normalizeIdSelector(selector)
        if (!id) return null

        const added = this.addedElements.find(e => e.id === id)
        if (added) {
            if (added.text !== undefined) return added.text
            if (added.html !== undefined) return stripTags(added.html)
            return ''
        }

        const bounds = findElementBoundsById(this.baseSvg, id)
        if (!bounds || bounds.selfClosing) return ''
        const inner = this.baseSvg.slice(bounds.openEnd, bounds.closeStart)
        return stripTags(inner).trim()
    }

    serializeSvg () {
        let out = this.baseSvg || ''

        // Remove elements matching #id selectors
        for (const sel of this.removedSelectors) {
            const id = normalizeIdSelector(sel)
            if (!id) continue
            const bounds = findElementBoundsById(out, id)
            if (bounds) {
                out = out.slice(0, bounds.openStart) + out.slice(bounds.closeEnd)
            }
        }

        // Append dynamically added elements into SVG root (or parent #id if present)
        for (const elDef of this.addedElements) {
            const markup = buildDynamicElementMarkup(elDef)
            let inserted = false
            const parentId = normalizeIdSelector(elDef.parentSelector)
            if (parentId) {
                const parentBounds = findElementBoundsById(out, parentId)
                if (parentBounds && !parentBounds.selfClosing) {
                    out = out.slice(0, parentBounds.closeStart) + markup + out.slice(parentBounds.closeStart)
                    inserted = true
                }
            }
            if (!inserted) {
                const svgCloseIdx = out.lastIndexOf('</svg>')
                if (svgCloseIdx !== -1) {
                    out = out.slice(0, svgCloseIdx) + markup + out.slice(svgCloseIdx)
                } else {
                    out += markup
                }
            }
        }

        // Apply viewBox override if set
        if (this.viewport && this.viewport.mode === 'set_viewbox' && this.viewport.viewBox) {
            out = out.replace(/<svg\b([^>]*)>/, (full, attrs) => {
                return `<svg${setAttrInText(attrs, 'viewBox', this.viewport.viewBox)}>`
            })
        }

        // Apply #id patches cleanly in order
        for (const selector of this.patchOrder) {
            const patch = this.patches[selector]
            if (!patch) continue
            const id = normalizeIdSelector(selector)
            if (!id) continue
            const bounds = findElementBoundsById(out, id)
            if (!bounds) continue

            let attrText = bounds.attrText || ''

            // Attributes
            for (const [k, v] of Object.entries(patch.attrs)) {
                attrText = setAttrInText(attrText, k, v)
            }

            // Styles
            const styleKeys = Object.keys(patch.styles)
            if (styleKeys.length > 0 || patch.visibility) {
                const existingStyle = parseStyleString(getAttrFromText(attrText, 'style'))
                for (const [k, v] of Object.entries(patch.styles)) {
                    if (v === null) {
                        delete existingStyle[k]
                    } else {
                        existingStyle[k] = v
                    }
                }
                if (patch.visibility === 'none') {
                    existingStyle.display = 'none'
                } else if (patch.visibility === 'hidden') {
                    existingStyle.visibility = 'hidden'
                    if (existingStyle.display === 'none') delete existingStyle.display
                } else if (patch.visibility === 'visible') {
                    existingStyle.visibility = 'visible'
                    if (existingStyle.display === 'none') delete existingStyle.display
                }
                const nextStyle = stringifyStyleObject(existingStyle)
                attrText = setAttrInText(attrText, 'style', nextStyle || null)
            }

            // Classes
            if (patch.classList !== null || Object.keys(patch.classes).length > 0) {
                const classSet = new Set(
                    (patch.classList !== null ? patch.classList : (getAttrFromText(attrText, 'class') || ''))
                        .split(/\s+/)
                        .filter(Boolean)
                )
                for (const [cls, enabled] of Object.entries(patch.classes)) {
                    if (enabled) classSet.add(cls)
                    else classSet.delete(cls)
                }
                const nextClass = Array.from(classSet).join(' ')
                attrText = setAttrInText(attrText, 'class', nextClass || null)
            }

            // Transform
            if (patch.transform) {
                const t = patch.transform
                const parts = []
                if (t.translateX !== undefined || t.translateY !== undefined) {
                    parts.push(`translate(${t.translateX || 0}, ${t.translateY || 0})`)
                }
                if (t.rotate !== undefined) {
                    parts.push(`rotate(${t.rotate})`)
                }
                if (t.scale !== undefined) {
                    parts.push(`scale(${t.scale})`)
                } else if (t.scaleX !== undefined || t.scaleY !== undefined) {
                    parts.push(`scale(${t.scaleX !== undefined ? t.scaleX : 1}, ${t.scaleY !== undefined ? t.scaleY : 1})`)
                }
                if (parts.length > 0) {
                    attrText = setAttrInText(attrText, 'transform', parts.join(' '))
                }
            }

            // Tooltip data attributes
            if (patch.tooltip && typeof patch.tooltip === 'object') {
                if (patch.tooltip.title !== undefined) attrText = setAttrInText(attrText, 'data-tooltip-title', patch.tooltip.title)
                if (patch.tooltip.text !== undefined) attrText = setAttrInText(attrText, 'data-tooltip', patch.tooltip.text)
            } else if (patch.tooltip === false) {
                attrText = setAttrInText(attrText, 'data-tooltip', null)
                attrText = setAttrInText(attrText, 'data-tooltip-title', null)
            }

            // Rebuild opening tag + optional text/html replacement
            if (patch.text !== null && patch.text !== undefined) {
                const body = patch.text.mode === 'html' ? patch.text.value : escapeXml(patch.text.value)
                const replacement = `<${bounds.tagName}${attrText}>${body}</${bounds.tagName}>`
                out = out.slice(0, bounds.openStart) + replacement + out.slice(bounds.closeEnd)
            } else {
                const openTag = bounds.selfClosing
                    ? `<${bounds.tagName}${attrText}/>`
                    : `<${bounds.tagName}${attrText}>`
                out = out.slice(0, bounds.openStart) + openTag + out.slice(bounds.openEnd)
            }
        }

        return out
    }
}

module.exports = {
    SvgStateStore,
    parseStyleString,
    stringifyStyleObject,
    findElementBoundsById,
    normalizeIdSelector
}
