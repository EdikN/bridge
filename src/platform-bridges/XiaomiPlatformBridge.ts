/*
 * This file is part of Playgama Bridge.
 *
 * Playgama Bridge is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Lesser General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * any later version.
 *
 * Playgama Bridge is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public License
 * along with Playgama Bridge. If not, see <https://www.gnu.org/licenses/>.
 */

import PlatformBridgeBase from './PlatformBridgeBase'
import logger from '../lib/logger'
import { ACTION_NAME } from '../constants'
import {
    PLATFORM_ID,
    PLATFORM_MESSAGE,
    type PlatformId,
} from '../modules/platform/constants'
import {
    BANNER_STATE,
    BANNER_CONTAINER_ID,
    INTERSTITIAL_STATE,
    REWARDED_STATE,
} from '../modules/advertisement/constants'
import { addAdsByGoogle, type AnyRecord } from '../utils'
import { createAdvertisementBannerContainer } from '../modules/advertisement'

interface FunmaxApi {
    loadStart?: () => void
    loadReady?: () => void
}

declare global {
    interface Window {
        funmax?: FunmaxApi
    }
}

type ShowAdFn = (options: AnyRecord) => unknown

// Fork: the game must start and stay playable when AdSense is unreachable
export const XIAOMI_AD_SCRIPT_TIMEOUT_MS = 5000
export const XIAOMI_BANNER_FILL_TIMEOUT_MS = 10000

class XiaomiPlatformBridge extends PlatformBridgeBase {
    // platform
    get platformId(): PlatformId {
        return PLATFORM_ID.XIAOMI
    }

    // advertisement
    get isBannerSupported(): boolean {
        return true
    }

    get isInterstitialSupported(): boolean {
        return true
    }

    get isRewardedSupported(): boolean {
        return true
    }

    // social
    get isPlatformExternalLinksAllowed(): boolean {
        return false
    }

    // Fork: the banner stays in the loading state until AdSense answers, hide() cancels it
    get isBannerLoadingCancellable(): boolean {
        return true
    }

    #showAd: ShowAdFn | null = null

    #isAdsUnavailable = false

    #bannerContainer: HTMLElement | null = null

    #bannerObserver: MutationObserver | null = null

    #bannerTimer: ReturnType<typeof setTimeout> | null = null

    initialize(): Promise<unknown> {
        if (this._isInitialized) {
            return Promise.resolve()
        }

        try {
            if (window.funmax && window.funmax.loadStart) {
                window.funmax.loadStart()
            }
        } catch (e) {
            logger.error('Xiaomi error:', e)
        }

        let promiseDecorator = this._getPromiseDecorator(ACTION_NAME.INITIALIZE)
        if (!promiseDecorator) {
            promiseDecorator = this._createPromiseDecorator(ACTION_NAME.INITIALIZE)
            this.#loadAds()
        }

        return promiseDecorator.promise
    }

    sendMessage(message?: unknown, options?: unknown): Promise<unknown> {
        switch (message) {
            case PLATFORM_MESSAGE.GAME_READY: {
                return new Promise((resolve) => {
                    try {
                        if (window.funmax && window.funmax.loadReady) {
                            window.funmax.loadReady()
                        }
                    } catch (e) {
                        logger.error('Xiaomi error:', e)
                    }
                    resolve(undefined)
                })
            }
            default: {
                return super.sendMessage(message, options)
            }
        }
    }

