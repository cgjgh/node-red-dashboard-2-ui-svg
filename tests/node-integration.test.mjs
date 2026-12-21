import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import uiSvgModule from '../nodes/ui-svg.js'

function createHarness (userDir) {
    const registeredTypes = {}
    const adminRoutes = {}
    const dataMap = new Map()
    const stateMap = new Map()
    const emitted = []

    const base = {
        id: 'base-1',
        stores: {
            data: {
                save (_base, node, msg) {
                    dataMap.set(node.id, msg)
                },
                get (id) {
                    return dataMap.get(id)
                }
            },
            state: {
                set (_base, node, _msg, prop, val) {
                    const existing = stateMap.get(node.id) || {}
                    existing[prop] = val
                    stateMap.set(node.id, existing)
                },
                getAll (id) {
                    return stateMap.get(id) || {}
                }
            }
        },
        emit (event, msg) {
            emitted.push({ event, msg })
        }
    }

    let registered = null
    const group = {
        id: 'group-1',
        getBase () { return base },
        register (node, config, evts) {
            registered = { node, config, evts }
        }
    }

    const RED = {
        settings: { userDir },
        auth: { needsPermission: () => (_req, _res, next) => next() },
        httpAdmin: {
            get (route, _perm, handler) {
                adminRoutes[route] = handler
            }
        },
        util: {
            cloneMessage: (m) => JSON.parse(JSON.stringify(m))
        },
        nodes: {
            createNode (node, _cfg) {
                node.id = _cfg.id || 'svg-node-1'
                node._handlers = {}
                node._errors = []
                node._statuses = []
                node.on = (ev, fn) => { node._handlers[ev] = fn }
                node.error = (err) => { node._errors.push(err) }
                node.warn = () => {}
                node.status = (s) => { node._statuses.push(s) }
            },
            getNode (id) {
                return id === 'group-1' ? group : null
            },
            registerType (type, ctor) {
                registeredTypes[type] = ctor
            }
        }
    }

    uiSvgModule(RED)

    function instantiate (overrides = {}) {
        const config = {
            id: 'svg-node-1',
            type: 'ui-svg',
            group: 'group-1',
            svg: '<svg viewBox="0 0 200 100"><rect id="box" x="10" y="10" width="50" height="50" fill="#111"/><text id="lbl" x="10" y="80">INIT</text></svg>',
            bindings: [
                { topic: 'sensor/temp', source: 'payload', selector: '#lbl', bindType: 'text', format: '{{value|fixed:1}} °C', mappingMode: 'direct' }
            ],
            events: [
                { selector: '#box', event: 'click', topic: 'box/click', payloadType: 'id', payload: '' }
            ],
            tooltips: [],
            passthru: false,
            persistState: false,
            ...overrides
        }
        const Ctor = registeredTypes['ui-svg']
        const instance = {}
        Ctor.call(instance, config)

        const sendInput = (msg) => {
            const sent = []
            registered.evts.onInput(msg, (out) => sent.push(out))
            return sent
        }
        const close = (removed) => new Promise(resolve => {
            if (instance._handlers.close) instance._handlers.close(removed, resolve)
            else resolve()
        })
        return { instance, config, evts: registered.evts, sendInput, close, dataMap, stateMap, emitted, adminRoutes }
    }

    return { instantiate, adminRoutes }
}

test('ui-svg registers with Dashboard 2.0, exposes /ui-svg/templates, and keeps onAction enabled', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-svg-test-'))
    try {
        const harness = createHarness(tmpDir)
        const ctx = harness.instantiate()
        assert.equal(ctx.evts.onAction, true)
        assert.equal(ctx.config.topic, undefined)

        let templates = null
        ctx.adminRoutes['/ui-svg/templates']({}, { json: (data) => { templates = data } })
        assert.ok(Array.isArray(templates))
        assert.ok(templates.length >= 4)
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
    }
})

test('ui-svg processes bindings, selector-map, queries, passthru, and msg.ui_update', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-svg-test-'))
    try {
        const harness = createHarness(tmpDir)
        const ctx = harness.instantiate({ passthru: false })

        // Binding update
        const bindMsg = { topic: 'sensor/temp', payload: 21.46 }
        const sent1 = ctx.sendInput(bindMsg)
        assert.equal(sent1.length, 0)
        assert.equal(bindMsg._svgDelta.revision, 1)
        assert.equal(bindMsg._svgSnapshot, undefined)
        assert.equal(ctx.dataMap.get('svg-node-1')._svgSnapshot.patches['#lbl'].text.value, '21.5 °C')

        // Selector map + ui_update
        const mapMsg = {
            ui_update: { label: 'Updated Floorplan', showGrid: true },
            payload: { '#box': { fill: '#22c55e' } }
        }
        ctx.sendInput(mapMsg)
        assert.equal(ctx.stateMap.get('svg-node-1').label, 'Updated Floorplan')
        assert.equal(ctx.stateMap.get('svg-node-1').showGrid, true)
        assert.equal(mapMsg._svgDelta.revision, 2)

        // Query replies
        const qSvg = ctx.sendInput({ payload: { command: 'get_svg' } })
        assert.equal(qSvg.length, 1)
        assert.ok(qSvg[0].payload.includes('>21.5 °C</text>'))
        assert.ok(qSvg[0].payload.includes('fill:#22c55e'))

        const qText = ctx.sendInput({ payload: { command: 'get_text', selector: '#lbl' } })
        assert.equal(qText[0].payload, '21.5 °C')

        const qAttr = ctx.sendInput({ payload: { command: 'get_attribute', selector: '#box', attribute: 'width' } })
        assert.equal(qAttr[0].payload, '50')

        const qState = ctx.sendInput({ payload: { command: 'get_state' } })
        assert.equal(qState[0].payload.revision, 2)

        // Passthru enabled
        const ctxPass = harness.instantiate({ id: 'svg-pass', passthru: true })
        const sentPass = ctxPass.sendInput({ payload: { '#box': { fill: 'red' } } })
        assert.equal(sentPass.length, 1)
        assert.equal(sentPass[0]._svgDelta, undefined)

        await ctx.close(true)
        await ctxPass.close(true)
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
    }
})

test('ui-svg persists snapshot across simulated restart and cleans up on removal', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-svg-persist-'))
    try {
        const harness1 = createHarness(tmpDir)
        const ctx1 = harness1.instantiate({ persistState: true })
        ctx1.sendInput({ payload: { '#box': { fill: '#38bdf8' }, '#lbl': 'SAVED' } })
        await ctx1.close(false)

        const file = path.join(tmpDir, 'ui-svg-state', 'svg-node-1.json')
        assert.equal(fs.existsSync(file), true)

        const harness2 = createHarness(tmpDir)
        const ctx2 = harness2.instantiate({ persistState: true })
        const restored = ctx2.dataMap.get('svg-node-1')._svgSnapshot
        assert.ok(restored)
        assert.equal(restored.patches['#box'].styles.fill, '#38bdf8')
        assert.equal(restored.patches['#lbl'].text.value, 'SAVED')

        await ctx2.close(true)
        assert.equal(fs.existsSync(file), false)
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
    }
})
