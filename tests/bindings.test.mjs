import assert from 'node:assert/strict'
import test from 'node:test'

import bindingsModule from '../nodes/lib/bindings.js'

const {
    BINDING_TYPES,
    evaluateBindings,
    extractInlineBindings,
    formatTemplate,
    getByPath,
    matchTopic,
    transformValue
} = bindingsModule

test('getByPath safely traverses dot/bracket paths and blocks prototype access', () => {
    const msg = { topic: 'home/1', payload: { rooms: [{ temp: 21.5 }, { temp: 19.2 }] } }
    assert.equal(getByPath(msg, 'payload.rooms[0].temp'), 21.5)
    assert.equal(getByPath(msg, 'payload.rooms[1].temp'), 19.2)
    assert.equal(getByPath(msg, 'topic'), 'home/1')
    assert.equal(getByPath(msg, 'payload.missing.deep'), undefined)
    assert.equal(getByPath(msg, 'payload.__proto__.polluted'), undefined)
})

test('matchTopic supports exact, MQTT +/# wildcards, and regex', () => {
    assert.equal(matchTopic('', 'anything'), true)
    assert.equal(matchTopic('home/living/temp', 'home/living/temp'), true)
    assert.equal(matchTopic('home/living/temp', 'home/kitchen/temp'), false)
    assert.equal(matchTopic('home/+/temp', 'home/kitchen/temp'), true)
    assert.equal(matchTopic('home/+/temp', 'home/a/b/temp'), false)
    assert.equal(matchTopic('home/#', 'home/a/b/temp'), true)
    assert.equal(matchTopic('/^sensor_\\d+$/i', 'SENSOR_42'), true)
    assert.equal(matchTopic('/^sensor_\\d+$/i', 'light_1'), false)
})

test('formatTemplate supports numeric, string, percent, and bool pipes', () => {
    assert.equal(formatTemplate('{{value|fixed:1}} °C', 22.456, {}), '22.5 °C')
    assert.equal(formatTemplate('{{value|round}}%', 67.8, {}), '68%')
    assert.equal(formatTemplate('{{value|floor}}/{{value|ceil}}', 2.4, {}), '2/3')
    assert.equal(formatTemplate('{{value|abs}}', -9, {}), '9')
    assert.equal(formatTemplate('{{value|upper}}-{{value|lower}}', 'AbC', {}), 'ABC-abc')
    assert.equal(formatTemplate('{{value|percent}}', 42.3, {}), '42%')
    assert.equal(formatTemplate('{{value|bool:OPEN:CLOSED}}', true, {}), 'OPEN')
    assert.equal(formatTemplate('{{value|bool:OPEN:CLOSED}}', false, {}), 'CLOSED')
})

test('transformValue supports map, thresholds, range, invert, and format', () => {
    assert.equal(
        transformValue(true, { mappingMode: 'map', valueMap: [{ input: 'true', output: '#22c55e' }, { input: 'false', output: '#64748b' }] }),
        '#22c55e'
    )
    assert.equal(
        transformValue('unknown', { mappingMode: 'map', valueMap: { on: 'green' }, defaultOutput: 'grey' }),
        'grey'
    )
    const thresholds = [{ max: 20, output: 'blue' }, { max: 25, output: 'green' }, { max: '', output: 'red' }]
    assert.equal(transformValue(18, { mappingMode: 'thresholds', thresholds }), 'blue')
    assert.equal(transformValue(24, { mappingMode: 'thresholds', thresholds }), 'green')
    assert.equal(transformValue(30, { mappingMode: 'thresholds', thresholds }), 'red')

    assert.equal(transformValue(50, { mappingMode: 'range', inMin: 0, inMax: 100, outMin: -90, outMax: 90 }), 0)
    assert.equal(transformValue(150, { mappingMode: 'range', inMin: 0, inMax: 100, outMin: 0, outMax: 100, clamp: true }), 100)
    assert.equal(transformValue(true, { mappingMode: 'direct', invert: true }), false)
})

test('extractInlineBindings discovers data-bind-* and D1 attributes/values syntax', () => {
    const svg = `<svg viewBox="0 0 100 100">
        <text id="t1" data-bind-text="payload.temp" data-bind-format="{{value|fixed:1}} C" data-bind-topic="home/temp"></text>
        <circle id="c1" data-bind-attributes="fill,r" data-bind-values="payload.color,payload.radius"/>
    </svg>`
    const extracted = extractInlineBindings(svg)
    assert.equal(extracted.length, 3)
    assert.equal(extracted[0].selector, '#t1')
    assert.equal(extracted[0].bindType, 'text')
    assert.equal(extracted[0].topic, 'home/temp')
    assert.equal(extracted[1].selector, '#c1')
    assert.equal(extracted[1].bindType, 'fill')
    assert.equal(extracted[2].property, 'r')
    assert.equal(extracted[2].bindType, 'attribute')
})

test('evaluateBindings generates ops for all 18 binding types', () => {
    assert.equal(BINDING_TYPES.length, 18)
    const configBindings = BINDING_TYPES.map(bindType => ({
        selector: `#el_${bindType}`,
        bindType,
        source: `payload.${bindType.replace(/-/g, '_')}`,
        property: bindType === 'attribute' ? 'r' : (bindType === 'style' ? 'stroke-width' : (bindType === 'class' ? 'active' : 'pulse')),
        direction: 'up'
    }))

    const msg = {
        payload: {
            text: 'Hello',
            html: '<b>Hi</b>',
            fill: '#ff0000',
            stroke: '#00ff00',
            visibility: true,
            opacity: 0.5,
            class: true,
            attribute: 12,
            style: '4px',
            rotate: 90,
            translate_x: 10,
            translate_y: 20,
            scale: 1.5,
            scale_x: 2,
            scale_y: 0.5,
            fill_level: 75,
            tooltip: 'Tip',
            animation: true
        }
    }

    const res = evaluateBindings(configBindings, [], msg)
    assert.equal(res.matchedCount, 18)
    assert.ok(res.ops.some(o => o.type === 'set_text' && o.selector === '#el_text'))
    assert.ok(res.ops.some(o => o.type === 'set_html' && o.selector === '#el_html'))
    assert.ok(res.ops.some(o => o.type === 'set_fill_level' && o.percent === 75))
    assert.ok(res.ops.some(o => o.type === 'animation' && o.action === 'start' && o.preset === 'pulse'))
    assert.ok(res.ops.some(o => o.type === 'add_class' && o.className === 'active'))
    assert.ok(res.ops.some(o => o.type === 'set_transform' && o.rotate === 90))
})
