import assert from 'node:assert/strict'
import test from 'node:test'

import commandsModule from '../nodes/lib/commands.js'

const { parseCommands } = commandsModule

test('parseCommands handles command objects, batch arrays, and D1 aliases', () => {
    const single = parseCommands({
        payload: { command: 'update_attribute', elementId: 'lamp_1', attributeName: 'fill', attributeValue: 'gold' }
    })
    assert.equal(single.handled, true)
    assert.equal(single.errors.length, 0)
    assert.equal(single.ops[0].type, 'set_attribute')
    assert.equal(single.ops[0].selector, '#lamp_1')
    assert.equal(single.ops[0].value, 'gold')

    const batch = parseCommands({
        topic: 'update_text',
        payload: [
            { elementId: 't1', textContent: 'A' },
            { selector: '#t2', text: 'B' }
        ]
    })
    assert.equal(batch.handled, true)
    assert.equal(batch.ops.length, 2)
    assert.equal(batch.ops[0].value, 'A')
    assert.equal(batch.ops[1].value, 'B')
})

test('parseCommands supports Buffer SVGs and viewport/lifecycle commands', () => {
    const bufRes = parseCommands({
        payload: { command: 'set_svg', svg: Buffer.from('<svg viewBox="0 0 10 10"></svg>') }
    })
    assert.equal(bufRes.errors.length, 0)
    assert.equal(bufRes.ops[0].type, 'set_svg')
    assert.equal(bufRes.ops[0].svg, '<svg viewBox="0 0 10 10"></svg>')

    const zoomRes = parseCommands({
        payload: { command: 'zoom_to_element', selector: '#pump', padding: 40 }
    })
    assert.equal(zoomRes.ops[0].type, 'viewport')
    assert.equal(zoomRes.ops[0].mode, 'zoom_to_element')
    assert.equal(zoomRes.ops[0].padding, 40)

    const queryRes = parseCommands({
        payload: [{ command: 'get_svg' }, { command: 'get_state' }, { command: 'get_delta' }]
    })
    assert.equal(queryRes.queries.length, 3)
})

test('parseCommands supports topic command, selector-map, and #id shorthand', () => {
    const topicCmd = parseCommands({ topic: 'set_style_attribute|#lamp|fill', payload: '#22c55e' })
    assert.equal(topicCmd.handled, true)
    assert.equal(topicCmd.mode, 'topic-command')
    assert.equal(topicCmd.ops[0].type, 'set_style_attribute')
    assert.equal(topicCmd.ops[0].selector, '#lamp')
    assert.equal(topicCmd.ops[0].attribute, 'fill')
    assert.equal(topicCmd.ops[0].value, '#22c55e')

    const mapRes = parseCommands({
        payload: {
            '#light_living': { fill: '#facc15', classAdd: 'glow', tooltip: 'ON', rotate: 15, fillLevel: 60 },
            '#temp_living': '22.4 °C'
        }
    })
    assert.equal(mapRes.handled, true)
    assert.equal(mapRes.mode, 'selector-map')
    assert.ok(mapRes.ops.some(o => o.type === 'set_style_attribute' && o.attribute === 'fill' && o.value === '#facc15'))
    assert.ok(mapRes.ops.some(o => o.type === 'add_class' && o.className === 'glow'))
    assert.ok(mapRes.ops.some(o => o.type === 'set_tooltip' && o.tooltip === 'ON'))
    assert.ok(mapRes.ops.some(o => o.type === 'set_transform' && o.rotate === 15))
    assert.ok(mapRes.ops.some(o => o.type === 'set_fill_level' && o.percent === 60))
    assert.ok(mapRes.ops.some(o => o.type === 'set_text' && o.selector === '#temp_living' && o.value === '22.4 °C'))

    const idRes = parseCommands({ topic: '#temp_kitchen', payload: '21.0 °C' })
    assert.equal(idRes.handled, true)
    assert.equal(idRes.mode, 'topic-id')
    assert.equal(idRes.ops[0].selector, '#temp_kitchen')
    assert.equal(idRes.ops[0].value, '21.0 °C')
})

test('parseCommands reports validation errors on missing fields and unsupported commands', () => {
    const badCmd = parseCommands({ payload: { command: 'nope_cmd' } })
    assert.equal(badCmd.errors.length, 1)
    assert.match(badCmd.errors[0], /Unsupported command/)

    const missingSel = parseCommands({ payload: { command: 'set_text', text: 'hi' } })
    assert.equal(missingSel.errors.length, 1)

    const badSvg = parseCommands({ payload: { command: 'set_svg', svg: '<div>not svg</div>' } })
    assert.equal(badSvg.errors.length, 1)
})
