# Bulavka (Булавка) — Архитектурная Mindmap (v1.3.1)

> **Назначение файла:** компактная карта проекта для быстрой навигации и экономии токенов в новых сессиях. Прочитайте этот файл вместо сканирования всей кодовой базы.

---

## 1. Общая архитектура (Mindmap / Flowchart)

```mermaid
flowchart TD
  App["App.tsx (Shell, 6 tabs, Back handler, Cloud Sync)"]

  App --> T1["CatalogView (Выкройки)"]
  App --> T2["MachinesView (Машинки и Ткани)"]
  App --> T3["Projector / Vector Editor"]
  App --> T4["StashView (Склад тканей)"]
  App --> T5["ProjectsView (Проекты)"]
  App --> T6["SettingsView (Настройки и Вход)"]

  T1 --> C1["Каталог 2520 выкроек (public/data/patterns.json, async)"]
  T1 --> C2["BasePatternBuilder (SVG/mm, lazy)"]
  T1 --> C3["JournalView (Поиск статей + Блог/Влог, lazy)"]
  T1 --> C4["Карточка + Lightbox + Fit X/Y%"]

  T2 --> M1["Калькулятор: 24+ машин × 24 тканей"]
  T2 --> M2["Диагностика строчки (оффлайн)"]
  T2 --> M3["Мои (гараж + трекер иглы 8ч)"]

  T3 --> P1["ProjectorView (60fps GPU, OCG, WakeLock, A4 Map)"]
  T3 --> P2["VectorEditorView (Canvas2D, Slash&Spread, Segment, Clipper2)"]

  T4 --> S1["Отрезы + Лоскут + Идеи пошива"]
  T5 --> PR1["Чек-листы + PDF в проекте + Списание ткани + Себестоимость"]
  T6 --> ST1["Firebase Auth / Yandex ID + Firestore + Профили мерок + Кэш + Changelog + Updater"]

  subgraph Core["Ядро и сервисы"]
    G["patternGeometry.ts (mm, Clipper2, PDF export)"]
    VP["pdfVectorParser.ts (PDF getOperatorList + SVG + Stitch 0.25mm)"]
    TL["pdfTiler.ts (A4 1:1 + Карта склейки A1/A2 + 5x5см)"]
    PS["pdfStore.ts (Android Filesystem / Web IndexedDB)"]
    FB["firebase.ts (Auth + Firestore)"]
    UP["updater.ts (GitHub raw + jsDelivr mirror)"]
  end

  subgraph Android["Нативный слой (Capacitor)"]
    MA["MainActivity.java (DecorFitsSystemWindows + Back handler)"]
    AP["AppUpdaterPlugin.java (APK self-update + Yandex WebView OAuth + PDF Download/Open)"]
  end

  C2 --> G
  P2 --> VP
  P2 --> G
  P1 --> TL
  PR1 --> PS
  T6 --> FB
  T6 --> UP
  UP --> AP
  ST1 --> AP
```

---

## 2. Карта файлов проекта (где что лежит)

