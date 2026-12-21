import assert from 'node:assert/strict'
import test from 'node:test'

import stateModule from '../nodes/lib/svg-state.js'

const { SvgStateStore } = stateModule

const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">
    <rect id="room_a" x="10" y="10" width="80" height="80" fill="#111111" style="stroke:#222222"/>
    <text id="temp_a" x="50" y="50">20.0</text>
</svg>`

test('SvgStateStore applies patches, increments revision, and serializes SVG cleanly', () => {
    const store = new SvgStateStore(SAMPLE_SVG)
    assert.equal(store.revision, 0)
    assert.equal(store.queryText('#temp_a'), '20.0')
    assert.equal(store.queryAttribute('#room_a', 'fill'), '#111111')

    const res = store.applyOps([
        { type: 'set_style_attribute', selector: '#room_a', attribute: 'fill', value: '#facc15' },
        { type: 'set_text', selector: '#temp_a', value: '23.4 °C' },
        { type: 'add_class', selector: '#room_a', className: 'lit active' }
    ])
    assert.equal(res.prevRevision, 0)
    assert.equal(res.revision, 1)
    assert.equal(res.requiresFullHydrate, false)
    assert.equal(store.queryText('#temp_a'), '23.4 °C')

    const serialized = store.serializeSvg()
    assert.ok(serialized.includes('fill:#facc15'))
    assert.ok(serialized.includes('stroke:#222222'))
    assert.ok(serialized.includes('>23.4 °C</text>'))
    assert.ok(serialized.includes('class="lit active"'))
})

test('SvgStateStore update_svg preserves patches, added elements, events, and animations', () => {
    const store = new SvgStateStore(SAMPLE_SVG)
    store.applyOps([
        { type: 'set_style_attribute', selector: '#room_a', attribute: 'fill', value: '#22c55e' },
        { type: 'add_element', tag: 'circle', id: 'sensor_1', attrs: { cx: 20, cy: 20, r: 5 } },
        { type: 'add_event', selector: '#room_a', event: 'click', topic: 'room/a' },
        { type: 'animation', selector: '#sensor_1', action: 'start', preset: 'pulse' }
    ])

    const updatedSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 150">
        <rect id="room_a" x="0" y="0" width="120" height="100" fill="#000000"/>
        <text id="temp_a" x="60" y="50">NEW</text>
    </svg>`

    const res = store.applyOps([{ type: 'update_svg', svg: updatedSvg }])
    assert.equal(res.requiresFullHydrate, true)
    assert.equal(store.patches['#room_a'].styles.fill, '#22c55e')
    assert.equal(store.addedElements.length, 1)
    assert.equal(store.addedElements[0].id, 'sensor_1')
    assert.equal(store.dynamicEvents.length, 1)
    assert.ok(store.activeAnimations['#sensor_1::pulse'])

    const serialized = store.serializeSvg()
    assert.ok(serialized.includes('viewBox="0 0 300 150"'))
    assert.ok(serialized.includes('fill:#22c55e'))
    assert.ok(serialized.includes('id="sensor_1"'))
})

test('SvgStateStore set_svg, clear_state, and reset_svg reset runtime mutations', () => {
    const store = new SvgStateStore(SAMPLE_SVG)
    store.applyOps([
        { type: 'set_text', selector: '#temp_a', value: '99' },
        { type: 'add_element', tag: 'rect', id: 'extra', attrs: { x: 0, y: 0, width: 10, height: 10 } }
    ])

    store.applyOps([{ type: 'clear_state' }])
    assert.equal(Object.keys(store.patches).length, 0)
    assert.equal(store.addedElements.length, 0)
    assert.equal(store.queryText('#temp_a'), '20.0')

    store.applyOps([{ type: 'set_svg', svg: '<svg viewBox="0 0 10 10"><text id="x">Hi</text></svg>' }])
    assert.equal(store.queryText('#x'), 'Hi')

    store.applyOps([{ type: 'reset_svg' }])
    assert.equal(store.queryText('#temp_a'), '20.0')
})

test('SvgStateStore snapshot round-trip, replace_attribute, remove_element, and fillLevel clamp', () => {
    const store = new SvgStateStore(SAMPLE_SVG)
    store.applyOps([
        { type: 'replace_attribute', selector: '#room_a', attribute: 'fill', regex: '111', value: '999' },
        { type: 'set_fill_level', selector: '#room_a', percent: 140, direction: 'up' },
        { type: 'set_transform', selector: '#room_a', rotate: 45, translateX: 10 },
        { type: 'set_tooltip', selector: '#room_a', tooltip: { title: 'Room A', text: 'Warm' } }
    ])

    assert.equal(store.queryAttribute('#room_a', 'fill'), '#999111')
    assert.equal(store.patches['#room_a'].fillLevel.percent, 100)

    const snap = store.getSnapshot()
    const restored = new SvgStateStore('<svg viewBox="0 0 1 1"></svg>')
    restored.loadSnapshot(snap)
    assert.equal(restored.revision, store.revision)
    assert.equal(restored.queryAttribute('#room_a', 'fill'), '#999111')
    assert.equal(restored.patches['#room_a'].transform.rotate, 45)
    assert.equal(restored.patches['#room_a'].tooltip.title, 'Room A')

    restored.applyOps([{ type: 'remove_element', selector: '#temp_a' }])
    assert.ok(!restored.serializeSvg().includes('id="temp_a"'))
})
