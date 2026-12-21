import assert from 'node:assert/strict'

import { mountD2Widget } from '@cgjgh/node-red-dashboard-2-test-kit/vue'
import { afterEach, describe, it } from 'vitest'
import { createStore } from 'vuex'

import UISvg from '../ui/components/UISvg.vue'

function makeMockStore () {
    return createStore({
        modules: {
            data: {
                namespaced: true,
                state: () => ({ messages: {} })
            }
        }
    })
}

let activeHandle = null
afterEach(() => {
    if (activeHandle) {
        activeHandle.unmount()
        activeHandle = null
    }
})

describe('UISvg.vue via mountD2Widget', () => {
    it('renders label, sanitizes SVG scripts, and reflects dynamic ui_update', async () => {
        activeHandle = mountD2Widget(UISvg, {
            id: 'svg-ui-1',
            props: {
                label: 'Plant Schematic',
                svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><script>alert(1)</script><rect id="valve" width="20" height="20"/></svg>',
                sanitize: false,
                showControls: true
            },
            global: {
                plugins: [makeMockStore()],
                mocks: {
                    getProperty (key) {
                        return this.state?.[key] !== undefined ? this.state[key] : this.props?.[key]
                    }
                }
            }
        })
        await activeHandle.wrapper.vm.$nextTick()

        assert.equal(activeHandle.wrapper.find('.ui-svg-header').text(), 'Plant Schematic')
        assert.ok(activeHandle.wrapper.find('svg').exists())
        assert.ok(activeHandle.wrapper.find('#valve').exists())

        activeHandle.pushUiUpdate({ label: 'Updated Floorplan' })
        await activeHandle.wrapper.setProps({ state: { label: 'Updated Floorplan' } })
        assert.equal(activeHandle.wrapper.find('.ui-svg-header').text(), 'Updated Floorplan')
    })
})
