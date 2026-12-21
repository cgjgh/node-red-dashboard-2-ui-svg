'use strict'

const fs = require('fs')
const path = require('path')

const { evaluateBindings, extractInlineBindings } = require('./lib/bindings.js')
const { parseCommands } = require('./lib/commands.js')
const { SvgStateStore } = require('./lib/svg-state.js')
const { getTemplates } = require('./lib/templates.js')

const DYNAMIC_PROPS = [
    'label',
    'panZoom',
    'showControls',
    'controlsPosition',
    'showCoordinates',
    'clickableCursor',
    'hoverHighlight',
    'backgroundMode',
    'backgroundColor',
    'showGrid',
    'aspectFit',
    'tooltipTheme',
    'autoTitleTooltip',
    'customCss',
    'emitAllClicks',
    'longPressMs',
    'minZoom',
    'maxZoom',
    'wheelZoom',
    'doubleClickZoom',
    'panBounds',
    'sanitize',
    'svg'
]

function safeNodeFileName (nodeId) {
    return `${String(nodeId).replace(/[^A-Za-z0-9_.-]/g, '_')}.json`
}

module.exports = function (RED) {
    // Register HTTP admin endpoint once for starter templates
    if (RED.httpAdmin && typeof RED.httpAdmin.get === 'function') {
        const readPerm = RED.auth && typeof RED.auth.needsPermission === 'function'
            ? RED.auth.needsPermission('ui-svg.read')
            : (_req, _res, next) => next()
        RED.httpAdmin.get('/ui-svg/templates', readPerm, function (_req, res) {
            res.json(getTemplates())
        })
    }

    function UISvgNode (config) {
        RED.nodes.createNode(this, config)
        const node = this

        const group = RED.nodes.getNode(config.group)
        if (!group) {
            node.error('No group configured')
            node.status({ shape: 'ring', fill: 'red', text: 'no group' })
            return
        }

        const base = typeof group.getBase === 'function' ? group.getBase() : null
        if (!base) {
            node.error('Unable to resolve Dashboard 2.0 base node')
            node.status({ shape: 'ring', fill: 'red', text: 'no base' })
            return
        }

        // Normalize defaults for Dashboard config transport
        config.bindings = Array.isArray(config.bindings) ? config.bindings : []
        config.events = Array.isArray(config.events) ? config.events : []
        config.tooltips = Array.isArray(config.tooltips) ? config.tooltips : []
        config.sanitize = config.sanitize !== false
        config.allowForeignObject = !!config.allowForeignObject
        config.persistState = !!config.persistState
        config.passthru = !!config.passthru
        config.panZoom = config.panZoom !== false
        config.showControls = config.showControls !== false
        config.controlsPosition = config.controlsPosition || 'top-right'
        config.aspectFit = config.aspectFit || 'contain'
        config.backgroundMode = config.backgroundMode || 'surface'
        config.backgroundColor = config.backgroundColor || '#0f172a'
        config.showGrid = !!config.showGrid
        config.clickableCursor = config.clickableCursor !== false
        config.hoverHighlight = config.hoverHighlight !== false
        config.autoTitleTooltip = config.autoTitleTooltip !== false
        config.tooltipTheme = config.tooltipTheme || 'auto'
        config.wheelZoom = config.wheelZoom || 'direct'
        config.doubleClickZoom = config.doubleClickZoom !== false
        config.pinchZoom = config.pinchZoom !== false
        config.panBounds = config.panBounds !== false
        config.minZoom = Number.isFinite(Number(config.minZoom)) && Number(config.minZoom) > 0 ? Number(config.minZoom) : 0.25
        config.maxZoom = Number.isFinite(Number(config.maxZoom)) && Number(config.maxZoom) >= config.minZoom ? Number(config.maxZoom) : 8
        config.longPressMs = Number.isFinite(Number(config.longPressMs)) && Number(config.longPressMs) >= 150 ? Number(config.longPressMs) : 550

        const stateStore = new SvgStateStore(config.svg || '')
        let inlineBindings = extractInlineBindings(stateStore.baseSvg)
        let persistTimer = null

        const userDir = RED.settings && RED.settings.userDir ? RED.settings.userDir : null
        const persistDir = userDir ? path.join(userDir, 'ui-svg-state') : null
        const persistFile = persistDir ? path.join(persistDir, safeNodeFileName(node.id)) : null

        function saveSnapshotToDiskSync () {
            if (!config.persistState || !persistFile) return
            try {
                fs.mkdirSync(persistDir, { recursive: true })
                const tmpFile = `${persistFile}.tmp`
                fs.writeFileSync(tmpFile, JSON.stringify(stateStore.getSnapshot()), 'utf8')
                fs.renameSync(tmpFile, persistFile)
            } catch (err) {
                node.warn(`Failed to persist SVG state: ${err.message}`)
            }
        }

        function schedulePersist (immediate = false) {
            if (!config.persistState || !persistFile) return
            if (persistTimer) {
                clearTimeout(persistTimer)
                persistTimer = null
            }
            if (immediate) {
                saveSnapshotToDiskSync()
                return
            }
            persistTimer = setTimeout(() => {
                persistTimer = null
                saveSnapshotToDiskSync()
            }, 400)
        }

        function removePersistedFile () {
            if (!persistFile) return
            try {
                if (fs.existsSync(persistFile)) {
                    fs.unlinkSync(persistFile)
                }
            } catch (err) {
                node.warn(`Failed to remove persisted SVG state: ${err.message}`)
            }
        }

        function updateStatus (text, fill = 'green', shape = 'dot') {
            node.status({ shape, fill, text })
        }

        function saveDatastoreSnapshot () {
            const snapshot = stateStore.getSnapshot()
            base.stores.data.save(base, node, { _svgSnapshot: snapshot })
            return snapshot
        }

        // Restore persisted snapshot on startup if enabled
        if (config.persistState && persistFile && fs.existsSync(persistFile)) {
            try {
                const raw = fs.readFileSync(persistFile, 'utf8')
                const snapshot = JSON.parse(raw)
                if (stateStore.loadSnapshot(snapshot)) {
                    inlineBindings = extractInlineBindings(stateStore.baseSvg)
                    saveDatastoreSnapshot()
                    updateStatus(`restored r${stateStore.revision}`, 'green', 'dot')
                }
            } catch (err) {
                node.warn(`Failed to load persisted SVG state: ${err.message}`)
                updateStatus('restore error', 'yellow', 'ring')
            }
        } else {
            updateStatus('ready', 'grey', 'dot')
        }

        function buildQueryReply (baseMsg, query) {
            const reply = RED.util && typeof RED.util.cloneMessage === 'function'
                ? RED.util.cloneMessage(baseMsg)
                : JSON.parse(JSON.stringify(baseMsg))
            delete reply._svgDelta
            delete reply._svgSnapshot
            delete reply._svgNoop
            switch (query.type) {
            case 'get_svg':
                reply.payload = stateStore.serializeSvg()
                reply.topic = reply.topic || 'svg'
                break
            case 'get_state':
                reply.payload = {
                    ...stateStore.getSnapshot(),
                    bindingValues: { ...stateStore.bindingValues }
                }
                reply.topic = reply.topic || 'state'
                break
            case 'get_delta':
                reply.payload = stateStore.getDelta()
                reply.topic = reply.topic || 'delta'
                break
            case 'get_attribute':
                reply.payload = stateStore.queryAttribute(query.selector, query.attribute)
                reply.selector = query.selector
                reply.attribute = query.attribute
                break
            case 'get_text':
                reply.payload = stateStore.queryText(query.selector)
                reply.selector = query.selector
                break
            default:
                return null
            }
            return reply
        }

        const evts = {
            onAction: true,
            onInput: function (msg, send) {
                if (!msg || typeof msg !== 'object') return

                try {
                    let uiUpdateApplied = false
                    const updates = msg.ui_update
                    if (updates && typeof updates === 'object') {
                        for (const prop of DYNAMIC_PROPS) {
                            if (typeof updates[prop] !== 'undefined') {
                                if (prop === 'svg') {
                                    const svgStr = Buffer.isBuffer(updates.svg)
                                        ? updates.svg.toString('utf8')
                                        : String(updates.svg)
                                    if (!svgStr.includes('<svg')) {
                                        node.error('Invalid SVG string in msg.ui_update.svg', msg)
                                        updateStatus('invalid svg', 'red', 'ring')
                                        continue
                                    }
                                    stateStore.setSvg(svgStr)
                                    inlineBindings = extractInlineBindings(stateStore.baseSvg)
                                    base.stores.state.set(base, node, msg, 'svg', svgStr)
                                } else {
                                    base.stores.state.set(base, node, msg, prop, updates[prop])
                                }
                                uiUpdateApplied = true
                            }
                        }
                    }

                    // Determine how to interpret incoming msg:
                    // 1. Explicit commands or selector-map always run first.
                    // 2. Otherwise evaluate configured + inline data-bind-* bindings.
                    // 3. If no bindings matched, allow explicit #id topic shorthand.
                    const cmdResult = parseCommands(msg)
                    const opsToApply = []
                    const queries = []

                    if (cmdResult.handled && cmdResult.mode !== 'topic-id') {
                        if (cmdResult.errors.length > 0) {
                            cmdResult.errors.forEach(errText => node.error(errText, msg))
                            updateStatus('command error', 'red', 'ring')
                            if (cmdResult.ops.length === 0 && cmdResult.queries.length === 0 && !uiUpdateApplied) {
                                msg._svgNoop = true
                                return
                            }
                        }
                        opsToApply.push(...cmdResult.ops)
                        queries.push(...cmdResult.queries)
                    } else {
                        const bindResult = evaluateBindings(config.bindings, inlineBindings, msg)
                        if (bindResult.matchedCount > 0) {
                            opsToApply.push(...bindResult.ops)
                        } else if (cmdResult.handled && cmdResult.mode === 'topic-id') {
                            opsToApply.push(...cmdResult.ops)
                        }
                    }

                    let applyResult = null
                    if (opsToApply.length > 0) {
                        const prevBaseSvg = stateStore.baseSvg
                        applyResult = stateStore.applyOps(opsToApply)
                        if (stateStore.baseSvg !== prevBaseSvg) {
                            inlineBindings = extractInlineBindings(stateStore.baseSvg)
                        }
                    }

                    // Process query commands and emit replies immediately
                    for (const q of queries) {
                        const reply = buildQueryReply(msg, q)
                        if (reply) {
                            send(reply)
                        }
                    }

                    const mutated = applyResult && applyResult.ops.length > 0
                    const svgUpdatedViaUi = uiUpdateApplied && updates && typeof updates.svg !== 'undefined'

                    if (mutated || svgUpdatedViaUi) {
                        const snapshot = saveDatastoreSnapshot()
                        schedulePersist(false)

                        // Strip raw payload Buffer to avoid duplicating large SVGs across Socket.IO
                        if (Buffer.isBuffer(msg.payload)) {
                            msg.payload = { command: 'svg_updated' }
                        } else if (msg.payload && typeof msg.payload === 'object' && Buffer.isBuffer(msg.payload.svg)) {
                            msg.payload = { ...msg.payload, svg: undefined }
                        }

                        if (svgUpdatedViaUi || (applyResult && applyResult.requiresFullHydrate)) {
                            msg._svgSnapshot = snapshot
                            msg._svgDelta = applyResult
                                ? {
                                    revision: applyResult.revision,
                                    prevRevision: applyResult.prevRevision,
                                    ops: applyResult.ops
                                }
                                : null
                        } else if (applyResult) {
                            msg._svgDelta = {
                                revision: applyResult.revision,
                                prevRevision: applyResult.prevRevision,
                                ops: applyResult.ops
                            }
                            delete msg._svgSnapshot
                        }
                        delete msg._svgNoop

                        const patchCount = Object.keys(stateStore.patches).length
                        updateStatus(`r${stateStore.revision} (${patchCount} patches)`, 'green', 'dot')
                    } else if (uiUpdateApplied) {
                        msg._svgNoop = true
                        updateStatus('ui updated', 'blue', 'dot')
                    } else {
                        msg._svgNoop = true
                    }

                    if (config.passthru && !msg._svgNoop) {
                        const passthruMsg = RED.util && typeof RED.util.cloneMessage === 'function'
                            ? RED.util.cloneMessage(msg)
                            : { ...msg }
                        delete passthruMsg._svgDelta
                        delete passthruMsg._svgSnapshot
                        delete passthruMsg._svgNoop
                        send(passthruMsg)
                    }
                } catch (err) {
                    node.error(`Error processing SVG message: ${err.message}`, msg)
                    updateStatus('error', 'red', 'ring')
                    msg._svgNoop = true
                }
            }
        }

        node.on('close', function (removed, done) {
            if (persistTimer) {
                clearTimeout(persistTimer)
                persistTimer = null
            }
            if (removed) {
                removePersistedFile()
            } else if (config.persistState) {
                saveSnapshotToDiskSync()
            }
            if (typeof done === 'function') done()
        })

        // Register with Dashboard 2.0
        group.register(node, config, evts)
    }

    RED.nodes.registerType('ui-svg', UISvgNode)
}
