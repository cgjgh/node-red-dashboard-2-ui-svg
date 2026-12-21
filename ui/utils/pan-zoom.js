export function clampNumber (val, min, max) {
    return Math.max(min, Math.min(max, val))
}

/**
 * Pure zoom calculation keeping the world point under (cx, cy) anchored during zoom.
 */
export function computeWheelZoom (state, factor, cx, cy, minZoom = 0.25, maxZoom = 8) {
    const nextScale = clampNumber(state.scale * factor, minZoom, maxZoom)
    const ratio = nextScale / state.scale
    return {
        scale: nextScale,
        x: cx - (cx - state.x) * ratio,
        y: cy - (cy - state.y) * ratio
    }
}

/**
 * Keep at least a portion of the stage visible inside the viewport when pan bounds are active.
 */
export function clampPan (state, viewportWidth, viewportHeight, minVisibleFraction = 0.25) {
    if (!viewportWidth || !viewportHeight) return state
    const scaledW = viewportWidth * state.scale
    const scaledH = viewportHeight * state.scale
    const minX = Math.min(viewportWidth * (1 - minVisibleFraction) - scaledW, viewportWidth * (1 - minVisibleFraction) - scaledW)
    const maxX = viewportWidth * (1 - minVisibleFraction)
    const minY = Math.min(viewportHeight * (1 - minVisibleFraction) - scaledH, viewportHeight * (1 - minVisibleFraction) - scaledH)
    const maxY = viewportHeight * (1 - minVisibleFraction)
    return {
        scale: state.scale,
        x: clampNumber(state.x, minX, maxX),
        y: clampNumber(state.y, minY, maxY)
    }
}

/**
 * Compute target { scale, x, y } to center a rectangle (in stage coords) inside viewport with padding.
 */
export function computeZoomToRect (rect, viewportWidth, viewportHeight, padding = 24, minZoom = 0.25, maxZoom = 8) {
    if (!rect || rect.width <= 0 || rect.height <= 0 || viewportWidth <= 0 || viewportHeight <= 0) {
        return { scale: 1, x: 0, y: 0 }
    }
    const availW = Math.max(20, viewportWidth - padding * 2)
    const availH = Math.max(20, viewportHeight - padding * 2)
    const scale = clampNumber(Math.min(availW / rect.width, availH / rect.height), minZoom, maxZoom)
    const centerX = rect.x + rect.width / 2
    const centerY = rect.y + rect.height / 2
    return {
        scale,
        x: viewportWidth / 2 - centerX * scale,
        y: viewportHeight / 2 - centerY * scale
    }
}

const DRAG_THRESHOLD_PX = 5

export class PanZoomController {
    constructor (viewportEl, stageEl, options = {}) {
        this.viewportEl = viewportEl
        this.stageEl = stageEl
        this.options = {
            enabled: true,
            minZoom: 0.25,
            maxZoom: 8,
            wheelZoom: 'direct',
            pinchZoom: true,
            doubleClickZoom: true,
            panBounds: true,
            onChange: null,
            ...options
        }

        this.state = { scale: 1, x: 0, y: 0 }
        this.pointers = new Map()
        this.dragging = false
        this.dragMoved = false
        this.lastPinchDist = null
        this.lastPinchMid = null
        this.lastDragEndTime = 0
        this._animTimer = null

        this._onPointerDown = this._onPointerDown.bind(this)
        this._onPointerMove = this._onPointerMove.bind(this)
        this._onPointerUp = this._onPointerUp.bind(this)
        this._onWheel = this._onWheel.bind(this)
        this._onDblClick = this._onDblClick.bind(this)

        this.attach()
        this.apply(false)
    }

    updateOptions (next = {}) {
        this.options = { ...this.options, ...next }
        this.apply(false)
    }

    attach () {
        if (!this.viewportEl) return
        this.viewportEl.addEventListener('pointerdown', this._onPointerDown)
        window.addEventListener('pointermove', this._onPointerMove)
        window.addEventListener('pointerup', this._onPointerUp)
        window.addEventListener('pointercancel', this._onPointerUp)
        this.viewportEl.addEventListener('wheel', this._onWheel, { passive: false })
        this.viewportEl.addEventListener('dblclick', this._onDblClick)
    }