### UI-компоненты (`src/components/`)
| Файл | Строк | Ответственность |
| :--- | ---: | :--- |
| `CatalogView.tsx` | 1097 | Каталог 2520 выкроек, фильтры, свайп-галерея (до 6 фото), Lightbox, Fit X%/Y%, авто-скачивание PDF в Проекты, переключение на `BasePatternBuilder` и `JournalView` |
| `ProjectorView.tsx` | 959 | 60fps GPU-проектор, WakeLock, блокировка масштаба, пресеты калибровки, слои PDF (OCG), инверсия + контраст, панель печати A4 |
| `MachinesView.tsx` | 788 | Калькулятор «Машина × Ткань» с поиском, оффлайн-диагностика, раздел «Мои» (добавление своих моделей + трекер иглы по типу изделия) |
| `VectorEditorView.tsx` | 950 | 60fps Canvas2D редактор PDF/SVG/DXF/PLT/Фото (авто-векторизация сканов и фото), размер X/Y, Slash & Spread, правка участка, припуски Clipper2, экспорт PDF/A4/SVG/DXF |
| `KnittingCatalogView.tsx` | 420 | Режим Вязание: каталог 1011 схем (спицы/крючок, RU, 196 PDF), свайп-галерея + Lightbox |
| `KnittingToolsView.tsx` | 350 | Режим Вязание: калькулятор плотности/петель и убавок, справочник «Пряжа × Спицы», органайзер «Мои спицы/крючки» |
| `RowCounterView.tsx` | 240 | Режим Вязание: счётчик рядов + раппорт + WakeLock + подвижная линейка поверх фото схемы |
| `YarnStashView.tsx` | 270 | Режим Вязание: склад пряжи (мотки, метраж, партии, фото в бинарном хранилище, идеи) |
| `KnittingProjectsView.tsx` | 240 | Режим Вязание: проекты вязания со встроенным счётчиком рядов, чек-листами и списанием мотков |
| `BasePatternBuilder.tsx` | 669 | Параметрический конструктор в мм (`PatternDocument`): основа лифа, свитшот, прямая юбка, полусолнце; редактор горловины (круглая/V/лодочка + длина дуги), припуски Clipper2, экспорт PDF/SVG |
| `ProjectsView.tsx` | 644 | Пошаговые чек-листы, сохранённые PDF (открытие в Проектор/A4), подгонка X%/Y%, списание метража со склада (авто-«Лоскут» ≤ 0.5м), себестоимость, авто-списание часов иглы |
| `SettingsView.tsx` | 627 | Вход Email / Яндекс ID, CRUD профилей мерок (Я/Муж/Дети), индикатор памяти и очистка кэша, бэкап JSON, История обновлений, проверка обновлений |
| `JournalView.tsx` | 522 | Живой поиск статей (Wikipedia RU/EN + WordPress API блогов) + личный блог/влог (фото + ссылка на видео + Firestore) |
| `StashView.tsx` | 364 | Склад тканей «Анти-хомяк», фото, декатировка, бейдж «Лоскут», подсказки изделий по метражу |
| `UpdateModal.tsx` | 172 | Модалка обновления APK с прогресс-баром 0–100% (lazy) |
| `PdfSheetAssemblerModal.tsx` | 355 | Интерактивный макет склейки многостраничных PDF: миниатюры, drag-and-drop / tap-to-swap, поворот 90°, скрытие инструкций, обрезка полей склейки |
| `StoredImage.tsx` | 35 | Асинхронный рендер фото из `Filesystem` / `IndexedDB` с fallback на legacy `photoDataUrl` |

### Ядро, сервисы и утилиты (`src/services/`, `src/utils/`, `src/types/`)
| Файл | Ответственность |
| :--- | :--- |
| `src/types.ts` | Основные типы приложения (`UserMachine`, `StashItem`, `SewingProject`, `ParsedPattern`, `MeasurementProfile`, `CommunityReview`) |
| `src/types/patternDocument.ts` | Единая векторная модель `PatternDocument` в миллиметрах (`1 unit = 1 mm`) |
| `src/utils/patternGeometry.ts` | Флаттенинг Безье, длина дуги в мм, `offsetClosedPathMm` (Clipper2), экспорт `PatternDocument → PDF 1:1` и `SVG` |
| `src/utils/pdfVectorParser.ts` | Парсер `page.getOperatorList()` (PDF → mm + OCG + авто-векторизация сканов) + `chainStitchPaths (0.25 мм)` + полный импорт SVG |
| `src/utils/patternFormatParsers.ts` | Парсеры AutoCAD DXF, плоттерного PLT/HPGL, авто-векторизатор растра/фото (Marching Squares + RDP) и экспорт в DXF |
| `src/utils/pdfSheetAssembler.ts` | Авто-распознавание сетки многостраничных PDF (A1/B1/1-1) + рендер миниатюр + векторная 1:1 склейка листов через `pdf-lib` |
| `src/utils/fitRisk.ts` | Цветовая индикация риска масштабирования X%/Y% (`≤4%` зелёный, `≤7%` жёлтый, `>7%` красный) |
| `src/services/pdfTiler.ts` | Нарезка PDF на A4 (1:1): 1-й лист — карта склейки `A1/A2/B1...`, угловые метки, пропуск пустых, квадрат `50×50 мм` |
| `src/services/pdfStore.ts` | Гибридное бинарное хранилище PDF и фото (Склад + Блог): `@capacitor/filesystem` (Android) / `IndexedDB` (Web) + статистика и очистка кэша |
| `src/services/patternCatalog.ts` | Расчёт посадки `calculateFitAdjustment`, загрузка каталога с GitHub/jsDelivr, живой парсинг в приложении |
| `src/services/firebase.ts` | Firebase Auth (Email + Yandex profile) + Firestore (`users/{uid}/app/state`, `community_reviews`) |
| `src/services/updater.ts` | Проверка `releases/version.json` (raw GitHub + jsDelivr mirror), интерфейс нативного плагина `AppUpdater` |
| `src/config/firebaseConfig.ts` | Конфиг Firebase (`bulavka-5bae5`) и `YANDEX_CLIENT_ID` |

