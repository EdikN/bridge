# Changelog

## [2.4.4-fork.1] - 2026-12-01

### Добавлено
- **Синхронизация с upstream v2.4.4** (29 коммитов, v2.4.1–v2.4.4): Poki (инициализация не
  падает при блокировщике рекламы, прогресс загрузки через `gameLoadingProgress`, свои события
  через `PokiSDK.measure`), Facebook SDK 8 (авто-промпты, турниры вместо globalLeaderboards),
  YouTube без Page Visibility API, `publish_state` в мете аналитики Playgama, Multiplayer
  (выбор региона `getRegions()`/`setRegion()`, backoff повторов входа через `JoinRetryGuard`,
  аналитика с медианой пинга), трекинг ошибок игры (`ErrorTracker`, keepalive/beacon с обрезкой
  тела до 64 КБ), кеш `safeArea` в `DeviceModule`.
- **Хранилище v2.4.2:** запись в облако троттлится (`STORAGE_FLUSH_INTERVAL_MS`), неотправленные
  изменения живут в журнале (`PendingJournal`) и уходят при `flush()`, скрытии/закрытии страницы;
  после авторизации игрока облако побеждает — кеш перечитывается из него одного.

### Исправлено
- **GamesWeb/Pikabu:** форковский префикс локальных ключей `gw:<slug>:` применён ко всем
  чтениям/записям/удалениям нового хранилища, включая ключ журнала — иначе на общем origin
  гостиные ключи одного портала попадали бы в облако другого, а журнал одного game мог уехать
  в cloud другого. Тесты, ждавшие немедленной записи в облако, теперь вызывают `storage.flush()`.

## [2.4.0-fork.2] - 2026-11-05

### Добавлено
- **Новый тип экрана загрузки `_cookie` (форк).** В `loadingScreenType` рядом с
  апстримовскими `none`/`logo`/`ring` появился `cookie` — печенье можно ставить осознанно.
  Если опции в конфиге нет, дефолт = `cookie` на `yandex`, `vk`, `ok`, `gamesweb`,
  `pikabu_games`, `android`; на остальных — как в апстриме, `logo`. Явная опция всегда
  побеждает. До этого форк рисовал печенье всегда и выбор не давал.
- И `logo`, и `ring` теперь реально рисуются апстримовскими вьюхами
  (`LogoLoadingView` / `RingLoadingView`), печенье — `CookieSplashView`.
- Диагностика выбора: `tests/src/lib/loadingScreen.spec.ts`.

## [2.4.0-fork.1] - 2026-11-05

### Добавлено
- **Синхронизация с upstream v2.4.0** (PT #19): модуль Multiplayer (Playgama relay,
  StateSync, свой транспорт WebSocket/MessagePack), loading screen v2 (vьюхи
  `LogoLoadingView`/`RingLoadingView`, опции `loadingScreenType`/`loadingLogoType`/
  `showLoadingText`), MSN SDK update, YouTube adblock fix + subscribe-опции,
  обновление Y8, QA Tool без interstitial задержек, ad frequency compatibility,
  player avatar.
- Аналитика: Android AppMetrica (форк, `sendPlatformAnalyticsEvent`) сосуществует
  с апстримовским `sendAnalyticsEvent` (Y8).

### Исправлено
- GamesWeb: апстрим v2.4.0 вызывает `_setVisibilityState()` из конструктора базы
  во время `super()` — оверрайд теперь безопасен (`#isOnline` → `protected _isOnline`).

## [2.3.1-fork.7] - 2026-10-23

### Безопасность
- **id рекламы Android больше не лежат в APK открытым текстом.** С `capacitor-plugin-yandex-mobile-ads`
  1.2.0 id блоков и ключ AppMetrica берутся из `android/yandex-ads.properties` (или переменных
  `YANDEX_ADS_*` / `YANDEX_APPMETRICA_KEY`) и зашиваются в APK закодированным ресурсом. Повод — PunchBox:
  id из `playgama-bridge-config.json` (открытый JSON в `assets/`) собрал бот, с 7.10 на них шли пачки
  фальшивых запросов и кликов, и РСЯ урезала рекламу настоящим игрокам.
  - `AndroidPlatformBridge` узнаёт из ответа `initialize` плагина, какие форматы настроены (только флаги),
    и вызывает плагин без id. Со старым плагином id из конфига работают как раньше.
  - `android-setup.js`: новый шаг переносит `advertisement.<вид>.adUnitId` и `appMetricaKey` из конфига
    моста в `android/yandex-ads.properties`; шаблоны плагина дополнены `NativeAdConfig.kt` и
    `yandex-ads-config.gradle` (по ревизии), `build.gradle` плагина его подключает.

