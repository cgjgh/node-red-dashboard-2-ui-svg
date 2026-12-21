'use strict'

const BINDING_TYPES = [
    'text',
    'html',
    'fill',
    'stroke',
    'visibility',
    'opacity',
    'class',
    'attribute',
    'style',
    'rotate',
    'translate-x',
    'translate-y',
    'scale',
    'scale-x',
    'scale-y',
    'fill-level',
    'tooltip',
    'animation'
]

const INLINE_BIND_ATTRS = [
    'text',
    'html',
    'fill',
    'stroke',
    'visibility',
    'opacity',
    'class',
    'rotate',
    'translate-x',
    'translate-y',
    'scale',
    'fill-level',
    'tooltip',
    'animation'
]

const PRESENTATION_PROPS = new Set([
    'fill',
    'fill-opacity',
    'stroke',
    'stroke-width',
    'stroke-opacity',
    'opacity',
    'visibility',
    'display'
])

function getByPath (obj, pathStr) {
    if (obj === null || obj === undefined) return undefined
    if (!pathStr || typeof pathStr !== 'string') return obj.payload
    const trimmed = pathStr.trim()
    if (!trimmed) return obj.payload
    if (trimmed === 'msg') return obj

    // Split dot/bracket notation: payload.rooms[0].temp -> ['payload', 'rooms', '0', 'temp']
    const tokens = []
    const re = /[^.[\]]+|\[(?:'([^']*)'|"([^"]*)"|(\d+))\]/g
    let match
    while ((match = re.exec(trimmed)) !== null) {
        if (match[1] !== undefined) tokens.push(match[1])
        else if (match[2] !== undefined) tokens.push(match[2])
        else if (match[3] !== undefined) tokens.push(match[3])
        else tokens.push(match[0])
    }

    let current = obj
    for (let i = 0; i < tokens.length; i++) {
        if (current === null || current === undefined) return undefined
        const key = tokens[i]
        // Security: block prototype chain lookups
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') return undefined
        current = current[key]
    }
    return current
}

function matchTopic (pattern, topic) {
    if (pattern === undefined || pattern === null || String(pattern).trim() === '') {
        return true
    }
    const p = String(pattern).trim()
    const t = topic !== undefined && topic !== null ? String(topic) : ''

    if (p === '#' || p === '*') return true

    // Regex form: /pattern/flags
    if (p.length >= 2 && p.startsWith('/')) {
        const lastSlash = p.lastIndexOf('/')
        if (lastSlash > 0) {
            const body = p.slice(1, lastSlash)
            const flags = p.slice(lastSlash + 1)
            try {
                return new RegExp(body, flags).test(t)
            } catch (_err) {
                return false
            }
        }
    }

    // Exact match fast path
    if (!p.includes('+') && !p.includes('#')) {
        return p === t
    }

    // MQTT wildcard match (+ single segment, # multi segment)
    const pParts = p.split('/')
    const tParts = t.split('/')
    for (let i = 0; i < pParts.length; i++) {
        const seg = pParts[i]
        if (seg === '#') return true
        if (i >= tParts.length) return false
        if (seg !== '+' && seg !== tParts[i]) return false
    }
    return pParts.length === tParts.length
}

function formatTemplate (template, value, msg) {
    if (!template || typeof template !== 'string') return value
    return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_full, expr) => {
        const parts = expr.split('|').map(s => s.trim())
        const key = parts[0]
        let val
        if (key === 'value' || key === '') {
            val = value
        } else if (key === 'topic') {
            val = msg && msg.topic !== undefined ? msg.topic : ''
        } else {
            val = getByPath(msg, key)
        }
        if (val === undefined || val === null) val = ''

        for (let i = 1; i < parts.length; i++) {
            const pipe = parts[i]
            const colonIdx = pipe.indexOf(':')
            const fn = colonIdx === -1 ? pipe : pipe.slice(0, colonIdx)
            const arg = colonIdx === -1 ? '' : pipe.slice(colonIdx + 1)
            switch (fn.toLowerCase()) {
            case 'fixed': {
                const n = Number(val)
                const digits = Number.parseInt(arg, 10)
                val = Number.isFinite(n) ? n.toFixed(Number.isFinite(digits) ? Math.max(0, Math.min(10, digits)) : 1) : val
                break
            }
            case 'round': {
                const n = Number(val)
                val = Number.isFinite(n) ? Math.round(n) : val
                break
            }
            case 'floor': {
                const n = Number(val)
                val = Number.isFinite(n) ? Math.floor(n) : val
                break
            }
            case 'ceil': {
                const n = Number(val)
                val = Number.isFinite(n) ? Math.ceil(n) : val
                break
            }
            case 'abs': {
                const n = Number(val)
                val = Number.isFinite(n) ? Math.abs(n) : val
                break
            }
            case 'upper':
                val = String(val).toUpperCase()
                break
            case 'lower':
                val = String(val).toLowerCase()
                break
            case 'percent': {
                const n = Number(val)
                val = Number.isFinite(n) ? `${Math.round(n)}%` : val
                break
            }
            case 'bool': {
                const [trueLabel = 'ON', falseLabel = 'OFF'] = arg.split(':')
                val = toBoolean(val) ? trueLabel : falseLabel
                break
            }
            default:
                break
            }
        }
        return String(val)
    })
}

