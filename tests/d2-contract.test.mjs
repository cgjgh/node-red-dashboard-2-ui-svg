import assert from 'node:assert/strict'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { assertValidD2Package } from '@cgjgh/node-red-dashboard-2-test-kit/bundle'
import { createWidgetHarness } from '@cgjgh/node-red-dashboard-2-test-kit/server'

import registerNode from '../nodes/ui-svg.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

describe('ui-svg Dashboard 2.0 contract', () => {
    it('handles ui_update overrides, SVG mutations, query replies, and redeploy', () => {
        const h1 = createWidgetHarness(registerNode, 'ui-svg', {
            id: 'svg-1',
            label: 'Floorplan',
            svg: '<svg viewBox="0 0 100 100"><rect id="lamp" width="20" height="20" fill="#888"/></svg>',
            passthru: false
        })

        // Dynamic ui_update property
        h1.input({
            ui_update: { label: 'Main Floor', showGrid: true }
        })
        assert.equal(h1.base.stores.state.getProperty('svg-1', 'label'), 'Main Floor')
        assert.equal(h1.base.stores.state.getProperty('svg-1', 'showGrid'), true)

        // Mutate attribute via command
        h1.input({
            payload: {
                command: 'update_attribute',
                selector: '#lamp',
                attribute: 'fill',
                value: '#22c55e'
            }
        })
        assert.ok(h1.datastore.get('svg-1')._svgSnapshot)

        // Query serialized state
        h1.input({
            payload: { command: 'get_attribute', selector: '#lamp', attribute: 'fill' }
        })
        assert.equal(h1.sent.length, 1)
        assert.equal(h1.sent[0].payload, '#22c55e')

        const h2 = h1.redeploy()
        h2.close()
    })

    it('passes assertValidD2Package()', () => {
        const summary = assertValidD2Package(path.resolve(__dirname, '..'))
        assert.equal(summary.valid, true)
        assert.equal(summary.widgets[0].component, 'UISvg')
    })
})
