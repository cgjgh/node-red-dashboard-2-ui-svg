'use strict'

const { toBoolean } = require('./bindings.js')

const COMMAND_ALIASES = {
    update_attribute: 'set_attribute',
    update_style: 'set_style_attribute',
    update_text: 'set_text',
    update_innerHTML: 'set_html',
    update_innerhtml: 'set_html',
    set_innerHTML: 'set_html'
}

const KNOWN_COMMANDS = new Set([
    'set_svg',
    'update_svg',
    'reset_svg',
    'clear_state',
    'get_svg',
    'get_state',
    'get_delta',
    'set_attribute',
    'remove_attribute',
    'replace_attribute',
    'get_attribute',
    'set_style',
    'set_style_attribute',
    'remove_style_attribute',
    'set_text',
    'set_html',
    'get_text',
    'add_class',
    'remove_class',
    'toggle_class',
    'set_class',
    'set_visibility',
    'show',
    'hide',
    'set_transform',
    'set_fill_level',
    'set_tooltip',
    'remove_tooltip',
    'add_element',
    'remove_element',
    'set_value',
    'add_event',
    'remove_event',
    'start_animation',
    'stop_animation',
    'trigger_animation',
    'zoom',
    'zoom_in',
    'zoom_out',
    'pan',
    'zoom_to_element',
    'fit',
    'reset_zoom',
    'set_viewbox'
])

const ALLOWED_EVENTS = new Set([
    'click', 'dblclick', 'longpress', 'contextmenu', 'hover',
    'mouseenter', 'mouseleave', 'mouseover', 'mouseout',
    'mousedown', 'mouseup', 'focus', 'focusin', 'focusout', 'blur',
    'keyup', 'keydown', 'touchstart', 'touchend', 'change'
])

function isPlainObject (val) {
    return val !== null && typeof val === 'object' && !Array.isArray(val) && !Buffer.isBuffer(val)
}