function toBoolean (val) {
    if (typeof val === 'boolean') return val
    if (typeof val === 'number') return val !== 0
    if (typeof val === 'string') {
        const low = val.trim().toLowerCase()
        if (['false', '0', 'off', 'no', 'closed', 'hidden', 'none', 'stop', 'stopped', ''].includes(low)) return false
        return true
    }
    return Boolean(val)
}

function transformValue (rawValue, binding, msg) {
    let val = rawValue
    const mode = binding.mappingMode || 'direct'

    if (mode === 'map') {
        const map = binding.valueMap
        const key = String(val)
        let matched = false
        if (Array.isArray(map)) {
            const found = map.find(entry => String(entry.input) === key) ||
                map.find(entry => String(entry.input).toLowerCase() === key.toLowerCase())
            if (found) {
                val = found.output
                matched = true
            }
        } else if (map && typeof map === 'object') {
            if (Object.prototype.hasOwnProperty.call(map, key)) {
                val = map[key]
                matched = true
            } else {
                const lowKey = key.toLowerCase()
                const matchEntry = Object.entries(map).find(([k]) => k.toLowerCase() === lowKey)
                if (matchEntry) {
                    val = matchEntry[1]
                    matched = true
                }
            }
        }
        if (!matched && binding.defaultOutput !== undefined && binding.defaultOutput !== '') {
            val = binding.defaultOutput
        }
    } else if (mode === 'thresholds') {
        const num = Number(val)
        const list = Array.isArray(binding.thresholds) ? binding.thresholds : []
        if (Number.isFinite(num) && list.length > 0) {
            const numeric = []
            const catchAll = []
            for (const entry of list) {
                if (entry.max === null || entry.max === undefined || entry.max === '') {
                    catchAll.push(entry)
                } else {
                    const max = Number(entry.max)
                    if (Number.isFinite(max)) {
                        numeric.push({ max, output: entry.output })
                    }
                }
            }
            numeric.sort((a, b) => a.max - b.max)
            let hit = false
            for (const entry of numeric) {
                if (num <= entry.max) {
                    val = entry.output
                    hit = true
                    break
                }
            }
            if (!hit && catchAll.length > 0) {
                val = catchAll[0].output
            } else if (!hit && binding.defaultOutput !== undefined && binding.defaultOutput !== '') {
                val = binding.defaultOutput
            }
        }
    } else if (mode === 'range') {
        const num = Number(val)
        const inMin = Number(binding.inMin !== undefined ? binding.inMin : 0)
        const inMax = Number(binding.inMax !== undefined ? binding.inMax : 100)
        const outMin = Number(binding.outMin !== undefined ? binding.outMin : 0)
        const outMax = Number(binding.outMax !== undefined ? binding.outMax : 100)
        if (Number.isFinite(num) && inMax !== inMin) {
            let ratio = (num - inMin) / (inMax - inMin)
            if (binding.clamp !== false) {
                ratio = Math.max(0, Math.min(1, ratio))
            }
            val = outMin + ratio * (outMax - outMin)
        }
    }

    if (binding.invert) {
        if (typeof val === 'boolean') val = !val
        else if (typeof val === 'number' && Number.isFinite(val)) val = -val
        else val = !toBoolean(val)
    }

    if (binding.format) {
        val = formatTemplate(binding.format, val, msg)
    }

    return val
}