### Данные и скрипты (`src/data/`, `scripts/`, `releases/`)
| Файл | Ответственность |
| :--- | :--- |
| `public/data/patterns.json` | **3.1 МБ** — 2520 швейных выкроек с русскими названиями, `images[]` и 395 прямыми `pdfUrl` (async) |
| `public/data/knittingPatterns.json` | **1.1 МБ** — 1011 схем вязания спицами и крючком (RU, 196 PDF, `images[]`, async) |
| `src/data/machines.ts` / `fabrics.ts` | 24+ моделей машин/оверлоков/распошивалок и 24 типа тканей с настройками |
| `src/data/troubleshoot.ts` / `glossary.ts` / `changelog.ts` | Оффлайн-диагностика шва, словарь терминов, шаблоны проектов, история версий |
| `scripts/parse-patterns.mjs` | Node-парсер 17 мировых каталогов + пакетный перевод EN→RU + сбор `images[]` + сохранение в `src/data/` и `releases/` |
| `releases/` | `Bulavka.apk` (подписанный релиз), `version.json`, `patterns.json`, `community.json` |

### Android / Capacitor (`android/`)
| Файл | Ответственность |
| :--- | :--- |
| `MainActivity.java` | Регистрация `AppUpdaterPlugin`, `setDecorFitsSystemWindows(true)`, маршрутизация жеста «Назад» в `window.__bulavkaHandleBack()` |
| `AppUpdaterPlugin.java` | 4 нативных метода: `getVersion`, `downloadAndInstall` (APK), `loginWithYandex` (WebView OAuth), `openAndDownloadPdf` (PDF-перехватчик с cookies), `saveAndOpenPdf` (открытие/печать A4 PDF) |
| `android/app/build.gradle` | `applicationId "app.bulavka.sewing"`, подпись локальным `bulavka-release.jks` (в `.gitignore`) |

---

## 3. Ключи хранения данных (Persistence Map)

| Хранилище | Ключ / Путь | Что хранит |
| :--- | :--- | :--- |
| `localStorage` | `bulavka_measurement_profiles_v1`, `bulavka_active_profile_v1` | Профили мерок и активный профиль |
| `localStorage` | `bulavka_garage_v2`, `bulavka_custom_machines_v2` | Машинки пользователя + счётчик иглы |
| `localStorage` | `bulavka_stash_v2` | Склад тканей (метаданные + `photoStorageId`) |
| `localStorage` | `bulavka_projects_v2` | Проекты пошива, шаги, fit X/Y, себестоимость |
| `localStorage` | `bulavka_catalog_filters_v3`, `bulavka_live_patterns_v2` | Фильтры каталога и догруженные выкройки |
| `localStorage` | `bulavka_projector_presets_v1` | Пресеты калибровки проектора |
| `localStorage` | `bulavka_local_blog_v1`, `bulavka_cloud_blog_v1` | Посты личного блога/влога (`photoStorageId`) |
| `Filesystem / IndexedDB` | `bulavka_pdfs/{id}.pdf`, `bulavka_images/{id}.jpg` + IDB `bulavka_pdfs_db` (v2) | Скачанные PDF-выкройки проектов и фото Склада/Блога |
| `Firestore` | `users/{uid}/app/state`, `community_reviews` | Облачная копия данных пользователя и общий блог |

---

## 4. Команды сборки и обновления
- `npm run dev` — локальный веб-сервер
- `npm run parse:patterns` — обновить базу выкроек (17 источников + RU-перевод + галереи фото)
- `npm run build && npx cap sync android` — собрать веб и синхронизировать с Android
- `cd android && .\gradlew.bat assembleRelease` — собрать подписанный `app-release.apk` → скопировать в `releases/Bulavka.apk`
