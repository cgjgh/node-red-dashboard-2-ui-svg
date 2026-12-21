import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
    assertZeroExternalRequests,
    createD2PlaywrightTest,
    openTwoClients
} from '@cgjgh/node-red-dashboard-2-test-kit/playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const test = createD2PlaywrightTest({
    cwd: path.resolve(__dirname, '..'),
    flowFile: 'examples/smart-home-floorplan.json',
    dashboardPath: '/dashboard'
})

test('renders ui-svg across two clients with zero external CDN requests', async ({ browser, dashboard }) => {
    const clients = await openTwoClients(browser, dashboard.dashboardUrl)
    try {
        const netA = assertZeroExternalRequests(clients.pageA)
        await clients.pageA.waitForSelector('.ui-svg-root', { timeout: 15000 })
        await clients.pageB.waitForSelector('.ui-svg-root', { timeout: 15000 })
        netA.verify()
        netA.stop()
    } finally {
        await clients.close()
    }
})