    destroy () {
        if (this._animTimer) {
            clearTimeout(this._animTimer)
            this._animTimer = null
        }
        if (this.viewportEl) {
            this.viewportEl.removeEventListener('pointerdown', this._onPointerDown)
            this.viewportEl.removeEventListener('wheel', this._onWheel)
            this.viewportEl.removeEventListener('dblclick', this._onDblClick)
        }
        window.removeEventListener('pointermove', this._onPointerMove)
        window.removeEventListener('pointerup', this._onPointerUp)
        window.removeEventListener('pointercancel', this._onPointerUp)
    }

    wasDragging () {
        return this.dragMoved || (Date.now() - this.lastDragEndTime < 80)
    }

    _viewportSize () {
        const rect = this.viewportEl ? this.viewportEl.getBoundingClientRect() : { width: 0, height: 0 }
        return { width: rect.width, height: rect.height, left: rect.left, top: rect.top }
    }

    _clamp (state) {
        if (!this.options.panBounds) return state
        const { width, height } = this._viewportSize()
        return clampPan(state, width, height)
    }

    apply (animate = false) {
        if (!this.stageEl) return
        if (animate) {
            this.stageEl.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'
            if (this._animTimer) clearTimeout(this._animTimer)
            this._animTimer = setTimeout(() => {
                if (this.stageEl) this.stageEl.style.transition = 'none'
                this._animTimer = null
            }, 240)
        } else {
            this.stageEl.style.transition = 'none'
        }
        this.stageEl.style.transformOrigin = '0 0'
        this.stageEl.style.transform = `translate3d(${this.state.x}px, ${this.state.y}px, 0) scale(${this.state.scale})`
        if (typeof this.options.onChange === 'function') {
            this.options.onChange({ ...this.state })
        }
    }

    zoomBy (factor, cx, cy, animate = true) {
        const { width, height } = this._viewportSize()
        const centerX = cx !== undefined ? cx : width / 2
        const centerY = cy !== undefined ? cy : height / 2
        this.state = this._clamp(computeWheelZoom(this.state, factor, centerX, centerY, this.options.minZoom, this.options.maxZoom))
        this.apply(animate)
    }

    zoomTo (scale, x, y, animate = true) {
        const { width, height } = this._viewportSize()
        const nextScale = clampNumber(scale, this.options.minZoom, this.options.maxZoom)
        if (x !== undefined && y !== undefined) {
            this.state = this._clamp({ scale: nextScale, x, y })
        } else {
            const factor = nextScale / this.state.scale
            this.state = this._clamp(computeWheelZoom(this.state, factor, width / 2, height / 2, this.options.minZoom, this.options.maxZoom))
        }
        this.apply(animate)
    }

    panBy (dx, dy, animate = true) {
        this.state = this._clamp({
            scale: this.state.scale,
            x: this.state.x + (Number(dx) || 0),
            y: this.state.y + (Number(dy) || 0)
        })
        this.apply(animate)
    }

    panTo (x, y, animate = true) {
        this.state = this._clamp({
            scale: this.state.scale,
            x: x !== undefined ? Number(x) : this.state.x,
            y: y !== undefined ? Number(y) : this.state.y
        })
        this.apply(animate)
    }

    zoomToElement (targetEl, padding = 24, animate = true) {
        if (!targetEl || !this.viewportEl || !this.stageEl) return
        const vpRect = this.viewportEl.getBoundingClientRect()
        const elRect = targetEl.getBoundingClientRect()
        if (vpRect.width <= 0 || vpRect.height <= 0 || elRect.width <= 0 || elRect.height <= 0) return

        // Convert element screen rect back into unscaled stage coordinates
        const stageRect = {
            x: (elRect.left - vpRect.left - this.state.x) / this.state.scale,
            y: (elRect.top - vpRect.top - this.state.y) / this.state.scale,
            width: elRect.width / this.state.scale,
            height: elRect.height / this.state.scale
        }
        this.state = this._clamp(computeZoomToRect(stageRect, vpRect.width, vpRect.height, padding, this.options.minZoom, this.options.maxZoom))
        this.apply(animate)
    }

    reset (animate = true) {
        this.state = { scale: 1, x: 0, y: 0 }
        this.apply(animate)
    }

