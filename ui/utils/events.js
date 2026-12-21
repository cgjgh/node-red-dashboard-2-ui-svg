import { safeQueryAll } from './svg-dom.js'

function parseTypedPayload (rule, elementId) {
    const type = rule.payloadType || 'auto'
    if (type === 'id') return elementId || ''
    if (rule.message && rule.message.payload !== undefined && rule.payload === undefined) {
        return rule.message.payload
    }
    const raw = rule.payload
    if (raw === undefined || raw === null || raw === '') {
        return elementId || ''
    }
    if (type === 'num') return Number(raw)
    if (type === 'bool') return raw === true || String(raw).toLowerCase() === 'true'
    if (type === 'json') {
        if (typeof raw === 'object') return raw
        try {
            return JSON.parse(raw)
        } catch (_err) {
            return raw
        }
    }
    return raw
}

export function clientToSvgPoint (svgRoot, clientX, clientY) {
    if (!svgRoot || typeof svgRoot.createSVGPoint !== 'function' || typeof svgRoot.getScreenCTM !== 'function') {
        return { x: 0, y: 0 }
    }
    const ctm = svgRoot.getScreenCTM()
    if (!ctm) return { x: 0, y: 0 }
    const pt = svgRoot.createSVGPoint()
    pt.x = clientX
    pt.y = clientY
    const transformed = pt.matrixTransform(ctm.inverse())
    return {
        x: Math.round(transformed.x),
        y: Math.round(transformed.y)
    }
}

export function getElementLabel (el) {
    if (!el) return ''
    const direct = el.getAttribute('inkscape:label') || el.getAttribute('data-label') || el.getAttribute('aria-label') || el.getAttribute('data-svg-title')
    if (direct) return direct
    const titleEl = el.querySelector(':scope > title')
    if (titleEl && titleEl.textContent) return titleEl.textContent.trim()
    return ''
}

export function buildEventMessage (rule, matchedEl, eventType, nativeEvent, svgRoot, extra = {}) {
    const elementId = matchedEl ? (matchedEl.getAttribute('id') || '') : ''
    const selector = rule ? rule.selector : (elementId ? `#${elementId}` : '')

    let clientX = 0
    let clientY = 0
    let pageX = 0
    let pageY = 0
    let screenX = 0
    let screenY = 0
    if (nativeEvent) {
        const pt = nativeEvent.changedTouches && nativeEvent.changedTouches[0]
            ? nativeEvent.changedTouches[0]
            : nativeEvent
        clientX = Math.trunc(pt.clientX || 0)
        clientY = Math.trunc(pt.clientY || 0)
        pageX = Math.trunc(pt.pageX || 0)
        pageY = Math.trunc(pt.pageY || 0)
        screenX = Math.trunc(pt.screenX || 0)
        screenY = Math.trunc(pt.screenY || 0)
    }

    const svgPt = clientToSvgPoint(svgRoot, clientX, clientY)
    let bbox = [0, 0, 0, 0]
    let rect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }
    if (matchedEl && typeof matchedEl.getBoundingClientRect === 'function') {
        const r = matchedEl.getBoundingClientRect()
        bbox = [Math.trunc(r.left), Math.trunc(r.bottom), Math.trunc(r.right), Math.trunc(r.top)]
        rect = {
            left: Math.trunc(r.left),
            top: Math.trunc(r.top),
            right: Math.trunc(r.right),
            bottom: Math.trunc(r.bottom),
            width: Math.trunc(r.width),
            height: Math.trunc(r.height)
        }
    }

    const baseMsg = rule && rule.message && typeof rule.message === 'object'
        ? { ...rule.message }
        : {}

    const topic = (rule && rule.topic) ? rule.topic : (baseMsg.topic !== undefined ? baseMsg.topic : elementId)
    const payload = rule ? parseTypedPayload(rule, elementId) : elementId

    const msg = {
        ...baseMsg,
        topic,
        payload,
        elementId,
        selector,
        event: {
            type: eventType,
            svgX: svgPt.x,
            svgY: svgPt.y,
            clientX,
            clientY,
            pageX,
            pageY,
            screenX,
            screenY,
            bbox,
            rect,
            label: getElementLabel(matchedEl),
            dataset: matchedEl && matchedEl.dataset ? { ...matchedEl.dataset } : {},
            altKey: !!(nativeEvent && nativeEvent.altKey),
            ctrlKey: !!(nativeEvent && nativeEvent.ctrlKey),
            shiftKey: !!(nativeEvent && nativeEvent.shiftKey),
            metaKey: !!(nativeEvent && nativeEvent.metaKey),
            ...extra
        }
    }

    if (eventType === 'change' && nativeEvent && nativeEvent.target) {
        msg.event.value = nativeEvent.target.type === 'number'
            ? nativeEvent.target.valueAsNumber
            : nativeEvent.target.value
    }

    return msg
}

export function mergeEventRules (configEvents = [], dynamicEvents = [], removedEvents = []) {
    const removedSet = new Set(
        (removedEvents || []).map(r => `${r.selector}::${r.event}`)
    )
    const merged = []
    const add = (rule) => {
        if (!rule || !rule.selector || !rule.event) return
        if (removedSet.has(`${rule.selector}::${rule.event}`)) return
        const idx = merged.findIndex(r => r.selector === rule.selector && r.event === rule.event)
        if (idx !== -1) merged.splice(idx, 1, rule)
        else merged.push(rule)
    }
    ;(configEvents || []).forEach(add)
    ;(dynamicEvents || []).forEach(add)
    return merged
}

export function decorateInteractiveElements (svgRoot, rules, { clickableCursor = true, emitAllClicks = false } = {}) {
    if (!svgRoot) return
    svgRoot.querySelectorAll('[data-ui-svg-interactive]').forEach(el => {
        el.removeAttribute('data-ui-svg-interactive')
        el.removeAttribute('data-ui-svg-dblclick')
    })

    const mark = (el, isDbl) => {
        if (!el || el === svgRoot) return
        el.setAttribute('data-ui-svg-interactive', 'true')
        if (isDbl) el.setAttribute('data-ui-svg-dblclick', 'true')
        if (clickableCursor) el.style.cursor = 'pointer'
        if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0')
        if (!el.hasAttribute('role')) el.setAttribute('role', 'button')
    }

    rules.forEach(rule => {
        safeQueryAll(svgRoot, rule.selector).forEach(el => mark(el, rule.event === 'dblclick'))
    })
    if (emitAllClicks) {
        svgRoot.querySelectorAll('[id]').forEach(el => mark(el, false))
    }
}

export function findMatchingRules (svgRoot, targetEl, eventType, rules) {
    if (!svgRoot || !targetEl || !rules || rules.length === 0) return []
    const hits = []
    let current = targetEl
    while (current && current !== svgRoot && current.nodeType === 1) {
        for (const rule of rules) {
            if (rule.event !== eventType && !(rule.event === 'hover' && (eventType === 'mouseenter' || eventType === 'mouseleave'))) {
                continue
            }
            try {
                if (current.matches && current.matches(rule.selector)) {
                    hits.push({ rule, el: current })
                }
            } catch (_err) {
                // Skip invalid selector
            }
        }
        current = current.parentNode
    }
    return hits
}
