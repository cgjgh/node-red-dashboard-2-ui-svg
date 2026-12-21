<template>
    <div
        v-show="isVisible"
        :id="scopeDomId"
        ref="rootEl"
        class="ui-svg-root"
        :class="{ 'ui-svg-disabled': !isEnabled }"
    >
        <div v-if="label" class="ui-svg-header">{{ label }}</div>

        <div
            ref="viewportEl"
            class="ui-svg-viewport"
            :class="[
                backgroundClass,
                {
                    'ui-svg-grid': showGrid,
                    'ui-svg-pannable': panZoomEnabled,
                    'ui-svg-hover-hl': hoverHighlight
                }
            ]"
            :style="viewportStyle"
            @pointermove="onViewportPointerMove"
            @pointerleave="onViewportPointerLeave"
            @pointerdown="onSvgPointerDown"
            @pointerup="onSvgPointerUp"
            @pointercancel="clearLongPress"
            @click="onSvgClick"
            @dblclick="onSvgDblClick"
            @contextmenu="onSvgContextMenu"
            @mouseover="onSvgPointerOver"
            @mouseout="onSvgPointerOut"
            @mousedown="onSvgMouseDown"
            @mouseup="onSvgMouseUp"
            @touchstart="onSvgTouchStart"
            @touchend="onSvgTouchEnd"
            @change="onSvgChange"
            @keydown="onSvgKeyDown"
        >
            <div ref="stageEl" class="ui-svg-stage">
                <div ref="svgHost" style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;" />
            </div>

            <!-- Floating Pan/Zoom/Fullscreen Controls -->
            <div
                v-if="showToolbar"
                class="ui-svg-controls"
                :class="`ui-svg-controls-${controlsPosition}`"
            >
                <button type="button" class="ui-svg-ctrl-btn" title="Zoom in" @click.stop="zoomIn">+</button>
                <span class="ui-svg-zoom-readout">{{ zoomPercent }}%</span>
                <button type="button" class="ui-svg-ctrl-btn" title="Zoom out" @click.stop="zoomOut">&minus;</button>
                <button type="button" class="ui-svg-ctrl-btn" title="Reset view" @click.stop="resetZoom">&#8634;</button>
                <button type="button" class="ui-svg-ctrl-btn" :title="isFullscreen ? 'Exit fullscreen' : 'Fullscreen'" @click.stop="toggleFullscreen">
                    {{ isFullscreen ? '&#10005;' : '&#9974;' }}
                </button>
            </div>

            <!-- Coordinate Readout Overlay -->
            <div
                v-if="showCoordinates && cursorCoords"
                class="ui-svg-coords"
                :class="{ 'shift-right': controlsPosition === 'bottom-left' }"
            >
                X: {{ cursorCoords.x }}, Y: {{ cursorCoords.y }}
            </div>
        </div>

        <!-- Floating Viewport-Clamped Tooltip -->
        <div
            v-if="tooltip.visible"
            ref="tooltipEl"
            class="ui-svg-tooltip"
            :class="`ui-svg-tooltip-${tooltipTheme}`"
            :style="{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }"
        >
            <div v-if="tooltip.title" class="ui-svg-tooltip-title">{{ tooltip.title }}</div>
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div v-if="tooltip.html" v-html="tooltip.html" />
            <div v-else-if="tooltip.text">{{ tooltip.text }}</div>
        </div>

        <!-- Long-press Radial Indicator -->
        <div
            v-if="longPressRing.visible"
            class="ui-svg-longpress-ring"
            :style="{
                left: `${longPressRing.x}px`,
                top: `${longPressRing.y}px`,
                '--ui-svg-lp-ms': `${longPressMs}ms`
            }"
        />
    </div>
</template>

<script>
import { mapState } from 'vuex'

