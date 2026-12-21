'use strict'

const SMART_HOME_FLOORPLAN = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 520" width="800" height="520">
    <defs>
        <filter id="soft_shadow" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#0f172a" flood-opacity="0.18"/>
        </filter>
        <radialGradient id="lamp_glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#fde047" stop-opacity="0.55"/>
            <stop offset="100%" stop-color="#fde047" stop-opacity="0"/>
        </radialGradient>
    </defs>

    <!-- Exterior frame -->
    <rect x="20" y="20" width="760" height="480" rx="14" fill="#1e293b" stroke="#475569" stroke-width="4"/>

    <!-- Rooms -->
    <g id="rooms">
        <rect id="room_living" x="36" y="36" width="380" height="270" rx="6" fill="#0f172a" stroke="#334155" stroke-width="2">
            <title>Living Room</title>
        </rect>
        <rect id="room_kitchen" x="424" y="36" width="340" height="210" rx="6" fill="#0f172a" stroke="#334155" stroke-width="2">
            <title>Kitchen</title>
        </rect>
        <rect id="room_bedroom" x="36" y="314" width="290" height="170" rx="6" fill="#0f172a" stroke="#334155" stroke-width="2">
            <title>Master Bedroom</title>
        </rect>
        <rect id="room_office" x="334" y="314" width="220" height="170" rx="6" fill="#0f172a" stroke="#334155" stroke-width="2">
            <title>Home Office</title>
        </rect>
        <rect id="room_bath" x="562" y="254" width="202" height="230" rx="6" fill="#0f172a" stroke="#334155" stroke-width="2">
            <title>Bathroom</title>
        </rect>
    </g>

    <!-- Room architectural details -->
    <g id="furniture" fill="none" stroke="#334155" stroke-width="2">
        <!-- Living sofa -->
        <rect x="70" y="90" width="160" height="60" rx="8" fill="#1e293b"/>
        <rect x="70" y="80" width="160" height="16" rx="5" fill="#334155"/>
        <!-- Coffee table -->
        <rect x="105" y="175" width="90" height="44" rx="6" fill="#1e293b"/>
        <!-- Kitchen island -->
        <rect x="490" y="120" width="190" height="58" rx="8" fill="#1e293b"/>
        <!-- Bed -->
        <rect x="64" y="352" width="120" height="106" rx="6" fill="#1e293b"/>
        <rect x="74" y="362" width="44" height="24" rx="4" fill="#334155"/>
        <rect x="128" y="362" width="44" height="24" rx="4" fill="#334155"/>
        <!-- Office desk -->
        <rect x="364" y="346" width="156" height="44" rx="5" fill="#1e293b"/>
    </g>

    <!-- Front Door -->
    <g id="door_front" transform="translate(409, 484)" style="cursor:pointer">
        <title>Front Door</title>
        <rect x="0" y="-6" width="66" height="12" rx="3" fill="#22c55e" stroke="#15803d" stroke-width="1.5"/>
        <text x="33" y="-14" text-anchor="middle" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="11" font-weight="600">FRONT DOOR</text>
    </g>

    <!-- Room labels -->
    <g id="labels" fill="#94a3b8" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="600" letter-spacing="0.06em">
        <text x="56" y="64">LIVING ROOM</text>
        <text x="444" y="64">KITCHEN</text>
        <text x="56" y="340">BEDROOM</text>
        <text x="352" y="340">OFFICE</text>
        <text x="582" y="282">BATHROOM</text>
    </g>

    <!-- Temperature readouts -->
    <g id="temperatures" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="700" fill="#e2e8f0">
        <text id="temp_living" x="56" y="282">21.5 °C</text>
        <text id="temp_kitchen" x="444" y="226">22.0 °C</text>
        <text id="temp_bedroom" x="210" y="452">19.8 °C</text>
    </g>

    <!-- Thermostat badge -->
    <g id="thermostat_badge" filter="url(#soft_shadow)">
        <rect x="612" y="330" width="110" height="84" rx="14" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
        <text x="667" y="355" text-anchor="middle" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="10" font-weight="600">TARGET</text>
        <text id="thermostat_target" x="667" y="385" text-anchor="middle" fill="#38bdf8" font-family="system-ui, sans-serif" font-size="24" font-weight="700">21.0°</text>
        <text id="thermostat_mode" x="667" y="403" text-anchor="middle" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="10">AUTO</text>
    </g>

    <!-- Living Room Ceiling Fan -->
    <g id="fan_living" transform="translate(335, 195)">
        <title>Living Room Fan</title>
        <circle cx="0" cy="0" r="30" fill="#1e293b" stroke="#475569" stroke-width="1.5"/>
        <ellipse cx="0" cy="-16" rx="5" ry="12" fill="#64748b"/>
        <ellipse cx="16" cy="0" rx="12" ry="5" fill="#64748b"/>
        <ellipse cx="0" cy="16" rx="5" ry="12" fill="#64748b"/>
        <ellipse cx="-16" cy="0" rx="12" ry="5" fill="#64748b"/>
        <circle cx="0" cy="0" r="6" fill="#94a3b8"/>
    </g>

    <!-- Motion Sensor -->
    <g id="motion_hall">
        <title>Hallway Motion Sensor</title>
        <circle id="motion_pulse" cx="408" cy="272" r="14" fill="#38bdf8" opacity="0.25"/>
        <circle cx="408" cy="272" r="6" fill="#38bdf8"/>
    </g>

    <!-- Interactive Lights -->
    <g id="lights" filter="url(#soft_shadow)">
        <g id="light_living" style="cursor:pointer">
            <title>Living Room Light (Click to toggle)</title>
            <circle cx="290" cy="112" r="24" fill="url(#lamp_glow)"/>
            <circle cx="290" cy="112" r="17" fill="#475569" stroke="#94a3b8" stroke-width="2"/>
            <path d="M290 101a7 7 0 0 0-4 12.7V117h8v-3.3A7 7 0 0 0 290 101zm-3 18h6v2h-6z" fill="#f8fafc"/>
        </g>

        <g id="light_kitchen" style="cursor:pointer">
            <title>Kitchen Light (Click to toggle)</title>
            <circle cx="695" cy="96" r="17" fill="#475569" stroke="#94a3b8" stroke-width="2"/>
            <path d="M695 85a7 7 0 0 0-4 12.7V101h8v-3.3A7 7 0 0 0 695 85zm-3 18h6v2h-6z" fill="#f8fafc"/>
        </g>

        <g id="light_bedroom" style="cursor:pointer">
            <title>Bedroom Light (Click to toggle)</title>
            <circle cx="264" cy="378" r="17" fill="#475569" stroke="#94a3b8" stroke-width="2"/>
            <path d="M264 367a7 7 0 0 0-4 12.7V383h8v-3.3A7 7 0 0 0 264 367zm-3 18h6v2h-6z" fill="#f8fafc"/>
        </g>

        <g id="light_office" style="cursor:pointer">
            <title>Office Light (Click to toggle)</title>
            <circle cx="442" cy="436" r="17" fill="#475569" stroke="#94a3b8" stroke-width="2"/>
            <path d="M442 425a7 7 0 0 0-4 12.7V441h8v-3.3A7 7 0 0 0 442 425zm-3 18h6v2h-6z" fill="#f8fafc"/>
        </g>
    </g>
