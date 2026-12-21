import DOMPurify from 'dompurify'

const EXTRA_SVG_TAGS = [
    'animate', 'animateTransform', 'animateMotion', 'set', 'mpath', 'style'
]

const EXTRA_FOREIGN_TAGS = [
    'foreignObject', 'div', 'span', 'p', 'b', 'i', 'strong', 'em', 'br', 'hr',
    'input', 'select', 'option', 'textarea', 'button', 'label', 'table', 'thead',
    'tbody', 'tr', 'th', 'td', 'ul', 'ol', 'li'
]

const EXTRA_SVG_ATTRS = [
    'viewBox', 'preserveAspectRatio', 'xlink:href', 'href', 'xmlns', 'xmlns:xlink',
    'inkscape:label', 'inkscape:groupmode', 'sodipodi:nodetypes',
    'tabindex', 'role', 'aria-label', 'aria-hidden',
    'attributeName', 'attributeType', 'begin', 'end', 'dur', 'fill', 'from', 'to',
    'values', 'keyTimes', 'keySplines', 'calcMode', 'repeatCount', 'repeatDur',
    'restart', 'additive', 'accumulate', 'path', 'rotate', 'type', 'by',
    'data-tooltip', 'data-tooltip-title', 'data-label', 'data-ui-svg-interactive',
    'data-bind-text', 'data-bind-html', 'data-bind-fill', 'data-bind-stroke',
    'data-bind-visibility', 'data-bind-opacity', 'data-bind-class',
    'data-bind-rotate', 'data-bind-translate-x', 'data-bind-translate-y',
    'data-bind-scale', 'data-bind-fill-level', 'data-bind-tooltip',
    'data-bind-animation', 'data-bind-animation-preset', 'data-bind-direction',
    'data-bind-format', 'data-bind-topic', 'data-bind-transition',
    'data-bind-attributes', 'data-bind-values'
]

const EXTRA_FOREIGN_ATTRS = [
    'type', 'value', 'placeholder', 'min', 'max', 'step', 'checked', 'disabled',
    'readonly', 'name', 'for', 'selected', 'rows', 'cols'
]

const ASPECT_MAP = {
    contain: 'xMidYMid meet',
    cover: 'xMidYMid slice',
    fill: 'none',
    none: 'xMinYMin meet'
}

function getPurifier () {
    if (typeof window !== 'undefined' && DOMPurify && typeof DOMPurify.sanitize === 'function') {
        return DOMPurify
    }
    return null
}

export function sanitizeSvg (svgString, { sanitize = true, allowForeignObject = false } = {}) {
    if (!svgString || typeof svgString !== 'string') return ''
    if (!sanitize) return svgString
    const purifier = getPurifier()
    if (!purifier) return svgString

    const addTags = allowForeignObject
        ? [...EXTRA_SVG_TAGS, ...EXTRA_FOREIGN_TAGS]
        : [...EXTRA_SVG_TAGS]
    const addAttrs = allowForeignObject
        ? [...EXTRA_SVG_ATTRS, ...EXTRA_FOREIGN_ATTRS]
        : [...EXTRA_SVG_ATTRS]

    return purifier.sanitize(svgString, {
        USE_PROFILES: { svg: true, svgFilters: true, html: allowForeignObject },
        ADD_TAGS: addTags,
        ADD_ATTR: addAttrs,
        FORBID_TAGS: allowForeignObject ? ['script', 'iframe', 'object', 'embed'] : ['script', 'foreignObject', 'iframe', 'object', 'embed'],
        FORBID_ATTR: ['onload', 'onclick', 'onerror', 'onmouseover', 'onfocus', 'onanimationstart'],
        ALLOW_DATA_ATTR: true,
        KEEP_CONTENT: true
    })
}

export function sanitizeHtmlFragment (htmlString, sanitize = true) {
    if (!htmlString && htmlString !== 0) return ''
    const raw = String(htmlString)
    if (!sanitize) return raw
    const purifier = getPurifier()
    if (!purifier) return raw.replace(/<script[\s\S]*?<\/script>/gi, '')
    return purifier.sanitize(raw, {
        USE_PROFILES: { html: true, svg: true },
        FORBID_TAGS: ['script', 'iframe', 'object', 'embed']
    })
}

export function normalizeViewBox (svgEl, aspectFit = 'contain') {
    if (!svgEl) return null
    let viewBox = svgEl.getAttribute('viewBox')
    if (!viewBox) {
        const w = parseFloat(svgEl.getAttribute('width'))
        const h = parseFloat(svgEl.getAttribute('height'))
        if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
            viewBox = `0 0 ${w} ${h}`
        } else if (typeof svgEl.getBBox === 'function') {
            try {
                const box = svgEl.getBBox()
                if (box && box.width > 0 && box.height > 0) {
                    viewBox = `${box.x} ${box.y} ${box.width} ${box.height}`
                }
            } catch (_err) {
                // Element might not be laid out yet
            }
        }
        if (!viewBox) {
            viewBox = '0 0 800 600'
        }
        svgEl.setAttribute('viewBox', viewBox)
    }

    svgEl.setAttribute('width', '100%')
    svgEl.setAttribute('height', '100%')
    svgEl.setAttribute('preserveAspectRatio', ASPECT_MAP[aspectFit] || 'xMidYMid meet')
    return viewBox
}

/**
 * Scope arbitrary user CSS to a container selector while preserving @keyframes / @media blocks.
 */
export function scopeCustomCss (cssText, scopeSelector) {
    if (!cssText || typeof cssText !== 'string' || !scopeSelector) return ''
    // Remove @import rules and block comments to prevent external leaks / parser breakage
    const cleaned = cssText
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/@import\s+[^;]+;/gi, '')

    let out = ''
    let idx = 0
    const len = cleaned.length

    while (idx < len) {
        const openBrace = cleaned.indexOf('{', idx)
        if (openBrace === -1) break
        const header = cleaned.slice(idx, openBrace).trim()
        // Walk matching braces
        let depth = 1
        let cursor = openBrace + 1
        while (cursor < len && depth > 0) {
            if (cleaned[cursor] === '{') depth += 1
            else if (cleaned[cursor] === '}') depth -= 1
            cursor += 1
        }
        const body = cleaned.slice(openBrace + 1, cursor - 1)
        idx = cursor

        if (!header) continue

        if (/^@(-webkit-)?keyframes\b/i.test(header) || /^@font-face\b/i.test(header)) {
            out += `${header} {${body}}\n`
        } else if (/^@(media|supports|container)\b/i.test(header)) {
            out += `${header} {\n${scopeCustomCss(body, scopeSelector)}}\n`
        } else if (header.startsWith('@')) {
            out += `${header} {${body}}\n`
        } else {
            const scopedSelectors = header
                .split(',')
                .map(sel => sel.trim())
                .filter(Boolean)
                .map(sel => {
                    if (sel === ':root' || sel === 'svg') {
                        return sel === 'svg' ? `${scopeSelector} svg` : scopeSelector
                    }
                    if (sel.startsWith(scopeSelector)) return sel
                    return `${scopeSelector} ${sel}`
                })
                .join(', ')
            out += `${scopedSelectors} {${body}}\n`
        }
    }

    return out.trim()
}
