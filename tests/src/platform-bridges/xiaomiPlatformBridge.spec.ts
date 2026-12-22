import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest'

import XiaomiPlatformBridge, {
    XIAOMI_AD_SCRIPT_TIMEOUT_MS,
    XIAOMI_BANNER_FILL_TIMEOUT_MS,
} from '../../../src/platform-bridges/XiaomiPlatformBridge'
import { BANNER_STATE, BANNER_CONTAINER_ID } from '../../../src/modules/advertisement/constants'
import { EVENT_NAME } from '../../../src/constants'

const addAdsByGoogle = vi.hoisted(() => vi.fn())

vi.mock('../../../src/utils', async (importOriginal) => ({
    ...await importOriginal<Record<string, unknown>>(),
    addAdsByGoogle: (...args: unknown[]) => addAdsByGoogle(...args),
}))

function createBridge(adSenseId = 'ca-pub-1') {
    const bridge = new XiaomiPlatformBridge()
    Object.defineProperty(bridge, '_options', { value: { adSenseId }, configurable: true })
    const states: string[] = []
    bridge.on(EVENT_NAME.BANNER_STATE_CHANGED, (state: unknown) => states.push(state as string))
    return { bridge, states }
}

const container = () => document.getElementById(BANNER_CONTAINER_ID)
const ad = () => document.querySelector('ins.adsbygoogle') as HTMLElement

describe('XiaomiPlatformBridge', () => {
    beforeEach(() => {
        addAdsByGoogle.mockReset()
        addAdsByGoogle.mockReturnValue(Promise.resolve(() => {}))
        document.body.innerHTML = ''
        delete (window as { adsbygoogle?: unknown }).adsbygoogle
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('initializes without an AdSense id and fails the banner', async () => {
        const { bridge, states } = createBridge('')
        await bridge.initialize()
        bridge.showBanner('bottom')

        expect(states).toEqual([BANNER_STATE.FAILED])
        expect(container()).toBeNull()
    })

    it('initializes when the AdSense script never answers', async () => {
        vi.useFakeTimers()
        addAdsByGoogle.mockReturnValue(new Promise(() => {}))
        const { bridge } = createBridge()
        const initialized = vi.fn()
        bridge.initialize().then(initialized)

        await vi.advanceTimersByTimeAsync(XIAOMI_AD_SCRIPT_TIMEOUT_MS)

        expect(initialized).toHaveBeenCalled()
    })

    it('requests the ad and reports shown only when it is filled', async () => {
        const { bridge, states } = createBridge()
        await bridge.initialize()
        bridge.showBanner('bottom', 'slot')

        expect((window as unknown as { adsbygoogle: unknown[] }).adsbygoogle).toEqual([{}])
        expect(states).toEqual([])
        expect(container()?.style.pointerEvents).toBe('none')

        ad().setAttribute('data-ad-status', 'filled')
        await Promise.resolve()

        expect(states).toEqual([BANNER_STATE.SHOWN])
        expect(container()?.style.pointerEvents).toBe('')
    })

    it('removes an unfilled banner', async () => {
        const { bridge, states } = createBridge()
        await bridge.initialize()
        bridge.showBanner('bottom', 'slot')

        ad().setAttribute('data-ad-status', 'unfilled')
        await Promise.resolve()

        expect(states).toEqual([BANNER_STATE.FAILED])
        expect(container()).toBeNull()
    })

    it('gives up on a banner without an answer', async () => {
        vi.useFakeTimers()
        const { bridge, states } = createBridge()
        await bridge.initialize()
        bridge.showBanner('bottom', 'slot')

        await vi.advanceTimersByTimeAsync(XIAOMI_BANNER_FILL_TIMEOUT_MS)

        expect(states).toEqual([BANNER_STATE.FAILED])
        expect(container()).toBeNull()
    })

    it('reuses the prepared container and cancels a loading banner', async () => {
        const prepared = document.createElement('div')
        prepared.id = BANNER_CONTAINER_ID
        prepared.style.display = 'none'
        document.body.appendChild(prepared)
        const { bridge, states } = createBridge()
        await bridge.initialize()
        bridge.showBanner('bottom', 'slot')

        expect(document.querySelectorAll(`#${BANNER_CONTAINER_ID}`)).toHaveLength(1)
        expect(bridge.isBannerLoadingCancellable).toBe(true)

        bridge.hideBanner()

        expect(states).toEqual([BANNER_STATE.HIDDEN])
        expect(container()).toBeNull()
    })
})