    _onPointerDown (ev) {
        if (!this.options.enabled) return
        // Ignore right-click or clicks on toolbar controls
        if (ev.button !== 0 && ev.pointerType === 'mouse') return
        if (ev.target && ev.target.closest && ev.target.closest('.ui-svg-controls')) return

        this.pointers.set(ev.pointerId, {
            startX: ev.clientX,
            startY: ev.clientY,
            lastX: ev.clientX,
            lastY: ev.clientY
        })

        if (this.pointers.size === 1) {
            this.dragging = true
            this.dragMoved = false
        } else if (this.pointers.size === 2 && this.options.pinchZoom) {
            this.dragMoved = true
            const [p1, p2] = Array.from(this.pointers.values())
            this.lastPinchDist = Math.hypot(p2.lastX - p1.lastX, p2.lastY - p1.lastY)
            this.lastPinchMid = { x: (p1.lastX + p2.lastX) / 2, y: (p1.lastY + p2.lastY) / 2 }
        }
    }

    _onPointerMove (ev) {
        if (!this.options.enabled || !this.pointers.has(ev.pointerId)) return
        const pt = this.pointers.get(ev.pointerId)
        const dx = ev.clientX - pt.lastX
        const dy = ev.clientY - pt.lastY
        pt.lastX = ev.clientX
        pt.lastY = ev.clientY

        if (this.pointers.size === 2 && this.options.pinchZoom) {
            const [p1, p2] = Array.from(this.pointers.values())
            const dist = Math.hypot(p2.lastX - p1.lastX, p2.lastY - p1.lastY)
            const mid = { x: (p1.lastX + p2.lastX) / 2, y: (p1.lastY + p2.lastY) / 2 }
            if (this.lastPinchDist && dist > 0) {
                const { left, top } = this._viewportSize()
                const factor = dist / this.lastPinchDist
                const panDx = mid.x - this.lastPinchMid.x
                const panDy = mid.y - this.lastPinchMid.y
                const zoomed = computeWheelZoom(this.state, factor, mid.x - left, mid.y - top, this.options.minZoom, this.options.maxZoom)
                this.state = this._clamp({ scale: zoomed.scale, x: zoomed.x + panDx, y: zoomed.y + panDy })
                this.apply(false)
            }
            this.lastPinchDist = dist
            this.lastPinchMid = mid
            return
        }

        if (this.dragging) {
            const distFromStart = Math.hypot(ev.clientX - pt.startX, ev.clientY - pt.startY)
            if (!this.dragMoved && distFromStart >= DRAG_THRESHOLD_PX) {
                this.dragMoved = true
            }
            if (this.dragMoved) {
                this.state = this._clamp({
                    scale: this.state.scale,
                    x: this.state.x + dx,
                    y: this.state.y + dy
                })
                this.apply(false)
            }
        }
    }

    _onPointerUp (ev) {
        if (!this.pointers.has(ev.pointerId)) return
        this.pointers.delete(ev.pointerId)
        if (this.pointers.size < 2) {
            this.lastPinchDist = null
            this.lastPinchMid = null
        }
        if (this.pointers.size === 0) {
            if (this.dragMoved) {
                this.lastDragEndTime = Date.now()
            }
            this.dragging = false
            this.dragMoved = false
        }
    }

    _onWheel (ev) {
        if (!this.options.enabled) return
        const mode = this.options.wheelZoom || 'direct'
        if (mode === 'off') return
        if (mode === 'ctrl' && !(ev.ctrlKey || ev.metaKey)) return

        ev.preventDefault()
        const { left, top } = this._viewportSize()
        const factor = ev.deltaY < 0 ? 1.15 : 1 / 1.15
        this.state = this._clamp(computeWheelZoom(
            this.state,
            factor,
            ev.clientX - left,
            ev.clientY - top,
            this.options.minZoom,
            this.options.maxZoom
        ))
        this.apply(false)
    }

    _onDblClick (ev) {
        if (!this.options.enabled || !this.options.doubleClickZoom) return
        if (ev.target && ev.target.closest && ev.target.closest('.ui-svg-controls')) return
        if (ev.target && ev.target.closest && ev.target.closest('[data-ui-svg-dblclick="true"]')) return

        if (this.state.scale > 1.05) {
            this.reset(true)
        } else {
            const { left, top } = this._viewportSize()
            this.zoomBy(2, ev.clientX - left, ev.clientY - top, true)
        }
    }
}
