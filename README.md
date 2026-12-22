# @cgjgh/node-red-dashboard-2-ui-svg

[![npm version](https://img.shields.io/npm/v/%40cgjgh%2Fnode-red-dashboard-2-ui-svg)](https://www.npmjs.com/package/@cgjgh/node-red-dashboard-2-ui-svg)
[![CI](https://github.com/cgjgh/node-red-dashboard-2-ui-svg/actions/workflows/ci.yml/badge.svg)](https://github.com/cgjgh/node-red-dashboard-2-ui-svg/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Dashboard 2.0](https://img.shields.io/badge/FlowFuse-Dashboard%202.0-0ea5e9)](https://dashboard.flowfuse.com/)

A general-purpose, two-way interactive **SVG & Floorplan** widget for [Node-RED Dashboard 2.0](https://dashboard.flowfuse.com/) (`@flowfuse/node-red-dashboard`).

Drop in any SVG from **Inkscape**, **Figma**, **Draw.io**, or one of the bundled starter templates — bind element IDs or CSS selectors declaratively to incoming messages, pan & zoom smoothly on desktop or touch, display viewport-clamped hover tooltips, animate shapes with zero JavaScript, and send rich click, double-click, long-press, hover, and right-click events back into Node-RED.

![ui-svg interactive smart home floorplan with live bindings and tooltip](https://raw.githubusercontent.com/cgjgh/node-red-dashboard-2-ui-svg/main/assets/preview-floorplan-dark.png)

## Previews

### Solar Energy Flow Template (Light Theme)

Built-in *Solar Energy Flow* template hydrated via `SvgStateStore` with animated flow pipes, live kW values, and battery `fill-level`:

![ui-svg solar energy flow diagram preview](https://raw.githubusercontent.com/cgjgh/node-red-dashboard-2-ui-svg/main/assets/preview-energy-light.png)

### Node & Flow Overview

![ui-svg Node-RED flow overview](https://raw.githubusercontent.com/cgjgh/node-red-dashboard-2-ui-svg/main/assets/node-flow.png)

## Key Features

- **Drop-in SVG Support**: Works out of the box with Inkscape (including inline `style="fill:..."` overrides and `<tspan>` text preservation), Figma, Draw.io, and hand-authored SVGs.
- **Built-in Starter Templates & Live Editor**: Upload `.svg` files or load *Smart Home Floorplan*, *Solar Energy Flow*, *Process Tank & Pump*, or *Blank Canvas*. Inspect discovered `#id` chips inside an interactive preview and click any shape to quickly add a Binding, Event, or Tooltip.
- **Declarative Bindings & Inline `data-bind-*`**:
  - Supports **18 binding types**: `text`, `html`, `fill`, `stroke`, `visibility`, `opacity`, `class`, `attribute`, `style`, `rotate`, `translate-x`, `translate-y`, `scale`, `scale-x`, `scale-y`, `fill-level`, `tooltip`, `animation`.
  - MQTT topic wildcards (`+`, `#`) and `/regex/flags`.
  - Dot/bracket path traversal (`payload.rooms[0].temp`).
  - Mapping modes: *direct*, *value map*, *numeric thresholds*, and *linear range scaling* (with clamping).
  - Safe zero-eval format templates (`{{value|fixed:1}} °C`, `{{value|round}}`, `{{value|upper}}`, `{{value|bool:ON:OFF}}`).
  - Inline SVG attributes (`data-bind-text`, `data-bind-fill`, etc.) plus D1-compatible `data-bind-attributes` + `data-bind-values`.
- **Two-Way Interaction Events**:
  - `click`, `dblclick`, `longpress` (configurable hold duration with radial progress ring), `contextmenu`, `hover`, `mouseenter`, `mouseleave`, `mousedown`, `mouseup`, `touchstart`, `touchend`, `change`.
  - Emits `msg.elementId`, `msg.selector`, and `msg.event` with exact SVG user-space coordinates (`svgX`, `svgY` accurate at any pan/zoom level), client/page/screen coords, `bbox`, `rect`, `label`, `dataset`, and modifier keys.
  - Keyboard-accessible (`tabindex="0"`, `role="button"`, `Enter`/`Space` activation).
- **Smooth Pan, Zoom & Fullscreen**:
  - Mouse wheel zoom centered on cursor (`direct`, `ctrl`, or `off`), pointer drag pan (with drag deadzone so panning never triggers accidental clicks), 2-finger pinch zoom, double-click zoom toggle, pan clamping, fullscreen toggle, and floating glassmorphic toolbar.
- **Floating HTML Tooltips & Coordinate Readout**:
  - Viewport-clamped tooltips triggered on hover or click, dynamic `set_tooltip`, and optional automatic upgrade of native SVG `<title>` tags.
  - Optional live cursor coordinate badge rendered above the SVG layer.
- **Built-in Animation Presets & Scoped CSS**:
  - `.ui-svg-anim-pulse`, `.ui-svg-anim-blink`, `.ui-svg-anim-spin`, `.ui-svg-anim-spin-reverse`, `.ui-svg-anim-flow`, `.ui-svg-anim-flow-reverse`, `.ui-svg-anim-glow`, `.ui-svg-anim-shake`.
  - Widget-scoped custom CSS editor so styles never leak across dashboard widgets.
- **Server-Side Source of Truth & Delta Sync**:
  - Deterministic `SvgStateStore` maintains `baseSvg`, patches, dynamic elements, events, and animations.
  - Incremental delta messages keep updates snappy; new/reloaded browsers receive a compact snapshot automatically.
  - Optional disk persistence across Node-RED restarts (`persistState`).
  - `update_svg` replaces the base SVG artwork while **preserving** live runtime patches, added elements, events, and animations!
- **Security by Default**:
  - DOMPurify sanitization strips `<script>`, `javascript:` URLs, inline `on*` handlers, and (unless opted in) `<foreignObject>`.

## Installation

Install into your Node-RED user directory (typically `~/.node-red`):

```bash
npm install @cgjgh/node-red-dashboard-2-ui-svg
```

Requires **Node-RED >= 3.0.0**, **Node.js >= 18**, and **@flowfuse/node-red-dashboard >= 1.0.0**.

## Message Formats

### 1. Explicit Command Object or Array

```json
{
  "payload": {
    "command": "set_style_attribute",
    "selector": "#light_living",
    "attribute": "fill",
    "value": "#facc15"
  }
}
```

| Category | Commands |
| --- | --- |
| SVG Lifecycle | `set_svg`, `update_svg`, `reset_svg`, `clear_state`, `get_svg`, `get_state`, `get_delta` |
| Attributes | `set_attribute` (`update_attribute`), `remove_attribute`, `replace_attribute`, `get_attribute` |
| Styles | `set_style`, `set_style_attribute` (`update_style`), `remove_style_attribute` |
| Text / HTML | `set_text` (`update_text`), `set_html` (`update_innerHTML`), `get_text` |
| Classes | `add_class`, `remove_class`, `toggle_class`, `set_class` |
| Visibility | `set_visibility`, `show`, `hide` |
| Transform & Fill | `set_transform`, `set_fill_level` |
| Tooltips | `set_tooltip`, `remove_tooltip` |
| Dynamic DOM | `add_element`, `remove_element`, `set_value` |
| Dynamic Events | `add_event`, `remove_event` |
| Animations | `start_animation`, `stop_animation`, `trigger_animation` |
| Viewport | `zoom`, `zoom_in`, `zoom_out`, `pan`, `zoom_to_element`, `fit`, `reset_zoom`, `set_viewbox` |

### 2. Selector-Map Shorthand

```json
{
  "payload": {
    "#light_living": {
      "fill": "#facc15",
      "classAdd": "ui-svg-anim-glow",
      "tooltip": { "title": "Living Room", "text": "Light is ON" },
      "transitionMs": 250
    },
    "#temp_living": "22.4 °C"
  }
}
```

### 3. Topic Shorthand

- `msg.topic = "set_text|#temp_living"`, `msg.payload = "21.8 °C"`
- `msg.topic = "set_style_attribute|#light_living|fill"`, `msg.payload = "#22c55e"`
- `msg.topic = "#temp_living"`, `msg.payload = "21.8 °C"`

### 4. Dynamic Properties (`msg.ui_update`)

Override widget settings at runtime: `label`, `panZoom`, `showControls`, `controlsPosition`, `showCoordinates`, `clickableCursor`, `hoverHighlight`, `backgroundMode`, `backgroundColor`, `showGrid`, `aspectFit`, `tooltipTheme`, `autoTitleTooltip`, `customCss`, `emitAllClicks`, `longPressMs`, `minZoom`, `maxZoom`, `wheelZoom`, `doubleClickZoom`, `panBounds`, `sanitize`, `svg`.

## Examples

Import ready-to-run flows from **Node-RED Menu → Import → Examples → `@cgjgh/node-red-dashboard-2-ui-svg`**:

- `examples/smart-home-floorplan.json` — Interactive floorplan with temperature thresholds, light toggle + long-press, fan animation, and tooltips.
- `examples/solar-energy-flow.json` — Live energy flow diagram with animated dashed pipes and battery `fill-level`.
- `examples/dynamic-commands-demo.json` — Process tank demonstrating `set_fill_level`, `set_transform`, `add_element`, `zoom_to_element`, `get_state`, and `get_svg`.

## Development

```bash
npm install
npm run build      # Builds resources/ui-svg.umd.js
npm run lint       # ESLint check across nodes/, ui/, tests/
npm test           # Node built-in test runner unit + integration tests
```

## Remote Access & Auth for Dashboard 2.0

All features in this widget work 100% standalone and offline. If you need secure remote access to your self-hosted Node-RED Editor and Dashboard 2.0 without port forwarding or `settings.js` edits—plus per-page RBAC and `msg._client.user` identity—check out **[NR Connect](https://nr-connect.com/)** (`@nr-connect/node-red`), a zero-config companion plugin I built.

## More Dashboard 2.0 Nodes

- **[ui-time-range](https://github.com/cgjgh/node-red-dashboard-2-ui-time-range)** — Grafana-style time range selector & auto-refresh toolbar
- **[ui-map](https://github.com/cgjgh/node-red-dashboard-2-ui-map)** — Native interactive Leaflet map with tracks, geofences, and heatmaps
- **[ui-media](https://github.com/cgjgh/node-red-dashboard-2-ui-media)** — Image, MJPEG, video, gallery/carousel, and AI/CV overlay viewer
- **[ui-scheduler](https://github.com/cgjgh/node-red-dashboard-2-ui-scheduler)** — Multi-language Dashboard 2.0 schedule & solar/cron builder
- **[ui-state-timeline](https://github.com/cgjgh/node-red-dashboard-2-ui-state-timeline)** — State history timeline visualization
- **[ui-slide-confirm](https://github.com/cgjgh/node-red-dashboard-2-ui-slide-confirm)** — Slide-to-confirm safety control

## Support

If you find this node useful, supporting my Node-RED Dashboard 2.0 development helps fund new widgets, features, and maintenance:

[![Buy Me A Coffee](https://cdn.buymeacoffee.com/buttons/v2/arial-blue.png)](https://www.buymeacoffee.com/cgjgh)

## License

Apache-2.0