import {
    buildEventMessage,
    clientToSvgPoint,
    decorateInteractiveElements,
    findMatchingRules,
    mergeEventRules
} from '../utils/events.js'
import { PanZoomController } from '../utils/pan-zoom.js'
import { applyFullSnapshot, applySingleOp, safeQueryAll } from '../utils/svg-dom.js'
import { normalizeViewBox, sanitizeHtmlFragment, sanitizeSvg, scopeCustomCss } from '../utils/svg-sanitize.js'

const DYNAMIC_PROP_KEYS = [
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

export default {
    name: 'UISvg',
    inject: ['$socket', '$dataTracker'],
    props: {
        id: { type: String, required: true },
        props: { type: Object, default: () => ({}) },
        state: { type: Object, default: () => ({ enabled: true, visible: true }) }
    },
    data () {
        return {
            currentRevision: -1,
            dynamicEvents: [],
            removedEvents: [],
            zoomScale: 1,
            cursorCoords: null,
            isFullscreen: false,
            tooltip: {
                visible: false,
                title: '',
                text: '',
                html: '',
                x: 0,
                y: 0,
                sourceEl: null,
                trigger: 'hover'
            },
            longPressRing: {
                visible: false,
                x: 0,
                y: 0
            },
            panZoomCtrl: null,
            resizeObserver: null,
            customStyleEl: null,
            longPressTimer: null,
            longPressStart: null,
            longPressFired: false,
            clickTimer: null,
            clickTimerTarget: null,
            clickCount: 0,
            lastHoveredEl: null
        }
    },
    computed: {
        ...mapState('data', ['messages']),
        scopeDomId () {
            return `nrdb-ui-svg-${String(this.id).replace(/[^A-Za-z0-9_-]/g, '_')}`
        },
        isVisible () {
            return this.state ? this.state.visible !== false : true
        },
        isEnabled () {
            return this.state ? this.state.enabled !== false : true
        },
        label () {
            return this.readProp('label', '')
        },
        aspectFit () {
            return this.readProp('aspectFit', 'contain')
        },
        backgroundMode () {
            return this.readProp('backgroundMode', 'surface')
        },
        backgroundColor () {
            return this.readProp('backgroundColor', '#0f172a')
        },
        showGrid () {
            return !!this.readProp('showGrid', false)
        },
        panZoomEnabled () {
            return this.readProp('panZoom', true) !== false
        },
        showControls () {
            return this.readProp('showControls', true) !== false
        },
        controlsPosition () {
            return this.readProp('controlsPosition', 'top-right')
        },
        showToolbar () {
            return this.showControls && this.controlsPosition !== 'none' && this.panZoomEnabled
        },
        showCoordinates () {
            return !!this.readProp('showCoordinates', false)
        },
        clickableCursor () {
            return this.readProp('clickableCursor', true) !== false
        },
        hoverHighlight () {
            return this.readProp('hoverHighlight', true) !== false
        },
        emitAllClicks () {
            return !!this.readProp('emitAllClicks', false)
        },
        longPressMs () {
            const ms = Number(this.readProp('longPressMs', 550))
            return Number.isFinite(ms) && ms >= 150 ? ms : 550
        },
        autoTitleTooltip () {
            return this.readProp('autoTitleTooltip', true) !== false
        },
        tooltipTheme () {
            return this.readProp('tooltipTheme', 'auto')
        },
        customCss () {
            return this.readProp('customCss', '')
        },
        sanitizeEnabled () {
            return this.readProp('sanitize', true) !== false
        },
        allowForeignObject () {
            return !!this.readProp('allowForeignObject', false)
        },
        minZoom () {
            const v = Number(this.readProp('minZoom', 0.25))
            return Number.isFinite(v) && v > 0 ? v : 0.25
        },
        maxZoom () {
            const v = Number(this.readProp('maxZoom', 8))
            return Number.isFinite(v) && v >= this.minZoom ? v : 8
        },
        wheelZoom () {
            return this.readProp('wheelZoom', 'direct')
        },
        pinchZoom () {
            return this.readProp('pinchZoom', true) !== false
        },
        doubleClickZoom () {
            return this.readProp('doubleClickZoom', true) !== false
        },
        panBounds () {
            return this.readProp('panBounds', true) !== false
        },
        backgroundClass () {
            if (this.backgroundMode === 'transparent') return 'ui-svg-bg-transparent'
            if (this.backgroundMode === 'custom') return 'ui-svg-bg-custom'
            return 'ui-svg-bg-surface'
        },
        viewportStyle () {
            if (this.backgroundMode === 'custom') {
                return { backgroundColor: this.backgroundColor }
            }
            return {}
        },
        zoomPercent () {
            return Math.round(this.zoomScale * 100)
        },
        mergedEvents () {
            return mergeEventRules(this.props.events || [], this.dynamicEvents, this.removedEvents)
        }
    },
    watch: {
        customCss () {
            this.injectCustomCss()
        },
        aspectFit () {
            const svgEl = this.getSvgRoot()
            if (svgEl) normalizeViewBox(svgEl, this.aspectFit)
        },
        panZoomEnabled () { this.syncPanZoomOptions() },
        minZoom () { this.syncPanZoomOptions() },
        maxZoom () { this.syncPanZoomOptions() },
        wheelZoom () { this.syncPanZoomOptions() },
        pinchZoom () { this.syncPanZoomOptions() },
        doubleClickZoom () { this.syncPanZoomOptions() },
        panBounds () { this.syncPanZoomOptions() },
        clickableCursor () { this.refreshInteractiveDecoration() },
        emitAllClicks () { this.refreshInteractiveDecoration() }
    },
    created () {
        if (typeof this.$dataTracker === 'function') {
            this.$dataTracker(this.id, this.onInput, this.onLoad, this.onDynamicProperties)
        }
    },
    mounted () {
        this.injectCustomCss()
        this.initPanZoom()
        document.addEventListener('fullscreenchange', this.onFullscreenChange)

        if (typeof ResizeObserver !== 'undefined' && this.$refs.viewportEl) {
            this.resizeObserver = new ResizeObserver(() => {
                if (this.panZoomCtrl) this.panZoomCtrl.apply(false)
            })
            this.resizeObserver.observe(this.$refs.viewportEl)
        }

        // Initial render from existing Vuex snapshot or configured props.svg
        const existing = this.messages && this.messages[this.id]
        if (existing && existing._svgSnapshot) {
            this.hydrateSnapshot(existing._svgSnapshot)
        } else {
            this.renderBaseSvg(this.readProp('svg', ''))
        }
    },
    beforeUnmount () {
        this.clearLongPress()
        if (this.clickTimer) {
            clearTimeout(this.clickTimer)
            this.clickTimer = null
        }
        if (this.panZoomCtrl) {
            this.panZoomCtrl.destroy()
            this.panZoomCtrl = null
        }
        if (this.resizeObserver) {
            this.resizeObserver.disconnect()
            this.resizeObserver = null
        }
        if (this.customStyleEl && this.customStyleEl.parentNode) {
            this.customStyleEl.parentNode.removeChild(this.customStyleEl)
            this.customStyleEl = null
        }
        document.removeEventListener('fullscreenchange', this.onFullscreenChange)
    },
    methods: {
        readProp (name, fallback) {
            if (typeof this.getProperty === 'function') {
                const v = this.getProperty(name)
                if (v !== undefined) return v
            }
            if (this.state && this.state[name] !== undefined) return this.state[name]
            if (this.props && this.props[name] !== undefined) return this.props[name]
            return fallback
        },
        getSvgRoot () {
            return this.$refs.svgHost ? this.$refs.svgHost.querySelector('svg') : null
        },
        injectCustomCss () {
            if (typeof document === 'undefined') return
            const scoped = scopeCustomCss(this.customCss || '', `#${this.scopeDomId}`)
            if (!scoped) {
                if (this.customStyleEl && this.customStyleEl.parentNode) {
                    this.customStyleEl.parentNode.removeChild(this.customStyleEl)
                    this.customStyleEl = null
                }
                return
            }
            if (!this.customStyleEl) {
                this.customStyleEl = document.createElement('style')
                this.customStyleEl.setAttribute('data-ui-svg-style', this.scopeDomId)
                document.head.appendChild(this.customStyleEl)
            }
            this.customStyleEl.textContent = scoped
        },
        initPanZoom () {
            if (!this.$refs.viewportEl || !this.$refs.stageEl) return
            this.panZoomCtrl = new PanZoomController(this.$refs.viewportEl, this.$refs.stageEl, {
                enabled: this.panZoomEnabled,
                minZoom: this.minZoom,
                maxZoom: this.maxZoom,
                wheelZoom: this.wheelZoom,
                pinchZoom: this.pinchZoom,
                doubleClickZoom: this.doubleClickZoom,
                panBounds: this.panBounds,
                onChange: (state) => {
                    this.zoomScale = state.scale
                }
            })
        },
        syncPanZoomOptions () {
            if (!this.panZoomCtrl) return
            this.panZoomCtrl.updateOptions({
                enabled: this.panZoomEnabled,
                minZoom: this.minZoom,
                maxZoom: this.maxZoom,
                wheelZoom: this.wheelZoom,
                pinchZoom: this.pinchZoom,
                doubleClickZoom: this.doubleClickZoom,
                panBounds: this.panBounds
            })
        },
        renderBaseSvg (rawSvg) {
            const host = this.$refs.svgHost
            if (!host) return
            const sanitized = sanitizeSvg(rawSvg || '', {
                sanitize: this.sanitizeEnabled,
                allowForeignObject: this.allowForeignObject
            })
            host.innerHTML = sanitized
            const svgEl = this.getSvgRoot()
            if (!svgEl) return
            normalizeViewBox(svgEl, this.aspectFit)
            this.upgradeTitleTags(svgEl)
            this.refreshInteractiveDecoration()
        },
        upgradeTitleTags (svgEl) {
            if (!svgEl || !this.autoTitleTooltip) return
            svgEl.querySelectorAll('title').forEach(titleEl => {
                const parent = titleEl.parentNode
                if (!parent || parent === svgEl || parent.nodeType !== 1) return
                const txt = (titleEl.textContent || '').trim()
                if (txt && !parent.hasAttribute('data-svg-title')) {
                    parent.setAttribute('data-svg-title', txt)
                }
                parent.removeChild(titleEl)
            })
        },
        refreshInteractiveDecoration () {
            const svgEl = this.getSvgRoot()
            if (!svgEl) return
            decorateInteractiveElements(svgEl, this.mergedEvents, {
                clickableCursor: this.clickableCursor,
                emitAllClicks: this.emitAllClicks
            })
        },
        hydrateSnapshot (snapshot) {
            if (!snapshot) return
            this.dynamicEvents = Array.isArray(snapshot.dynamicEvents) ? [...snapshot.dynamicEvents] : []
            this.removedEvents = Array.isArray(snapshot.removedEvents) ? [...snapshot.removedEvents] : []
            this.renderBaseSvg(snapshot.baseSvg || this.readProp('svg', ''))
            const svgEl = this.getSvgRoot()
            if (svgEl) {
                applyFullSnapshot(svgEl, snapshot, this.id, this.sanitizeEnabled)
                this.refreshInteractiveDecoration()
            }
            this.currentRevision = Number.isInteger(snapshot.revision) ? snapshot.revision : 0
        },
        applyDelta (delta) {
            if (!delta || !Array.isArray(delta.ops)) return
            const svgEl = this.getSvgRoot()
            if (!svgEl) return

            let eventsChanged = false
            delta.ops.forEach(op => {
                if (op.type === 'viewport') {
                    this.applyViewportCommand(op)
                } else if (op.type === 'add_event') {
                    this.removedEvents = this.removedEvents.filter(e => !(e.selector === op.selector && e.event === op.event))
                    const idx = this.dynamicEvents.findIndex(e => e.selector === op.selector && e.event === op.event)
                    if (idx !== -1) this.dynamicEvents.splice(idx, 1, op)
                    else this.dynamicEvents.push(op)
                    eventsChanged = true
                } else if (op.type === 'remove_event') {
                    this.dynamicEvents = this.dynamicEvents.filter(e => !(e.selector === op.selector && e.event === op.event))
                    if (!this.removedEvents.some(e => e.selector === op.selector && e.event === op.event)) {
                        this.removedEvents.push({ selector: op.selector, event: op.event })
                    }
                    eventsChanged = true
                } else {
                    applySingleOp(svgEl, op, this.id, this.sanitizeEnabled)
                }
            })

            if (eventsChanged) {
                this.refreshInteractiveDecoration()
            }
            if (Number.isInteger(delta.revision)) {
                this.currentRevision = delta.revision
            }
        },
        applyViewportCommand (cmd) {
            const svgEl = this.getSvgRoot()
            if (cmd.mode === 'set_viewbox' && svgEl && cmd.viewBox) {
                svgEl.setAttribute('viewBox', cmd.viewBox)
                return
            }
            if (!this.panZoomCtrl) return
            const animate = cmd.animate !== false
            switch (cmd.mode) {
            case 'zoom':
                this.panZoomCtrl.zoomTo(cmd.scale || 1, cmd.x, cmd.y, animate)
                break
            case 'zoom_in':
                this.panZoomCtrl.zoomBy(cmd.factor || 1.25, undefined, undefined, animate)
                break
            case 'zoom_out':
                this.panZoomCtrl.zoomBy(cmd.factor || 0.8, undefined, undefined, animate)
                break
            case 'pan':
                if (cmd.dx !== undefined || cmd.dy !== undefined) {
                    this.panZoomCtrl.panBy(cmd.dx || 0, cmd.dy || 0, animate)
                } else {
                    this.panZoomCtrl.panTo(cmd.x, cmd.y, animate)
                }
                break
            case 'zoom_to_element': {
                if (!svgEl) return
                const target = safeQueryAll(svgEl, cmd.selector)[0]
                if (target) {
                    this.panZoomCtrl.zoomToElement(target, cmd.padding !== undefined ? cmd.padding : 24, animate)
                }
                break
            }
            case 'reset':
                this.panZoomCtrl.reset(animate)
                break
            default:
                break
            }
        },
        onInput (msg) {
            if (!msg || typeof msg !== 'object') return
            if (msg._svgNoop) return
            if (msg._svgSnapshot) {
                this.$store.commit('data/bind', { widgetId: this.id, msg })
                this.hydrateSnapshot(msg._svgSnapshot)
                if (msg._svgDelta && Array.isArray(msg._svgDelta.ops)) {
                    const vpOps = msg._svgDelta.ops.filter(o => o.type === 'viewport' && o.mode !== 'set_viewbox')
                    vpOps.forEach(o => this.applyViewportCommand(o))
                }
                return
            }
            if (msg._svgDelta) {
                // Recover full state on revision gap
                if (
                    this.currentRevision >= 0 &&
                    Number.isInteger(msg._svgDelta.prevRevision) &&
                    msg._svgDelta.prevRevision !== this.currentRevision
                ) {
                    this.$socket.emit('widget-load', this.id)
                    return
                }
                this.applyDelta(msg._svgDelta)
            }
        },
        onLoad (msg) {
            if (msg && msg._svgSnapshot) {
                this.$store.commit('data/bind', { widgetId: this.id, msg })
                this.hydrateSnapshot(msg._svgSnapshot)
            } else {
                this.renderBaseSvg(this.readProp('svg', ''))
            }
        },
        onDynamicProperties (msg) {
            const updates = msg && msg.ui_update
            if (!updates || typeof updates !== 'object') return
            const next = {}
            DYNAMIC_PROP_KEYS.forEach(k => {
                if (typeof updates[k] !== 'undefined') next[k] = updates[k]
            })
            if (Object.keys(next).length > 0 && typeof this.setDynamicProperties === 'function') {
                this.setDynamicProperties(next)
            }
            if (typeof updates.svg !== 'undefined' && !msg._svgSnapshot) {
                this.renderBaseSvg(updates.svg)
            }
        },
        emitNodeMsg (msg) {
            if (this.$socket) {
                this.$socket.emit('widget-action', this.id, msg)
            }
        },
        zoomIn () {
            if (this.panZoomCtrl) this.panZoomCtrl.zoomBy(1.25, undefined, undefined, true)
        },
        zoomOut () {
            if (this.panZoomCtrl) this.panZoomCtrl.zoomBy(0.8, undefined, undefined, true)
        },
        resetZoom () {
            if (this.panZoomCtrl) this.panZoomCtrl.reset(true)
        },
        toggleFullscreen () {
            const el = this.$refs.rootEl
            if (!el) return
            if (document.fullscreenElement === el) {
                document.exitFullscreen().catch(() => {})
            } else if (typeof el.requestFullscreen === 'function') {
                el.requestFullscreen().catch(() => {})
            }
        },
        onFullscreenChange () {
            this.isFullscreen = document.fullscreenElement === this.$refs.rootEl
        },
        resolveTooltipForElement (targetEl, trigger = 'hover') {
            const svgEl = this.getSvgRoot()
            if (!svgEl || !targetEl || !svgEl.contains(targetEl)) return null

            let cur = targetEl
            const configured = Array.isArray(this.props.tooltips) ? this.props.tooltips : []
            while (cur && cur !== svgEl && cur.nodeType === 1) {
                if (cur.dataset && cur.dataset.uiSvgTooltipDisabled === 'true') {
                    return null
                }
                // 1. Dynamic data-tooltip attributes (highest priority)
                if (trigger === 'hover' && (cur.hasAttribute('data-tooltip') || cur.hasAttribute('data-tooltip-title') || cur.hasAttribute('data-tooltip-html'))) {
                    return {
                        el: cur,
                        title: cur.getAttribute('data-tooltip-title') || '',
                        text: cur.getAttribute('data-tooltip') || '',
                        html: cur.hasAttribute('data-tooltip-html') ? sanitizeHtmlFragment(cur.getAttribute('data-tooltip-html'), this.sanitizeEnabled) : ''
                    }
                }
                // 2. Configured tooltip rules
                for (const rule of configured) {
                    if (!rule || !rule.selector) continue
                    const ruleTrigger = rule.trigger || 'hover'
                    if (ruleTrigger !== trigger) continue
                    try {
                        if (cur.matches && cur.matches(rule.selector)) {
                            return {
                                el: cur,
                                title: rule.title || '',
                                text: rule.text || '',
                                html: ''
                            }
                        }
                    } catch (_err) { /* ignore invalid selector */ }
                }
                // 3. Auto-upgraded SVG <title>
                if (trigger === 'hover' && this.autoTitleTooltip && cur.hasAttribute('data-svg-title')) {
                    return {
                        el: cur,
                        title: '',
                        text: cur.getAttribute('data-svg-title'),
                        html: ''
                    }
                }
                cur = cur.parentNode
            }
            return null
        },
        showTooltipAt (info, clientX, clientY, trigger = 'hover') {
            const pad = 14
            const estW = 240
            const estH = 72
            let x = clientX + pad
            let y = clientY + pad
            if (typeof window !== 'undefined') {
                if (x + estW > window.innerWidth - 8) x = Math.max(8, clientX - estW - pad)
                if (y + estH > window.innerHeight - 8) y = Math.max(8, clientY - estH - pad)
            }
            this.tooltip = {
                visible: true,
                title: info.title || '',
                text: info.text || '',
                html: info.html || '',
                x,
                y,
                sourceEl: info.el,
                trigger
            }
        },
        hideTooltip (onlyTrigger = null) {
            if (!this.tooltip.visible) return
            if (onlyTrigger && this.tooltip.trigger !== onlyTrigger) return
            this.tooltip.visible = false
            this.tooltip.sourceEl = null
        },
        onViewportPointerMove (ev) {
            const svgEl = this.getSvgRoot()
            if (this.showCoordinates && svgEl) {
                this.cursorCoords = clientToSvgPoint(svgEl, ev.clientX, ev.clientY)
            }
            if (this.tooltip.visible && this.tooltip.trigger === 'hover') {
                this.showTooltipAt(
                    {
                        el: this.tooltip.sourceEl,
                        title: this.tooltip.title,
                        text: this.tooltip.text,
                        html: this.tooltip.html
                    },
                    ev.clientX,
                    ev.clientY,
                    'hover'
                )
            }
            if (this.longPressTimer && this.longPressStart) {
                const dist = Math.hypot(ev.clientX - this.longPressStart.x, ev.clientY - this.longPressStart.y)
                if (dist > 6) this.clearLongPress()
            }
        },
        onViewportPointerLeave () {
            this.cursorCoords = null
            this.hideTooltip('hover')
            this.clearLongPress()
        },
        clearLongPress () {
            if (this.longPressTimer) {
                clearTimeout(this.longPressTimer)
                this.longPressTimer = null
            }
            this.longPressStart = null
            this.longPressRing.visible = false
        },
        onSvgPointerDown (ev) {
            if (!this.isEnabled) return
            const svgEl = this.getSvgRoot()
            if (!svgEl || !svgEl.contains(ev.target)) return
            const hits = findMatchingRules(svgEl, ev.target, 'longpress', this.mergedEvents)
            if (hits.length === 0) return
            this.longPressFired = false
            this.longPressStart = { x: ev.clientX, y: ev.clientY, t: Date.now() }
            this.longPressRing = { visible: true, x: ev.clientX, y: ev.clientY }
            this.longPressTimer = setTimeout(() => {
                const durationMs = Date.now() - (this.longPressStart ? this.longPressStart.t : Date.now())
                this.longPressFired = true
                this.longPressRing.visible = false
                this.longPressTimer = null
                hits.forEach(({ rule, el }) => {
                    this.emitNodeMsg(buildEventMessage(rule, el, 'longpress', ev, svgEl, { durationMs }))
                })
            }, this.longPressMs)
        },
        onSvgPointerUp () {
            this.clearLongPress()
        },
        dispatchEvent (eventType, ev) {
            if (!this.isEnabled) return []
            const svgEl = this.getSvgRoot()
            if (!svgEl || !svgEl.contains(ev.target)) return []
            const hits = findMatchingRules(svgEl, ev.target, eventType, this.mergedEvents)
            hits.forEach(({ rule, el }) => {
                if (rule.preventDefault && typeof ev.preventDefault === 'function') {
                    ev.preventDefault()
                }
                this.emitNodeMsg(buildEventMessage(rule, el, eventType, ev, svgEl))
            })
            return hits
        },
        onSvgClick (ev) {
            if (!this.isEnabled) return
            if (this.panZoomCtrl && this.panZoomCtrl.wasDragging()) return
            if (this.longPressFired) {
                this.longPressFired = false
                return
            }
            const svgEl = this.getSvgRoot()
            if (!svgEl || !svgEl.contains(ev.target)) {
                this.hideTooltip('click')
                return
            }

            // Click-triggered tooltip
            const clickTt = this.resolveTooltipForElement(ev.target, 'click')
            if (clickTt) {
                if (this.tooltip.visible && this.tooltip.trigger === 'click' && this.tooltip.sourceEl === clickTt.el) {
                    this.hideTooltip('click')
                } else {
                    this.showTooltipAt(clickTt, ev.clientX, ev.clientY, 'click')
                }
            } else {
                this.hideTooltip('click')
            }

            const clickHits = findMatchingRules(svgEl, ev.target, 'click', this.mergedEvents)
            const dblHits = findMatchingRules(svgEl, ev.target, 'dblclick', this.mergedEvents)

            if (clickHits.length > 0) {
                const needsDelay = dblHits.length > 0 && clickHits.some(ch => dblHits.some(dh => dh.el === ch.el))
                if (needsDelay) {
                    if (this.clickTimer && this.clickTimerTarget !== ev.target) {
                        clearTimeout(this.clickTimer)
                        this.clickCount = 0
                    }
                    this.clickTarget = ev.target
                    this.clickCount += 1
                    if (!this.clickTimer) {
                        this.clickTimerTarget = ev.target
                        this.clickTimer = setTimeout(() => {
                            if (this.clickCount < 2) {
                                clickHits.forEach(({ rule, el }) => {
                                    this.emitNodeMsg(buildEventMessage(rule, el, 'click', ev, svgEl))
                                })
                            }
                            this.clickCount = 0
                            this.clickTimerTarget = null
                            this.clickTimer = null
                        }, 300)
                    }
                    return
                }
                clickHits.forEach(({ rule, el }) => {
                    if (rule.preventDefault && typeof ev.preventDefault === 'function') ev.preventDefault()
                    this.emitNodeMsg(buildEventMessage(rule, el, 'click', ev, svgEl))
                })
                return
            }

            if (this.emitAllClicks) {
                const idEl = ev.target.closest('[id]')
                if (idEl && svgEl.contains(idEl)) {
                    this.emitNodeMsg(buildEventMessage(null, idEl, 'click', ev, svgEl))
                }
            }
        },
        onSvgDblClick (ev) {
            if (this.clickTimer) {
                clearTimeout(this.clickTimer)
                this.clickTimer = null
                this.clickCount = 0
            }
            this.dispatchEvent('dblclick', ev)
        },
        onSvgContextMenu (ev) {
            const hits = this.dispatchEvent('contextmenu', ev)
            if (hits.length > 0 && hits.some(h => h.rule.preventDefault)) {
                ev.preventDefault()
            }
        },
        onSvgPointerOver (ev) {
            const svgEl = this.getSvgRoot()
            if (!svgEl || !svgEl.contains(ev.target)) return

            const hoverTt = this.resolveTooltipForElement(ev.target, 'hover')
            if (hoverTt) {
                this.showTooltipAt(hoverTt, ev.clientX, ev.clientY, 'hover')
            }

            const targetIdEl = ev.target.closest('[id]') || ev.target
            if (targetIdEl !== this.lastHoveredEl) {
                this.lastHoveredEl = targetIdEl
                this.dispatchEvent('mouseenter', ev)
            }
        },
        onSvgPointerOut (ev) {
            const svgEl = this.getSvgRoot()
            if (!svgEl) return
            const related = ev.relatedTarget
            if (this.tooltip.visible && this.tooltip.trigger === 'hover' && this.tooltip.sourceEl) {
                if (!related || !this.tooltip.sourceEl.contains(related)) {
                    this.hideTooltip('hover')
                }
            }
            if (this.lastHoveredEl && (!related || !this.lastHoveredEl.contains(related))) {
                this.dispatchEvent('mouseleave', ev)
                this.lastHoveredEl = null
            }
        },
        onSvgMouseDown (ev) { this.dispatchEvent('mousedown', ev) },
        onSvgMouseUp (ev) { this.dispatchEvent('mouseup', ev) },
        onSvgTouchStart (ev) { this.dispatchEvent('touchstart', ev) },
        onSvgTouchEnd (ev) { this.dispatchEvent('touchend', ev) },
        onSvgChange (ev) { this.dispatchEvent('change', ev) },
        onSvgKeyDown (ev) {
            if (ev.key === 'Enter' || ev.key === ' ') {
                const interactive = ev.target && ev.target.closest && ev.target.closest('[data-ui-svg-interactive="true"]')
                if (interactive) {
                    ev.preventDefault()
                    this.onSvgClick(ev)
                }
            }
        }
    }
}
</script>

<style>
@import "../stylesheets/ui-svg.css";
</style>
