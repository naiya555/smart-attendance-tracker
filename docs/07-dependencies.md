# Dependencies

Versions below are the current registry versions on this machine (checked today with `npm view`). I will pin exact major versions in `package.json` and commit the lockfile.

## Runtime

| Package | Current | Why | Notes |
| --- | --- | --- | --- |
| `react`, `react-dom` | 19.3.1 | UI | |
| `react-router-dom` | 7.18.7 | Routing for the 15 screens, nested layouts, guards | |
| `typescript` | 7.0.2 | Types | Strict mode, `noUncheckedIndexedAccess` |
| `vite` | 8.4.2 | Build | Node 24 is fine |
| `tailwindcss` + `@tailwindcss/vite` | 4.3.5 | Styling | **Tailwind 4 is CSS-first: no `tailwind.config.ts`.** Design tokens live in `src/index.css` under `@theme` |
| `@supabase/supabase-js` | 2.120.0 | Auth, Postgres REST, Storage | Anon key only |
| `@tanstack/react-query` | 5.108.7 | Server state, cache invalidation | |
| `recharts` | 3.11.3 | Dashboard, review and semester charts | Responsive container; render only on visible tab |
| `react-hook-form` | 7.93.0 | Forms | |
| `zod` | 4.6.7 | Validation shared by forms and API layer | |
| `date-fns` | latest | Date math, buckets, formatting | Pure, tree-shakeable; no moment |
| `clsx` / `tailwind-merge` | latest | Class composition | |
| `lucide-react` | latest | Icons | Tree-shaken |

## Feature-specific (all dynamically imported)

| Package | Current | Used by | Notes |
| --- | --- | --- | --- |
| `pdfjs-dist` | 6.5.438 | Timetable upload: text extraction, canvas render | Worker from same version via `?url`, bundled as an asset, loaded only on the upload screen |
| `tesseract.js` | 7.0.0 | OCR fallback for scanned PDFs and images | `eng` traineddata only, sequential pages, worker terminated after use. The wrapper is bundled (17 kB), but the worker script, WASM core and `eng` data come from jsDelivr on first OCR use, so OCR needs a network connection; a fully offline bundle is a Phase 13 decision |
| `xlsx` (SheetJS) | 0.18.5 | End-term `.xlsx` export | Only generated from a report object |
| `jspdf` + `jspdf-autotable` | 4.2.1 / 5.0.9 | PDF report card | Vector text, A4 |
| `idb` | 8.0.4 | Offline mutation queue | Small IndexedDB wrapper |

## PWA and Android

| Package | Current | Notes |
| --- | --- | --- |
| `vite-plugin-pwa` | 2.0.0 | `generateSW`, precache shell, update prompt. Disabled inside the APK |
| `@capacitor/core`, `@capacitor/cli` | 9.2.0 | Requires Node 22+ (we have 24) and JDK 17+ (we have 17) |
| `@capacitor/android` | 9.2.0 | Generates `android/` |
| `@capacitor/network` | 9.0.2 | Online/offline detection, replaces `navigator.onLine` in the APK |
| `@capacitor/local-notifications` | 9.0.0 | Local reminders; needs POST_NOTIFICATIONS on API 33+ |
| `@capacitor/app` | 9.0.2 | Resume → sync; hardware back button |
| `@capacitor/status-bar`, `@capacitor/keyboard` | 9.x | Safe area and keyboard behaviour |

## Dev and test

| Package | Current | Notes |
| --- | --- | --- |
| `vitest` | 5.1.2 | Engine (30 cases), report builders, export shape, service layer with a mocked Supabase client |
| `@testing-library/react` | latest | Only for form/validation components, not every screen |
| `eslint`, `typescript-eslint`, `prettier` | latest | Fail on `any` in `lib/calc` |
| `supabase` CLI | latest | Migrations, `gen types`, pgTAP (needs Docker) |

## Compatibility risks to confirm in Phase 1

1. **Vite 8 + vite-plugin-pwa 2 + Tailwind 4** together: new combination. I will prove the build works before writing features. If PWA plugin is not ready for Vite 8, I fall back to Vite 7 for the whole project rather than mixing.
2. **TypeScript 7**: if a dependency's types break, pin TS 5.9. The choice is made once, at setup.
   *Resolved at setup:* `typescript-eslint` 8 requires `typescript >=4.8.4 <6.1.0`, so the project pins **TypeScript 5.9**. Path aliases use a `./src/*` value with no `baseUrl`, which works on both versions, so an upgrade later is small.
3. **Capacitor 9** needs Gradle/AGP versions that match its template; I follow the generated template rather than hand-editing Gradle.
4. **`pdfjs-dist` 6** ships ESM only. Worker setup must use `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)`; test with a real file.
5. **`xlsx` 0.18.5 on npm** has known advisories (prototype pollution / ReDoS) that matter mainly when *reading* untrusted files. We only *write* files, which is safe, but I will note it and check for a newer patched source.

## Not needed / not added

No state library (Redux/Zustand) — Query plus local state is enough. No UI kit, no chart library beyond Recharts, no backend server, no ORM, no service-role SDK, no analytics, no payment, no push service.
