# Upgrading Over Upstream (Merge Skill)

> **Status:** synced with upstream **v2.5.3** on 2026-12-22 (previous sync: v2.5.1 on 2026-12-09).
> The codebase is now TypeScript; all custom features below live in `.ts` files.
>
> What came in with v2.5.0–v2.5.1: the Playgama loader (type `playgama`, the new upstream
> default; Yandex/Y8 swap it for the logo loader — branding restriction), `game_ready` now
> finishes the loading screen first (`LoadingScreen.complete()`, messages sent meanwhile
> follow it in order), multiplayer room launch from the `multiplayer_room` URL param,
> leaderboards entries by period (`getEntries(id, { period })`, `LEADERBOARD_PERIOD`),
> analytics `game_id` from the iframe host on Crazy Games and Yandex, ErrorTracker noise
> filtering, standalone platform custom analytics events, init rejection when a platform
> SDK script fails to load, and dependency vulnerability fixes.

When updating the bridge library from the official upstream (`Playgama/bridge`), strictly adhere to the following steps to preserve our custom features:

## 1. Fetch & Merge Upstream
```bash
git fetch upstream
git merge upstream/main --no-ff
```

## 2. Conflict Resolution Rules

### Loading screen (`src/lib/loading-screen/`)
Since v2.4.0 upstream split the loading screen into views; since v2.5.0 it also exposes the
`loadingScreen` singleton (index.ts) and a new default type `playgama`, and `game_ready`
reaches the platform SDK only after `LoadingScreen.complete()` (100%, finale, fade-out).
`LoadingScreen.ts` is upstream-identical (controller: progress, fallback, hide gate, complete)
**except** `#createView()` also maps the fork's `COOKIE` type to `CookieSplashView.ts`
(`logo`/`ring`/`playgama` render the stock upstream views). `CookieSplashView.hide()` returns
`Promise<void>` like the stock views (resolves once the overlay is removed) — `complete()`
awaits it before `game_ready` goes out. Fork additions in `constants.ts`:
`LOADING_SCREEN_TYPE.COOKIE` and `LOADING_SCREEN_COOKIE_DEFAULT_PLATFORMS`
(`yandex`, `vk`, `ok`, `gamesweb`, `pikabu_games`, `android`, `qa_tool` — the QA tool
shows the studio splash so portal runs can be QAed as they ship) — `PlaygamaBridge.ts`
resolves an unset `loadingScreenType` to `COOKIE` on those platforms, else upstream's
`playgama` (which Yandex/Y8 swap for `logo` — the branding restriction does not apply to
the fork's splash, it carries no "playgama" lettering). On conflict, take upstream's
version of `LoadingScreen.ts` wholesale and redo only the cookie branch in `#createView()`;
keep the two fork exports in `constants.ts`. When upstream adds a method to its
LoadingScreen/Views, apply it here too: `PlaygamaBridge.ts`/`PlatformModule.ts` call it
unconditionally.

### Custom Platforms
Never remove or overwrite our exclusive integrations:
- **VK** (`VkPlatformBridge.ts`: `VKWebAppGetAuthToken` auth, storage retry-after-reauth, payments + external catalog `storage.choclategames.ru`, joinCommunity from config, `initialInterstitialDelay = 30`)
- **OK** (`OkPlatformBridge.ts` **extends VkPlatformBridge** — OK runs through VK Bridge; `ok-vk` params, no leaderboards, OK share fallback link)
- **GameMonetize** (`GameMonetizePlatformBridge.ts`, reward only on ad COMPLETE, launch interstitial after `AD_SDK_MANAGER_READY` + 500ms)
- **Android** (`AndroidPlatformBridge.ts`, Capacitor + YandexMobileAds)
- **GamesWeb** (`GamesWebPlatformBridge.ts` + `src/platform-bridges/gamesweb/GwHostClient.ts`, GamesWeb Host Protocol v1, `docs/gamesweb.md`; tests `tests/src/platform-bridges/gamesWebPlatformBridge.spec.ts`). Since v2.4.0 the base constructor calls `_setVisibilityState()` during `super()`, so GamesWeb's override must not touch private members there — online state is the protected `_isOnline` field (declared before `#client`).
- **Pikabu Games** (`PikabuGamesPlatformBridge.ts`, `PkbSDK` of `games.pikabu.ru`, `docs/pikabu-games.md`)

### Detection Logic
Ensure `src/platformDetectors.ts` retains:
- GamesWeb detector (`gw=1` / `window.GWHost`) **first** in the list
- OK detector (`vk_client=ok` / `vk_ok_app_id`) **before** the VK detector
- GameMonetize detector (gamemonetize.com/.co, distributegames.com)
- Pikabu Games detector (`pikabu=true` / `_platform-key=pikabu` / `games.pikabu.ru` in referrer or `ancestorOrigins`)
- Android detector (`window.Capacitor.isNativePlatform()`)
- `ok-vk` → `ok` normalization in `normalizePlatformId`

And `src/modules/platform/constants.ts` retains `OK_VK`, `GAME_MONETIZE`, `ANDROID`, `GAMESWEB`, `PIKABU_GAMES` in `PLATFORM_ID`,
`src/platformImports.ts` retains the GameMonetize/Android/GamesWeb/Pikabu Games imports, and `src/globals.d.ts` the
`__INCLUDE_GAME_MONETIZE__` / `__INCLUDE_ANDROID__` / `__INCLUDE_GAMESWEB__` / `__INCLUDE_PIKABU_GAMES__` flags and the `window.GWHost` type.

### Other fork points
- **Storage module (`src/modules/storage/`)** — upstream rewrote it in v2.4.2 (throttled cloud
  writes `FlushScheduler` + `PendingJournal`, the cloud wins when the player changes) and v2.4.4
  left it as is. Take upstream's `StorageModule.ts` wholesale and re-apply the fork's one rule:
  **every** local read/write/remove goes through `#localKey(key)` so a platform with
  `localStorageKeyPrefix` (GamesWeb, shared origin) never reads, migrates or deletes another
  game's keys. The journal key is prefixed too (`PendingJournal` takes a `() => key` provider) —
  otherwise game A's unsent changes would be pushed to game B's cloud for the same player.
  Fork-only pieces that must stay: `localStorageKeyPrefix` + `notifyLocalDataChanged` in
  `types.ts`. Any test that asserts an *immediate* cloud write must `await storage.flush()`
  first — writes now leave at most once per `STORAGE_FLUSH_INTERVAL_MS`, on page hide/close, or
  on `flush()` (`gamesWebPlatformBridge.spec.ts`, `pikabuGamesPlatformBridge.spec.ts`).

- **Analytics module (`src/modules/analytics/`)** — two platform channels since v2.4.0:
  the fork's `sendPlatformAnalyticsEvent` + `setPlatformAnalyticsUserProperties`
  (Android AppMetrica, always on — not gated by `sendAnalyticsEvents`) and upstream's
  `sendAnalyticsEvent` (e.g. Y8, gated on the config switch). Keep both call sites
  and both contract entries in `types.ts`. Upstream's `ErrorTracker` (v2.4.4) is configured from
  `AnalyticsModule.initialize()` and is independent of the fork channels.

- **Device module (`src/modules/device/DeviceModule.ts`)** — upstream caches `safeArea` per
  viewport/orientation in `#safeArea`/`#safeAreaKey`; keep the fork's `isVibrationSupported`
  getter alongside it (getters first, then the private caching fields).

- **Xiaomi** (`XiaomiPlatformBridge.ts`, `tests/src/platform-bridges/xiaomiPlatformBridge.spec.ts`):
  `initialize()` never rejects and waits for `adsbygoogle.js` at most 5 s; the banner reuses
  `#banner-container`, calls `adsbygoogle.push({})`, reports `shown` only on
  `data-ad-status="filled"` (`failed` on `unfilled` or after 10 s), is a fixed-size unit.
  `BannerController.hide()` cancels a loading banner when the bridge sets
  `isBannerLoadingCancellable`.
- `src/modules/advertisement/constants.ts` — `DEFAULT_MINIMUM_DELAY_BETWEEN_INTERSTITIAL = 80` (upstream: 60). Upstream's ad-frequency tests (`tests/src/platform-bridges/playgamaAdFrequency.spec.ts`) must stay value-agnostic: advance `DEFAULT_MINIMUM_DELAY_BETWEEN_INTERSTITIAL * 1000`, not a hardcoded `60_000`.
- `src/lib/bridge-config/BridgeConfig.ts` — top-level `<platformId>` config fallback + `ok-vk` merge for OK
- `src/modules/advertisement/dom.ts` — `showAdFailurePopup(platformId)` OK styling
- `src/PlaygamaBridge.ts` — `[Bridge] Platform detected` console.info
- `webpack.config.ts` — `CopyToUnityTemplatePlugin` (dist → UnityTemplate/)
- **npm package** — since the 2.1.0 sync `src/npm.ts`, `src/publicConstants.ts`, `src/global.ts`,
  `tsconfig.types.json` and the `--env npm` webpack configs are **upstream's** (take theirs on
  conflict). The fork keeps on top: `version` `<upstream>-fork.N`, the fork's `description` /
  `repository` / `bugs` / `homepage`, `build:package` that also runs `npm run build`
  (the release tarball ships `dist/playgama-bridge.js`), `build:deploy`, and in
  `webpack.config.ts` the npm bundles are built without `CopyToUnityTemplatePlugin`.
  `src/constantsEntry.ts` was removed (upstream uses `src/publicConstants.ts` as the entry).
  See `docs/npm-package.md`.
- **Release workflows** — upstream's `.github/workflows/release.yml` is deleted in the fork:
  `npm-release.yml` attaches both the npm tarball and `dist/playgama-bridge.js` to the release.
  Delete `release.yml` again if a merge brings it back.
- **Vite plugin** (`vite/index.cjs`, since 2.3.0) — default `mode` is `'local'` in the fork
  (upstream: `'cdn'`). The CDN serves upstream's runtime without the fork's platforms, so the
  game must get `dist/playgama-bridge.js` from the fork's tarball. Since 2.3.0 the npm entry
  (`src/npm.ts`) is a shim over `window.bridge` and no longer bundles the runtime.
- `src/PlaygamaBridge.ts` — module getters return their module type (`typeof storageModule`),
  not `unknown`. Without it the npm package cannot be used from TypeScript at all.

## 3. Post-Merge QA
1. **Install dependencies**: `npm install` (in case `package.json` changed).
2. **Fix line endings**: `npm run lint:fix` (solves standard CRLF/LF issues pushed by upstream).
3. **Verify**: Run `npm test` and `npm run build` to ensure tests pass and the bundle builds successfully before committing.