</svg>`

const SOLAR_ENERGY_FLOW = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 440" width="760" height="440">
    <!-- Background -->
    <rect x="0" y="0" width="760" height="440" rx="14" fill="#0f172a"/>

    <!-- Connecting flow pipes -->
    <g fill="none" stroke-width="5" stroke-linecap="round">
        <path id="flow_solar_inv" d="M 190 120 C 260 120, 260 220, 320 220" stroke="#facc15" stroke-dasharray="10 10"/>
        <path id="flow_inv_home" d="M 440 220 C 500 220, 500 120, 570 120" stroke="#38bdf8" stroke-dasharray="10 10"/>
        <path id="flow_inv_battery" d="M 380 272 L 380 318" stroke="#22c55e" stroke-dasharray="10 10"/>
        <path id="flow_inv_grid" d="M 190 325 C 260 325, 260 220, 320 220" stroke="#a855f7" stroke-dasharray="10 10"/>
    </g>

    <!-- Solar Array Node -->
    <g id="node_solar" style="cursor:pointer">
        <title>Solar PV Array</title>
        <rect x="44" y="62" width="146" height="116" rx="14" fill="#1e293b" stroke="#facc15" stroke-width="2.5"/>
        <circle cx="117" cy="96" r="14" fill="#facc15"/>
        <text x="117" y="136" text-anchor="middle" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="12" font-weight="600">SOLAR</text>
        <text id="power_solar" x="117" y="162" text-anchor="middle" fill="#fef08a" font-family="system-ui, sans-serif" font-size="22" font-weight="700">4.2 kW</text>
    </g>

    <!-- Home Load Node -->
    <g id="node_home" style="cursor:pointer">
        <title>Home Load</title>
        <rect x="570" y="62" width="146" height="116" rx="14" fill="#1e293b" stroke="#38bdf8" stroke-width="2.5"/>
        <path d="M643 80l-20 17h6v18h28V97h6z" fill="#38bdf8"/>
        <text x="643" y="136" text-anchor="middle" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="12" font-weight="600">HOME</text>
        <text id="power_home" x="643" y="162" text-anchor="middle" fill="#bae6fd" font-family="system-ui, sans-serif" font-size="22" font-weight="700">2.1 kW</text>
    </g>

    <!-- Grid Node -->
    <g id="node_grid" style="cursor:pointer">
        <title>Utility Grid</title>
        <rect x="44" y="267" width="146" height="116" rx="14" fill="#1e293b" stroke="#a855f7" stroke-width="2.5"/>
        <path d="M117 284l-14 30h28l-14-30zm-8 16h16" stroke="#c084fc" stroke-width="2.5" fill="none"/>
        <text x="117" y="340" text-anchor="middle" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="12" font-weight="600">GRID</text>
        <text id="power_grid" x="117" y="366" text-anchor="middle" fill="#e9d5ff" font-family="system-ui, sans-serif" font-size="22" font-weight="700">-0.6 kW</text>
    </g>

    <!-- Inverter Hub -->
    <g id="node_inverter">
        <title>Hybrid Inverter</title>
        <rect x="320" y="168" width="120" height="104" rx="16" fill="#1e293b" stroke="#64748b" stroke-width="2.5"/>
        <text x="380" y="210" text-anchor="middle" fill="#e2e8f0" font-family="system-ui, sans-serif" font-size="13" font-weight="700">INVERTER</text>
        <text id="inverter_status" x="380" y="236" text-anchor="middle" fill="#4ade80" font-family="system-ui, sans-serif" font-size="12" font-weight="600">ACTIVE</text>
    </g>

    <!-- Battery Node with fill level -->
    <g id="node_battery" style="cursor:pointer">
        <title>Home Battery Storage</title>
        <rect x="307" y="318" width="146" height="96" rx="14" fill="#1e293b" stroke="#22c55e" stroke-width="2.5"/>
        <rect x="325" y="336" width="52" height="60" rx="6" fill="#0f172a" stroke="#64748b" stroke-width="2"/>
        <rect x="342" y="330" width="18" height="6" rx="2" fill="#64748b"/>
        <rect id="battery_fill" x="328" y="339" width="46" height="54" rx="4" fill="#22c55e"/>
        <text x="415" y="356" text-anchor="middle" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="11" font-weight="600">BATTERY</text>
        <text id="battery_soc" x="415" y="384" text-anchor="middle" fill="#bbf7d0" font-family="system-ui, sans-serif" font-size="22" font-weight="700">78%</text>
    </g>

    <!-- Status footer badge -->
    <g id="flow_summary">
        <rect x="570" y="294" width="146" height="84" rx="12" fill="#1e293b" stroke="#334155" stroke-width="2"/>
        <text x="643" y="324" text-anchor="middle" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="11" font-weight="600">DAILY YIELD</text>
        <text id="daily_yield" x="643" y="354" text-anchor="middle" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="20" font-weight="700">18.4 kWh</text>
    </g>
</svg>`