## [2.3.1-fork.6] - 2026-10-21

### Добавлено
- **Аналитика → AppMetrica (Android):** `bridge.analytics.send(name, data)` на Android дублируется
  в AppMetrica через `capacitor-plugin-yandex-mobile-ads` (`reportEvent`), даже при
  `sendAnalyticsEvents: false`. Новый `bridge.analytics.setUserProperties({ key: value })` —
  атрибуты профиля игрока (`null` сбрасывает); на платформах без своей аналитики — no-op.
  Нужен плагин с `reportEvent` / `reportUserProfile` и `appMetricaKey` в `platforms.android`.
- **Пауза при сворачивании (Android):** плагин шлёт `appPaused` / `appResumed`, бридж выставляет
  паузу — срабатывает `platform.on('pause_state_changed')`, как при скрытии вкладки на вебе.

### Исправлено
- **Реклама Android:** interstitial и rewarded предзагружаются сразу после инициализации; нативный
  менеджер (шаблон `scripts/android-templates`, ревизия 4) хранит загруженную рекламу и показывает
  её из кэша вместо повторной загрузки, повторы с back-off от 30 с, Ad Revenue в AppMetrica.
- **`android-setup.js`:** Yandex Mobile Ads SDK и AppMetrica 8.6.0, `consumer-rules.pro` с
  keep-правилами для R8; менеджер в плагине перезаписывается только более новой ревизией.

## [2.3.1-fork.5] - 2026-10-14

### Добавлено
- **Pikabu Games:** необязательная серверная проверка покупок через VkStorage
  (`POST https://storage.choclategames.ru/payments/pikabu/<slug>/`, `docs/pikabu-games.md`).
  - Включается `platforms.pikabu_games.verifyPurchases: true` (+ `gameSlug`; по умолчанию slug берётся
    из пути `/play/<slug>/`) или полным адресом `purchaseVerifyUrl`. По умолчанию выключено.
  - Бридж отправляет `{ token }` (JWT из `purchase.getSignedData()`) как `text/plain` без CORS-preflight;
    покупка засчитывается только при HTTP 2xx и `{ ok: true }` (повтор `duplicate: true` тоже ок).
  - `purchase()` не проходит проверку → reject, покупка не попадает в список (на Пикабу она остаётся
    непотреблённой и вернётся в `getPurchases()`); `getPurchases()` отбрасывает непроверенные покупки.
  - Секретный ключ Пикабу должен быть задан в кабинете VkStorage до включения опции — иначе сервер
    отвечает 409 и все покупки отклоняются.

## [2.3.1-fork.4] - 2026-10-14

### Добавлено
- **Pikabu Games Platform:** новая платформа `pikabu_games` — портал Пикабу Игры
  (`games.pikabu.ru`) на `PkbSDK` (`docs/pikabu-games.md`).
  - SDK `https://games.pikabu.ru/sdk/sdk.js`, `PkbSDK.init()` один раз; вне iframe инициализация
    отклоняется сразу, в iframe — по таймауту 15 с. `game_ready` → `sdk.gameStarted()`.
  - Interstitial (`ads.fullscreen`) и rewarded (`ads.rewarded`) с `canShow()` перед показом;
    награда только при `reward: true`; баннеров нет. Опция `platforms.pikabu_games.preloaderAd`
    показывает мобильную preloader-рекламу и откладывает `gameStarted()` до её закрытия.
  - Облачное хранилище для гостей и авторизованных на autosave SDK (без `flush()` из-за лимита).
  - Авторизация через диалог портала (с паузой и мьютом), платежи по каталогу Студии в рублях:
    `payments[].pikabu_games.id`, `developerPayload`, `getSignedData()` для проверки на сервере.
  - Язык всегда `ru`. Автоопределение по `pikabu=true` / `_platform-key=pikabu` в URL или
    `games.pikabu.ru` в referrer / `ancestorOrigins`; `platform_id` в URL по-прежнему приоритетнее.

## [2.3.1-fork.2] - 2026-10-09

### Добавлено
- **Android:** локальные уведомления (`bridge.notifications`). Тексты (можно по языкам), картинка,
  иконка и канал задаются в конфиге (`notifications[]`, `notificationSettings`); записи с
  `"auto": true` ставятся при каждом запуске, `schedule({ id })` берёт недостающие поля из конфига,
  `payload` уведомления приходит в `bridge.platform.payload`. Нативная часть есть в плагине
  `capacitor-plugin-yandex-mobile-ads`, а в старую версию плагина её встраивает `android-setup.js`.
  См. `docs/android-setup.md`.

## [2.2.0-fork.2] - 2026-09-30

