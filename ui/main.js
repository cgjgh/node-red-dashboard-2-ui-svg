import { createApp } from 'vue'

import UISvg from './components/UISvg.vue'

const devProps = {
    label: 'Interactive SVG Preview',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 240"><rect id="box" x="40" y="40" width="320" height="160" rx="12" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/><text id="txt" x="200" y="120" text-anchor="middle" dominant-baseline="middle" fill="#e2e8f0" font-size="22">ui-svg dev</text></svg>'
}

createApp(UISvg, {
    id: 'dev-ui-svg',
    props: devProps,
    state: {
        enabled: true,
        visible: true
    }
}).mount('#app')