const PROCESS_TANK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 420" width="720" height="420">
    <rect x="0" y="0" width="720" height="420" rx="12" fill="#0f172a"/>

    <!-- Piping -->
    <path id="pipe_inlet" d="M 40 120 L 230 120 L 230 150" fill="none" stroke="#38bdf8" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
    <path id="pipe_outlet" d="M 410 310 L 660 310" fill="none" stroke="#475569" stroke-width="10" stroke-linecap="round"/>

    <!-- Tank -->
    <g id="tank_group">
        <rect id="tank_outline" x="210" y="90" width="200" height="250" rx="18" fill="#1e293b" stroke="#94a3b8" stroke-width="3"/>
        <rect id="tank_liquid" x="216" y="96" width="188" height="238" rx="14" fill="#0284c7" opacity="0.9"/>
        <text id="tank_level_text" x="310" y="216" text-anchor="middle" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="34" font-weight="700">68%</text>
        <text x="310" y="242" text-anchor="middle" fill="#e2e8f0" font-family="system-ui, sans-serif" font-size="12" font-weight="600">TANK T-101</text>
    </g>

    <!-- Inlet Valve -->
    <g id="valve_inlet" transform="translate(125, 120)" style="cursor:pointer">
        <title>Inlet Valve V-101</title>
        <polygon points="-20,-14 0,0 -20,14" fill="#22c55e" stroke="#f8fafc" stroke-width="1.5"/>
        <polygon points="20,-14 0,0 20,14" fill="#22c55e" stroke="#f8fafc" stroke-width="1.5"/>
        <text x="0" y="-24" text-anchor="middle" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="11" font-weight="600">V-101</text>
    </g>

    <!-- Outlet Valve -->
    <g id="valve_outlet" transform="translate(500, 310)" style="cursor:pointer">
        <title>Outlet Valve V-102</title>
        <polygon points="-20,-14 0,0 -20,14" fill="#64748b" stroke="#f8fafc" stroke-width="1.5"/>
        <polygon points="20,-14 0,0 20,14" fill="#64748b" stroke="#f8fafc" stroke-width="1.5"/>
        <text x="0" y="-24" text-anchor="middle" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="11" font-weight="600">V-102</text>
    </g>

    <!-- Pump -->
    <g id="pump_group" transform="translate(585, 310)" style="cursor:pointer">
        <title>Transfer Pump P-201</title>
        <circle cx="0" cy="0" r="28" fill="#1e293b" stroke="#cbd5e1" stroke-width="2.5"/>
        <g id="pump_rotor">
            <line x1="0" y1="-16" x2="0" y2="16" stroke="#38bdf8" stroke-width="4" stroke-linecap="round"/>
            <line x1="-16" y1="0" x2="16" y2="0" stroke="#38bdf8" stroke-width="4" stroke-linecap="round"/>
            <circle cx="0" cy="0" r="5" fill="#f8fafc"/>
        </g>
        <text x="0" y="48" text-anchor="middle" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="11" font-weight="600">P-201</text>
    </g>

    <!-- Pressure Gauge -->
    <g id="pressure_gauge" transform="translate(560, 145)">
        <circle cx="0" cy="0" r="56" fill="#1e293b" stroke="#64748b" stroke-width="3"/>
        <path d="M -38 22 A 44 44 0 1 1 38 22" fill="none" stroke="#334155" stroke-width="6" stroke-linecap="round"/>
        <g id="gauge_needle">
            <line x1="0" y1="6" x2="0" y2="-36" stroke="#f97316" stroke-width="3" stroke-linecap="round"/>
        </g>
        <circle cx="0" cy="0" r="6" fill="#cbd5e1"/>
        <text id="pressure_text" x="0" y="34" text-anchor="middle" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="14" font-weight="700">3.2 bar</text>
    </g>

    <!-- Alarm Beacon -->
    <g id="alarm_beacon" transform="translate(310, 48)">
        <title>High-Level Alarm Beacon</title>
        <circle cx="0" cy="0" r="14" fill="#334155" stroke="#64748b" stroke-width="2"/>
        <text x="26" y="4" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="12" font-weight="600">ALARM</text>
    </g>