function normalizeSelector (item) {
    if (typeof item.selector === 'string' && item.selector.trim()) {
        return item.selector.trim()
    }
    if (typeof item.elementId === 'string' && item.elementId.trim()) {
        const clean = item.elementId.trim().replace(/^#+/, '')
        return `#${clean}`
    }
    return null
}

function normalizeCommandName (name) {
    if (!name || typeof name !== 'string') return null
    const trimmed = name.trim()
    return COMMAND_ALIASES[trimmed] || trimmed
}

function requireField (cond, message) {
    if (!cond) {
        throw new Error(message)
    }
}

function coerceSvgString (raw) {
    if (Buffer.isBuffer(raw)) {
        return raw.toString('utf8')
    }
    if (typeof raw === 'string') {
        return raw
    }
    throw new Error('SVG payload must be a string or Buffer')
}

function expandCommandItem (rawItem, ops, queries) {
    const cmd = normalizeCommandName(rawItem.command)
    requireField(cmd && KNOWN_COMMANDS.has(cmd), `Unsupported command '${rawItem.command}'`)
    const selector = normalizeSelector(rawItem)

    switch (cmd) {
    case 'set_svg': {
        const svg = coerceSvgString(rawItem.svg)
        requireField(svg.includes('<svg'), 'Invalid SVG string: missing <svg> element')
        ops.push({ type: 'set_svg', svg })
        break
    }
    case 'update_svg': {
        const svg = coerceSvgString(rawItem.svg)
        requireField(svg.includes('<svg'), 'Invalid SVG string: missing <svg> element')
        ops.push({ type: 'update_svg', svg })
        break
    }
    case 'reset_svg':
        ops.push({ type: 'reset_svg' })
        break
    case 'clear_state':
        ops.push({ type: 'clear_state' })
        break
    case 'get_svg':
        queries.push({ type: 'get_svg' })
        break
    case 'get_state':
        queries.push({ type: 'get_state' })
        break
    case 'get_delta':
        queries.push({ type: 'get_delta' })
        break
    case 'set_attribute': {
        const attribute = rawItem.attribute || rawItem.attributeName
        const value = rawItem.value !== undefined ? rawItem.value : rawItem.attributeValue
        requireField(selector, `Command '${cmd}' requires 'selector' or 'elementId'`)
        requireField(attribute, `Command '${cmd}' requires 'attribute'`)
        requireField(value !== undefined, `Command '${cmd}' requires 'value'`)
        ops.push({ type: 'set_attribute', selector, attribute, value, transitionMs: rawItem.transitionMs })
        break
    }
    case 'remove_attribute': {
        const attribute = rawItem.attribute || rawItem.attributeName
        requireField(selector, `Command '${cmd}' requires 'selector' or 'elementId'`)
        requireField(attribute, `Command '${cmd}' requires 'attribute'`)
        ops.push({ type: 'remove_attribute', selector, attribute })
        break
    }
    case 'replace_attribute': {
        const attribute = rawItem.attribute || rawItem.attributeName
        const value = rawItem.value !== undefined ? rawItem.value : rawItem.attributeValue
        requireField(selector, `Command '${cmd}' requires 'selector' or 'elementId'`)
        requireField(attribute && rawItem.regex !== undefined && value !== undefined, `Command '${cmd}' requires 'attribute', 'regex', and 'value'`)
        ops.push({ type: 'replace_attribute', selector, attribute, regex: rawItem.regex, flags: rawItem.flags, value })
        break
    }
    case 'get_attribute': {
        const attribute = rawItem.attribute || rawItem.attributeName
        requireField(selector, `Command '${cmd}' requires 'selector' or 'elementId'`)
        requireField(attribute, `Command '${cmd}' requires 'attribute'`)
        queries.push({ type: 'get_attribute', selector, attribute })
        break
    }
    case 'set_style': {
        requireField(selector, `Command '${cmd}' requires 'selector' or 'elementId'`)
        requireField(rawItem.style !== undefined, `Command '${cmd}' requires 'style'`)
        ops.push({ type: 'set_style', selector, style: rawItem.style, transitionMs: rawItem.transitionMs })
        break
    }
    case 'set_style_attribute': {
        const attribute = rawItem.attribute || rawItem.attributeName || rawItem.property
        const value = rawItem.value !== undefined ? rawItem.value : rawItem.attributeValue
        requireField(selector, `Command '${cmd}' requires 'selector' or 'elementId'`)
        requireField(attribute, `Command '${cmd}' requires 'attribute'`)
        requireField(value !== undefined, `Command '${cmd}' requires 'value'`)
        ops.push({ type: 'set_style_attribute', selector, attribute, value, transitionMs: rawItem.transitionMs })
        break
    }
    case 'remove_style_attribute': {
        const attribute = rawItem.attribute || rawItem.attributeName || rawItem.property
        requireField(selector, `Command '${cmd}' requires 'selector' or 'elementId'`)
        requireField(attribute, `Command '${cmd}' requires 'attribute'`)
        ops.push({ type: 'remove_style_attribute', selector, attribute })
        break
    }
    case 'set_text': {
        const value = rawItem.text !== undefined
            ? rawItem.text
            : (rawItem.textContent !== undefined ? rawItem.textContent : rawItem.value)
        requireField(selector, `Command '${cmd}' requires 'selector' or 'elementId'`)
        requireField(value !== undefined, `Command '${cmd}' requires 'text' or 'textContent'`)
        ops.push({ type: 'set_text', selector, value })
        break
    }
    case 'set_html': {
        const value = rawItem.html !== undefined
            ? rawItem.html
            : (rawItem.textContent !== undefined ? rawItem.textContent : rawItem.text)
        requireField(selector, `Command '${cmd}' requires 'selector' or 'elementId'`)
        requireField(value !== undefined, `Command '${cmd}' requires 'html'`)
        ops.push({ type: 'set_html', selector, value })
        break
    }
    case 'get_text':
        requireField(selector, `Command '${cmd}' requires 'selector' or 'elementId'`)
        queries.push({ type: 'get_text', selector })
        break
    case 'add_class': {
        const cls = rawItem.className || rawItem.class
        requireField(selector && cls, `Command '${cmd}' requires 'selector' and 'className'`)
        ops.push({ type: 'add_class', selector, className: cls })
        break
    }
    case 'remove_class': {
        const cls = rawItem.className || rawItem.class
        requireField(selector && cls, `Command '${cmd}' requires 'selector' and 'className'`)
        ops.push({ type: 'remove_class', selector, className: cls })
        break
    }
    case 'toggle_class': {
        const cls = rawItem.className || rawItem.class
        requireField(selector && cls, `Command '${cmd}' requires 'selector' and 'className'`)
        ops.push({ type: 'toggle_class', selector, className: cls })
        break
    }
    case 'set_class': {
        const cls = rawItem.className !== undefined ? rawItem.className : rawItem.class
        requireField(selector && cls !== undefined, `Command '${cmd}' requires 'selector' and 'className'`)
        ops.push({ type: 'set_class', selector, className: cls })
        break
    }
    case 'show':
        requireField(selector, "Command 'show' requires 'selector' or 'elementId'")
        ops.push({ type: 'set_visibility', selector, visibility: 'visible', transitionMs: rawItem.transitionMs })
        break
    case 'hide':
        requireField(selector, "Command 'hide' requires 'selector' or 'elementId'")
        ops.push({ type: 'set_visibility', selector, visibility: rawItem.display === false ? 'hidden' : 'none', transitionMs: rawItem.transitionMs })
        break
    case 'set_visibility': {
        requireField(selector, "Command 'set_visibility' requires 'selector' or 'elementId'")
        let vis = rawItem.visibility !== undefined ? rawItem.visibility : rawItem.value
        if (typeof vis === 'boolean') vis = vis ? 'visible' : 'none'
        if (vis !== 'visible' && vis !== 'hidden' && vis !== 'none') {
            vis = toBoolean(vis) ? 'visible' : 'none'
        }
        ops.push({ type: 'set_visibility', selector, visibility: vis, transitionMs: rawItem.transitionMs })
        break
    }
    case 'set_transform':
        requireField(selector, "Command 'set_transform' requires 'selector' or 'elementId'")
        ops.push({
            type: 'set_transform',
            selector,
            rotate: rawItem.rotate,
            translateX: rawItem.translateX,
            translateY: rawItem.translateY,
            scale: rawItem.scale,
            scaleX: rawItem.scaleX,
            scaleY: rawItem.scaleY,
            origin: rawItem.origin,
            transitionMs: rawItem.transitionMs
        })
        break
    case 'set_fill_level': {
        requireField(selector, "Command 'set_fill_level' requires 'selector' or 'elementId'")
        const percent = rawItem.percent !== undefined ? rawItem.percent : rawItem.value
        requireField(percent !== undefined, "Command 'set_fill_level' requires 'percent' or 'value'")
        ops.push({
            type: 'set_fill_level',
            selector,
            percent: Number(percent),
            direction: rawItem.direction || 'up',
            transitionMs: rawItem.transitionMs
        })
        break
    }
    case 'set_tooltip': {
        requireField(selector, "Command 'set_tooltip' requires 'selector' or 'elementId'")
        const tooltip = rawItem.tooltip !== undefined
            ? rawItem.tooltip
            : { title: rawItem.title, text: rawItem.text, html: rawItem.html }
        ops.push({ type: 'set_tooltip', selector, tooltip })
        break
    }
    case 'remove_tooltip':
        requireField(selector, "Command 'remove_tooltip' requires 'selector' or 'elementId'")
        ops.push({ type: 'remove_tooltip', selector })
        break
    case 'add_element': {
        const tag = rawItem.type || rawItem.tag
        requireField(tag, "Command 'add_element' requires 'type' or 'tag'")
        ops.push({
            type: 'add_element',
            tag,
            id: rawItem.id ? String(rawItem.id).replace(/^#+/, '') : null,
            parentSelector: rawItem.parentSelector || null,
            foreign: !!rawItem.foreignElement || !!rawItem.foreign,
            attrs: rawItem.attributes || rawItem.attrs || {},
            style: rawItem.style || null,
            text: rawItem.text,
            html: rawItem.html
        })
        break
    }
    case 'remove_element':
        requireField(selector, "Command 'remove_element' requires 'selector' or 'elementId'")
        ops.push({ type: 'remove_element', selector })
        break
    case 'set_value':
        requireField(selector, "Command 'set_value' requires 'selector' or 'elementId'")
        ops.push({ type: 'set_value', selector, value: rawItem.value })
        break
    case 'add_event': {
        requireField(selector && rawItem.event, "Command 'add_event' requires 'selector' and 'event'")
        requireField(ALLOWED_EVENTS.has(rawItem.event), `Unsupported event '${rawItem.event}'`)
        ops.push({
            type: 'add_event',
            selector,
            event: rawItem.event,
            topic: rawItem.topic,
            payload: rawItem.payload,
            payloadType: rawItem.payloadType || 'auto',
            message: rawItem.message || null,
            preventDefault: !!rawItem.preventDefault,
            longPressMs: rawItem.longPressMs
        })
        break
    }
    case 'remove_event':
        requireField(selector && rawItem.event, "Command 'remove_event' requires 'selector' and 'event'")
        ops.push({ type: 'remove_event', selector, event: rawItem.event })
        break
    case 'start_animation':
    case 'stop_animation':
    case 'trigger_animation': {
        requireField(selector, `Command '${cmd}' requires 'selector' or 'elementId'`)
        const action = cmd === 'stop_animation'
            ? 'stop'
            : (cmd === 'start_animation' ? 'start' : (rawItem.action || 'start'))
        ops.push({
            type: 'animation',
            selector,
            action,
            preset: rawItem.preset || null,
            duration: rawItem.duration || null,
            repeat: rawItem.repeat || null
        })
        break
    }
    case 'zoom':
        ops.push({
            type: 'viewport',
            mode: 'zoom',
            scale: rawItem.scale !== undefined ? Number(rawItem.scale) : undefined,
            x: rawItem.x !== undefined ? Number(rawItem.x) : undefined,
            y: rawItem.y !== undefined ? Number(rawItem.y) : undefined,
            animate: rawItem.animate !== false
        })
        break
    case 'zoom_in':
        ops.push({ type: 'viewport', mode: 'zoom_in', factor: rawItem.factor !== undefined ? Number(rawItem.factor) : 1.25 })
        break
    case 'zoom_out':
        ops.push({ type: 'viewport', mode: 'zoom_out', factor: rawItem.factor !== undefined ? Number(rawItem.factor) : 0.8 })
        break
    case 'pan':
        ops.push({
            type: 'viewport',
            mode: 'pan',
            x: rawItem.x !== undefined ? Number(rawItem.x) : undefined,
            y: rawItem.y !== undefined ? Number(rawItem.y) : undefined,
            dx: rawItem.dx !== undefined ? Number(rawItem.dx) : undefined,
            dy: rawItem.dy !== undefined ? Number(rawItem.dy) : undefined,
            animate: rawItem.animate !== false
        })
        break
    case 'zoom_to_element':
        requireField(selector, "Command 'zoom_to_element' requires 'selector' or 'elementId'")
        ops.push({
            type: 'viewport',
            mode: 'zoom_to_element',
            selector,
            padding: rawItem.padding !== undefined ? Number(rawItem.padding) : 24,
            animate: rawItem.animate !== false
        })
        break
    case 'fit':
    case 'reset_zoom':
        ops.push({ type: 'viewport', mode: 'reset', animate: rawItem.animate !== false })
        break
    case 'set_viewbox': {
        const viewBox = rawItem.viewBox || rawItem.viewbox
        requireField(typeof viewBox === 'string' && viewBox.trim(), "Command 'set_viewbox' requires 'viewBox'")
        ops.push({ type: 'viewport', mode: 'set_viewbox', viewBox: viewBox.trim() })
        break
    }
    default:
        break
    }
}

function expandShorthandDescriptor (selector, desc, ops) {
    if (desc === null || desc === undefined) return
    if (typeof desc === 'string' || typeof desc === 'number') {
        ops.push({ type: 'set_text', selector, value: String(desc) })
        return
    }
    if (!isPlainObject(desc)) return

    const transitionMs = desc.transitionMs !== undefined ? Number(desc.transitionMs) : undefined
    if (desc.fill !== undefined) ops.push({ type: 'set_style_attribute', selector, attribute: 'fill', value: desc.fill, transitionMs })
    if (desc.stroke !== undefined) ops.push({ type: 'set_style_attribute', selector, attribute: 'stroke', value: desc.stroke, transitionMs })
    if (desc.opacity !== undefined) ops.push({ type: 'set_style_attribute', selector, attribute: 'opacity', value: desc.opacity, transitionMs })
    if (desc.visibility !== undefined) {
        let vis = desc.visibility
        if (typeof vis === 'boolean') vis = vis ? 'visible' : 'none'
        ops.push({ type: 'set_visibility', selector, visibility: vis, transitionMs })
    }
    if (desc.text !== undefined) ops.push({ type: 'set_text', selector, value: desc.text })
    if (desc.html !== undefined) ops.push({ type: 'set_html', selector, value: desc.html })
    if (desc.class !== undefined) ops.push({ type: 'set_class', selector, className: desc.class })
    if (desc.classAdd !== undefined) ops.push({ type: 'add_class', selector, className: desc.classAdd })
    if (desc.classRemove !== undefined) ops.push({ type: 'remove_class', selector, className: desc.classRemove })
    if (desc.classToggle !== undefined) ops.push({ type: 'toggle_class', selector, className: desc.classToggle })

    const hasTransform = ['rotate', 'translateX', 'translateY', 'scale', 'scaleX', 'scaleY', 'origin'].some(k => desc[k] !== undefined)
    if (hasTransform) {
        ops.push({
            type: 'set_transform',
            selector,
            rotate: desc.rotate,
            translateX: desc.translateX,
            translateY: desc.translateY,
            scale: desc.scale,
            scaleX: desc.scaleX,
            scaleY: desc.scaleY,
            origin: desc.origin,
            transitionMs
        })
    }

    if (desc.fillLevel !== undefined) {
        if (isPlainObject(desc.fillLevel)) {
            ops.push({
                type: 'set_fill_level',
                selector,
                percent: Number(desc.fillLevel.percent),
                direction: desc.fillLevel.direction || 'up',
                transitionMs: desc.fillLevel.transitionMs !== undefined ? Number(desc.fillLevel.transitionMs) : transitionMs
            })
        } else {
            ops.push({ type: 'set_fill_level', selector, percent: Number(desc.fillLevel), direction: 'up', transitionMs })
        }
    }

    if (desc.tooltip !== undefined) {
        if (desc.tooltip === false || desc.tooltip === null) {
            ops.push({ type: 'remove_tooltip', selector })
        } else {
            ops.push({ type: 'set_tooltip', selector, tooltip: desc.tooltip })
        }
    }

    if (desc.animation !== undefined) {
        if (desc.animation === false || desc.animation === null || desc.animation === 'stop') {
            ops.push({ type: 'animation', selector, action: 'stop' })
        } else if (typeof desc.animation === 'string') {
            ops.push({ type: 'animation', selector, action: 'start', preset: desc.animation })
        } else if (isPlainObject(desc.animation)) {
            ops.push({
                type: 'animation',
                selector,
                action: desc.animation.action || 'start',
                preset: desc.animation.preset || null,
                duration: desc.animation.duration || null,
                repeat: desc.animation.repeat || null
            })
        }
    }

    if (isPlainObject(desc.attrs)) {
        for (const [attr, val] of Object.entries(desc.attrs)) {
            if (val === null || val === undefined) {
                ops.push({ type: 'remove_attribute', selector, attribute: attr })
            } else {
                ops.push({ type: 'set_attribute', selector, attribute: attr, value: val, transitionMs })
            }
        }
    }

    if (isPlainObject(desc.style)) {
        ops.push({ type: 'set_style', selector, style: desc.style, transitionMs })
    }
}

function parseCommands (msg = {}) {
    const ops = []
    const queries = []
    const errors = []
    const payload = msg.payload
    const topicStr = typeof msg.topic === 'string' ? msg.topic.trim() : ''

    // 1. Explicit command object in payload
    if (isPlainObject(payload) && typeof payload.command === 'string') {
        try {
            expandCommandItem(payload, ops, queries)
        } catch (err) {
            errors.push(err.message)
        }
        return { ops, queries, errors, handled: true, mode: 'command' }
    }

    // 2. Explicit array of command objects in payload (or topic carries shared command)
    if (Array.isArray(payload) && payload.length > 0 && payload.every(i => isPlainObject(i))) {
        const topicParts = topicStr.split('|')
        const topicCmd = normalizeCommandName(topicParts[0])
        const hasCmdField = payload.some(i => typeof i.command === 'string')
        const topicIsCmd = topicCmd && KNOWN_COMMANDS.has(topicCmd)

        if (hasCmdField || topicIsCmd) {
            for (const item of payload) {
                try {
                    const merged = item.command ? item : { command: topicCmd, ...item }
                    expandCommandItem(merged, ops, queries)
                } catch (err) {
                    errors.push(err.message)
                }
            }
            return { ops, queries, errors, handled: true, mode: 'command' }
        }
    }

    // 3. Topic command shorthand: "set_text|#temp" or "set_style_attribute|#lamp|fill"
    if (topicStr) {
        const topicParts = topicStr.split('|')
        const cmd = normalizeCommandName(topicParts[0])
        if (cmd && KNOWN_COMMANDS.has(cmd)) {
            const selector = topicParts[1] ? topicParts[1].trim() : undefined
            const attr = topicParts[2] ? topicParts[2].trim() : undefined
            try {
                const item = { command: cmd }
                if (selector) item.selector = selector
                if (cmd === 'set_svg' || cmd === 'update_svg') {
                    item.svg = payload
                } else if (cmd === 'set_text') {
                    item.text = payload
                } else if (cmd === 'set_html') {
                    item.html = payload
                } else if (cmd === 'set_style') {
                    item.style = payload
                } else if (cmd === 'set_attribute' || cmd === 'set_style_attribute') {
                    item.attribute = attr
                    item.value = payload
                } else if (cmd === 'set_fill_level') {
                    item.percent = payload
                } else if (cmd === 'set_tooltip') {
                    item.tooltip = payload
                } else if (cmd === 'set_viewbox') {
                    item.viewBox = payload
                } else if (isPlainObject(payload)) {
                    Object.assign(item, payload)
                }
                expandCommandItem(item, ops, queries)
            } catch (err) {
                errors.push(err.message)
            }
            return { ops, queries, errors, handled: true, mode: 'topic-command' }
        }
    }

    // 4. Selector-map shorthand: { '#light_living': { fill: 'yellow' }, '#temp': '22 C' }
    if (isPlainObject(payload)) {
        const keys = Object.keys(payload)
        if (keys.length > 0 && keys.every(k => k.startsWith('#') || k.startsWith('.'))) {
            for (const selector of keys) {
                expandShorthandDescriptor(selector, payload[selector], ops)
            }
            return { ops, queries, errors, handled: true, mode: 'selector-map' }
        }
    }

    // 5. Explicit #id topic shorthand (not matched if bindings exist; caller decides precedence)
    const idTopicMatch = /^#[A-Za-z_][\w:-]*$/.test(topicStr)
    if (idTopicMatch && payload !== undefined) {
        expandShorthandDescriptor(topicStr, payload, ops)
        return { ops, queries, errors, handled: true, mode: 'topic-id' }
    }

    return { ops, queries, errors, handled: false, mode: null }
}

module.exports = {
    ALLOWED_EVENTS,
    KNOWN_COMMANDS,
    COMMAND_ALIASES,
    parseCommands,
    normalizeSelector,
    expandShorthandDescriptor
}