    // advertisement
    showBanner(position?: unknown, placement?: unknown): void {
        if (this.#bannerContainer) {
            return
        }

        if (this.#isAdsUnavailable || !this._options?.adSenseId) {
            this._setBannerState(BANNER_STATE.FAILED)
            return
        }

        // The engine may have prepared the container with its own geometry
        const container = document.getElementById(BANNER_CONTAINER_ID)
            ?? createAdvertisementBannerContainer(position as never)
        this.#bannerContainer = container

        // An empty ad block must not catch the game's touches
        container.style.display = 'block'
        container.style.visibility = 'hidden'
        container.style.pointerEvents = 'none'

        const ins = this.#createIns(placement as string)
        container.appendChild(ins)

        const fail = () => {
            this.#removeBanner()
            this._setBannerState(BANNER_STATE.FAILED)
        }

        this.#bannerObserver = new MutationObserver(() => {
            const status = ins.getAttribute('data-ad-status')
            if (status === 'filled') {
                this.#stopWatchingBanner()
                container.style.visibility = ''
                container.style.pointerEvents = ''
                this._setBannerState(BANNER_STATE.SHOWN)
            } else if (status === 'unfilled') {
                fail()
            }
        })
        this.#bannerObserver.observe(ins, { attributes: true, attributeFilter: ['data-ad-status'] })
        this.#bannerTimer = setTimeout(fail, XIAOMI_BANNER_FILL_TIMEOUT_MS)

        try {
            const queue = (window.adsbygoogle ?? []) as unknown[]
            window.adsbygoogle = queue as typeof window.adsbygoogle
            queue.push({})
        } catch (e) {
            logger.error('Xiaomi error:', e)
            fail()
        }
    }

    hideBanner(): void {
        this.#removeBanner()
        this._setBannerState(BANNER_STATE.HIDDEN)
    }

    showInterstitial(placement?: unknown): void {
        if (!this.#showAd) {
            this._showAdFailurePopup(false)
            return
        }

        this.#showAd({
            type: 'start',
            name: placement,
            beforeAd: () => {
                this._setInterstitialState(INTERSTITIAL_STATE.OPENED)
            },
            afterAd: () => {
                if ((this as unknown as AnyRecord).interstitialState !== INTERSTITIAL_STATE.FAILED) {
                    this._setInterstitialState(INTERSTITIAL_STATE.CLOSED)
                }
            },
            adBreakDone: (placementInfo: AnyRecord) => {
                if (placementInfo.breakStatus !== 'viewed') {
                    this._showAdFailurePopup(false)
                }
            },
        })
    }

    showRewarded(placement?: unknown): void {
        if (!this.#showAd) {
            this._showAdFailurePopup(true)
            return
        }

        this.#showAd({
            type: 'reward',
            name: placement,
            beforeAd: () => {
                this._setRewardedState(REWARDED_STATE.OPENED)
            },
            afterAd: () => {
                if ((this as unknown as AnyRecord).rewardedState !== REWARDED_STATE.FAILED) {
                    this._setRewardedState(REWARDED_STATE.CLOSED)
                }
            },
            beforeReward: (showAdFn: (n: number) => void) => { showAdFn(0) },
            adDismissed: () => { },
            adViewed: () => { this._setRewardedState(REWARDED_STATE.REWARDED) },
            adBreakDone: (placementInfo: AnyRecord) => {
                if (placementInfo.breakStatus === 'frequencyCapped' || placementInfo.breakStatus === 'other') {
                    this._showAdFailurePopup(true)
                }
            },
        })
    }

    // Fork: initialization never rejects and waits for the AdSense script only for a while.
    // A script that loads later still enables the ads.
    #loadAds(): void {
        let timer: ReturnType<typeof setTimeout> | null = null
        let isDone = false
        const finish = () => {
            if (isDone) {
                return
            }

            isDone = true
            if (timer) {
                clearTimeout(timer)
            }
            this._isInitialized = true
            this._resolvePromiseDecorator(ACTION_NAME.INITIALIZE)
        }

        if (!this._options?.adSenseId) {
            this.#isAdsUnavailable = true
            finish()
            return
        }

        timer = setTimeout(finish, XIAOMI_AD_SCRIPT_TIMEOUT_MS)
        addAdsByGoogle({
            adSenseId: this._options.adSenseId as string,
            testMode: !!this._options.testMode,
        }).then((showAd) => {
            this.#showAd = showAd as ShowAdFn
        }).catch(() => {
            this.#isAdsUnavailable = true
        }).finally(finish)
    }

    #stopWatchingBanner(): void {
        this.#bannerObserver?.disconnect()
        this.#bannerObserver = null

        if (this.#bannerTimer) {
            clearTimeout(this.#bannerTimer)
            this.#bannerTimer = null
        }
    }

    #removeBanner(): void {
        this.#stopWatchingBanner()
        this.#bannerContainer?.remove()
        this.#bannerContainer = null
    }

    #createIns(placementId: string): HTMLElement {
        const ins = document.createElement('ins')
        ins.style.display = 'block'
        // Fixed-size unit: the ad never grows past the banner container over the game
        ins.style.width = '100%'
        ins.style.height = '100%'
        ins.classList.add('adsbygoogle')
        ins.setAttribute('data-ad-client', this._options.adSenseId as string)
        ins.setAttribute('data-ad-slot', placementId)
        ins.setAttribute('data-container-id', BANNER_CONTAINER_ID)

        if (this._options.testMode) {
            ins.setAttribute('data-adtest', 'on')
        }

        return ins
    }
}

export default XiaomiPlatformBridge