</svg>`

const BLANK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400" width="600" height="400">
    <rect id="canvas_bg" x="16" y="16" width="568" height="368" rx="12" fill="none" stroke="#64748b" stroke-width="2" stroke-dasharray="8 6"/>
    <text id="canvas_label" x="300" y="200" text-anchor="middle" dominant-baseline="middle" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="20">Drop in an SVG or load a template</text>
</svg>`

const TEMPLATES = [
    {
        id: 'smart-home-floorplan',
        name: 'Smart Home Floorplan',
        description: 'Rooms, interactive lights, temperatures, fan rotor, motion sensor, front door, and thermostat badge.',
        svg: SMART_HOME_FLOORPLAN
    },
    {
        id: 'solar-energy-flow',
        name: 'Solar Energy Flow',
        description: 'Solar PV, Home, Grid, Inverter, animated flow pipes, and battery fill-level widget.',
        svg: SOLAR_ENERGY_FLOW
    },
    {
        id: 'process-tank',
        name: 'Process Tank & Pump',
        description: 'Liquid tank with fill-level, inlet/outlet valves, pump rotor, pressure needle, and alarm beacon.',
        svg: PROCESS_TANK
    },
    {
        id: 'blank',
        name: 'Blank Canvas',
        description: 'Minimal starter SVG canvas ready for custom diagrams.',
        svg: BLANK_SVG
    }
]

function getTemplates () {
    return TEMPLATES.map(t => ({ ...t }))
}

function getTemplateById (id) {
    return TEMPLATES.find(t => t.id === id) || null
}

module.exports = {
    TEMPLATES,
    getTemplates,
    getTemplateById,
    SMART_HOME_FLOORPLAN,
    SOLAR_ENERGY_FLOW,
    PROCESS_TANK,
    BLANK_SVG
}