### Добавлено
- **GamesWeb Platform:** новая платформа `gamesweb` — портал GamesWeb (`choclategames.ru`) по
  GamesWeb Host Protocol v1 (`docs/gamesweb.md`).
  - Работает через внедрённый порталом рантайм `window.GWHost`, а без него — по собственному
    postMessage-транспорту с проверкой `gw_origin` / `event.source` / `event.origin` и таймаутами.
  - Вне портала (нет `gw=1`/доверенного `gw_origin`, hello не ответил за 5 с) — офлайн-режим:
    localStorage, реклама `failed`, лидерборды недоступны, гость. Инициализация никогда не висит.
  - Хранилище хоста (для гостей и авторизованных), interstitial / rewarded / banner, авторизация,
    лидерборды `in_game`, share / invite / rate / favorites / community, remote config, серверное
    время хоста, пауза и звук от хоста.
  - Автоопределение по `gw=1` или `window.GWHost`; `platform_id` в URL по-прежнему приоритетнее.

### Исправлено
- **GamesWeb:** повторный показ interstitial / rewarded, пока предыдущий ещё в полёте, больше не
  сбрасывает его: второй вызов получает `failed` (без попапа), первый досылает свои
  `rewarded` / `closed` — награда не теряется, игра не снимается с паузы под рекламой.
- **GamesWeb:** совместимость сейвов с эмулятором Яндекса (GWHP §6a): нет `<key>` — читается
  `ya:<key>` (раскодируется как в `getData` эмулятора) и пересохраняется как `<key>`, `ya:` остаётся;
  удаление ключа удаляет и `ya:<key>`.
- **GamesWeb:** локальный фолбэк хранилища живёт под префиксом `gw:<slug>:` — игры портала делят
  один origin, и перенос «локальное → облако» больше не может забрать и удалить чужой ключ
  (например `save`). Новое необязательное поле контракта `localStorageKeyPrefix`; другие платформы
  его не задают, их поведение не изменилось.
- **GamesWeb:** `hello` переотправляется с тем же `id` каждые 500 мс до ответа или таймаута 5 с
  (хост мог повесить слушатель позже); `gw_origin` `http://localhost` / `http://127.0.0.1`
  принимается и без порта; не-строковые значения `storage.get` приводятся к JSON-строке.

## [2.3.1-fork.2] - 2026-10-09

### Изменено
- **Синхронизация с upstream v2.1.0** (версия форка `2.1.0-fork.1`). Из upstream пришли: модуль
  `notifications`, loading sound (`loadingSound` в опциях инициализации), анонимные облачные
  сохранения Playgama, события daily rewards / tasks / cross-promo на глобальной шине, типы
  `LeaderboardEntry` / `CatalogProduct` / `Purchase` в npm-пакете, правки Samsung и MSN; платформа
  PlayDeck удалена upstream. Все форк-фичи (VK/OK через VK Bridge, cookie-splash загрузчик,
  Android, GameMonetize, интервал interstitial 80 с, конфиг-фолбэки) сохранены.
- **Загрузчик:** cookie-splash получил `setHideGate()` — при включённом loading sound экран держится
  на 100 % до конца звука (не дольше 3 с), как и стоковый загрузчик upstream.
- **npm-пакет:** сборка ESM/UMD/constants и d.ts теперь целиком upstream-овая; `src/constantsEntry.ts`
  удалён. Upstream-воркфлоу `release.yml` не используется — `npm-release.yml` кладёт в релиз и
  тарбол, и `dist/playgama-bridge.js`.

### Добавлено
- **Android Platform:** Новая платформа `android` для сборки APK-файлов HTML5-игр через Capacitor.
  - Автоматическое определение среды Capacitor (`window.Capacitor.isNativePlatform()`)
  - Интеграция с Yandex Mobile Ads через отдельный Capacitor-плагин `capacitor-plugin-yandex-mobile-ads`
  - Поддержка interstitial, rewarded и banner рекламы
  - Ad Unit ID настраиваются через `playgama-bridge-config.json`
- **capacitor-plugin-yandex-mobile-ads:** Новый Capacitor-плагин (Kotlin) для нативной рекламы Яндекса на Android.

## [1.30.0] - 2026-04-16

### Изменено
- **VK Platform:** Интегрирован API `choclategames.ru` в метод `paymentsGetCatalog()`. Теперь магазин в ВК автоматически запрашивает динамический список товаров для конкретной игры по `vk_app_id` / `api_id`, вместо использования статического конфига. При покупке идентификатор товара передается корректно.
- **Сборка:** Обновлены бандлы (папка `dist/`), так что в консоли при инициализации вновь отображается актуальная версия SDK (1.30.0, а не 1.29).
