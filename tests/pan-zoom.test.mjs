import assert from 'node:assert/strict'
import test from 'node:test'

import { clampPan, computeWheelZoom, computeZoomToRect } from '../ui/utils/pan-zoom.js'
import { scopeCustomCss } from '../ui/utils/svg-sanitize.js'

test('computeWheelZoom keeps cursor world coordinate anchored', () => {
    const start = { scale: 1, x: 0, y: 0 }
    const cx = 250
    const cy = 150
    const zoomed = computeWheelZoom(start, 2, cx, cy, 0.25, 8)
    assert.equal(zoomed.scale, 2)
    // World point before: (250 - 0)/1 = 250; after: (250 - x)/2 should equal 250
    assert.equal((cx - zoomed.x) / zoomed.scale, 250)
    assert.equal((cy - zoomed.y) / zoomed.scale, 150)

    const clampedMax = computeWheelZoom({ scale: 7, x: 0, y: 0 }, 2, 100, 100, 0.25, 8)
    assert.equal(clampedMax.scale, 8)
})

test('clampPan keeps stage partially visible inside viewport', () => {
    const clampedRight = clampPan({ scale: 1, x: 5000, y: 0 }, 400, 300, 0.25)
    assert.equal(clampedRight.x, 300)

    const clampedLeft = clampPan({ scale: 1, x: -5000, y: 0 }, 400, 300, 0.25)
    assert.equal(clampedLeft.x, -100)
})

test('computeZoomToRect centers element rectangle with padding', () => {
    const target = { x: 100, y: 50, width: 100, height: 100 }
    const res = computeZoomToRect(target, 400, 400, 50, 0.25, 8)
    assert.equal(res.scale, 3)
    // Center of rect (150, 100) maps to viewport center (200, 200)
    assert.equal(res.x + 150 * res.scale, 200)
    assert.equal(res.y + 100 * res.scale, 200)
})

test('scopeCustomCss prefixes selectors and preserves @keyframes and @media', () => {
    const css = `
        /* comment */
        @import url("https://evil.example/a.css");
        #lamp, .sensor { fill: red; }
        @keyframes pulse { 0% { opacity: 1; } 100% { opacity: 0.5; } }
        @media (max-width: 600px) { .label { font-size: 10px; } }
    `
    const scoped = scopeCustomCss(css, '#nrdb-ui-svg-1')
    assert.ok(!scoped.includes('@import'))
    assert.ok(scoped.includes('#nrdb-ui-svg-1 #lamp, #nrdb-ui-svg-1 .sensor'))
    assert.ok(scoped.includes('@keyframes pulse'))
    assert.ok(scoped.includes('@media (max-width: 600px)'))
    assert.ok(scoped.includes('#nrdb-ui-svg-1 .label'))
})