function parseAttributesFromTag (attrStr) {
    const attrs = {}
    if (!attrStr) return attrs
    const re = /([A-Za-z_][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
    let m
    while ((m = re.exec(attrStr)) !== null) {
        attrs[m[1]] = m[2] !== undefined ? m[2] : m[3]
    }
    return attrs
}

function extractInlineBindings (svgString) {
    if (!svgString || typeof svgString !== 'string') return []
    const discovered = []
    const tagRe = /<[A-Za-z_][\w:-]*\s([^>]*?)\/?\s*>/g
    let m
    while ((m = tagRe.exec(svgString)) !== null) {
        const attrs = parseAttributesFromTag(m[1])
        const hasInline = Object.keys(attrs).some(k => k.startsWith('data-bind-'))
        if (!hasInline) continue

        const elId = attrs.id
        const topic = attrs['data-bind-topic'] || ''
        const format = attrs['data-bind-format'] || ''
        const transitionMs = attrs['data-bind-transition'] !== undefined ? Number(attrs['data-bind-transition']) : undefined

        // Standard data-bind-<type>="payload.path"
        for (const bindType of INLINE_BIND_ATTRS) {
            const attrName = `data-bind-${bindType}`
            if (!attrs[attrName]) continue
            const source = attrs[attrName].trim()
            const selector = elId ? `#${elId}` : `[${attrName}="${source}"]`
            discovered.push({
                inline: true,
                topic,
                source,
                selector,
                bindType,
                property: bindType === 'animation' ? (attrs['data-bind-animation-preset'] || 'pulse') : '',
                direction: attrs['data-bind-direction'] || 'up',
                format,
                transitionMs,
                mappingMode: 'direct'
            })
        }

        // D1 compatibility: data-bind-attributes="fill,r" + data-bind-values="payload.color,payload.size"
        if (attrs['data-bind-attributes'] && attrs['data-bind-values']) {
            const attrList = attrs['data-bind-attributes'].split(',').map(s => s.trim()).filter(Boolean)
            const valList = attrs['data-bind-values'].split(',').map(s => s.trim()).filter(Boolean)
            const len = Math.min(attrList.length, valList.length)
            for (let i = 0; i < len; i++) {
                const targetAttr = attrList[i]
                const source = valList[i]
                const selector = elId ? `#${elId}` : `[data-bind-values="${attrs['data-bind-values']}"]`
                discovered.push({
                    inline: true,
                    topic,
                    source,
                    selector,
                    bindType: PRESENTATION_PROPS.has(targetAttr) ? (targetAttr === 'fill' || targetAttr === 'stroke' || targetAttr === 'opacity' || targetAttr === 'visibility' ? targetAttr : 'style') : 'attribute',
                    property: targetAttr,
                    format,
                    transitionMs,
                    mappingMode: 'direct'
                })
            }
        }
    }
    return discovered
}

function bindingToOps (binding, val) {
    const selector = binding.selector
    if (!selector) return []
    const transitionMs = binding.transitionMs !== undefined && binding.transitionMs !== '' && Number.isFinite(Number(binding.transitionMs))
        ? Number(binding.transitionMs)
        : undefined
    const ops = []

    switch (binding.bindType) {
    case 'text':
        ops.push({ type: 'set_text', selector, value: val })
        break
    case 'html':
        ops.push({ type: 'set_html', selector, value: val })
        break
    case 'fill':
        ops.push({ type: 'set_style_attribute', selector, attribute: 'fill', value: val, transitionMs })
        break
    case 'stroke':
        ops.push({ type: 'set_style_attribute', selector, attribute: 'stroke', value: val, transitionMs })
        break
    case 'opacity':
        ops.push({ type: 'set_style_attribute', selector, attribute: 'opacity', value: val, transitionMs })
        break
    case 'visibility': {
        let vis
        if (val === 'visible' || val === 'hidden' || val === 'none') {
            vis = val
        } else {
            vis = toBoolean(val) ? 'visible' : 'none'
        }
        ops.push({ type: 'set_visibility', selector, visibility: vis, transitionMs })
        break
    }
    case 'class': {
        const cls = binding.property ? String(binding.property).trim() : ''
        if (cls) {
            ops.push({
                type: toBoolean(val) ? 'add_class' : 'remove_class',
                selector,
                className: cls
            })
        } else {
            ops.push({
                type: 'set_class',
                selector,
                className: val === null || val === undefined ? '' : String(val)
            })
        }
        break
    }
    case 'attribute':
        if (binding.property) {
            if (val === null || val === undefined) {
                ops.push({ type: 'remove_attribute', selector, attribute: binding.property })
            } else {
                ops.push({ type: 'set_attribute', selector, attribute: binding.property, value: val, transitionMs })
            }
        }
        break
    case 'style':
        if (binding.property) {
            if (val === null || val === undefined) {
                ops.push({ type: 'remove_style_attribute', selector, attribute: binding.property })
            } else {
                ops.push({ type: 'set_style_attribute', selector, attribute: binding.property, value: val, transitionMs })
            }
        }
        break
    case 'rotate':
        ops.push({ type: 'set_transform', selector, rotate: Number(val), origin: binding.origin || undefined, transitionMs })
        break
    case 'translate-x':
        ops.push({ type: 'set_transform', selector, translateX: Number(val), transitionMs })
        break
    case 'translate-y':
        ops.push({ type: 'set_transform', selector, translateY: Number(val), transitionMs })
        break
    case 'scale':
        ops.push({ type: 'set_transform', selector, scale: Number(val), origin: binding.origin || undefined, transitionMs })
        break
    case 'scale-x':
        ops.push({ type: 'set_transform', selector, scaleX: Number(val), origin: binding.origin || undefined, transitionMs })
        break
    case 'scale-y':
        ops.push({ type: 'set_transform', selector, scaleY: Number(val), origin: binding.origin || undefined, transitionMs })
        break
    case 'fill-level':
        ops.push({
            type: 'set_fill_level',
            selector,
            percent: Number(val),
            direction: binding.direction || binding.property || 'up',
            transitionMs
        })
        break
    case 'tooltip':
        if (val === null || val === undefined || val === false || val === '') {
            ops.push({ type: 'remove_tooltip', selector })
        } else if (typeof val === 'object') {
            ops.push({ type: 'set_tooltip', selector, tooltip: val })
        } else {
            ops.push({ type: 'set_tooltip', selector, tooltip: { text: String(val) } })
        }
        break
    case 'animation': {
        const preset = binding.property || 'pulse'
        let action = 'stop'
        if (val === 'start' || val === 'stop') {
            action = val
        } else if (typeof val === 'string' && val.trim() && toBoolean(val) && !['true', 'on', 'active'].includes(val.trim().toLowerCase())) {
            ops.push({
                type: 'animation',
                selector,
                action: 'start',
                preset: val.trim(),
                duration: binding.duration || undefined
            })
            return ops
        } else {
            action = toBoolean(val) ? 'start' : 'stop'
        }
        ops.push({
            type: 'animation',
            selector,
            action,
            preset,
            duration: binding.duration || undefined
        })
        break
    }
    default:
        break
    }
    return ops
}

function evaluateBindings (configBindings = [], inlineBindings = [], msg = {}) {
    const all = [
        ...(Array.isArray(inlineBindings) ? inlineBindings : []),
        ...(Array.isArray(configBindings) ? configBindings : [])
    ]
    const ops = []
    let matchedCount = 0

    for (const binding of all) {
        if (!binding || !binding.selector || !binding.bindType) continue
        if (!matchTopic(binding.topic, msg.topic)) continue

        const sourcePath = binding.source || 'payload'
        const rawValue = getByPath(msg, sourcePath)
        if (rawValue === undefined) continue

        const transformed = transformValue(rawValue, binding, msg)
        const nextOps = bindingToOps(binding, transformed)
        if (nextOps.length > 0) {
            ops.push(...nextOps)
            ops.push({
                type: 'record_binding_value',
                key: `${binding.selector}:${binding.bindType}:${binding.property || ''}`,
                value: transformed
            })
            matchedCount += 1
        }
    }

    return { ops, matchedCount }
}

module.exports = {
    BINDING_TYPES,
    PRESENTATION_PROPS,
    getByPath,
    matchTopic,
    formatTemplate,
    transformValue,
    extractInlineBindings,
    evaluateBindings,
    bindingToOps,
    toBoolean
}
