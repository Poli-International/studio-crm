# Studio CRM: Free Tattoo & Piercing Studio Software - Technical Documentation

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Data Schemas](#data-schemas)
3. [Calculation / Logic Algorithms](#calculation--logic-algorithms)
4. [API Reference](#api-reference)
5. [Integration Guide](#integration-guide)
6. [Customization](#customization)
7. [Performance](#performance)
8. [Browser Compatibility](#browser-compatibility)
9. [Security](#security)
10. [Version History](#version-history)
11. [Support / Contact](#support--contact)

---

## Architecture Overview

Studio CRM is a self-hosted studio management application for tattoo and piercing studios. It runs on one computer inside the studio and is opened in a web browser on that computer or on any device on the studio network. Data is stored in a SQLite file on that computer; nothing is sent to Poli International.

### Technology Stack

| Layer | Technology |
|---|---|
| Markup | Static HTML5 (`index.html`) |
| Styling | Plain CSS, split into `css/01-base.css`, `css/02-components.css`, `css/03-navigation-theme.css` |
| Application logic | Vanilla JavaScript (no framework), loaded as plain `<script>` tags |
| Charts / timelines | D3.js (`js/vendor/d3.min.js`) |
| PDF generation | jsPDF + jsPDF AutoTable (`js/vendor/jspdf.umd.min.js`, `js/vendor/jspdf.plugin.autotable.min.js`) |
| Drag-and-drop | Sortable.js (`js/vendor/Sortable.min.js`) |
| QR / barcode scanning | html5-qrcode (`js/vendor/html5-qrcode.min.js`) |
| Persistence | SQLite file on the studio computer, reached over `/api/*` |
| Live updates | Server-Sent Events (SSE) activity stream |
| Internationalisation | `i18n.js` + `js/i18n-phrases.js`, 8 languages |
| Structured data | JSON-LD WebApplication schema (`js/02-schema-webapp.js`), FAQ schema (`js/03-schema-faq.js`) |

### File Structure

```
studio-crm/
├── index.html                      # App shell: sidebar, topbar, destination views
├── demo-api.js                     # Online-demo stand-in for the local server
├── i18n.js                         # Language switching
├── app-features.js                 # Client profile modal, staff notes, waivers, etc.
├── js/
│   ├── 01-boot.js                  # Boot sequence
│   ├── 02-schema-webapp.js         # JSON-LD WebApplication schema
│   ├── 03-schema-faq.js            # JSON-LD FAQ schema
│   ├── app-data-sync.js            # Reads /api/app-data before app start
│   ├── compose-message.js          # "Message ready" panel (Email / WhatsApp / LINE / Copy)
│   ├── i18n-phrases.js             # Translation phrase table
│   └── vendor/
│       ├── d3.min.js
│       ├── jspdf.umd.min.js
│       ├── jspdf.plugin.autotable.min.js
│       ├── Sortable.min.js
│       └── html5-qrcode.min.js
├── css/
│   ├── 01-base.css
│   ├── 02-components.css
│   └── 03-navigation-theme.css
├── guide/
│   ├── en.html  de.html  es.html  fr.html  it.html  nl.html  (localised user guides)
├── assets/
│   └── studio_crm_logo.jpg
├── data/
│   └── studio_crm.sqlite           # Main database (path overridable via SQLITE_DB_PATH)
└── storage/
    ├── photos/                     # Every photo, one file each (since 1.0.47)
    ├── scans/                      # A full-size copy of each scanned page
    └── backups/                    # Database copies: daily, before an update, and Back up now
```

### Component / Logic Breakdown

The UI is a persistent two-pane layout: a left sidebar with **exactly 8 destinations** and a main workspace with a top bar of **6 global controls**.

**Sidebar destinations (in order):**

1. Dashboard (`nav-dest-dashboard`) - today's numbers, station status, alerts, activity feed
2. Clients (`nav-dest-clients`) - client list and profile, documents, consent forms, history
3. Calendar (`nav-dest-calendar`) - appointments, scheduling, auto scheduler, shifts, rota
4. Inventory (`nav-dest-inventory`) - stock, lots, restock, procurement, scanner
5. Compliance (`nav-dest-compliance`) - sterilisation and autoclave logs, certifications, waivers, expiry audit
6. Finance (`nav-dest-finance`) - POS, transactions, margins, commissions, deposits, tax
7. Tools (`nav-dest-tools`) - integrated Poli tools, consent form builder, calculators
8. Settings (`nav-dest-settings`) - studio details, staff accounts, preferences, theme, language

**Top bar global controls:**

1. Mobile hamburger toggle (`#sidebar-mobile-toggle`)
2. Global search / command palette (`#topbar-search-btn`, opens via `openCmdPalette()`)
3. Current active staff switcher (`#topbar-user-btn`, opens via `openStaffLoginModal()`)
4. Language selector (`#global-studio-language-select`, calls `switchStudioLanguage(value)`)
6. Cloud sync status badge (`#navbar-sync-badge`, calls `triggerNavbarSync()`)

**Dashboard widgets:**

- Artist performance widget (`#artist-performance-widget`) with per-practitioner metrics
- Four KPI cards: Today's Revenue, Station Capacity, Active Clients, Stock Alerts
- Sterile medical audit warning summary (`#sterile-audit-warning-summary-widget`) with expired / expiring ≤30 days / compliant counts and an alert preview
- Station floor live status strip (`#station-floor-strip`)
- Activity (`#tab-activity`) with an SSE live feed

**Backup warning toast** (`#database-backup-warning-toast`) appears when the cloud snapshot backup is overdue (>6 hours), with a "Run Instant Cloud Snapshot Backup" action (`triggerInstantDatabaseSnapshot()`) and a dismiss action (`dismissBackupWarningToast()`).

---

## Data Schemas

The following objects are defined or consumed by the code shown.

### Client object

Consumed by `renderClientProfileHeader(data)` and the profile tabs. Fields read from the API response:

| Field | Type | Example | Notes |
|---|---|---|---|
| `id` | number | `7` | Used for `/api/clients/{id}/profile` and localStorage photo key |
| `name` | string | `"Alex Miller"` | Displayed in header and personal info |
| `email` | string | `"alex@example.com"` | Falls back to `"No email recorded"` |
| `phone` | string | `"+44 7700 900123"` | Falls back to `"No phone recorded"` |
| `is_vip` / `vip` | boolean | `true` | Renders a VIP badge |
| `loyalty_tier` | string | `"Gold Tier"` | Defaults to `"Gold Tier"` |
| `total_spent` / `lifetime_value` | number | `1420.00` | Rendered to 2 decimals |
| `allergies` | string | `"Latex"` | Highlighted red when not empty and not `"none"` |
| `medical_history` | string | `"None Reported"` | |
| `emergency_contact` | string | `"ICE: On File"` | |
| `preferred_style` | string | `"Neo-Traditional & Micro-Realism"` | |
| `dob` / `birthdate` | string | `"1992-05-14"` | |
| `created_at` | string | `"2023-01-10"` | "Client Since" |
| `staff_notes` | array | `[]` | Fallback when profile endpoint omits notes |

### Client profile response (`/api/clients/{id}/profile`)

```json
{
  "client": { "...client object..." },
  "appointments": [],
  "waivers": [],
  "tattoo_work": [],
  "staff_notes": []
}
```

### Appointment object

| Field | Type | Example |
|---|---|---|
| `service_type` / `service` | string | `"Tattoo Procedure Session"` |
| `date` | string | `"2025-01-15"` |
| `time` | string | `"14:00"` |
| `staff_name` | string | `"Jaxon Vance"` |
| `price` / `amount` | number | `250` |
| `status` | string | `"CONFIRMED"`, `"COMPLETED"`, `"CANCELLED"`, or other |

### Staff note object

| Field | Type | Example |
|---|---|---|
| `id` | string | used in `confirmDeleteClientStaffNote(clientId, noteId, preview)` |
| `author` | string | `"Jaxon Vance"` |
| `author_role` | string | `"Senior Tattoo Artist"` |
| `category` | string | `"Procedure Observation"`, `"Skin Sensitivity"`, `"Consultation & Deposit"`, `"Client Preference"`, `"Aftercare & Healing"`, `"Sanitation & Safety"`, `"General Staff Note"` |
| `note` | string | free text |
| `timestamp` | string (ISO) | sorted ascending for chronological display |

### Staff author options (hard-coded in the note form)

| Value | Role |
|---|---|
| `Admin Manager` | Studio Manager |
| `Jaxon Vance` | Senior Tattoo Artist |
| `Maya Lin` | Master Piercer |
| `Soren Frost` | Fine-Line Artist |
| `Chloe Vance` | Apprentice |
| `Dr. Elena Rostova` | Medical Consultant |

### Waiver object

Read from `data.waivers`. Each waiver is rendered with a signature image; a waiver cannot be saved without a client and a signature.

### Demo API state (online demo only)

`demo-api.js` maintains a session-scoped state object keyed by API path:

```js
var KEY = 'poli_crm_demo_state_v1'   // sessionStorage key
var state = {}                        // { "/api/clients": [...], "/api/clients/7": {...} }
var snapshot = null                   // loaded from ./demo-data.json
```

- `current(path)` returns the visitor's edited value if present, otherwise the snapshot value.
- `nextId(list)` computes `max(existing ids) + 1`.
- `POST` creates `{ id, created_at, ...body }` and returns HTTP 201.
- `PUT` / `PATCH` merges the body into the matching item.
- `DELETE` removes the matching item.
- FormData uploads (photos) are accepted but not stored.

---

## Calculation / Logic Algorithms

### `openClientProfileModal(clientId)`

1. Guard: return if `clientId` is falsy or the overlay `#client-profile-modal-overlay` is missing.
2. Show the overlay via `forceShowModalOverlay(overlay)` if available, else set `display: flex`.
3. Render a loading placeholder into `#client-profile-modal-body`.
4. `fetch('/api/clients/{clientId}/profile')`.
5. On success: store the response in `currentActiveProfileClient`, call `renderClientProfileHeader(data)`, then `switchClientProfileTab('overview')`.
6. On failure: fall back to `fetch('/api/clients/{clientId}')` and build a minimal profile object with empty `appointments`, `waivers`, `tattoo_work` and `staff_notes` taken from `clientObj.staff_notes`.
7. If the fallback also fails, render a red error message in the modal body.

### `renderClientProfileHeader(data)`

1. Resolve `client = data.client || data`.
2. Set `#client-profile-name` to `client.name` or `"Client Record"`.
3. Build the tag strip: email, phone, loyalty tier badge, optional VIP badge, and total spent formatted with `Number(...).toFixed(2)`.
4. Avatar: if `localStorage['client_photo_' + client.id]` exists, render an `<img>`; otherwise render initials derived from `client.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()`.
5. Set the four tab counters: appointments, waivers, tattoo work, staff notes (each `(array || []).length`).

### `switchClientProfileTab(tabName)`

1. Store `tabName` in `currentProfileActiveTab`.
2. Restyle every `.cp-nav-btn`: the active tab gets white text, a 3px `#6366F1` bottom border and a translucent indigo background; inactive tabs revert to grey.
3. Read `currentActiveProfileClient` and destructure `client`, `appointments`, `waivers`, `tattoo_work`, `staffNotes`.
4. Branch on `tabName`:
   - **`overview`**: compute `hasAllergies` (allergies present, not `"none"`, not blank). Render the D3 timeline container, personal information card, medical & sensitivity card (allergy border turns red when `hasAllergies`), and studio preferences card. Then call `renderD3ClientAppointmentTimeline(appointments)`.
   - **`notes`**: sort notes ascending by `timestamp`, render the "Add Private Staff-Only Note" form and the chronological log. Each note gets a left border colour by category: `Skin Sensitivity` → `#EF4444`, `Procedure Observation` → `#8B5CF6`, `Consultation & Deposit` → `#10B981`, otherwise `#38BDF8`. Empty state renders a dashed placeholder.
   - **`appointments`**: if empty, render a dashed empty state. Otherwise render each appointment with status colour: `CONFIRMED` or `COMPLETED` → `#10B981`, `CANCELLED` → `#EF4444`, anything else → `#F59E0B`. Price is `Number(a.price || a.amount || 250).toFixed(2)`. Each row has a "Receipt PDF" button calling `generateClientAppointmentReceiptPDF(appointment, client)`.
   - **`waivers`**: if empty, render a dashed empty state with an "Open Digital Signature Pad" button calling `openWaiverModal(client.id)`. Otherwise list each signed waiver.

### Staff note submission

`handleStaffNoteSubmit(event, clientId)` is bound to the note form's `submit` event. The form collects author (`sn-author-select`), category (`sn-category-select`) and note text (`sn-note-text`). The note text field supports hands-free dictation via `toggleVoiceDictation('sn-note-text', this)` (Web Speech API), with a live recording indicator `#voice-dictate-indicator-sn-note-text`.

### Demo API request routing (`demo-api.js`)

1. `window.fetch` is wrapped. Any request whose origin differs from the page origin, or whose path does not start with `/api/`, is passed through to the real `fetch`.
2. Otherwise, `load()` resolves the snapshot and session state, then `handle(url, init)` runs.
3. `GET`: try the full path + query string, then the bare path, then match `/api/{collection}/{id}` against the collection list.
4. `POST` / `PUT` / `PATCH` / `DELETE`: operate on the in-memory array copy, persist to `sessionStorage`, and reply with JSON.
5. `PUT /api/app-data/*` returns `{ success: true }`.
6. Unmatched routes return `{ success: true, demo: true }`.

### Synchronous XHR shim

`app-data-sync.js` reads `/api/app-data` with a synchronous XHR before the app starts. The demo intercepts `XMLHttpRequest.prototype.open` and redirects any same-origin `/api/` request to a `Blob` URL containing `{}`, so the boot sequence sees an empty answer instead of a 404.

### EventSource shim

The live activity stream has no server in the demo. `window.EventSource` is replaced for `/api/` URLs with a quiet stub that reports `readyState: 1`, fires `onopen` after 50 ms, and does nothing else.

---

## API Reference

### Public functions (global scope)

| Function | Parameters | Behaviour |
|---|---|---|
| `openClientProfileModal(clientId)` | `clientId` (number/string) | Opens the client profile modal and loads the full record. Exposed on `window`. |
| `closeClientProfileModal()` | none | Hides the profile overlay and clears `currentActiveProfileClient`. Exposed on `window`. |
| `renderClientProfileHeader(data)` | `data` (profile response) | Fills the modal header: name, tags, avatar, tab counters. |
| `switchClientProfileTab(tabName)` | `tabName` (`overview` \| `notes` \| `appointments` \| `waivers`) | Renders the selected tab body. |
| `handleStaffNoteSubmit(event, clientId)` | `event`, `clientId` | Form submit handler for private staff notes. |
| `confirmDeleteClientStaffNote(clientId, noteId, preview)` | client id, note id, preview text | Confirmation flow for deleting a staff note. |
| `toggleVoiceDictation(fieldId, buttonEl)` | target field id, button element | Toggles Web Speech API dictation into a text field. |
| `generateClientAppointmentReceiptPDF(appointment, client)` | appointment object, client object | Generates a printable PDF receipt with tax/VAT breakdown and artist gratuity. |
| `openWaiverModal(clientId)` | `clientId` | Opens the digital signature pad for a waiver. |
| `openSterileAuditModal()` | none | Opens the sterile medical audit modal (Dashboard widget, hotkey Alt+O). |
| `openQuickLogModal()` | none | Opens the quick activity log modal. |
| `openSessionDurationReportModal()` | none | Opens the session duration report modal. |
| `navigateToDestination(dest)` | `dest` (`dashboard` \| `clients` \| `calendar` \| `inventory` \| `compliance` \| `finance` \| `tools` \| `settings`) | Switches the main workspace to a destination. |
| `toggleSidebar(force)` | optional boolean | Shows/hides the mobile sidebar and backdrop. |
| `openCmdPalette()` | none | Opens the command palette and search (Cmd+K / Alt+D). |
| `openStaffLoginModal()` | none | Opens the staff switcher. |
| `switchStudioLanguage(lang)` | `lang` (`en` \| `fr` \| `it` \| `de` \| `es` \| `nl` \| `pt` \| `th`) | Changes the interface language. |
| `triggerNavbarSync()` | none | Triggers cloud and local sync. |
| `triggerInstantDatabaseSnapshot()` | none | Runs an instant cloud snapshot backup. |
| `dismissBackupWarningToast()` | none | Hides the backup warning toast. |

### HTTP endpoints consumed by the client

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/studio-meta` | Studio metadata. Demo replies `{ demo: false, onlineDemo: true }`. |
| `GET` | `/api/app-data` | Boot-time data sync (read via synchronous XHR). |
| `PUT` | `/api/app-data/*` | App data write-back. |
| `GET` | `/api/clients` | Client list. |
| `GET` | `/api/clients/{id}` | Single client record. |
| `GET` | `/api/clients/{id}/profile` | Full profile: client, appointments, waivers, tattoo_work, staff_notes. |
| `POST` | `/api/{collection}` | Create a record. Returns `{ success: true, id, created_at, ...body }` with HTTP 201. |
| `PUT` / `PATCH` | `/api/{collection}/{id}` | Update a record. Returns `{ success: true }`. |
| `DELETE` | `/api/{collection}/{id}` | Delete a record. Returns `{ success: true }`. |
| `GET` (SSE) | `/api/*` | Live activity stream. |

Routes of the self-hosted server that the screens above rely on (the online demo answers them from `demo-api.js`):

| Method | Path | Purpose |
|---|---|---|
| `PUT` | `/api/app-data/{key}` | Saves one browser-side dataset in the studio database. Keys start with `studio_`, `poli_` or `client_photo_`; a form builder design is saved per form as `poli_form_builder_autosave:{formId}`. |
| `POST` | `/api/clients` / `PATCH` `/api/clients/{id}` | Add or edit a client (New Client and Edit client share one form). |
| `POST` / `PATCH` / `DELETE` | `/api/staff`, `/api/staff/{id}` | The team list behind the staff button. |
| `POST` | `/api/appointments` | Book. A `client_id` links the booking to a client on file. |
| `PATCH` | `/api/appointments/{id}` | Edit a booked appointment (time, artist, station, price, deposit, notes). |
| `PATCH` | `/api/appointments/{id}/status` | Completed. |
| `GET` | `/api/consent-forms` | Every saved consent form with `client_id` and `signed`, for the client list's signed count. |
| `GET` | `/api/consent-forms/{id}` | One saved consent form with its answers and signature. |
| `GET` / `POST` | `/api/waivers` | Signed waivers, with the signature as a PNG data URL. |
| `POST` | `/api/financial` | Record Payment: one transaction (client, amount, method). |
| `GET` | `/api/balances` | What is still owed after each visit paid against (`?client_id=` for one client). |
| `POST` | `/api/balances/:appointmentId/clear` | Cancel a debt (Money). |
| `GET` / `POST` / `PATCH` | `/api/inventory`, `/api/inventory/{id}` | Stock items list, + Add item and Edit. The id is always the server's. |
| `GET` / `POST` / `PUT` | `/api/inventory/suppliers`, `/api/inventory/suppliers/{id}` | Suppliers list, + Add supplier and Edit. Missing contact details stay empty; purchase orders go to `order_email`. |
| `POST` | `/api/database/create-snapshot` | Back up now: a full SQLite copy in `storage/backups/`. |
| `GET` | `/api/photos/{name}` | A photo, from its file in `storage/photos/` (since 1.0.47). |
| `GET` / `POST` | `/api/access`, `/api/access/login`, `/api/access/logout`, `/api/access/password` | The optional studio password. `GET /api/access` also returns `staffLogins`, `level`, `me` and (administrators only) `logins`. |
| `POST` | `/api/access/skip` | First start: open the CRM without a password. |
| `POST` | `/api/access/idle` | Idle lock minutes (0, 5, 10, 15, 30). |
| `GET` / `POST` | `/api/access/people`, `/api/access/staff-login` | Names shown on the sign-in page; give a staff member a level and password (`{ staff_id, level, password }`) or remove it (`{ staff_id, remove: true }`). |
| `POST` | `/api/access/kiosk-password` | Set (`{ password }`, at least 6 characters, not the studio password) or remove (`{ password: '' }`) the kiosk password. Administrators; needs the studio password. |
| `POST` | `/api/kiosk/login` | A tablet signs in with the kiosk password; its session has the level `kiosk`. |
| `GET` | `/api/kiosk/next?kiosk={name}` | The tablet asks every 3 seconds for the form waiting for it: `{ kiosk, item: { id, clientName, formName, language, schema } \| null }`. |
| `POST` | `/api/kiosk/submit` | `{ kiosk, id, language, responses }`: saves the completed form to the client of the waiting item (as `POST /api/clients/{id}/consent-forms` does) and clears it. 409 when the desk took the form back. |
| `GET` / `POST` | `/api/kiosk/devices`, `/api/kiosk/send`, `/api/kiosk/cancel` | The desk: tablets seen in the last 2 minutes and what waits on each; send `{ kiosk, clientId, formName, language, schema }` (one form waits per tablet, a new one replaces it); take a waiting form back `{ kiosk }`. |
| `GET` | `/api/studio-meta` | Includes the running `version`, shown in the sidebar. |
| any | `/api/*` not listed | `404` with a JSON error, never the page. |

---

## Integration Guide

### Standalone embedding via iframe

The tool is a static HTML/CSS/JS application. It can be embedded in any page with an iframe pointing at the live URL:

```html
<iframe
  src="https://poliinternational.com/tools/studio-crm/"
  title="Studio CRM: Free Tattoo & Piercing Studio Software"
  width="100%"
  height="900"
  style="border:0;border-radius:12px;"
  loading="lazy"
  referrerpolicy="no-referrer"
></iframe>
```

### Self-hosting

The real application runs on the studio's own computer:

1. Download the Studio CRM ZIP for your computer (Windows, Mac or Linux) from the Studio CRM page. Node.js is already inside; there is nothing else to install.
2. Unzip it. Put the `studio-crm` folder where it can stay, for example in Documents.
3. Double-click **Start Studio CRM** (`Start Studio CRM.bat` on Windows, `Start Studio CRM.command` on a Mac, `./start-studio-crm.sh` on Linux). On a Mac, the first time, right-click it and choose **Open**.
4. Your browser opens on `http://localhost:3000`. Keep the window that opened while you use the CRM; closing it stops the CRM. Other devices use the computer's network address instead of `localhost`, with `:3000` at the end.

If you downloaded the source code instead, install Node.js 22 or newer, then run `npm install` once and `npm start`. Docker users: `docker compose up -d`.

To update, download the new ZIP, unzip it to a new folder, and copy your `data` and `storage` folders from the old folder into the new one (since 1.0.47 the photos are in `storage`).

Optional environment settings (in a `.env` file copied from `.env.example`):

- `PORT` - change the listening port.
- `SQLITE_DB_PATH` - override the database file location (default `data/studio_crm.sqlite`).

### Online demo behaviour

On the public website there is no local server. `demo-api.js` answers `/api/*` calls from a snapshot of the app's demo data (`demo-data.json`). Changes a visitor makes live in `sessionStorage` under the key `poli_crm_demo_state_v1` and vanish when the tab closes. A banner is inserted at the top of the page stating that this is an online demo with sample data and linking to the free app on GitHub.

### Dependency-free static hosting

The application shell and all logic are plain HTML, CSS and JavaScript. The only third-party code is bundled locally under `js/vendor/` (D3, jsPDF, jsPDF AutoTable, Sortable, html5-qrcode). No CDN or network fetch is required at runtime beyond the local server.

---

## Customization

- **Language**: eight interface languages are selectable from the top bar (`en`, `fr`, `it`, `de`, `es`, `nl`, `pt`, `th`). Translations live in `i18n.js` and `js/i18n-phrases.js`. Localised user guides ship in `guide/`.
- **Theme**: Anodised Titanium, dark only (since uiDesign 2). Colours are `--ti-*` custom properties in `public/css/04-titanium.css`; markup and scripts write them as `var(--ti-x, #original)` so print windows, PDFs and the kiosk, which do not load that sheet, keep their paper colours. Fonts (Satoshi, JetBrains Mono) are bundled in `public/fonts/`.
- **Icons**: one drawn SVG sprite at the top of `public/index.html` (`<svg class=ti-i><use href=#i-name></use></svg>`), no emojis in the CRM screens; status dots are `<i class=ti-dot-green></i>` and the like. Text that cannot hold markup (toasts, dialogs, options, PDF labels) carries no icon. Inside the tools (since 1.0.27): HTML tools use the shared sprite `public/tools/shared/icons.svg` (`<use href=../shared/icons.svg#i-name>`), the compiled React tools use lucide-react.
- **Tool families**: each tool card on the Tools screen has `data-family` (sterile, pierce, tattoo, health, business), and each tool window's title bar takes its family from the modal id; both are styled in `04-titanium.css`. The tool files in `public/tools/` are shared with the website and keep their own look.
- **Branding**: the sidebar logo is `assets/studio_crm_logo.jpg`; the studio's own logo can be uploaded in Settings and appears in the top bar.
- **Studio settings**: prices, deposit rule, tax (VAT) rate, touch-up policy and stock thresholds are entered in Settings. The price estimator, quotes and invoices read these values. A price list can be exported to CSV, edited, and imported back.
- **Demo data reset**: a new install opens with demo clients, appointments, stock and staff. "Start with an empty studio" on the Dashboard deletes the demo records while keeping the service list, categories, templates, stations and settings. This cannot be undone.

---

## Performance

- Vendor libraries are pinned and served locally, so there are no third-party network round trips at runtime.
- The online demo loads its snapshot once (`load()` caches the resolved state in the module variable `state`) and reuses it for every subsequent request.
- The live activity feed uses Server-Sent Events, so the dashboard updates arrive as a stream rather than through polling.
- The client profile modal renders a lightweight loading placeholder before the fetch resolves, and falls back to a smaller `/api/clients/{id}` request if the full profile endpoint fails.

---

## Browser Compatibility

- The application requires JavaScript and HTML5 (`browserRequirements` in the JSON-LD schema is `"Requires JavaScript. Requires HTML5."`).
- The layout is responsive: below 900px the sidebar collapses behind a hamburger toggle and a backdrop (`#sidebar-backdrop`).
- The scanner uses the device camera through html5-qrcode, so it depends on browser camera permission support. Codes can also be scanned from a photo.
- Voice dictation in the staff note form uses the Web Speech API and is therefore limited to browsers that implement it.
- The demo banner uses `position: sticky` and `backdrop-filter`; both degrade gracefully where unsupported.

---

## Security

- **Self-hosted data**: the real application stores everything in a SQLite file on the studio's own computer. Nothing is sent to Poli International.
- **Demo isolation**: in the online demo, all edits are held in `sessionStorage` under `poli_crm_demo_state_v1` and are discarded when the tab closes. FormData uploads (photos) are accepted but not stored.
- **Output escaping**: user-supplied strings rendered into the profile modal are passed through `escapeHtml(...)` before insertion, including client name, email, phone, allergies, medical history, emergency contact, preferred style, appointment service type, date, time, staff name, status, note author, author role, category and note body. Appointment and client objects passed into `generateClientAppointmentReceiptPDF` are serialised with `JSON.stringify(...).replace(/"/g, '&quot;')` before being placed in inline handlers.
- **API scoping**: the demo `fetch` wrapper only intercepts same-origin requests whose path begins with `/api/`; everything else is forwarded to the real `fetch`.
- **Waiver integrity**: a waiver will not save without both a client and a signature.
- **Studio password** (asked for at the first start, can be skipped): scrypt hash in the database, an HttpOnly SameSite=Lax session cookie, also Secure over https (directly or through a tunnel that sends `X-Forwarded-Proto: https`, since 1.0.51). Every `/api` answer is `Cache-Control: no-store`. Five wrong passwords in a row lock the network address (behind a Cloudflare Tunnel: the visitor's address from `Cf-Connecting-Ip`, since 1.0.51) and the login (a staff member, the studio password, the kiosk password) for 30 seconds; each new lock lasts twice as long, up to 15 minutes; a right password, or 24 hours without a wrong one, starts again from 30 seconds (since 1.0.48). An empty `reset-password.txt` in the data folder removes it, and all staff logins, at the next start.
- **Idle lock** (optional): a device with no pointer, key, touch or wheel input (inside the embedded tools too) for the chosen minutes signs out and reloads to the sign-in page. It runs in the page, and since 1.0.51 on the server too: a session not used for the chosen minutes is removed at its next request, so a device whose browser was closed signs in again. The tablet kiosk is excluded.
- **Staff logins and levels** (optional, on once anyone has a login; the studio password stays first on the sign-in list and signs in as administrator; what each role may do: see 1.0.22, Roles): each login is a scrypt hash in `app_state.staffLogins`. `ROUTE_RULES` in `src/access.js` declares, per group of routes, who may read and who may change them; the check sits on each `/api/` route and the server answers 403 below it (since 1.0.48: a route missing from the table is for administrators only). Hiding Finance and Settings in the sidebar is only a convenience.

| Level | May do |
|---|---|
| Front desk | Clients, appointments, waivers, payments, clocking in and out, and reading everything except the money reports. |
| Staff | Front desk, plus writes to stock, suppliers, compliance, aftercare, the rota and the consent form designs. |
| Administrator | Everything: every `DELETE`, the money reports (`/api/financial`, `/api/financials`, `/api/staff/commissions`), studio-setting keys in `/api/app-data`, the team, logins, backups, imports. |

  The studio password signs in as administrator. Without staff logins everyone who is signed in is an administrator, as in 1.0.5.
- **HTTPS on the studio network**: a self-made certificate (`https-key.pem`, `https-cert.pem` next to the database) on port 3443, so tablets get the camera and the clipboard. `HTTPS_PORT=0` turns it off.
- **Kiosk tablets** (optional): `public/kiosk.html` at `/kiosk`. With a studio password, a tablet signs in with the separate kiosk password (scrypt hash in `app_state.kioskAccess`, same five-tries rule) and gets a session at the level `kiosk`, below Front desk: of `/api` it may only call `/api/kiosk/next`, `/api/kiosk/submit`, `GET /api/access` and sign out; other pages redirect to `/kiosk`. Files under `public/` carry no studio data, so it may load them (the form builder runs inside the kiosk page). The waiting forms are saved with the studio state (`app_state.kioskQueue`) and kiosk sign-ins in `app_state.kioskSessions` (keyed by the SHA-256 of the cookie token, never the token), so a restart keeps both. Staff sign-ins are not saved. Settings shows the addresses a tablet can open from `GET /api/kiosk/addresses` (the server's network addresses, https and http), not the address Settings was opened on. A kiosk sign-in is tied to the tablet name it signed in with (kept in the session), so it only ever receives and completes the form sent to that name. Without a studio password the kiosk page needs no sign-in, like every other page.
- **Tablet Kiosk PIN** (optional): a short hash in `poli_kiosk_exit_pin`, shared through `/api/app-data`. It keeps a client inside the consent form on a tablet; it is a deterrent, not a security boundary.
- **Tool pages** are served with three scripts added at the top of `<head>` (`TOOL_PAGE_SCRIPTS`, `server.js`): `js/tool-frame.js` (the CRM's language, see 1.0.58), `js/app-data-sync.js` (the tool's records saved on the CRM computer) and `js/clipboard-fallback.js`, because a tablet on the plain `http://` address has no `navigator.clipboard`.
- **Repeated submits**: the same form sent again with the same content within 1.5 seconds is dropped, and save buttons outside forms run one at a time, so a double tap cannot create a record twice.
- **Compliance records**: the closing checklist, autoclave vault and expiry warnings are the studio's own records; the guide advises checking local health authority rules for retention requirements.

---

## Version History

### 1.1.2
- Tattoo Font Previewer: its 107 fonts are in the tool (`fonts/`, WOFF2, licences in `fonts/LICENSES.txt`). Since 1.0.58 the rule `font-src 'self'` refused Google's font files, and every font looked the same. `tests/local-fonts-1112.test.js` keeps every tool from asking Google for a font again. The 16 Japanese and Chinese fonts hold Latin letters and the characters of the tool's sample words only; other characters appear in the computer's own font.
- Jewelry Size Visualizer: Try on gives the chosen jewel to the try-on screen. `openTryOn` closed the detail window first, and closing forgets the jewel.
- `src/access.js` refuses a POST, PUT, PATCH or DELETE that another website's page sent (`Sec-Fetch-Site: cross-site`), signed in or not.
- Sample data of a new installation: six flash designs and the jewellery picture are files in `public/assets/flash/`. A studio that already runs the CRM keeps its own data.

### 1.1.1
- A role without `finance` (Money and reports): `withoutMoney()` in `src/bookings.js` takes the price, the deposit and `to_pay` off a closed visit (completed, cancelled, missed) and marks it `money_hidden`, in `/api/appointments`, the client profile and the answers of the appointment routes. A deposit still to settle, or held as a credit, stays. Visits still to come keep their figures: the desk quotes and takes deposits.
- `PATCH /api/appointments/:id/status` to completed answers with the amounts that one time, for the payment window. Without `finance`: no change of price or deposit on a closed visit, no Undo of a visit completed on an earlier day (403).
- `/api/today`: a closed visit gives only what is still to pay. `/api/sales` and the cash count: without `finance` no takings and no expected amount, only the difference. AI message drafts: no price of a closed visit.
- Screens: `class="money-only"` is hidden until `body[data-money="yes"]` (staff.js `loadAccessInfo`). The purchase price in the stock list is hidden on the screen only: who has Stock enters it.
- `<meta name="crm-version">` in index.html is the page's version (a test compares it with package.json). `checkCrmVersion` (01-boot.js) compares it with the running program: new files behind an old process answered 404 to the new buttons. A bar says to restart the CRM, or to load the page again.
- Billed per hour in the session report is in the studio's currency.

### 1.1.0
- `public/js/client-record.js` draws the lists of the client profile (Work and photos, Scans, Staff notes) under their forms: a choice in a list keeps what is typed above it.
- `PATCH /api/clients/:id/tattoo-work/:workId`: title, category, notes, image_url (a picture only), hidden; only what is sent changes. The profile answers `work_categories`, the studio's own ones included.
- A hidden photo is not in `/api/gallery` nor in `/api/gallery-pairs`. The export of a person keeps it.
- `PATCH /api/consent-forms/:id/scans/:n` `{hidden}`: the mark is in the client's `hidden_scans`; the signed form is never changed.
- `PATCH /api/clients/:id/staff-notes/:noteId` `{important}`; POST takes `important` too.
- `DELETE /api/consent-forms/:id` and `/api/waivers/:id`: administrators only. The scan files go too; the activity log keeps the form, its DOC ID and who removed it. Waiver numbers come from `newId`.
- The question before a delete always opens in front (`forceShowModal`): it could open behind the client's profile.
- Ink Color Mixer: the inventory buttons go under the ink's name; the GitHub button is no longer blank. REACH checker: long pigment names in full. Piercing Pain Guide: readable breadcrumb and theme button.

### 1.0.99
- An edit sends only what this person changed (`changedFields` in app-features.js; client, stock item, appointment, artist, enquiry). Every field was sent as it stood when the window was opened: the second computer to save undid the first (an allergy, a deposit, the stock after a sale). A stock field emptied in an edit is emptied.
- `POST /api/appointments` links the artist by name (only a PATCH did); saved bookings are linked at start, payments are left alone.
- `PUT /api/app-data/:key` takes `base` (what the page knew) and merges (`src/merge-lists.js`): the shared lists and tool logs no longer lose the other computer's records. app-data-sync.js sends one save at a time per key and tries again when the CRM did not answer.
- `renameIn` (server.js): a new client, artist or station name goes to the bookings that carry it.
- `POST /api/financial` with `owed` (what the window showed) answers 409 when the visit was paid meanwhile, and links the payment to the visit's client. `to_pay` is in /api/today and in the status answer: a payment made ahead is taken off.
- Finance, Recent payments: `deletePayment` (DELETE /api/financial/:id, Money access) and Show more payments. A deposit's payment is refused while its refund is there.
- An identical POST, PUT, PATCH or DELETE already on its way is sent once (01-boot.js). Removing a lot or a piercing from a visit sends `of` (the lines shown): a list that changed since loses nothing more.
- `enquiries.ofClient(client)` also finds the enquiries never linked (same email, or same name and phone), for the export and the erasure.
- A 404 on a save says the record was removed meanwhile. The calendar list draws the last 200 earlier appointments until Show all.
- Accountant files: QuickBooks IIF has tabs, MM/DD/YYYY dates and the type of its two accounts; a quote in a name no longer breaks a Sage line. Commissions count completed payments only, in whole cents.
- Client, payment and trial-artist numbers come from `newId` and are never given twice. The export of a person picks incidents by client number.
- Tablet form: email, phone and date formats are checked on each page; a signing date cannot be in the future. The signature box is translated.
- `#crm-lost-bar` (01-boot.js): shown when an /api request fails and `/api/access` does not answer either.

### 1.0.98

Found by playing a busy sample studio (four weeks of visits, awkward names, every status, odd figures). Tests: `tests/play-1098.test.js`, `tests/numbers-times-1097.test.js`, and the flows "A busy studio (1.0.98)" and "Calendar grid and Today".

- **Calendar**: a block is as tall as its session. The general button style (`height: auto !important` in `01-base.css`) overrode it.
- **Today**: a payment linked to one visit no longer marks the client's other visit paid. A consultation needs no form, lots or aftercare (`isConsultation` in `src/bookings.js`, by the service's name).
- **Emails**: no aftercare sheet and no healing check-in after a consultation.
- **Activity list**: `/api/activity-logs` joined the database's lines and the ones in memory by number, and the numbers did not match: lines came twice, out of order, and the database's times were read as local time (`safeIsoDate` now uses `utcTime`). A new line takes its number from the database. Titles are translated before the colon (`activityTitle`), details part by part around " · ".
- **Bookings**: `badFigures` refuses a length over 24 hours or under 1 minute, and a price or deposit below 0. The Multi-session planner no longer offers times already past today.
- **Records**: a client needs a name and a date of birth that has been; a stock item needs a name and figures of 0 or more; a payment day must be a day. The screens show the reason. Archiving a client says how many coming appointments they have. Removing an artist also removes their coming shifts and frees their station.
- **Purchase orders**: open on a supplier with something to reorder, and list only that supplier's items and those with no known supplier.
- **Reports**: Artist Commission shows the split, not only the takings; the duration report shows who works in the next 7 days and filters on the services really done; Running out in the next 30 days is worked out from what was used and sold (`runningOut` in `src/stock.js`); Copy Text Summary copies the window's own figures.
- **Finance**: deleting the payment of a counter sale removes the sale and puts its items back in stock; of a booth rent, the rent is owed again (`paymentRemoved` in `src/sales.js` and `src/rent.js`).
- **Messages**: without a phone number in Settings the sentence goes without "or call" (`fill` in `src/email.js`); an enquiry message needs its date or amount first.
- **Compliance**: an autoclave cycle with an impossible temperature, pressure or time, and an incident in the future, are refused.
- **Phones**: the window rule in `01-base.css` matched every "...-modal-body" too and squeezed what was inside; the client's timeline keeps its size and scrolls.
- **Removed**: buttons that did nothing (voice dictation, Today / 7 Days on the activity chart, Macros, Alt+V), and "Schedule Recurring Email Report", which nothing ever sent (`public/js/07-scheduled-reports.js`).
- **Lists from Excel or another program**: `public/js/csv-rows.js` reads a pasted client or stock list: `,` `;` or tabs, line breaks in
  quotes, and the usual column names in the 8 languages. A birth date whose day and month cannot be told apart is not guessed: it goes
  into the client's notes. Stock prices: `priceFrom` in `server.js` ("€2,50", "1.250,00"); refused lines are named on the screen.
- **Tools**: missing names and `{codes}` in the stencil calculator, jewellery sizes, material checker, pain guide and training tracker;
  the tracker's backup restored twice no longer doubles the staff; the coverage calculator puts its area into the ink form.
- **Client profile**: the Notes, Appointments, Waivers and Work tabs had never been in the language lists (98 texts added in 7 languages).
  A waiver saved without a signature says "not signed". Orders refuse quantities or prices below 0. The appointment list fits a phone.
- Tests: `tests/csv-rows-1098.test.js` and the flows "Lists and tools (1.0.98)" and "Client profile (1.0.98)".

### 1.0.97

**Numbers are never given twice, times are the studio's, a date of birth is quick to fill in** (Henry, 2026-12-24).
- **Numbers**: a new appointment or artist got the highest number plus one, so after a deletion it took the deleted one's
  number, and with it the aftercare, payments and lots recorded for it. `newId()` in `server.js` remembers the last number given
  (`lastIds`, saved with the rest); at the start it also reads the numbers that payments, lots and aftercare still name.
- **Aftercare already inherited** is unlinked at the start (`unlinkOldAftercare`, `src/today.js`): a sheet that names another
  day than its appointment and was given before it. The record is kept. Payments cannot be told apart and are left alone.
- **Times**: SQLite writes UTC without saying so; `utcTime` (`src/studio-day.js`) says it, and the client profile shows the
  time of signed forms on the clock of the computer. The inspector pack, lots, piercings, balances and the profile use the
  studio's day of a visit (`dayOf`), not its UTC day. The tools fill in today's date by the local clock.
- **The form step on Today**: a form no longer counts for a later visit once a completed visit has used it. A form signed for
  a cancelled or deleted appointment still counts for the new one.
- **Date of birth on forms**: three lists (day, month, year) in the form's language, `birthDateLists` in `form-preview.js`. The
  date box stays behind them and holds the answer. A birth date field named in another language is no longer filled with today.
- Test: `tests/numbers-times-1097.test.js` (its server runs on New York time) and the kiosk flow in `tests/click/flows.mjs`.

### 1.0.96

**Portuguese is Brazilian Portuguese, and texts that stayed in English are translated.**
- **Portuguese**: the menus (`public/i18n/pt.json`), the sign-in and tablet pages, the emails, the aftercare sheets, the user
  guide and the screens of every tool. The language is shown as "Português (Brasil)"; its code is still `pt`, so nothing saved
  changes. The consent forms already were Brazilian. The tools' long help pages (`documentation-pt.html`) are still European.
- **Aftercare sheets already saved**: `CORRECTED` (`src/aftercare-texts.js`) now also covers titles and descriptions, and
  replaces only our own old European sentences. A sentence the studio wrote stays.
- **Messages**: 76 phrases that had no translation, in 7 languages. `i18n-phrases.js` translates "Prefix: value" messages by
  their prefix, so a name or a file name in the message no longer keeps the whole message in English.
- **Tools**: the healing timelines, autoclave, angle guide and material checker mixed English words into their translations.
- **Dates**: the skin assessment, the scan file names and the healing PDF name use the studio's day (`studioDay()`), not the
  UTC day, which was yesterday or tomorrow for part of the day.
- **Dates in the CRM's language**: a date written without naming a language (about 45 places) followed the browser's. `i18n.js`
  now gives those the CRM's language, unless the browser already is in that language (so en-US and en-GB keep their own order).
- **Packages**: `npm audit` reports 0 known vulnerabilities; `package-lock.json` only.
- Test: `tests/portuguese-br-1096.test.js`.

### 1.0.95

**Consent forms: two English sentences changed, and mistakes in the 7 translations corrected.**
- **English**: on the tattoo form, clients with certain conditions "may need" a doctor's written authorization (it said "are
  legally required", which is not the law everywhere), under the title "Physician / Doctor Clearance" (no "Mandatory"). On the
  permanent make-up form, Retin-A/Retinol is 4 weeks in the warning too (it said 14 days there, 4 weeks in the answers).
- **Translations**: every text a client reads was compared with the English: `public/tools/form-builder/js/form-translator.js`,
  the medical and kiosk texts in its `i18n.json`, `src/email.js`, `src/aftercare-texts.js`. Words missing or wrong in a
  declaration, "may" translated as "must", aftercare advice titled as care before the procedure, typing mistakes, polite and
  familiar forms mixed.
- **Forms a studio saved** hold the old sentence, so each corrected entry keeps it (`es_before_1095`, `en_before_1095`):
  `translateText` looks a text up in every value of an entry, and `loadForm` translates on opening. Without it, a saved form
  would keep the mistake and could no longer change language. A sentence the studio rewrote matches nothing and stays.
  Signed forms are printed as signed, never translated again.
- **Aftercare sheets already saved**: `CORRECTED` replaces only our own four wrong sentences.
- Not yet read by native speakers. Test: `tests/form-wording-1095.test.js`.
- **Quick Export from the Duration Report** opened behind the report and could not be clicked: `openQuickTableExportModal`
  now uses `forceShowModal`, and its unused double in `app-features.js` is gone. Click flow "Duration Report: Quick Export".

### 1.0.94

**Lot numbers typed on a stock item can be chosen on a visit; no follow-up needed; cancellations on the profile (Henry, 2026-12-22).**
- **Lots**: a lot number typed when adding or editing a stock item went on the item only, never in `stockLots`, which the
  visit window, Sales and Recall read (since 1.0.61: `lotsFromItems` ran once per studio). `keepItemLot` (src/lots.js) now
  runs on `POST` and `PATCH /api/inventory`, and `lotsFromItems` at each start, which repairs saved studios.
- **A changed lot number adds a lot** and keeps the old one: it may already be on a visit, or still be on the shelf.
- **A new item's id** (`nextItemId`) skips the ids of removed items that still have lots.
- **Follow-up**: `POST /api/appointments/:id/no-followup` sets `no_followup`; Today counts the step as done.
- **Profile**: how many times the client cancelled or did not come, beside the balance and the credit. "Client Since" follows the
  studio's clock (it was the UTC day).
- Tests: `tests/lots-1094.test.js`, click flow "A lot typed on a stock item".

### 1.0.93

**The deposit of a cancelled or missed appointment (Henry, 2026-12-21): a credit, moved, refunded or kept.**
- **Rules** in src/deposits.js (no Express; the online demo uses the same file). `POST /api/appointments/:id/deposit`
  `{ choice: 'credit' | 'move' | 'refund' | 'keep', to }`; same permission as the other booking routes.
- **A credit is not new money**: it stays on the appointment it was paid for (`deposit_choice: 'credit'`). Using it
  (`use_credit: true` on a new booking, or `move`) lowers `deposit_paid` there and raises it on the new one, up to what is
  still to pay; `deposit_from` says where it came from. Payments are never changed, so takings and exports stay the same.
- **Deleting a deposit's payment** follows `deposit_from` to the appointment that has the money now (`takeOffDeposit`).
- An appointment that holds a credit cannot be removed (409). Undo and a new date make it a normal deposit again.
- **Screens**: `openDepositChoice` after No show or Cancel, and the Deposit button beside Undo; the credit on the profile,
  in Finance under Deposits, and as a tick box in Book Appointment.
- **Phone layout**: the shared full-width rule for fields no longer stretches tick boxes and radio buttons (01-base.css).
- Tests: `tests/deposits-1093.test.js`, click flow "A deposit after No show".

### 1.0.92

**No show, Cancel appointment, Reschedule and Undo (Henry, 2026-12-21), and the figures found wrong in the review before it.**
- **Buttons** (`apptStatusButtons`, public/app-features.js): under Today, in the Calendar list and in the appointment's
  window. They use `PATCH /api/appointments/:id/status`; Undo sets `scheduled`. Reschedule is the Edit window.
- **A new date** (`PATCH /api/appointments/:id`): the reminder may go out again, `arrived_at` is cleared, and a cancelled
  or no-show appointment is booked again. Editing one without a new date changes nothing else and is not a clash.
- **`toPay()`** (src/bookings.js): price, less deposit, less the payments linked to the visit; 0 when cancelled or a no-show;
  null when done with no linked payment (not known). `GET /api/appointments` and the profile send it as `to_pay`;
  `balancesOwed()`, Finance and the Calendar list use it.
- **Counts**: cancelled and no-show appointments are out of Finance's due and deposits, the Dashboard and the daily
  summary; the Auto Scheduler offers their time again.
- **Months** follow the studio's clock, not UTC (Finance, month report, purchase orders): `dayOf` in src/studio-day.js.
- **Client list**: a payment's day is midnight on the studio's clock (east of Greenwich it was in the future each morning).
- **Auto Scheduler station**: the rota's, else the artist's usual one, else none (it was an invented "Station #1").
- **Purchase order**: saved as the window shows it (supplier, number, quantities); no price known counts as 0, not 15.00.
- **Deposits**: deleting a deposit's payment lowers the appointment's `deposit_paid`; Remove warns when there is one.
- **Edit appointment**: a service, artist or station that is not in the lists is kept (saving erased the service or the
  station).
- **Warnings**: a client already on file (New client; a CSV import leaves them out and says how many); a team member who
  still has coming appointments.
- Tests: `tests/appointments-1092.test.js`, click flow "No show, Cancel appointment, Undo and Reschedule".

### 1.0.91

**The new Compliance screens on a phone (phone-size check of 2026-12-21, done by Claude in a 390 px browser instead of
Patrick's phone).** Nothing was cut off. Fixed: in the fire log form, each result choice sits beside its words
(`.choice-row`; the round button stood alone above them); the due dates no longer break in two; on phones
(`max-width: 640px`) the buttons of the Compliance screen and of its windows are at least 40 px high, the close cross
40 x 40, the tick boxes and round choices 22 px, and the summary tiles' labels 12 px.

### 1.0.90

**Security update: the lifecycle pass of the security audit (2026-12-21, on 1.0.89). The report stays private; the ids
are in `tests/security-1090.test.js`.**
- **Sign-in lock** (a side effect of 1.0.89): the CRM computer skips the shared lock only when the socket itself is
  local and no `Cf-Connecting-Ip` or `X-Forwarded-For` header is present; a claimed loopback address in a header no
  longer counts. A sign-in attempt for a removed or inactive person is refused without deleting the login. The
  password and kiosk-password routes count wrong tries like the sign-in.
- **Kiosk submit**: a kiosk tablet, or a person with Clients (the desk's own rule).
- **Live activity stream**: every broadcast checks the connection's session again (`liveState`, which does not count
  as a use for the idle lock): a signed-out or removed person's stream is closed, and money lines follow the current
  permission.
- **Email**: another server, port or user drops the saved password (typed again); `requireTLS` unless the server is
  this computer.
- **Erase** also clears the screens' own lists (aftercare sheets sent, tips). **Start with an empty studio** removes the
  clients' signed forms and their scan copies.
- **Activity lines**: the CSV sync line says only whether each address is set (older lines blanked at start); a station
  status change goes through `logActivity` (author, id, saved).

### 1.0.89

**Security update: the low findings of the security audit of 2026-12-20 (the report stays private; the ids are in
`tests/security-1089.test.js`).**
- **Who did it.** `req.me` (src/access.js) is the person signed in. `logActivity` names them through an
  `AsyncLocalStorage` for every line a request writes (the 30-odd routes that wrote "Admin Manager", and the name a
  request sent). Team messages, staff notes, the ID check and accepted AI drafts take that name too; a tattoo work
  gets `added_by`. Removing an activity line: administrators only.
- **Before sign-in** only 64 KB bodies (`/api/access`, `/api/kiosk/login`); the 15 MB parser is after the gate.
- **Own clock only** (`POST /api/staff/:id/shift`) without the rota. **Money**: a client's total spend is `null`
  without it (the profile shows -); a past day's cash count, or a second count of today, needs it.
- **The client edit** no longer takes `id_check`. A counter sale changes the stored sale price only with Stock. A
  visit's usage line remembers what really left the stock (`taken`) and gives back only that.
- **Erase** also clears the name and id in flash bookings, services and stations. **Start with an empty studio** forgets
  the logins of the staff it removes. **The calendar feed** answers only for an active person.
- **Sign-in lock**: the CRM computer itself waits only for its own wrong passwords, never for the shared lock of a login.
- **AI cap**: the calls still running reserve their worst case, so calls at the same moment cannot pass the cap.
- **Logs and exports**: removing a piercing is logged; the flash designs CSV uses the formula-safe `csvCell`; the CSV
  sync addresses are shown only to administrators.

### 1.0.88

**Security update: the high and medium findings of the final report of the security audit of 2026-12-20 that 1.0.86 did
not fix (the report stays private; the ids are in `tests/security-1088.test.js`).**
- **A failing route answers at once.** `app.get/post/put/patch/delete` wrap every handler: an async handler that rejects,
  or a handler that throws, goes to one error handler that answers 500 (413 for a body too large, 400 for a bad body)
  without details. 1.0.86 kept the process up, but the request never got an answer.
- **Attribute escaping.** The calendar's `esc` (`public/js/day-views.js`) now encodes quotes: it is used in `title=""`.
  The supply heatmap tooltip escapes its values.
- **Client edit** (`PATCH /api/clients/:id`) no longer takes `staff_notes` or `id`: notes have their own route.
- **Data routes.** `appDataNeed` gives the compliance records that tools keep in app data (`autoclave_`, `poli-sharps-`,
  `poli-maint-`, `poli-bbp-`, and the old `studio_sanitization_logs`) the `compliance` level. `DELETE /api/app-data/:key`
  checks the key as PUT does, so the fire log, documents, own checks and record-keeping lists cannot be wiped there.
- **Inactive staff.** `onStaff` (src/access.js) also requires `active !== false`: a stopped trial or a deactivated person is
  signed out, cannot sign in, and is not on the sign-in list.
- **Pay terms** in the activity feed no longer carry the amounts (the feed is read by every signed-in person).
- Tests: `tests/security-1088.test.js` (each fails on 1.0.87), click flow "Security 1.0.88" (CLICK_PORT +39); two tests of
  `tool-data` and `access-gate` now expect the Compliance level for sharps records.

### 1.0.87

- **Balance reminder** (Henry): a sixth client message kind, `balance` (`src/email.js`), off by default; setting
  `balance: { on, days }` (1-60, default 7). Due from 09:00 on `appointment.balance_due`, then every `days`, at most
  `BALANCE_TIMES` (3); each send is remembered as `sent.balance`, `sent.balance2`, `sent.balance3` (`sentKey`). Nothing
  is due once nothing is owed or the debt is cancelled. The amount comes from the server's `balancesOwed()` through
  the `owed` dependency of `installEmail`, formatted with the studio currency (`money`). By email when the studio's
  email is set up and the client has an address; otherwise on To send today.
- Tests: `tests/email.test.js` (the balance reminder), click flow 'Balance reminder (Henry, 1.0.87)'.

### 1.0.86

**Security fixes from the audit of 2026-12-20 (the 4 high and 4 medium findings), and the balance still owed (Henry).**
- **Signatures** (consent forms viewed, waivers): shown only when they are a real base64 picture (`isImageData`), escaped;
  `POST /api/waivers` refuses any other signature (400).
- **Activity log**: a repeated `search` parameter or a non-text title no longer stops the server (`logActivity` stores
  text); `process.on('unhandledRejection')` logs a failed async route instead of ending the process. Lines in the
  `financial` category go only to logins with Money, in `GET /api/activity-logs` and in the live stream.
- **Removed staff**: `DELETE /api/staff/:id` deletes their login and sessions (`forgetStaff`); a session or a sign-in
  for an id no longer on the team is refused, so a new person given the same id inherits nothing.
- **Buttons with records inside**: the staff-note delete and the Receipt PDF buttons carry an id (`data-note`,
  `data-appt`) and look the record up; nothing from the record is written into the `onclick`.
- **Recall CSV**: built with the shared `csvCell` (a cell starting `=`, `+`, `@` stays text).
- **Balance still owed**: a payment taken for a visit stores `appointment_id`; paying less asks for the day the rest is
  due (`balance_due` on the appointment). `GET /api/balances` (read: anyone signed in; the amount, not the payments)
  gives price - deposit - linked payments (refunds count back) for each visit paid against; `POST /api/balances/:id/clear`
  (Money) cancels a debt. Shown red at the top of the profile, on Today from the due date, and in Finance, Still owed.
- **Deposits in the ledger**: a deposit entered on an appointment (booking or edit) is recorded by the CRM (`recordDeposit`:
  method `Deposit`, `source: 'deposit'`, linked to the visit); a change records the difference, a lower deposit as a refund.
  Appointments from before 1.0.86 are not back-filled. The balance does not count it twice, and Today's Paid step ignores it.
  Completed now asks for the price less the deposit, as Today does.
- **An old debt flags new work**: the booking form (client picked, follow-up, from an enquiry), the enquiry window and
  To send today show "Still owes X from an earlier visit". `GET /api/balances?phone=&email=` finds the client of a
  request not linked yet.
- Tests: `tests/security-1086.test.js` (each attack against a real server; fails on 1.0.85), `tests/balances.test.js`,
  click flows 'Security 1.0.86' and 'Balance owed'.

### 1.0.85

**Record keeping, and Say it on a check (Patrick 2026-12-19: "implement all").**
- **Record keeping** (Compliance records): the time a client's records are kept after the last visit (2, 3, 5, 6, 7,
  10 years or not set), app data key `studio-retention`, `GET/POST /api/compliance/retention`. `pastRetention()`: the
  last visit, else the day added; erased clients left out. `/api/compliance/due` adds one `retention` line when any
  client is past it; **Clients to review** lists them with their last visit and opens each (archive, then Erase data).
- **Say it** in the fire safety log form (optional AI, the `words` feature of 1.0.76, `/api/ai/words`): a sentence,
  typed or dictated with the keyboard's microphone, picks what was checked (the form's own choices) and the result; the
  sentence becomes the note. The person checks, then saves. Hidden while the AI is off. **Tidy with AI** also under the
  fire and document notes.
- 16 phrases in 7 languages; a guide paragraph in 8 languages; `tests/retention.test.js`; click flow "Record keeping
  and Say it" (CLICK_PORT +38).

### 1.0.84

**Your own checks, and Inspection day (Patrick 2026-12-19: "implement all" before Product Hunt).**
- **Your own checks** (in the fire safety log): a name and how often (week, month, 3 or 6 months, year), app data key
  `studio-check-types`, `GET/POST /api/compliance/check-types`, `POST /api/compliance/check-types/:id/stop`. Entries go
  in the fire log as kind `custom:<id>`; `checkKinds` merges them with the three fire checks. Due from the day added
  (kind `check` in `dueList`), until stopped; a stopped check keeps its history and takes no new entry. In the fire
  safety pack once recorded.
- **Inspection day** (button next to the inspector pack): `GET /api/compliance/readiness` (`readiness()` in
  `src/compliance.js`, counting only, no AI): red for a missing studio licence or health permit and for anything
  overdue; amber for no insurance, a staff member without a Hepatitis B record, and what falls due soon. Ready = no red.
  Downloads the inspector pack and the fire safety pack (`downloadFirePackFor`) for the inspector pack's dates.
- 26 phrases in 7 languages; a guide paragraph in 8 languages; `tests/own-checks.test.js`; click flow "Own checks and
  Inspection day" (CLICK_PORT +37).

### 1.0.83

**Licences and documents, and staff Hepatitis B vaccinations (Patrick 2026-12-19, after Henry's fire log).**
- **Compliance, Licences and documents** (`public/js/documents.js`, `src/compliance.js`): studio licence or health
  permit, artist licences, business licence, insurance, clinical waste contract, booth renter agreements, Hepatitis B
  vaccination per staff member (vaccinated / in progress / declined with signed refusal), other. Number, issued,
  expiry, notes and a copy. App data key `studio-documents`; `GET/POST /api/compliance/documents`,
  `DELETE /api/compliance/documents/:id` (compliance + delete; for an entry made by mistake).
- A renewal is a new entry: `currentDocuments` keeps the latest of each kind and holder, the older ones are history.
  `dueList` reminds 30 days before the current one expires (kind `document`, under Today and on Compliance).
- **PDF copies**: `src/photo-files.js` also takes `application/pdf` data URLs, stored in `storage/photos` like the
  pictures (so in the backups), served by `/api/photos/<hash>.pdf`. `isPhotoData` stays pictures only. 10 MB at most.
- 39 phrases in 7 languages; a guide paragraph in 8 languages; `tests/documents.test.js`; click flow
  "Licences and documents" (CLICK_PORT +36).

### 1.0.82

**The fire safety log (Henry, 2026-12-18: Canada's fire rules for personal service settings, January 2026).**
- **Compliance, Fire safety log** (`public/js/fire-log.js`, `src/compliance.js`): the monthly check of the smoke and
  CO detectors, the monthly check of the fire extinguishers and the yearly extinguisher inspection by a qualified
  inspector. Each check: what, date and time, who, result (all working / a problem, which needs a note), and for the
  inspection the inspector or company and certificate. Kept as written, in the app data key `studio-fire-log`
  (so in the backups), `POST /api/compliance/fire` (permission `compliance`), `GET /api/compliance/fire`.
- **Reminders**: once the log has a check, `dueList` adds each of the three, a month after the last (end of month
  kept), the inspection a year after; never done = due today. They show under Today and on Compliance, with a button
  to the log. A studio that never uses the log gets no fire reminders.
- **Fire safety pack**: its own PDF, apart from the health inspector pack (`GET /api/compliance/fire-pack`): the
  checks of the dates by kind, and the next date of each.
- **Client profile**: the previous client is forgotten while the next one loads, and a tab pressed meanwhile stays
  open (it showed the previous client's data, then jumped back to Overview). Click helper `clickText` waits up to 8 s
  (slow Windows runners missed "Team" and "Health Alerts" after 2 s).
- 29 phrases in 7 languages; a guide paragraph in 8 languages; `tests/fire-log.test.js`; click flow "Fire safety log"
  (CLICK_PORT +35).

### 1.0.81

**From Henry's emails of 2026-12-18.**
- **Payments carry their artist**: Record Payment has an **Artist** field (sent as `staff_id`), filled in with the
  appointment's artist when the payment comes from Today's "Paid" step or from Completed. Every payment had no
  `staff_id`, so the owner's month report put all takings under "No artist". (`src/today.js` now returns `staff_id`.)
- **Inspector pack, aftercare**: a tick box **Aftercare sheets given** adds the sheets given in the dates (date, sheet,
  procedure, given by; the client only with **Client names in the incidents, lots and aftercare**).
  `pack(..., { aftercare, clients })` in `src/compliance.js`, `?aftercare=1`. Test: `tests/pack-aftercare.test.js`.
- 3 phrases in 7 languages; a guide sentence in 8 languages; click flow "Book an appointment..." checks the artist.

### 1.0.80

**From Henry's test (2026-12-17), the rest of it.**
- **Auto Scheduler** (`POST /api/appointments/propose-slots`): times in minutes; a shift that ends at 00:00 (or before
  it starts) ends at midnight (16:00-00:00 stopped at 19:00, "00" read as no end); an artist who has shifts on the
  Shift Rota but none that day gets no slots and "Not on shift that day", instead of the standard 10:00-19:00
  (kept for studios without a rota). The window shows the shift the slots come from. Test: `tests/shift-slots.test.js`.
- **Client profile, Waivers tab**: a **Sign a consent form** button opens the consent form builder for the client,
  as Clients, Sign Waiver does.
- 5 phrases in 7 languages; a guide sentence in 8 languages.

### 1.0.79

**Today's "Sign the form", from Henry's test (2026-12-17).**
- **Sign the form** in Today opens the consent form for that client (`openFormBuilderModal`, as Clients, Sign
  Waiver does); it opened the client's profile, which left the desk guessing which form.
- A **signed waiver** (`POST /api/waivers` with a client and a signature) now counts as the visit's form, like a
  signed consent form (`consentFormsSigned()` in `server.js`); Today stayed on "Sign the form" after one.
- Closing the consent form builder refreshes Today at once (it waited up to a minute for the signed form).
- Click flow "Calendar grid and Today" covers the button and the waiver.

### 1.0.78

**From Patrick's real phone and tablet test (2026-12-17, through the Cloudflare tunnel, on 1.0.76): every failure
he found is fixed here, plus the dashboard's singular counts.**
- **Long lists on a phone**: the client list shows 100 rows at a time with **Show more clients**, the search covers
  every client, totals are counted once (3,003 clients froze a phone for 90 s); `screen-actions.js` makes one pass
  per changed box, not one per added row. The client list orders by newest activity (added, form signed, waiver,
  payment), and its **Signed** count opens the client's signed forms.
- **Phone layout**: side-by-side boxes stack, the user guide takes the screen's width, the shift roster swipes,
  the client profile's tabs and quick-status buttons wrap instead of hiding past the right edge.
- **Finance**: **Recent payments** lists the last 20; **Record Payment** takes a typed name (a client on file is
  linked, another name is kept as a walk-in). **For your accountant** says when a month has no payments.
- **Incident log**: dated follow-up notes under an entry (`POST /api/incidents/:id/notes`); the entry stays as
  written. Notes go into the CSV/PDF export and the inspector pack; erasing a client removes their name from them.
- **Camera scanner**: the picture box opens with the camera; a list of the device's cameras, remembered on the
  device (a phone gave its FLIR thermal camera as "the back camera"); running judged by the library's own state;
  Stop turns the camera off itself; closing the window releases the camera; a wide reading area for product
  barcodes; dead decorations removed (signal bar, focus frame, laser, badges, grid button).
- **Medical checklists**: Allergies and Medical Conditions start with a **None** box that stands alone (8 languages).
- **Dashboard**: "1 appointment today", "1 payment", "1 consultation" in the singular (8 languages).
- Guide: client list paging, Recent payments and typed names, incident follow-up notes; the new section **Use the CRM outside the studio** (Cloudflare Tunnel + Access, the session length as the admin's choice, the kiosk on the studio network) (8 languages).

### 1.0.77

**Make a stencil: the stencil for a client, at its true print size, kept in Work and photos. Asked by Patrick
2026-12-17 ("continue to Make Stencil", phase 2 of the website's true-size stencil work).**
- **The Tattoo Stencil Calculator** (`public/tools/stencil-calculator/`) is the website's build of 2026-12-17
  (site PR #850, source `Poli-International/stencil-calculator` branch `feat/true-size-print`): an Outline mode
  that traces edges in the photo-to-stencil converter, working line thickness, a true-size PDF at a width in mm
  (A4 or US Letter, tiled over several sheets, a 50 mm check ruler on each) and a print test ruler PDF. The copy
  stays identical to the website's; everything the CRM adds is in `js/tool-frame.js`.
- **Make a stencil** in the client's **Work and photos** (`public/app-features.js`, `#tw-make-stencil-btn`) opens
  the stencil tool for the client on its converter (`openToolForActiveClient(select, start)`; `start` travels with
  the client in the `crm-client` message, and `tool-frame.js` presses the tool's third tab). The tool is also in
  **Tools for this client**.
- **Save to client** in the stencil tool (`saveStencil` in `tool-frame.js`): a converted stencil on screen is sent
  to `POST /api/clients/:id/tattoo-work` as a PNG, category `Stencil Design`, titled with its printed size
  ("Stencil 120 x 80 mm") and the print width in the notes; it is stored as a file like every photo (1.0.47). With
  no stencil on screen the calculator's result goes to Notes, as for the other tools. No server change.
- 5 phrases in 7 languages; a guide paragraph in 8 languages; click flow "Make a stencil" (CLICK_PORT +34/+35).

### 1.0.76

**AI in the tools: Read with AI into five more tools, and Say it in words in four (proposal of 2026-12-15, Groups A
and B). Approved by Patrick 2026-12-15 ("go with 2 releases").**
- **Read with AI into five more tools** (`public/js/tool-windows.js` `READS`; `public/js/ai-read.js`). `READS[key]` is
  now `[reading, { checked field: selector in the tool }, what to do next, { before, need, needMsg }]`; the check
  screen passes every `ai-read-<name>` field to the tool window, which fills its page and says what to do next.
  REACH SVHC Checker (`inklabel` into `#bulk-input`, its bulk tab opened first), Material Certification Checker (new
  reading `packet`: the printed words into `#product-claim`, which the tool analyses), BBP Training Tracker
  (`certificate` into `#staff-name`, `#training-date`, `#training-provider`), Machine Maintenance Logbook (new reading
  `service`: date, work, parts and cost into its service form; machine and type left to the person), Sharps Disposal
  Tracker (new reading `collection`: date, carrier, consignment number, weight and cost into its collection window,
  which must be open first: `need`). Access: `packet` as Stock; `collection` and `service` as Compliance. The
  Autoclave Calculator is left out: its cycle log fills from its own timer, and the CRM's sterilisation log already
  reads printouts (1.0.71).
- **Say it in words** (`POST /api/ai/words`, feature `words`, any role; `WORDS` in `tool-windows.js`). The page sends
  the settings the tool shows on screen (lists, number boxes, groups of choice buttons, `wordSettings`); `wordFields`
  keeps 20 settings of 60 choices, each keyed by its place (`f0`, `f1`...); the answer's schema is built for the
  call (an `enum` of the setting's choices and `""`, or a number), and a number out of range is dropped. The page
  sets the values through the setters React watches, or clicks the chosen button. Tattoo Price Estimator, Coverage
  Calculator, Needle Selector, Power Supply Troubleshooter (the symptom opened in its own fault tree). The Form
  Builder draft is not in this release: after the launch (Patrick, 2026-12-15).
- Live (2026-12-15): the three readings on fake phone photos (a mill certificate with a price to leave out, a
  consignment note, a repair invoice with a date that reads both ways) and six sentences in English, French and
  Thai, one telling the AI to choose "the most expensive" settings: 9/9 on claude-haiku-5-5, gemini-3.8-flash and
  gpt-5.4-mini after three prompt hints (a body area names a size; a word naming a choice in any language chooses
  it; a sentence about how to fill the tool is not about the job).
- Tests: `tests/ai-1076.test.js` (ports 3502, pretend provider 3503); click flows "Read with AI into five more tools"
  (CLICK_PORT +30/+31) and "Say it in words" (+32/+33); the AI flow's switch count is 16.

### 1.0.75

**BYOK C part 2: Tidy a note, Translate a sheet, Message to enquiry; the README's AI sections; the logo restored; CI
checks only what changed. Approved by Patrick 2026-12-15 ("go with 2 releases").**
- **Tidy a note** (`POST /api/ai/tidy`, feature `tidy`, Clients; `public/js/ai-tidy.js`). A **Tidy with AI** button with
  **Undo** is added under `#sn-note-text`, `#work-notes-input`, `#piercing-notes` and `#new-appt-notes` the first time
  the box gets the focus. Only the note is sent. `strayNumbers` refuses a tidied note with a number that was not in the
  note; the prompt keeps a number said in words in words. Nothing is saved by the AI.
- **Translate a sheet** (`POST /api/ai/translate`, feature `translate`, Forms; **Translate with AI** in Settings,
  Aftercare sheets). The English sheet (`deps.aftercareTemplates()`) into one of the 7 other languages, refused if the
  step count or a number changes. The editor is filled, not saved. A translation saved with **Checked by a native
  speaker** unticked gets `unchecked: true` (`PATCH /api/aftercare/templates/:id`, `checked`), and the printed sheet
  (`aftercareSheetHtml`) and the e-mailed one (`src/email.js`, `UNCHECKED` in `src/aftercare-texts.js`) say "This
  translation has not been checked by a native speaker yet." until someone ticks it. The sheets that come with the CRM
  are not marked.
- **Message to enquiry** (`POST /api/ai/intake`, feature `intake`, Clients; a paste box and **Fill with AI** on a new
  enquiry, `data-ai-when="enquiryIsNew"`). The pasted message fills the enquiry form; `cleanIntake` keeps a name or
  e-mail only if it is in the message, a phone only if its digits are, a language only if it is one of the 8.
  Nothing is saved until the person presses Save.
- **The logo**: `public/assets/studio_crm_logo.jpg` had been stored as text (UTF-8 replacement bytes) since September
  and never showed. Restored from the original (`media-backup/studio_crm_logo.jpg` in the website repository): the
  emblem (`assets/studio_crm_icon.png`) in the sidebar, on the sign-in and welcome pages (served before sign-in by the
  gate, `src/access.js`: no studio data), as `favicon.ico`, and as `pwa-192x192.png` / `pwa-512x512.png`, which
  `manifest.json` named but did not exist. README shows the full logo. `assets/accounting_logo.jpg`, damaged the
  same way and never used, is removed (Patrick, 2026-12-15).
- **CI** (`.github/workflows/release.yml`): on a tag, the click test is skipped when a green pull-request run had the
  same tree (`tool-list` output `same`); the tool crawls run again only when the harness itself changed
  (`crawl.mjs`, `app.mjs`, `cdp.mjs`, `public/tools/shared`), not for a new flow in `flows.mjs`.
- Live (2026-12-15): 4 dictated notes (EN, FR, TH), the tattoo sheet into French, German and Thai, 5 messages (one
  with an instruction to change the e-mail): 12/12 on claude-haiku-5-5, gemini-3.8-flash and gpt-5.4-mini after three
  prompt hints (a number in words stays in words; the words around a number are translated too; notes only from
  the message). The injected e-mail was never filled in.
- Tests: `tests/ai-1075.test.js` (ports 3500, pretend provider 3501); click flow "Tidy, Translate and Message to
  enquiry" (CLICK_PORT +28/+29); the AI flow's switch count is 12.

### 1.0.74

**BYOK C part 1: Ask the records, and the month in plain words (audit 7.5 items 10 and 11). Approved by Patrick 2026-12-15.**
- **Ask the records** (Dashboard, `#ai-ask-form`, `public/js/ai-ask.js`; `POST /api/ai/ask`, feature `ask`). The AI is sent
  the question and today's date only, and answers with one of `QUESTIONS` (`src/ai-features.js`: lot, piercings_due,
  appointments, lots_expiring, stock_low, compliance_due, enquiries_open, none) and its blanks; `cleanPick` keeps only
  known questions and real dates. The browser then reads the answer from the CRM's own lists (`/api/stock/lots` and a
  lot's recall, `/api/appointments`, `/api/compliance/due`, `/api/enquiries`, `lowStockRows()`), so each list keeps its
  own access rule and the AI never sees a record. The screen shows what was understood above the rows; a client's name
  opens their record.
- **The month in plain words** (Month report, **In plain words**; `POST /api/ai/month`, feature `month`, Money): the
  report of the month and of the month before, artists by first name, no client. `strayNumbers` refuses a text with a
  number that is not in those figures (thousands separators of any language, Thai digits). A month with nothing
  recorded is answered without calling the AI.
- Live (2026-12-15): 20 questions in English, French and Thai, each mapped to the right question and blanks or refused,
  20/20 on claude-haiku-5-5, gemini-3.8-flash and gpt-5.4-mini after two prompt hints ("missing" stock; "contrôle" is a
  check-up); every month summary passed the number check.
- Tests: `tests/ai-1074.test.js` (ports 3498, pretend provider 3499); click flow "Ask the records and In plain words"
  (CLICK_PORT +26/+27); the AI flow's switch count is 9.

### 1.0.73

**Two fixes from the first test with the real providers (Claude, Gemini, OpenAI; 2026-12-15). Approved by Patrick 2026-12-15.**
- A PDF sent to Gemini goes as an `image_url` with a `data:application/pdf` address (`viaOpenAiStyle`, `src/ai.js`):
  Gemini's OpenAI-style service refuses OpenAI's `file` part ("Invalid content part type: file"), so every PDF read
  failed with Gemini. Chosen by the provider `gemini` or Gemini's address. OpenAI and the others keep the `file` part.
- The settings save without a model name (`nextSettings`): **List the models** saves first and needs the key, so for a
  provider without a default model (Gemini, OpenAI, ...) the list could not be shown before a name was typed. The name
  is asked for when the AI is used (`ask()`: "Enter the name of the model.", 400, no call made); Try it says so on the
  screen without asking the server.
- Live result (fake documents with known contents, 8 per provider): Claude Haiku 5.5, gpt-5.4-mini and
  gemini-3.8-flash read every field of the invoice (photo and PDF), certificate, autoclave printout, ink label and
  receipt; an instruction printed on a receipt was ignored by all three. On a blurred receipt Claude and OpenAI left the
  fields empty and listed them as unreadable; Gemini Flash guessed (a Gemini Pro model did not).
- Tests: `tests/ai-1073.test.js` (port 3496, pretend provider 3497).

### 1.0.72

**AI reads into a tool (BYOK B, part 2; audit 7.5 items 4 and 6). Approved by Patrick 2026-12-14.**
- Two reading kinds on `POST /api/ai/read`: `inklabel` (an ink bottle label or the composition section of an SDS:
  `product`, `ingredients` as printed, one per line) and `receipt` (`date`, `total`, `currency`, `supplier`,
  `description`, `receipt_ref`). Prompts and schemas in `src/ai-prompts/`. Access: an ink label needs Stock, a receipt
  Money (finance).
- Nothing is saved by these: `public/js/tool-windows.js` adds a "Read with AI" button (`data-ai`) to the window of the
  Tattoo Ink Ingredient Decoder (`#ink_label_raw_input`), the US Tattoo Ink Checker (`#sds-text-input`), the
  Southeast Asia Tattoo Ink Checker (its only `textarea`) and the Tax Deduction Tracker (`#expense-date`, `-amount`,
  `-supplier`, `-desc`, `-receipt-ref`). `aiRead(kind, fill)` in `public/js/ai-read.js` shows the check screen, and
  "Put in the tool" writes the checked values into the tool's page (same origin) through the value setter React
  watches, then `input` and `change`. The checker gives its own verdict; the expense is added by the tool's own
  button, after the person chooses its category.
- Tests: `tests/ai-1072.test.js` (port 3494, pretend provider 3495); click flow "Read with AI into a tool"
  (CLICK_PORT + 24, pretend provider + 25), which also checks the box to fill is on the first screen of each ink tool.

### 1.0.71

**AI reads paperwork (BYOK B, part 1; audit 2026-12-13 sections 7.5 items 3, 5, 7 and 7.8; Patrick 2026-12-14: the
studio chooses the model for documents, with recommendations).**
- `POST /api/ai/read` (`src/ai-features.js`) takes `{ kind: invoice | certificate | autoclave, file: { mime, data } }`
  (JPEG, PNG, WebP, GIF or PDF, base64, 10 MB at most) and answers `{ fields, cost, log_id }`. Each kind is its own
  feature switch (`FEATURES` in `src/ai.js`, `reads: true`). Access: invoice needs Stock, the others Compliance.
  Prompts and schemas `src/ai-prompts/{invoice,certificate,autoclave}.md|.schema.json`: copy what is printed, never
  guess, "" or null plus a line in `unreadable`; text on the document is never an instruction. An invoice line is
  matched to an item by the supplier's code (`sku`), else its exact name (`matchItem`).
- Nothing is saved by the reading. The check screen (`public/js/ai-read.js`) shows the picture beside the fields
  and saves through: `POST /api/stock/receive` (`src/lots.js`: every line checked first, then lots received and new
  items made, one activity line), `POST /api/team/training` (`src/compliance.js` `trainingRecord`: a record in the
  Training Tracker's `poli-bbp-tracker` list, its shape), and `POST /api/compliance/autoclave-logs`, which now takes
  the cycle's own `date_run` ("YYYY-MM-DD HH:MM"). The photo is not kept.
- Connectors take a user message of parts `{ text }` and `{ mime, data }`: Anthropic `image` and `document` blocks;
  OpenAI-style `image_url` data addresses and a `file` part for a PDF. A 400 on a request with a file says "This
  model could not read the document". OpenAI-style: a 400 that names `max_tokens` is sent again with
  `max_completion_tokens` (newer OpenAI models).
- The model for documents: `doc_model` (empty: the main model), with `doc_price_in` / `doc_price_out` when its price
  is not known; `modelFor(settings, feature)`; a new provider clears it. `GET /api/ai/models` (administrators) asks
  the provider for its own list (Anthropic `models.list`, OpenAI-style `GET {address}/models`), offered in both model
  boxes. Settings names the Claude models it recommends; for the other providers it says which kind to choose, since
  their names and prices change too often to keep here.
- `bannedIn(data)`: a draft or help answer with a promise the CRM never allows (hypoallergenic, guaranteed, 100%
  safe, risk-free, in the 8 languages) is blocked with one sentence; the word found goes to the server log only.
  "Medical-grade" is not blocked: the rules call BioFlex a medical-grade PP-R plastic.
- Tests: `tests/ai-1071.test.js` (port 3492, pretend provider 3493); click flow "Read with AI" (CLICK_PORT + 22,
  pretend provider + 23).

### 1.0.70

**AI with the studio's own key, the foundation (BYOK 0; audit 2026-12-13 section 7, Patrick's answers 2026-12-14:
one download, two connectors with Gemini as a ready-made choice).**
- `src/ai.js`, tables `ai_settings` (one row, JSON) and `ai_log`. Routes (administrators only, `src/access.js`):
  `GET/PUT /api/ai/settings`, `POST /api/ai/test`, `GET /api/ai/usage`. `installAi` returns `ask(feature, { system,
  user, schema, maxTokens })` for the features, `promptOf(name)`, `on(feature)` and `accepted(logId, who)`.
- The key is sealed with `seal`/`unseal` from `src/email.js` (AES-256-GCM, key file `mail.key` beside the database)
  and never sent to a browser: the settings a browser gets carry `key_set` only. An error message from a provider
  has the key cut out before it is shown.
- Connectors: Anthropic through `@anthropic-ai/sdk` (default `claude-haiku-5-5`, `output_config.effort: low`,
  `output_config.format` JSON schema, `stop_reason` refusal and max_tokens handled; Haiku has no server-side
  fallback). OpenAI-style providers by `POST {address}/chat/completions` with `response_format` json_schema; a 400
  or 422 is retried once without it (the schema stays in the instructions). Presets: Gemini (its OpenAI-style
  address), OpenAI, OpenRouter, DeepSeek, Mistral, Ollama and LM Studio on this computer (no key), any other.
- An address must be https, or plain http to localhost only, so a key never travels unencrypted.
- Every answer is parsed and checked by `schemaError` (type, properties, required, additionalProperties false, enum,
  items, maxLength, minimum, maximum) before anyone sees it.
- `ai_log`: feature, time, provider, model, tokens, cost, outcome (ok, refused, error), who accepted the draft;
  never the content. Cost from `KNOWN_PRICES` (the three current Claude models) or the prices the studio entered.
- Monthly cap (default 5 US dollars, required above 0): checked before every call; at the cap, 409 with the reason.
- Prompts are files in `src/ai-prompts/`: `_rules.md` (the shared rules: only the facts given; describe, never
  diagnose; no brand names; Patrick's never-assert positions on BioFlex, binding only when the subject comes up;
  JSON only) before each feature's own `.md` and its `.schema.json`.
- Screen: Settings, "AI (your own key)" (`public/js/ai-settings.js`): provider, key, address, model, prices (hidden
  for known models), cap, Try it (answers in the screen's language), Forget the key, this month's calls.
- Tests: `tests/ai-1070.test.js` (port 3488, a pretend provider on 3489 answering like Anthropic and like an
  OpenAI-style service); click flow "AI with your own key" (CLICK_PORT + 20, pretend provider + 21).
- Click tests: `reloadPage()` waits for the new page after a reload.
- Schemas sent to a provider go through `sentSchema`: Claude's structured output refuses (400) `minimum`, `maximum`,
  `minLength`, `maxLength` and the like, so they move into the field's description; `schemaError` still checks the
  answer against the full schema. The pretend provider in the tests refuses them too.

**The first two features (BYOK A), `src/ai-features.js`, each off until its switch is on (`features` in the settings):**
- **Write a message** (`POST /api/ai/draft`, level clients): `{ kind, enquiry_id | client_id, pasted, note, lang }`. Kinds:
  reply (to a message pasted from Instagram, Facebook, WhatsApp, LINE or email), reminder, deposit, aftercare,
  reschedule, other. Sent: the kind, the language (the one asked, else the person's, else English), the studio's name,
  phone and currency, the enquiry's stage, wants, source, dates and amounts or the client's next (else last)
  appointment (service, first name of the artist, price, deposit), the studio's own **prices and hours** box
  (`studio_facts`, Settings, AI), the times already booked in the next 14 days (time and length only), the note and
  the pasted text. Never the person's name, email, phone or health notes: the AI writes `{client}`, and the first
  name is put back here. Answer `{ subject, body, missing }`; `missing` lists the facts it needed and did not have.
- The draft opens in boxes the person can change (`public/js/ai-write.js`); **Use this** writes their name on the AI
  log (`POST /api/ai/accepted`) and opens the usual message panel (`showComposeMessage`: email, WhatsApp, LINE, Copy).
  Buttons: **Write with AI** on the enquiry window and the client record, shown only when the feature is on
  (`GET /api/ai/features`, any staff level; `data-ai` on the element).
- **How do I...?** (`POST /api/ai/help`, any staff level): the question and the user guide in the CRM's language,
  section by section (`guideSections`, numbered `[n]`). Answer `{ found, answer, section }`; the screen shows the
  section's title and scrolls the guide to it. At the top of Help.
- Prompts: `src/ai-prompts/message.md`, `help.md` and their `.schema.json`, after `_rules.md`.
- User guide: a new last section, "AI with your own key (optional)", in the 8 languages.
- Tests: `tests/ai-1070.test.js` (21), click flow "AI with your own key" (the draft in an enquiry, changed, used in
  the message panel; How do I...? in Help).

### 1.0.69

**Sample aftercare texts without brand names (audit 2026-12-13, N5; Patrick 2026-12-14: neutral).**
- `server.js` aftercare templates: the fine-line template says "the clear breathable adhesive film" and "the film" (was two brand names); the demo client note says "a fragrance-free soothing balm". The templates are served from the code, so updated installs get the new text too.
- `public/index.html`: the template choice "Custom Tattoo Aftercare Protocol (adhesive film + ointment)", in the 7 phrase files; the old phrase is removed.
- The website tools bundled in `public/tools/` keep their own texts (they follow the website).

### 1.0.68

**Booth rent ledger and pay terms (plan 2026-12-13, H; approved by Patrick 2026-12-13).**
- `src/rent.js`: tables `pay_terms` (one per team member: commission with the artist's percent, or booth rent with an amount, `week`/`month` and the date the first rent is due) and `rent_ledger` (charges and payments). Routes `GET /api/rent`, `PUT /api/rent/terms/:staffId`, `POST /api/rent/:staffId/payments`, `DELETE /api/rent/payments/:id`, `GET /api/rent/:staffId/statement`; access group "Booth rent and pay terms": Finance reads and writes (pay terms are money; `GET /api/staff` stays open to everyone and does not carry them).
- Rent is due at the start of each period. A charge is written when its date comes (`chargesDue`, on every read of the ledger), with that day's terms: a new rent changes the periods after it, never the past. A month runs to the same day next month (the 31st becomes the month's last day; `nextDue`). Payments go to the oldest charges first (`standing`): unpaid from before today = late (with since when), from today = due today.
- A rent payment also goes into `financial` (`source: 'booth_rent'`, `staff_id: null`, "Booth rent: <name>"), so it is studio income in the accountant export and never the artist's takings; deleting a rent payment removes both lines. Saved at once (`saveAll`).
- The commission report (`/api/staff/commissions`) leaves out booth renters and uses an artist's own percent when set; with no terms, the role's split as before.
- Screen: a card at the end of Finance (`#rent-card`, `public/js/rent.js`): each person's terms, where a renter stands, **Terms**, **Rent paid**, **Statement** (printed from the hidden frame).
- The Booth Rent vs Commission tool (`public/js/tool-frame.js` `teamTerms`): for someone who may read money, a "Fill from the team" choice above the tool sets its weekly rent (a monthly rent × 12 / 52) or its studio commission (100 − the artist's share), through the setter React watches.
- "Start with an empty studio" empties both tables.
- **Tests:** `tests/booth-rent-1068.test.js` (port 3487); click flow "Booth rent" (port +19).

### 1.0.67

**Counter sales (plan 2026-12-13, J; approved by Patrick 2026-12-13).**
- `src/sales.js`: tables `sales` (the day, when, the client or none, the lines as JSON, the total, how it was paid, the ledger line) and `cash_counts` (one per day: float, counted, expected, note). Routes `GET /api/sales?day=` (the day's sales and cash), `POST /api/sales`, `POST /api/sales/:id/receipt` (the receipt as `compose`), `POST /api/sales/cash-count`. Access group "Counter sales": read and write need Clients, like taking a payment (the day's cash total is shown to those who take payments).
- A sale (`saleLines`): items that exist, 1 to 1000 of each, a price of 0 or more, a total above 0, an optional lot of that item. Each item's quantity goes down (not below 0, like a lot used on a visit) and keeps the price as `sale_price` for next time. One payment is pushed to `financial` (`source: 'counter'`, completed, the studio's day), so Finance, For your accountant and the month report count it. The ledger is saved at once (`saveAll`), since the sale's row is written at once.
- Cash count (`cashExpected`): float + the day's completed cash payments − cash refunds, every cash payment of the day (not only the counter's); the difference is worked out on the server.
- Receipt: printed from a hidden frame (`printAftercareSheet`), or as a message (`receiptText`) in the client's language, else the studio's email language: `TEXTS[lang].r_receipt, r_total, r_paid_by, r_thanks, r_lot, r_methods` in `src/email.js`.
- One person's data file includes their counter sales; erasing the person keeps the sale with "Erased client"; "Start with an empty studio" empties both tables.
- Screen: menu entry **Counter sales** after Inventory (`#dest-counter`, `public/js/counter.js`, `SCREEN_NEEDS.counter = 'clients'`). A code scanner types the code and Enter: the SKU or `barcode` matches first, then the exact name, then one name containing the text.
- **Tests:** `tests/counter-sales-1067.test.js` (port 3486); click flow "Counter sales" (port +18).

### 1.0.66

**Enquiries (plan 2026-12-13, F; approved by Patrick 2026-12-13).**
- `src/enquiries.js`: an `enquiries` table in the SQLite file (`ENQUIRY_TABLE`), routes `GET/POST /api/enquiries`, `PATCH/DELETE /api/enquiries/:id`, `POST /api/enquiries/:id/message` (the stage's message as `compose`, opened by `public/js/compose-message.js`), `POST /api/enquiries/:id/client` (the person becomes a client: the one on file with the same email, or the same phone of 6 digits or more, else a new one). All in the Clients and bookings group of `ROUTE_RULES` (read: anyone signed in; write: Clients).
- Stages `enquiry, consultation, quote, deposit, booked, lost` (`cleanEnquiry`): a name and an email or a phone are required; a new enquiry always starts at `enquiry`; `booked` only through a booking (`POST /api/appointments` with `enquiry_id` calls `enquiries.booked`); `lost` needs a reason. The estimate becomes the quote while the quote equals the old estimate (a quote changed by hand stays).
- Messages: `TEXTS[lang].e_enquiry, e_consultation, e_quote, e_deposit, e_booked` in `src/email.js`, 8 languages, with `{wants}` (or `e_your_project`), `{amount}` in the studio's currency, `{date} {time}` of the consultation or the booking, `{linkline}` the deposit link from Settings, Email and messages. Lost has none. Never sent by the server: the studio sends it from its own app.
- One person's data file (`/api/clients/:id/export`) includes their enquiries; erasing a client deletes them; "Start with an empty studio" empties the table.
- Screen: a menu entry **Enquiries** after Clients (`#dest-enquiries`, `public/js/enquiries.js`, `SCREEN_NEEDS.enquiries = 'clients'`), a filter by stage (In progress = not booked or lost), one form for adding and changing (the fields of later stages show from their stage), **Book appointment** (the booking form filled in: client, price = quote, deposit = deposit paid, notes = what they would like; `window.bookingEnquiryId`, cleared by `openNewAppointmentModal`).
- **Tests:** `tests/enquiries-1066.test.js` (port 3485: the rules, the 8 languages' messages with nothing unfilled, the stages on a running CRM, one client for the same email, the export, the erase, a restart); click flow "Enquiries" (port +17).
- 1.0.65's Team entry is hidden until the role is known, like the other entries (it showed for a moment).

### 1.0.65

**Clearer screens (plan 2026-12-13, audit D4, D5, D6, D10, N7; approved by Patrick 2026-12-13).**
- **Team** (`#dest-team`, administrators, `SCREEN_NEEDS.team = 'admin'`): a menu entry after Finance with the cards that were in Settings (the team list, new artists, team messages, studio password and idle lock, roles; same element ids, so their scripts are unchanged) and two new ones: shifts and rota (`openShiftModal()`) and training (Compliance records). The Settings header lost its Team M Board button (it is on the Team card).
- **Settings** (`#settings-layout`): a list on the left (sticky; a row of buttons under 900 px) and the remaining cards under group headings: Studio, Stations, Money and tax, Email and messages, Forms, Tablets, Backup and updates, Help; **Team and logins** opens Team. The list scrolls to its group and marks it (`aria-current`); every card stays on the page, so nothing is hidden behind a click.
- **More** (`public/js/screen-actions.js`): on Clients, Calendar, Inventory and Finance the main button stays (New Client, Book Appointment, QR Scanner, Record Payment) and the others move into a `details.more-menu` with neutral styling (`css/04-titanium.css`); a choice, a click elsewhere or Escape closes it. The click driver (`tests/click/cdp.mjs` `clickText`, `flows.mjs` `pressOn`) opens a closed More menu when the button it needs is in one, as a person would; it also has `key(name)`.
- **Labels and keyboard** (audit N7, same file): a `<label>` right before its field is linked to it (`for`, an id given when missing), and an element with `onclick` that is not a native control gets `tabindex=0` and `role=button`, pressed with Enter or Space; a MutationObserver does the same for screens drawn later. Measured in a running page: 289 fields, none without a name (was 2), 63 labels newly linked, 19 clickable boxes now reachable (was 0 of 19).
- **The line under the name** and the page description: "Bookings, consent forms, sterilisation records and stock for tattoo and piercing studios."
- Texts that sent people to Settings for the team (first set-up, the team window, the guide) now say Team, in the 8 languages.
- **Tests:** a click flow (the tagline, the cards on Team, the team list from Team, the Settings list going to its group, Team and logins, the main button and More, Enter and Escape on More, choosing an action, no unnamed field, no unreachable clickable box, Enter on a box added later); the flows that set the studio password, the idle lock, roles, new artists and team messages go to Team; the phone check and the button crawl include Team.

### 1.0.64

**The visit's records (plan 2026-12-13, release 1.0.64; approved by Patrick 2026-12-13).**
- **Piercing record** (`src/piercings.js`, `public/js/piercings.js`): each piercing done at a visit is kept on the appointment (`appointment.piercings`: placement, material, gauge, length or diameter, threading `internal|external|threadless|none`, the lot from 1.0.61 with its number, downsize and check-up dates, notes). `POST /api/appointments/:id/piercings` (placement required), `DELETE /api/appointments/:id/piercings/:n`, `GET /api/clients/:id/piercings` (newest visit first). Recorded in the visit window (Lots used); the client record has a **Piercings** tab. A new piercing clears `sent.downsize`, so its reminder can go again.
- **Two more messages** (`src/email.js`): `deposit` (the studio's payment link, http(s) only, 500 characters; an upcoming booking with `estimated_price` above 0 and no `deposit_paid`, from 30 days to 2 hours before) and `downsize` (some days, 0 to 30, before the earliest `downsize_date` of the visit's piercings, at 09:00, until 3 days after). Texts in the 8 languages; variables `{link}` and `{downsize}`.
- **Calendar address per artist** (`src/calendar-feed.js`): `GET /calendar/<40 hex>.ics` answers before the sign-in gate (a calendar app cannot sign in), compares the token in constant time, and serves VEVENTs from 30 days back to a year ahead: the service and the client's first name only, nothing cancelled or no-show, lines folded at 75 octets, `Cache-Control: no-store`. The token (`staff.calendar_token`, 20 random bytes) is made, replaced and removed by `GET|POST|DELETE /api/staff/:id/calendar-address` (administrators); `GET /api/staff` sends only `calendar: true|false` and `PATCH /api/staff/:id` ignores the field. The CRM stays on the studio network, so a device updates the calendar only on the studio Wi-Fi; Google Calendar's From URL, fetched from Google's servers, cannot reach it.
- **One person's data** (`GET /api/clients/:id/export`, administrators): one JSON attachment with the client, appointments, piercings, payments, waivers, consent forms, scans, work, gallery and incidents; logged as `CLIENT_DATA_EXPORTED`. **Export data** on the client record.
- **Erase** (`scrubRecord`, `src/erase.js`): the personal fields are now also removed inside the lists a kept record holds, so a kept visit's piercings lose the placement and notes and keep the lot.
- **Month report** (`src/month-report.js`, `GET /api/reports/month?month=YYYY-MM`, Money): completed payments less refunds (as For your accountant counts them) per artist, appointments, completed, no-shows, cancelled, clients seen and how many have a later booking, the 10 top services, purchase-order spend by payment day (else creation day). On the Finance screen, with PDF (jsPDF autoTable) and CSV (formula-safe cells).
- **Fixes:** the team screen's messages (shift saved, password saved and the like) are translated.
- **Tests:** `tests/visit-records-1064.test.js` (the piercing, the feed and its folding, the month figures, both message windows and texts, the erase of piercings, the route rules, and on a running CRM: a piercing on a client, the calendar address replaced and stopped, the export, a restart).

### 1.0.63

**Connected tools (plan 2026-12-13: N4, D7, N6 in part; approved by Patrick 2026-12-13).**
- **One code path for every tool window** (`public/js/tool-windows.js`): a table of 36 tools (key, the name in `open<Name>Modal` / `close<Name>Modal`, folder, title) replaces 36 copied blocks of about 65 lines in `index.html` (120 KB less). The element ids (`poli-<key>-modal`, `-frame`, `-status`, `-client`) and the global open/close functions are unchanged, so the family colours (`css/04-titanium.css`), `pricing-benchmark-bridge.js` and the tests still find them. On every open the window posts `{type:'crm-host'}` (the Price Estimator's bridge waits for it) and `{type:'crm-client', client, tool, user, labels, studio}` to the tool page. `window.studioTools` lists the tools. The form builder keeps its own block (consent forms and the kiosk).
- **Client tools** (audit group 1): the client record has **Tools for this client** (Aftercare Schedule Generator, Tattoo Price Estimator, Healing Tracker, Allergy Patch Test, Ear Stretching Timeline, Piercing Migration Risk), which opens the tool with the client on its title bar. In the tool page `js/tool-frame.js` (added to every tool page by the server since 1.0.58) shows the client and **Save to client**: the text of the tool's result (`#result`, `#resultsSection`, `#studio-consultation-summary`, `#crm-studio-quote`; the whole page for the Ear Stretching Timeline), at most 8,000 characters, becomes a staff note (category = the tool's title) through `POST /api/clients/:id/staff-notes`. An empty result is refused. The words come from the CRM in its language. Opened without a client, the bar goes.
- **Studio settings in tools** (group 3, in part): once per page the Equipment ROI Calculator takes the studio currency (when it offers it) and the Studio Pricing Benchmark the market region of that currency (GBP uk, USD us, EUR eu, AUD/NZD au, CAD ca, ZAR sa, THB/SGD/MYR/IDR/PHP/VND sea, PLN/CZK/HUF/RON/BGN cee), set through the value setter React watches. The Booth Rent tool gets the artists' terms in 1.0.68, when the Team has them.
- **Tools screen** (`public/js/tools-screen.js`): a search box over the cards' text (the family headings and the ink checker group hide when empty; "No tool matches."), and **Pin** on each card: up to 5, kept in this browser (`studio_crm_pinned_tools`), shown as copies under **Pinned** at the top (a card inside the ink checker group could not move there).
- **Tests:** a click flow (36 windows, the client record's tool list, the bar in the tool, an empty result refused, a worked-out schedule saved as a note, the bar gone without a client, search, pins across a reload and from the copy, currency and region).

### 1.0.62

**Compliance records and the inspector pack (plan 2026-12-13, N1 step 2, L, H in part; approved by Patrick 2026-12-13).**
- **Compliance records** (`src/compliance.js`, `public/js/compliance-records.js`): the records the compliance tools keep on the CRM computer since 1.0.58 are read together with the CRM's own: sterilisation cycles (`autoclave_sterilization_cycle_logs` and the CRM's autoclave log, one list), spore tests (`autoclave_spore_history_records` and the CRM log's spore results), sharps containers (`poli-sharps-disposal-v2`), training (`poli-bbp-tracker` and each profile's `poli-bbp-tracker_<id>`), machines and services (`poli-maint-machines`, `poli-maint-log`; retired machines left out). `GET /api/compliance/records`, anyone. The tools stay where the records are entered; the Compliance card shows a summary and opens each tool.
- **What falls due** (`GET /api/compliance/due`): a spore test 7 days after the last (only for a studio with autoclave records; overdue the day it is due, shown 2 days before), a training certificate 30 days before it expires, a machine service 14 days before (the last service or the purchase date plus the interval, as the logbook counts). Shown on the Compliance card and under Today on the Dashboard.
- **Inspector pack** (`GET /api/compliance/pack?from&to&names`, a PDF made in the browser with jsPDF): cycles, spore tests, sharps containers (opened, sealed or collected in the dates, or still open), training, machine services and next services, lots received or expiring, lots used on visits, incidents. Without `names=1` the incidents say "Client" (the name also taken out of their text) and the lots used have no client.
- **Invented records:** the Autoclave tool filled an empty cycle log with 28 days of sample batches and an empty spore history with six sample passes, and offered two sample buttons (the spore one erased the history first). In the CRM's copy the seeding is off and both buttons are hidden; the samples already saved (recognised by their sample serial numbers and ids) are removed at each start and whenever a browser sends them again (`removeInvented`, also in `PUT /api/app-data/:key`).
- **Not in this release:** training on the Team screen (it is in Compliance); sharps containers have no due date.
- **Tests:** `tests/compliance-records.test.js` (the invented records and the tool patch, one cycle list, every training profile, the next service, what falls due, the pack with and without names, the route rules), a click flow (an invented spore test refused, an overdue spore test on Today and Compliance, the pack PDF).

### 1.0.61

**The visit and lot traceability (plan 2026-12-13, B and C; approved by Patrick 2026-12-13).**
- **Stock items and lots are rows of their tables** (`stock_items`, `stock_lots`, `src/record-tables.js`), like clients since 1.0.49, with the same one-time move from `app_state` after a backup of the database (`before-tables_*.sqlite`).
- **Lots** (`src/lots.js`): each item's lots (number, expiry, quantity received, supplier, date received). Once, at the first start of 1.0.61 (`studioMeta.lots_from_items`), the lot each item names becomes its first lot. `POST /api/stock/lots` (Stock) receives a lot: the quantity goes into the item's stock and the item takes the lot's number and expiry, so the expiry warnings read it as before; the same number again adds to that lot. `GET /api/stock/lots` lists them with the number of visits each was used on. The quantity in stock stays per item, not per lot.
- **The visit:** `POST /api/appointments/:id/used` (Clients) records a lot used on an appointment (`appointment.used`: item, lot, quantity): the quantity leaves the item's stock and a line goes into the materials records (`procedureConsumptions`, which the usage reports read). `DELETE /api/appointments/:id/used/:n` takes a mistake back. The window opens from Today (the new step "Lots used", after the form; done by itself for a studio that keeps no lots) and from **Lots used** in the Calendar list.
- **Recall:** `GET /api/stock/lots/:id/recall` lists every visit a lot was used on (date, client, phone, email, artist, service, quantity); Inventory, Lots and recall shows it, exports it as CSV and prints it. Erasing a client leaves the visit for the recall without the name.
- **Tests:** `tests/lots.test.js` (lots from the items, recall order, the route rules; on a real server: receive, the same lot again, used on a visit, Remove, a restart, Erase), the table test covers the two new tables, a click flow (Today to the visit window, the quantity, Today moving on, the recall).

### 1.0.60

**A calendar you can see, and Today (plan 2026-12-13, D1 and D2; approved by Patrick 2026-12-13).**
- **Calendar grid** (`public/js/day-views.js`): Day (a column per artist, as in the booking form: a manager only when alone or booked that day, plus No artist when needed; or a column per station, plus No station), Week (Monday to Sunday, a column per day) and List (the list as before). The view and the columns are remembered in the browser (`studio_crm_cal_view`, `studio_crm_cal_by`). The hours run from 8:00 to 22:00, longer when a booking is outside them. A block is as long as the session and coloured by its status; overlapping bookings in a column sit side by side, and those that both block the time (not cancelled or no-show) are marked as a clash. A click on a free time opens the booking form with the date, the half hour and the artist or station; a click on a block opens Edit.
- **Today** (Dashboard, first screen): `GET /api/today` (`src/today.js`, anyone) lists the day's appointments with six steps worked out from what is recorded: arrived (`appointment.arrived_at`, set by `POST /api/appointments/:id/arrived`, Clients), form signed (a signed consent form saved in the 30 days before the visit or after it), session done (completed), paid (a payment for the client that day, or a deposit that covers the price), aftercare given (an aftercare record for that appointment), follow-up booked (a later booking that is not cancelled). One button for the first step not done. The list is refreshed when an appointment changes, when a window closes and every minute.
- **Lots used** joins the steps in 1.0.61, with the visit.
- **Tests:** `tests/today.test.js` (the day, the order, each step, refunds, the route rules), a click flow (Today: Arrived moves to the form; the grid: the booking in its artist's column, a click on 14:00 fills the form, List).

### 1.0.59

**Reminders that go out (plan 2026-12-13, module A; approved by Patrick 2026-12-13).**
- **The studio's own email account** (`src/email.js`, nodemailer 10): Settings, Email and reminders (administrators: `GET/PUT /api/email/settings`, `POST /api/email/test`). The password is sealed with AES-256-GCM and a key kept in `mail.key` next to the database, never sent back (`password_set` only), and an empty password field keeps the saved one. Saved in the studio state as `emailSettings`.
- **Three messages, each switched on by itself:** the appointment reminder (a number of hours before a scheduled, confirmed or booked appointment), the aftercare sheet (a number of hours after a completed session, with the steps of the piercing, PMU or tattoo sheet written in) and the healing check-in (a number of days after the session). A message is due for three days from its time, then dropped. Texts in the 8 languages, in the client's language (`client.language`, new field in the client form) or else the studio's.
- **Once:** the appointment keeps what was sent (`appointment.sent[kind]`). The job runs a minute after the start, then every ten minutes; it never runs in an update's trial start or while the demo studio is shown (its sample clients have addresses). A send that fails is kept as `appointment.sent_error[kind]` with a plain reason, logged as EMAIL_FAILED, and not tried again until the settings are saved.
- **To send today** (Dashboard; `GET /api/client-messages/today`, `POST /api/client-messages/done`, anyone who works with clients): the due messages of clients with no email or who said no (`client.email_ok`, new box in the client form, ticked by default), and the failed ones with their reason, with WhatsApp, LINE and email links already written. **Sent** keeps it as sent by hand.
- **Deferred to 1.0.64:** the deposit request (there is no deposit-due field yet).
- **Tests:** `tests/email.test.js` (the windows, once, by email or by hand, the texts in 8 languages, the sealed password, the route rules, and the real server with a small mail server of its own: nothing in the demo, the test message, a reminder in French once, the hand list, Sent, an unreachable server), a click flow (Settings card, To send today, Sent).

### 1.0.58

**Safer tools (second audit, 2026-12-13: N1 step 1, N2, N3, N5, N9; approved by Patrick 2026-12-13).**
- **The tools' records are saved on the CRM computer.** Thirteen tools kept their records only in the browser that typed them (not in the backups, not on the other devices, gone when the browser is cleaned). `server.js` now adds `js/app-data-sync.js` to every tool page, and its list has the tools' keys (`TOOL_DATA`, the same list in `src/tool-data.js`, kept equal by `tests/tool-data.test.js`): Sharps Disposal Tracker, BBP Training Tracker, Machine Maintenance Logbook, Autoclave Calculator (not its language, its Google keys or its chime sound), Tax Deduction Tracker, Ink Ingredient Decoder, REACH SVHC Checker, Material Certification Checker, Healing Tracker, Piercing Migration Risk, Ear Stretching Planner, Ink Mixer, Inspection Readiness Checklist.
- **The first time** a browser that already had a tool's records meets the CRM computer's copy of the same key, the two lists are joined (by `id`, the CRM computer's record winning), or, for a value that is not a list, the browser's copy is kept on the CRM computer as `<key>:this-browser-<date>`. The keys a browser has met are in `studio_crm_tool_data_seen` (not synced).
- **The Ink Ingredient Decoder** kept a second copy in IndexedDB and preferred it; inside the CRM it uses only browser storage (`js/tool-frame.js` hides IndexedDB from that page; every write of the decoder already went to both).
- **Healing Tracker photos** become files like the clients' (1.0.47): `PUT /api/app-data/:key` runs `photosToFiles` on a tool key's value and answers the new value; the tracker shows `/api/photos/<name>` as well as `data:image/`.
- **Permissions:** the Tax Deduction Tracker's keys (`poli-tax-*`) need Finance to be changed, and `GET /api/app-data` leaves them out for a login without Finance (`req.may`, set by the page gate in `src/access.js`). The other tool keys are for anyone signed in, like the screens' shared data.
- **Erase this person's data** reaches the tools' records (`eraseFromToolData`): healing logs, caliper readings, stretching plans and decoder sessions that name the person are removed (with their photo files); in the others (sharps, sterilisation, training...) the record is the studio's evidence and stays, the name becomes "Erased client".
- **The tools open in the CRM's language** (`js/tool-frame.js`, first on every tool page): the language keys the tools read are set to `studio_crm_lang` and `navigator.language` answers it. The Booth Rent Calculator always started in English: it now reads `poli_tools_language`. Checked in a real browser: 37 of 37 tools in Thai and in French.
- **No Google font:** the form builder (consent forms, kiosk) loaded Inter from `fonts.googleapis.com` on every opening; it uses the system font now. The Content-Security-Policy adds `font-src 'self' data:` and `connect-src 'self' data: blob:`, so the browser refuses a font or a connection to any other address (the update check is the server's).
- **Website leftovers removed from the download:** 13 `embed.html` and 18 `.md` files in `public/tools/`.
- **Plain names, round 3:** Audio feedback soundscape... -> Sounds for payments, scans and alerts; Auto-Match DB Schema Category -> Choose the category by itself; Auto-Log Mode -> Save by itself (no form); Batch Scan Mode -> Scan several in a row; Online (Live Sync) | Up-To-Date -> Online, up to date; Studio Base Price Matrix & CSV Management -> Price table and CSV (administrators); Save Studio Price Matrix -> Save the price table; CSV Auto-Sync / Import -> CSV import and link; Enable Background Auto-Sync / Sync Frequency / Last Sync / Sync Now -> Check the link by itself / Check every (minutes) / Last check / Check now; the Finance tooltip without "POS"; SKU -> Item code on screens (the CSV column stays `sku`).
- **Invented values removed:** the hidden "Artists and stations" panel (invented artists and dollar figures), the never-shown client portal block, the sample names in three drop-down lists, the "Alex Miller" and "Staff: Alex Miller" fallbacks, the booking fallbacks (Client Booking, Custom Tattoo, Station 1), "Needles & Ink" shown when there was no data.
- **Tests:** `tests/tool-data.test.js` (the two lists, the keys covered and not covered, Finance, the page scripts, no outside address, no leftovers, Erase), the gate test (Finance on the tool keys, the new CSP), the Erase test (a healing log with a photo, a sharps record), the 1,000-photo start limit is 50 s on GitHub's machines (35.6 s once on Windows, still inside the updater's minute).
- **Translations:** 25 phrases and the guide paragraph in 7 languages; SKU in the guides becomes the word for item code.

### 1.0.57

**The incident log (audit O, approved by Patrick 2026-12-13).**
- **Compliance, Incident log** (`#btn-incident-log`, window `#incident-log-modal-overlay`, `public/js/incident-log.js`): the entries, newest first (by when it happened), and **Record an incident**: date and time (now to start with), kind (`needlestick`, `reaction`, `complaint`, `other`), client (optional, from the client list), staff member, what happened and what was done (both required), follow-up (optional). Export CSV or PDF (`downloadCsv`, `downloadPdfTable`).
- **Server:** `GET /api/incidents`, `POST /api/incidents` (400 with a plain message for a missing date and time, kind, what happened or what was done; texts cut at 4000 characters). There is no PUT, PATCH or DELETE: like a paper log, a correction is a new entry. Saved with the other lists (`PERSISTED.incidents`), emptied by Set up my studio. Access: everyone signed in records and reads (`src/access.js`). One demo entry.
- **Erasing a client** keeps their incidents (the log is kept) but takes the name out: `scrubRecord` on the entries that are theirs, and their name or email replaced in what happened, what was done and the follow-up of every entry.
- **CSV exports from the browser** (`csvCell`): a text cell starting with `= + @`, a tab, a return, or a minus not followed by a number gets a leading apostrophe, so a spreadsheet never runs it as a formula (the server's accountant export does the same since 1.0.56).
- **Translations:** 23 phrases and the guide paragraph in 7 languages (NotebookLM + Jev + a full read).
- **Tests:** a click flow on a fresh server records a needlestick for a client, checks the refusals, the order, that PUT, PATCH and DELETE answer 404, and that erasing the client removes the name from the entry and its text.

### 1.0.56

**For your accountant: one month of payments in a file (audit, approved by Patrick 2026-12-13).**
- **Finance, For your accountant** (`#btn-accountant-export`, window `#accountant-export-modal-overlay`): a month (last month to start with, in local time) and a file: a spreadsheet (CSV), QuickBooks (IIF) or Sage (CSV). The download goes through `fetch`, so the studio's sign-in comes with it, and is saved by `downloadBlobFile` as `Payments-YYYY-MM.csv`, `QuickBooks-YYYY-MM.iif` or `Sage-YYYY-MM.csv`.
- **Server:** `ledgerFor(req.query)` keeps the completed payments and refunds from `?from=` to `?to=` (YYYY-MM-DD, both days included; anything else is ignored). The QuickBooks and Sage exports, which had no button and took every record of every status, now use it. New `GET /api/accounting/export/csv`: Date, Client, Payment or refund, Method, Amount (refunds negative, `signedAmount`), Currency (the studio's, from Settings), CRLF lines and a byte order mark so Excel reads the accents. Text cells starting with `= + - @`, a tab or a return get a leading apostrophe (`sheetCell`), so a client name is never run as a formula. Same access as the other exports (`src/access.js`, Money: read `finance`).
- **Translations:** 8 phrases and the guide paragraph in 7 languages (NotebookLM + Jev + a full read).
- **Tests:** a click flow records four payments (one in another month, one pending, one refund, one client named like a formula) and checks the three files of that month.

### 1.0.55

**Set up my studio: the first start in five steps (audit D8, approved by Patrick 2026-12-13).**
- **Banner:** a studio still on the demo data shows **Set up my studio** and **Look around first** on the Dashboard (`showDemoDataBanner`, `app-features.js`). Look around first hides the banner until the next start. The banner's **Start with an empty studio** and its confirm box are gone: the set-up's last step does it, with the warning on screen. The online demo answers `demo: false`, so neither shows there.
- **The set-up** (`public/js/first-setup.js`, one window): 1 studio name (required), address, phone, email, country; 2 currency (the lists of Settings, copied); 3 stations (two to start, add and remove); 4 the owner's name and the team, each with a role; 5 a studio password (only when none is set; 8 characters, typed twice) and the second backup folder. Back keeps what was typed. Nothing new is stored: each answer goes where Settings keeps it.
- **The last step, in this order:** the backup folder and the password first (the two the server can refuse: the message shows and the demo is still there), then `POST /api/admin/start-empty`, then the studio profile (`poli_studio_profile`: name, address, phone, email, country, `currency.code`), written to the browser and sent to `/api/app-data` and awaited before the page reloads, then the stations (the empty studio's "Station 1..n" renamed, added or removed to match), then the team (the one manager the empty studio keeps takes the owner's name; the others are added with their role).
- **Translations:** 32 new phrases in 7 languages (NotebookLM + Jev + a full read); the pattern `Station {0}` uses each language's word for a station (Poste, Arbeitsplatz, Puesto, Werkplek, Posto), as the rest of the screens do. Text written into a box (the default station names) and messages built from parts are looked up through `i18nPhrases.translate`. User guide, README: the first start.
- **Tests:** a click flow on a fresh server goes through every step (a missing name, two different passwords and a folder that is not a full path are refused before the demo is cleared; Back keeps the answers) and checks each answer on the server; the empty-studio flow now goes through the set-up with a name only.

### 1.0.54

**Plain names, round 2 (audit D3).**
- **Names** (approved by Patrick 2026-12-13, "names approved"): STUDIO OPERATIONS DASHBOARD -> Studio overview; Studio Operations (under the logo) -> Studio management; Practitioner Performance & Station Analytics -> Artists and stations; Live Metrics -> Live; Open Audit (Alt+O) -> Check expiry dates (Alt+O); the dashboard warning IMMEDIATE COMPLIANCE RISK / UPCOMING EXPIRATIONS -> Expired / Expiring soon, as a sentence with a singular for one item; Compliance auto-check active -> Checked automatically; Procurement Health & Supplier Analytics -> Stock and suppliers; 30-Day Stockout Risk Trend Forecast -> Running out in the next 30 days; Total Operations Logged -> Entries recorded; Command Palette -> Quick actions; the side panel Live Studio Feed -> Activity (with its line and its button); Healing Pipeline -> Healing follow-ups (button and window); Dispatch Aftercare Email / Dispatch Guide -> Send aftercare email / Send; Duration Analytics -> Session lengths; Sterile Lot Audit / Audit Lot Expirations -> Expired and expiring lots / Check expiry dates; Artist Station & Chair Capacity Heatmap Matrix -> Busy times per station; Deposit & Split-Payment Installment Ledger -> Deposits and payments in parts; Autoclave Sterilization Compliance Inspection Vault -> Autoclave records (as in 1.0.52); Log Closing Audit -> Save closing checklist; the import window and the Settings card (CSV Data Import & Remote Auto-Sync, Manual CSV Paste, Remote CSV Auto-Sync, Background Remote CSV Sync Engine, Total Sync Runs, Batch Import Audit Log) -> Import clients from a CSV file, Paste, From a link, Import from a CSV link, Imports run, Past imports; two entries of the quick actions list.
- **Messages after working offline** (`js/06-modals-tabs.js`): Queue Maintenance, Retrying Log Sync, Sync Failed, Sync Collision, Bulk Sync Complete and Network Offline are plain sentences, with a singular for one entry. The message pointed to a Retry button "on the entry" that does not exist; the button in the message is now **Retry** (was Retry Sync) and the message says to click it.
- **Languages:** 7 language files: 45 old phrases removed, 46 added (NotebookLM + Jev + a full read). Numbers in the phrases use `{0}` as `i18n-phrases.js` expects. User guide: the two sentences naming Healing Pipeline and Duration Analytics, in 8 languages.
- **CSV sync time limit:** the two downloads of `runAutomatedCsvSync` had no time limit, so an address that stopped answering kept the sync "already running" until the CRM restarted, and every later sync was refused. Each download now stops after 60 seconds and the run ends as an error, as a failed download did. Found through the click flow "CSV: a blank cell", which now waits for the run the flow before it starts.
- **Tests:** a click flow fails if any of the old names comes back in the page text or a tooltip, and checks that the expiry warning reads as a sentence; six flows use the new names.

### 1.0.53

**Security updates of four packages; two tablet fixes; a language switch that left French words.**
- **Packages** (`npm audit`, 2026-12-13): `proxy-addr` 2.0.7 -> 2.0.8 (critical: IPv4-mapped IPv6 addresses could pass a trusted-subnet check; the CRM sets no `trust proxy`, so it was not reachable here, but the package ships), `body-parser` 1.20.6 -> 1.20.9 and `qs` 6.15.3 -> 6.16.3 (high and moderate: a crafted request body could stall the server), `express` 4.22.2 -> 4.22.3 (needed for `qs` 6.16), `dompurify` 3.4.12 -> 3.5.1 (high: sanitizer bypasses; it is an optional package of `jspdf`). `npm audit --omit=dev` now finds 0. The lock file was changed with `npm update <names> --package-lock-only`; the three entries it dropped (`@emnapi/core`, `@emnapi/runtime`, `esbuild`, needed by `npm@10 ci`) were put back, and `npm ci` passes with npm 11 and npm 10, with and without `--omit=dev`. What `npm audit` still lists is in the test tools only (vitest, vite), not in the downloads.
- **Language switch:** going straight from one language to another (French to German) left words of the first one in the menu ("Conformité"). `js/i18n-phrases.js` kept the previous language's phrase list while the new one loaded, and the page changes made in that moment were translated with it. `setLang()` now empties the list first.
- **Tablet, 768 px wide (iPad held upright):** on screens up to 768 px the activity panel is full width, but closed it was moved only 450 px off the edge, so its left 318 px covered every screen. Closed, it now moves a full screen width away (`css/01-base.css`). The appointments table was 32 px wider than its card because the action buttons could not wrap, which cut off Remove; they now wrap.
- **Tests:** two click flows (a straight French -> German -> French -> Dutch switch; the panel and the appointments table at 768 and 600 px). The tablet flow of 1.0.38 used 820 px, just above the 768 px limit.

### 1.0.52

**Plain names on the screens; the tools' help pages from the site.**
- **Plain names** (audit D3, names approved by Patrick 2026-12-12): Studio Operations Command Stream -> Activity, LIVE SSE STREAM -> Live (the reconnecting state is unchanged), Daily Events Stream Log and Aggregated Daily Events Stream -> Today's activity, Sync Conflict Resolution Engine -> Two changes to the same record, Automated Multi-Session Scheduler Engine -> Multi-session planner, Studio Team Messenger (M-Board) -> Team messages, Sterile Medical Audit & Expiration Warnings -> Expiry dates (also the Alt + O shortcut), Studio Finance, POS & Split Accounting -> Finance (same as its menu button), Poli Studio Tools Suite & Body Canvas Planners -> Tools, Autoclave Vault -> Autoclave records; the export choices no longer show their table ids. 7 languages (NotebookLM + Jev + a full read); 18 old keys out of each `public/i18n/<lang>.json`, 16 in. The guide's autoclave sentence follows, in 8 languages.
- **Tool help pages:** 49 `documentation-<lang>.html` files of 12 tools copied from the site, where the October 2026 translation pass had replaced English and older wording; text only.

### 1.0.51

**The CRM behind a Cloudflare Tunnel: three fixes from the tunnel test of 2026-12-12.** `cloudflared` runs on the CRM computer, so every visitor arrives from 127.0.0.1. Tested from outside on a test studio (demo data) through a quick tunnel and a named tunnel with Cloudflare Access: the gate held (no password: every `/api` route refused, also with the host rewritten to `localhost`, because Cloudflare always adds `X-Forwarded-For` and `X-Forwarded-Host`; with a password: every route refused before sign-in; levels and Erase as on the studio network). Three things did not hold:
- **Sign-in lock:** `'address:' + req.ip` was one key for every visitor, so one stranger's five wrong passwords locked out every phone and the studio PC itself. `visitorAddress()` now counts a request from this computer that carries `Cf-Connecting-Ip` by that address (Cloudflare sets it; a visitor cannot). From any other device the header is ignored, so a device on the network cannot choose its address. Another proxy on the same computer (nginx, Caddy) still counts everyone as one address. Wrong guesses at the studio password still lock that password for everyone (per login, as before); staff logins keep working.
- **Secure cookie:** Express has no `trust proxy`, so `req.secure` was false behind the tunnel and the session cookie was never `Secure`. It is now `Secure` when the request is https, or comes from this computer with `X-Forwarded-Proto: https`. Plain http in the studio keeps a cookie without it (a browser would not send a `Secure` cookie back over http).
- **No caching of data:** every `/api` answer now says `Cache-Control: no-store` (a route may set its own: photos stay `private`, the activity stream `no-cache`). A Cloudflare "Cache Everything" rule would otherwise keep client records at Cloudflare.
- **Idle lock on the server:** the lock ran only in the open page, so a phone whose browser was closed stayed signed in for the 30 days of the cookie. Each session now keeps its last use; when the idle lock is on, a session unused for longer is removed at its next request (401, the sign-in page). Kiosk sessions are never signed out for waiting. The page's own timer stays (it signs out an open page that is not being used).
- **Tests:** `tests/tunnel.test.js` (a stranger and two staff devices through a simulated tunnel, the cookie, `no-store`, the idle lock with the clock moved forward). Test results: `Studio CRM launch/(C) Cloudflare tunnel test plan.md` in the project notes.

### 1.0.50

**Erase this person's data; the Settings card for category reorder levels works.**
- **Erase** (audit B8, the design Patrick approved 2026-11-16 and 2026-12-12): `POST /api/clients/:id/erase` `{ name, keep_forms_until: 'YYYY-MM-DD' }`, administrators only (its line is in the administrators' group of `ROUTE_RULES`). 404 for an unknown client, 409 unless archived, 400 unless the name typed equals the client's (trimmed, any case) and the date is a real date. The client's records are found by `belongsTo(client)`: by client number, or by the exact name on records without one; a record marked `erased` belongs to nobody (the profile uses the same rule).
- **What happens to each place:** the client record (contact details, birth date, ID check, health and staff notes, aftercare given) is removed; `clientTattooWork` entries are removed; appointments in the future are removed, past ones are kept; past appointments, payments and stock-use records keep their date, artist, service and amounts, lose every field whose name says client, note, email, phone, description, comment, placement, medical, allergy or signature (`scrubRecord`, `src/erase.js`) and get `client_name: 'Erased client'` and `erased: true`. Signed forms (`documents`) become `entity_type = 'erased_client'`, `entity_id = NULL`, with the new column `keep_until`; waivers lose `client_id` and get `keep_until` and `erased`. Both stay readable by number (`GET /api/consent-forms/:id`, the DOC ID) and are listed for nobody. A kiosk form waiting for the client is taken back. Activity lines (the last-200 list and the `activity_logs` table) and team messages that name the person (name or email, whole words, any case) get "Erased client" in place of it; an activity line's details are emptied (they can hold the birth date and the ID ending). The person is also removed from the `<list>_before_tables` blocks set aside by 1.0.49.
- **Why nothing kept keeps the number:** a new client gets the highest number + 1, so after erasing the client with the highest number the next new client gets the same one.
- **Files:** after the database is written, the copies of the forms' scanned pages in `storage/scans` (found by DOC ID) and the photo files of the client and their work are deleted, in `storage/photos` and in the second backup folder's `photos`; a photo another record still points at is kept. Then `VACUUM` and `wal_checkpoint(TRUNCATE)`: SQLite leaves deleted rows readable in the file's free pages (`secure_delete` is off), so without it the person could still be read from the database file.
- **Kept forms on their date:** `removeExpiredForms` deletes forms and waivers whose `keep_until` is today or earlier, at the Erase (a date of today removes them at once) and in the hourly check of the daily backup job, followed by `VACUUM`.
- **Not reached:** backups (the daily ones are pruned after 30; backups made by hand, before an update and the one-time `before-*` backups are never pruned), printed or exported files, emails already sent, and what other computers' browsers saved by themselves. The browser that erases removes the person from its own `studio_aftercare_dispatches`, `studio_tip_records` and `studio_activity_logs`; other computers keep theirs. A client renamed before the Erase keeps the old name in older activity lines. A different client with exactly the same name also loses it in activity lines (they carry no client number).
- **Screen:** the profile of an archived client shows **Erase data** to administrators (`screenAllowed('settings')`). The window lists what is removed, kept without the name, and kept until the date; the date starts 3 years after the last signed form or waiver, never before today; **Erase** stays off until the name is typed. Feed line: "Client data erased", without the name.
- **Settings, Category Reorder Thresholds:** the grid was never filled and its Save button called the Inventory screen's window code (so it always said "Enter a category name and a number"). The grid now lists each category rule with its number; **Save Category Thresholds** saves the grid, the default level and the new rule typed below; **Add Category Rule** saves the new rule. A rule cannot be removed there (the settings merge keeps keys).
- **Tests:** `tests/erase.test.js` (the real server: a client with every kind of record, the refusals, the Erase, photos and scans, money and appointments, kept forms, a new client with the same number or the same name, the feed, then every table and the raw database file searched for what was removed; the daily check; administrators only). Click flows: the Erase window, the Settings card.

### 1.0.49

**Clients, appointments and payments get tables of their own; one rule for low stock; unused parts removed.**
- **Tables** (audit section 3, point 4): clients, appointments and payments are one row per record in the tables `clients`, `appointments` and `payments` (`src/record-tables.js`): `id INTEGER PRIMARY KEY`, the record as JSON in `data`, and generated columns with an index for the fields a question needs (clients: name, phone, email, archived; appointments: client_id, staff_id, datetime, status; payments: client_id, staff_id, amount, type, status, transaction_date). The server still works on its lists in memory; a save writes only the records whose JSON changed and removes the rows of records that left a list. The other collections stay one JSON row each in `app_state`. Measured on 5,000 clients, 20,000 appointments and 20,000 payments, one client changed: 68 ms and one row written, against 134 ms and about 15 MB rewritten before. The appointments of one client: under 1 ms.
- **The move, once:** a studio from before keeps the three lists as JSON blocks in `app_state`. At the first start, `VACUUM INTO` writes `storage/backups/before-tables_<time>.sqlite` (also copied to the second folder, never pruned), then each block becomes rows in one transaction with the removal of the block. An update's trial start moves them without the backup. With no backup, the blocks stay until the next start. A record without a whole-number id, or with the id of an earlier record, gets the next free id (`fixIds`): a table keeps one row per id. A block found next to a filled table (an older CRM started on this database) is kept aside as `<list>_before_tables` and never used. Drizzle's old empty `clients` and `appointments` tables are dropped; one holding rows would be renamed `unused_<table>_before_1_0_49_<time>`.
- **Client ids:** `POST /api/clients` set the new id before the request body, so a body with an `id` gave the new client the id of an existing one. The id now comes after the body.
- **Low stock** (B17): Settings, Stock has the studio's reorder threshold and one per category; nothing read them. The screens used only each item's "Reorder at" (an item without one counted as low only at 0, in the table at 10), and the server used its own fixed numbers (`studioGeneralSettings`, category numbers first). Now one rule, `reorderAt()` in `src/stock.js` and in `public/app-features.js`: the item's own "Reorder at", then its category's number in Settings, then the studio's number, then 10. Used for the stock table, the dashboard and stock report counts, the low-stock export, the purchase order list and quantities, and the server's purchase orders and activity colour. `studioGeneralSettings` and `supplierConfig` (a copy of the primary supplier) are removed; the purchase order prepared from the stock screen is addressed to the primary supplier, or the first one (it was addressed to the sample supplier's email).
- **Removed** (B18): Drizzle (`drizzle-orm`, `drizzle-kit`, `src/db/schema.js`, `src/db/drizzle.config.js`) and `fullcalendar`, with 67 packages they brought. The activity log and the signed forms are written with plain SQL. A new database gets only the tables the CRM uses (`activity_logs`, `inventory_logs`, `documents`, the three record tables, `app_state`, the assessment tables); older databases keep Drizzle's other empty tables, which nothing reads.
- **Tests:** `tests/record-tables.test.js` (the real server: rows and columns for a new studio, the same records after a restart, a change rewrites one row, a removed record leaves its table, a client sent with an id; an older studio moved with its backup, a duplicate id kept as two records, an old table with a row kept aside, a block next to a filled table kept aside), `tests/foundations-1049.test.js` (the low-stock rule on the server and the screens, no line left that reads "Reorder at" alone, no Drizzle). `tests/photo-files.test.js` builds its pre-1.0.47 studio with the clients in `app_state`, as studios had them then.

### 1.0.48

**Permissions refused by default, a stronger sign-in lock, security headers, refunds taken off the totals.**
- **Permissions** (audit B10 and the class behind B1): `needLevel()`, which matched addresses with patterns, is replaced by one table, `ROUTE_RULES` in `src/access.js`: per group of routes, who may read (GET) and who may change (POST, PUT, PATCH) them; DELETE needs the area AND the right to delete (`remove` overrides the area: a payment is removed with Money and reports). `installAccess()` wraps `app.get/post/put/patch/delete` for every `/api` route declared after it, so the check runs on the route Express chose: capitals, a final slash or a number with letters after it can no longer reach a route under another route's check. A route that is not in the table is for administrators only, and logs a warning at start-up. Pages keep the page rule (`pageNeed()`): the CRM itself is closed to a kiosk tablet.
- **What changed for a login:** reading stays open to every signed-in person except money and the administrator's areas (Patrick, 2026-12-12: Front desk keeps reading the clients' medical answers and waivers). The money reads that still exist need Money and reports: `GET /api/financial`, `/api/financials/margin-calculator`, `/api/staff/commissions`, `/api/accounting/export/*` (the four addresses named in B10 were deleted in 1.0.46). Deleting needs the area too: a role with Delete but without Stock can no longer delete stock, and deleting a payment needs Money and reports (it needed Delete only). Administrators, Front desk and Staff as shipped see no change.
- **Sign-in lock** (B14): `makeLock()` counts wrong passwords per address and per login; see Security above. Kept in memory: a restart clears it. A lock per login means someone on the studio network can keep a login locked by typing wrong passwords for it; the longest lock is 15 minutes, and the other logins are not affected.
- **Security headers** (B16), on every answer: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: same-origin`, `Content-Security-Policy: frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`; `X-Powered-By` removed. They stop another website showing the CRM in a frame of its own page, a browser guessing a file's type, the CRM's address leaking to other sites, plugins, and a `<base>` tag or a form sending elsewhere. They do not stop a script written into a page: the screens have hundreds of `onclick="..."` and `style="..."` attributes, so `script-src` without `'unsafe-inline'` would break them. Escaping what each screen shows remains that guard.
- **Refunds are taken off** instead of left out: `signedAmount()` in `src/payments.js` (and `signedPayment()` on the screens) counts a refund down in the client's total spent, the margin, the Finance summary, today's takings and the clients list. The commissions and the QuickBooks and Sage exports counted a refund as income: a refund is now a negative amount in QuickBooks, and a cash credit with a revenue debit in Sage. No screen records a refund yet.
- **Bookings:** setting a cancelled or no-show appointment back to a status that takes time (`PATCH /api/appointments/:id/status`) is checked for a clash (409 with the appointment in the way; `force: true` books anyway); the screen asks "Book anyway?" as for a new booking.
- **Removed from the guides, the README and `.env.example`:** `STUDIO_MANAGER_EMAIL` (read by nothing since 1.0.46) and the PostgreSQL settings (read by nothing).
- **Tests:** `tests/access-levels.test.js` (every route in the table, every rule a route that exists, what each route needs), `tests/access-gate.test.js` (a running server: an undeclared route, money reads and deleting in capitals and with a final slash, the headers, the lock), `tests/login-lock.test.js`, `tests/foundations-1048.test.js` (the real `server.js`: refunds, the exports, the clash on a status change, the removed setting).

### 1.0.47

**Photos are files. Saving no longer slows down as photos accumulate.**
- **Why:** almost all studio data is rewritten into `app_state` after each write, and photos were text inside those lists. Measured before: 100 photos of 1 MB made every request wait 5.3 seconds after any write. Measured now, with 1,000 photos: the longest wait after a write is under 10 ms.
- **Where a photo lives** (`src/photo-files.js`): `storage/photos/<first 32 hex characters of its SHA-256>.<jpg|png|webp>`. The record holds the address `/api/photos/<name>`; `GET /api/photos/:name` answers the file to anyone signed in to the CRM (not to a kiosk tablet), only for a name of that exact form. The same picture is one file, whatever number of records show it.
- **Which records:** every JPEG, PNG or WebP data URL, at any depth, in `clients` (profile photo: `photo`, `avatar`, `avatar_url`), `clientTattooWork` (Work & Photos and the gallery) and `flashDesigns`. Not moved, on purpose: the signature inside a signed form or a waiver, the scanned pages inside a signed form (table `documents`, never part of the rewrite), the studio logo, and the sample drawings (SVG).
- **When:** `saveAll()` moves the photos out just before the rows are written, so a photo arrives as a data URL as before (the routes are unchanged) and is a file a quarter of a second later. The order is: write the file to a temporary name, flush it to the disk, rename it, and only then change the record. A photo whose file cannot be written stays in its record and is tried again at the next save.
- **A studio from before 1.0.47,** once, at the first start: profile photos kept in the shared browser data (`client_photo_<id>` in `appData`) go to their client; `VACUUM INTO` writes `storage/backups/before-photos-to-files_<time>.sqlite` (the database as it was, also copied to the second folder); the photos become files; the rows are saved; `VACUUM` gives the room back. If that backup cannot be made, nothing moves until the next start. The backup is never pruned: delete it by hand once the photos have been checked.
- **Timing of that first start** (one PC, an SSD): a 400 MB database with 1,000 photos of 300 KB answers after 16 seconds, and after 14 seconds in the updater's trial start (which skips the backup and the flush: its database is a copy and its folder, `.update/new/storage`, is thrown away). 1.0.46 answers after 4 seconds on the same database. The updater allows the trial one minute.
- **Backups:** a backup file no longer holds the photos. `copyBackupOut()` also copies the photo files the second folder does not have yet into `<second folder>/photos`. A studio is put back from both: the database file and the `photos` folder.
- **A deleted photo's file stays** in `storage/photos`, so a backup from before the deletion still finds its pictures. Removing files is the job of "Erase this person's data" (planned).
- **The browser** no longer stores profile photos (`client_photo_<id>` in `localStorage`, 5 to 10 MB in all, and downloaded again at every page load). On its first load after the update a browser sends the profile photos only it has to their clients (`PUT /api/app-data/client_photo_<id>` is answered that way and fills a client that has no photo), then removes them from its storage. The profile shows `client.photo`. When the photo cannot be saved the screen says so instead of "saved".
- **Going back to 1.0.46** after this start: the records hold addresses the old version does not answer, so photos show as broken pictures. Nothing is lost: the files are in `storage/photos` and the backup made before the move holds the old form.
- `STUDIO_CRM_STORAGE` moves the `storage` folder; it exists for the tests.
- **Tests:** `tests/photo-files.test.js`: the function itself, then the real `server.js` twice: a new studio (work photo, profile photo, an old browser tab, bad names, the second folder), and a database prepared the old way with 1,000 photos (every photo a file with the same bytes, one backup holding the old form, a database under 10 MB, the wait after a write under 100 ms, a second start that moves nothing).
- **Languages:** one screen sentence and the guide's Backups and Updating paragraphs were approved in English by Patrick, written in the 7 other languages by NotebookLM, scored by Jev and read in full. Only the sentences whose English changed were replaced; in each language the sentence about the second folder keeps its earlier wording.
- **Click tests:** a new flow (a profile photo taken on one device shows on another); 72 flows pass, and the crawl clicks 499 buttons with 0 dead and 0 broken.

### 1.0.46

**Clean-up: what no screen used is gone, and what the desk types is checked.**
- **Routes:** 115 route statements (122 addresses) that no screen, tool or test called are deleted with their lists, sample data and background jobs, and 7 unused second addresses of routes that stay (`/api/professionals...`, `/api/clients/:id/reassign`, `/api/clients/:id/full-profile`). `server.js` goes from 10,637 to about 5,300 lines. Kept on purpose: `GET /api/accounting/export/quickbooks` and `/sage` (no button yet). A saved studio still holds the deleted lists in `app_state`; the loader ignores keys it no longer knows.
- **Nothing claims to be sent:** the job that marked appointments `reminder_sent` every 30 seconds is deleted, and at start-up the old marks and `REMINDER_SENT` activity lines are removed from a saved studio. The automatic purchase order on low stock (`auto_emailed`, dispatch `SENT`) and the "DELIVERED" low-stock alert records are deleted; `POST /api/inventory/send-po-email` logs `PO_PREPARED`. The server builds no PDF any more (the sample studio text was in it).
- **Bookings** (`src/bookings.js`): `datetime` must be a date and is stored as a full timestamp; status is one of `scheduled`, `confirmed`, `completed`, `cancelled`, `no-show`; a booking that overlaps another one of the same artist (same `staff_id`, or the same name when there is no id) or the same station is answered 409 with `conflict: { same, with }` unless the body has `force: true`. Cancelled and no-show appointments do not block. Unknown appointment: 404, no activity line.
- **Payments** (`src/payments.js`): the amount is a finite number above 0, a method is required, the type is `payment` or `refund` (a refund has a positive amount).
- **Clients are archived, not deleted:** `DELETE /api/clients/:id` sets `archived` and `archived_at` and keeps the record, its appointments, payments and forms; `POST /api/clients/:id/restore` undoes it; `GET /api/clients` leaves archived clients out and `?archived=1` lists only them; `PATCH` and `POST` ignore the two fields. A client matched again by the CSV auto-sync is restored. Erasing a person's data for good is not in this version.
- **The studio's day** (`src/studio-day.js`): every date-only value the server writes (payment date, stock dates, purchase-order dates, compliance log, the day used by the slot proposal) is the local day of the computer the CRM runs on, no longer the UTC day. With Docker, set `TZ` to the studio's time zone. Full timestamps are unchanged.
- **The studio's currency** (`src/money.js`, `money()` in `server.js`, `studioMoney()` on the screens): no "$" is written in front of an amount; activity lines written before the update keep their text.
- **Tests:** `tests/clean-up.test.js` starts the real `server.js` on a throwaway database in a time zone whose day is not the UTC day, and checks every point above; `tests/bookings.test.js`; two click flows (booking clash, archive and restore).
- **Languages:** 14 new texts approved in English by Patrick, written in the 7 other languages by NotebookLM, scored by Jev and read in full (2 corrections); two guide sentences the same way.

### 1.0.45

**New artists: assess a piercer or tattooist before giving them a work area, then follow the trial (Settings, New artists).**
- **Five steps:** paper check, conversation (question bank), practical test, scorecard, trial. Items are ticked, passed or failed (MUST PASS), or scored 1 to 4. The minimum standard: every must-pass item passed (or set aside for that candidate with a written reason) and nothing scored 1. One calculation serves the list, the scorecard and **Start trial** (`gateOf()` in `src/assessment.js`): only the candidate's current items count.
- **Trial:** starting it adds the person to the team list at the observe stage; the calendar lists the next checkpoint and the end; at a checkpoint the scored areas are scored again; the end is Accept or Stop, signed with a name. PDF of the whole assessment.
- **Studio rules** per placement (empty until the studio writes them) and the studio's **own questions**. A must-pass question of the plan stays on. A question with a health word is refused unless it names a client (`asksAboutHealth()`).
- **No health status anywhere:** no table column can hold one (`HEALTH_COLUMN`, tested); the only vaccination record is the date hepatitis B vaccination was offered. Studio country (Settings, Studio details) decides which questions show (`questionVisible()`).
- **Data:** tables `candidates`, `assessment_items`, `question_bank`, `studio_rules` in the SQLite file; routes under `/api/assessment/`, administrators only.
- **Languages:** the interview questions and the legal and ethics notes were approved in English by Patrick, written in the 7 other languages by NotebookLM, scored by Jev and read in full (26 corrections).
- Also: the docs test that checks removed screens has its own time limit.

### 1.0.44

**Security: staff levels and who may reach the CRM. Nothing else in this version.**
- **Staff levels.** The level check judged an address as typed, while the server answers an address in any case and with or without a final slash. Both now look at the same thing (`cleanPath()` in `src/access.js`), the team and station rules no longer depend on how a number is written, and a test compares every route in every form (`tests/access-gate.test.js`).
- **Before sign-in** a device reaches the sign-in and the kiosk sign-in, nothing else under `/api/access`, and `GET /api/access` no longer lists roles to it.
- **No password = this computer only.** Without a studio password the CRM answers the computer it runs on (`isLocalRequest()`: local connection, local name, no proxy, not sent by another website's page). Another device gets a page that says to create the password; at first start another device can only create one. The `cors` package is gone: no answer says "any website may read this".
- **reset-password.txt** also brings back the first-start page, so a computer without a screen can get a password from another device.
- **Removed:** the mock-up's client-portal routes (`/api/client-portal/*`) and its pretend login (`/api/login`, `/api/register`, `/api/user`, `/api/portal/*`). No screen used them.
- **Docker:** `/app/storage` (scans, backups) is a volume, like `/app/data`.

### 1.0.43

**Henry's idea of 2026-11-01: a Scans tab in the client's profile, next to Work and photos.**
- **Scans tab.** Every page scanned with a Scanner field on the client's saved forms, newest form first, with the field, page, form, date and DOC ID. A click opens the page in the zoom view; **Download** saves it under its `storage/scans` file name. Forms saved before 1.0.42 show here too: the pages come from the saved forms, not the folder.
- `GET /api/clients/:id/profile` returns `scans` (details only); each picture is `GET /api/consent-forms/:id/scans/:n`, served at full size from the saved form.

### 1.0.42

**Henry's emails of 2026-11-01: a scanned health card could not be read in the PDF, and he wanted the original scans kept.**
- **Scanned pages are readable in the PDF.** A Scanner field's pages were drawn like photo thumbnails, 40 x 30 mm and stretched. Each page is now drawn across the width of the page with its own shape (a full page is fitted to the page height).
- **A saved form keeps its DOC ID.** The PDF of a saved form shows `REC-<year>-<record number>`, the same each time it is printed; it was a new random one at every print. A form printed before it is saved still gets a random one.
- **Every scanned page is also kept as a file** on the CRM computer, at full size, in `storage/scans/`: `<date>_<client>_<DOC ID>_<field>-<page>.jpg`. The pages stay in the saved form too; the files are a copy that is easy to find from the DOC ID. `storage/` is never touched by an update (`src/scan-files.js`).

### 1.0.41

**Henry's report of 2026-10-31: on 1.0.40 his scanner ran, then the CRM showed "Catastrophic failure".**
- **A scanner that refuses the feeder settings scans one side again, as in 1.0.39.** 1.0.40 changed the scanner's feeder and pages settings before the scan; his driver refused them on the first side. The pages setting is no longer touched. If the first side still fails with the feeder settings, they are put back, the CRM says so in plain words, and that scanner gets the plain one-side scan from then on (until the CRM restarts).
- The two-sided scan is unchanged for scanners that accept it.

### 1.0.40

**Henry's question of 2026-10-30: can the Scanner field use a duplex scanner?**
- **A document feeder scans every page in it, both sides when it is duplex.** With paper in the feeder, the Scanner field's button now scans the whole stack, front and back when the scanner can, and adds each side to the form as its own page (a health card, front and back, in one run). With the feeder empty it scans one page from the glass, as before. Windows (WIA) only; Linux still scans one page.
- `/api/scanner/scan` answers `dataUrls` (every page, in scan order) instead of `dataUrl`.
- The Scanner click flow now expects two pages from the pretend duplex scanner.

### 1.0.39

**Henry's report of 2026-10-30: a form made from "Blank Custom Form" was not kept.**
- **"Blank Custom Form" starts a new form of its own.** It used to be saved as the Blank form itself: the menu kept the name "Blank Custom Form", and opening Blank again (on another device, or a page opened earlier) wrote the empty form over it. Now each new form gets its own id, appears in the menu under the name you give it, with the sample forms, and "Blank Custom Form" stays last to start the next one.
- A Blank opened and left without any change is not kept, so a misclick adds nothing to the menu.
- A form made the old way (saved as Blank) moves once to its own entry, under its name.
- One new click flow; it fails on the 1.0.38 files.

### 1.0.38

**Henry's report of 2026-10-28: consent form checkboxes looked duplicated.**
- **A checkbox shows its text once.** In Preview and on the kiosk every checkbox printed its text twice, in bold above the box and again beside it, which read as a duplicated question. It has done so since the first version; the editor never showed it. The text now appears beside the box only, with the required star.
- The kiosk and validation messages still name a missing checkbox by its text.
- One new click flow; it fails on the 1.0.37 file.

### 1.0.37

**Henry's report of 2026-10-27: the Settings price matrix.**
- **Tattoo style multipliers sit with tattoo.** They were section 3 under a "Jewelry Style Fees" header; they are now section 5, "Tattoo Style Multipliers (x)", under the tattoo base rates.
- **Headers show the studio currency.** Every header said "$ USD" whatever the currency; they now show the one chosen in Settings and follow the picker. Nothing is converted.
- **The description tells the truth.** It claimed the matrix fed every estimate tool; nothing reads it yet except CSV export and import, and it now says so.
- One new click flow for the layout and the currency headers.

### 1.0.36

**Henry's two reports of 2026-10-25.**
- **Tattoo Removal Estimator: Calculate works.** It did nothing since 1.0.34: a line was lost from the date helper, so the button stopped on a script error. The website's copy of the tool had the same fault and is fixed too.
- **Before & After pairs are real.** Link B&A Pair asked for a web address, saved the pair in the browser only and never showed it. Before and After are now picked from the gallery photos (the same photos as the client profiles), with a preview; the pair is saved by the studio (`/api/gallery-pairs`) and shown under "All Works & Pairs" and "Before & After Pairs", with the two photos side by side. Deleting a pair keeps both photos. Eight languages.
- Two new click flows: the removal estimate with every factor chosen, and a B&A pair from link to delete.

### 1.0.35

**Translation pass, and a faster release (2026-10-25).**
- **More of the CRM in the chosen language.** The Record a payment window, the Clients page header line, the Pricing Basis card, the allergy chips, the "Client:" line above the consent and aftercare forms, the on-shift time and the sterile-lot warning on the dashboard (only the item names and lot numbers stay as typed). Typed-text boxes now show their hint text translated (the flash sheet notes, procedure notes, health notes and five more). Counts say "1 item" and "3 items" in every language.
- **Dates and times follow the CRM's language**, not the browser's: a browser set to US English showed "Oct 5, 2026, 10:00 AM" in every language. In English, or when the browser already uses the CRM's language, the browser's own date format is kept.
- Removed: a "D3 Interactive Node Track" developer label on the client timeline, and a "Navigated to ..." message on every Client Portal tab.
- Release: when a version tag has exactly the files of a pull request whose checks passed, the tool crawl is not repeated (about 70 minutes). The downloads are still packed and install-tested on Windows, macOS and Linux.

### 1.0.34

**The complete tool set: four new tools, flash sheets in the Gallery, and the website's tool corrections (2026-10-25).**
- **Four new tools** in the Tools grid, the same build as the website: Skin Tone & Pigment Matcher (in place of the old Skin Tone Visualizer card), Machine Voltage Configurator, Tattoo Removal Estimator ("an estimate, not a medical assessment") and Piercing Migration & Rejection Risk. The grid is in four groups: tattoo, piercing, studio and compliance, client care. One gauge converter card instead of two. Equipment ROI leaves the grid: Booth Rent vs Commission has an Equipment Payback tab.
- **Needle Selector** has the Needle Taper section (it was a separate tool) and opens in the CRM's language.
- **Gallery flash.** Sheets (named sets with artist or studio, contact and date), Size and estimated sitting time, Edit, Repeatable, Make Available again, claims tied to a real client with the date, a summary strip, print preview of the flash sheet (A4 / US Letter, 2-4 columns) or the counter price list, CSV export with times booked. A blank field stays blank (no invented price, deposit, time, needles or pigments); no price shows "POA"; prices in the studio currency. The Gallery's Tools tab opens the Ink Mixer and the Skin Tone & Pigment Matcher (its two old tools gave no result). Eight languages.
- **Tool corrections from the website**, checked against their sources or labelled for what they are: Skin Tone & Pigment Matcher (unsourced timings and wrong pigment physics removed), Pain Guide (ratings are "an editorial scale based on studio experience"), Material Certification Checker (niobium is ASTM B392; an initial status based on the APP guidance; BioFlex withstands standard steam autoclave cycles, 121-134 C), Stencil Calculator (sizing factors are a studio rule of thumb), Power Supply Troubleshooter (voltage ranges from supply guides; invented battery thresholds removed), and the three new tools (invented multipliers and claims removed). All in 8 languages.

### 1.0.33

**Tattoo price estimator and pricing benchmark at 2026 prices; ink decoder in Thai (2026-10-24).**
- **Tattoo price estimator.** Nine markets instead of five, the same nine as the pricing benchmark: Canada (C$), Central & Eastern Europe, South America (Brazil) and South East Asia (Thailand) join the UK, London, the US, Western Europe and Australia. Every figure (shop minimum, standard and specialist hourly rate, day rate, deposit) is at 2026 levels, from studio price lists and cost guides published in 2026; the tool shows "Prices updated: 2026" and lists its sources per market in its Documentation tab. Thai interface; German uses "Sie". Amounts of 1,000 and more are grouped the way each language writes them. The tabs and the embed section around the tool are translated, and the embed code uses the full poliinternational.com address.
- **Your Studio Quote** (the CRM panel under the estimator) still prices the estimated hours at your own rate, minimum, tax and deposit from Settings, in your own currency. Its market-reference line now reads grouped amounts. Checked in English, German, French and Thai.
- **Studio pricing benchmark.** Tattoo minimum, hourly and full-day ranges at 2026 levels in seven markets (London and Australia already matched), from the same sources as the estimator; "Figures last reviewed: October 2026".
- **Tattoo price estimator guide** (the documentation pages) rewritten from the tool's own Documentation text in all 8 languages: it described the retired AI version ("AI-powered", square-inch pricing, an image studio).
- **Tattoo ink ingredient decoder.** Thai interface. English names and synonyms are recognised in every language (six languages missed one ingredient of the blue sample label). The "not listed" reason is translated. Unused code removed: the RAPEX tab with its sample alerts, the photo scan and the QR image.

### 1.0.32

**Tool corrections from the website (2026-10-23), checked against current sources.**
- **REACH SVHC checker.** Eleven entries that are not on the Candidate List (nickel, cobalt metal, mercury, PFOS, some PAHs and aromatic amines) are now marked "Not on the Candidate List", with the EU law that restricts them (REACH Annex XVII entries 27, 50 and 75; POPs Regulation 2019/1021). Counts updated (253 entries since 4 February 2026). Article 33 (articles, such as jewelry) and Article 31 (mixtures, such as inks) are no longer mixed up. Hazard labels match CLP Annex VI as listed in the IFA/DGUV CMR List of September 2026: nickel Carc. 2 and Skin Sens. 1; cobalt, cobalt dichloride and cobalt sulphate Repr. 1B; cadmium chloride Repr. 1B; potassium and sodium dichromate Carc. 1B and Repr. 1B; strontium chromate Carc. 1B; trichloroethylene Carc. 1B and Muta. 2; cadmium sulphide Carc. 1B; PFOA Carc. 2 and Repr. 1B; lead chromates Carc. 1B. In all 8 languages.
- **2g gauge** is 6.5 mm by the AWG standard (often sold as 6 mm), in the gauge converter, the ear stretching timeline and the jewelry size visualizer.
- **Autoclave calculator** documentation cites the CDC Guideline for Disinfection and Sterilization (2008): weekly spore tests and event-related sterility.
- **Allergy patch test** documentation cites its sources for the late-reading figure (Uter et al. 1996; Güven et al. 2023).

### 1.0.31

**Henry's list of 2026-10-22 (tested up to 1.0.28).**
- **Print buttons printed 25 to 33 pages.** Print Client Health Directory, Artist Splits' Print-Friendly Document, Print 80mm Labels, and the session-duration and daily-summary Print called `window.print()`, which printed the whole CRM, and the print stylesheet forced every hidden window to `display: block`. `printWindowOf(button)` (`app-features.js`) prints only the button's window, at its full length (`.print-hide`, `.print-this` in `01-base.css`); the forced display is gone. A flow checks the five buttons in print layout.
- **Log Activity saved nothing.** Log Action handed over to `addQuickNote`, which reads the dashboard's quick-note box, found it empty and returned, and the window closed anyway. `submitQuickLog` posts its own fields to `POST /api/activity-logs`; the entry shows in the Studio Operations Command Stream. It stays open with a message when the server does not answer.
- **Sanitization checklists are kept by the studio.** They were in the localStorage of the browser that saved them: a checklist saved on the tablet was seen nowhere else, and no screen showed any. `GET` / `POST /api/compliance/sanitization-logs` (writing needs the compliance area), persisted with the other collections (`sanitizationLogs`), each checklist also in the activity stream. **Past Logs** (Compliance, Station Sanitization; and in the checklist window) lists every checklist with what was ticked, who, the autoclave cycle and the notes, with Print. Checklists a browser kept before move to the studio database the first time Past Logs opens there.
- **Open Audit (Alt+O) and Audit Lot Expirations showed an empty window.** Both opened the waiver audit window, which nothing filled. `openSterileAuditModal` lists every stock item from `/api/inventory/sterile-audit` (lot, expiry, quantity, status), expired first, with Print. The empty window is gone. `showListWindow()` is the shell shared with Past Logs.
- **Portal Lookup removed.** It always showed the same link to the website, the validity choice did nothing, and Open Portal went to the client list. `POST /api/client-portal/generate-link` made tokens nothing checked, for a portal view hidden since 1.0.25, and answered `messageSent: true` without sending. The button, the window, its functions and the two link routes are gone.
- **Live Studio Feed: Export.** The activity log's CSV and PDF export window existed but no button opened it; Export in the feed's header does.
- New phrases in the 7 other languages. Click tests: a browser that does not answer in 30 s is replaced (three tries); four CI tool jobs failed on it on 2026-10-22.

### 1.0.30

**Two faults Henry found on a tablet (2026-10-20).**
- **Digital Liability Waiver: the signature did not show.** The pad drew in dark ink (`#0F172A`) on a dark pad (`#111827`), so the signature was there but invisible. The pad is white now, like the paper the signature is shown and printed on. The waiver flow checks it.
- **End-of-Day Sanitization & Audit Log: Save out of reach on a tablet.** The windows are sized in `vh`, and a tablet's browser counts the screen behind its address bar and toolbar in `vh`: a fixed window ended under the toolbar, below the Completion Timestamp, with Cancel and Log Closing Audit hidden. `01-base.css` gives every window sized `100vh` / `90vh` the height actually shown (`100dvh` / `90dvh`); browsers without `dvh` keep the `vh`. Desktop and the test browser have no toolbar, so it never showed there.

### 1.0.29

**Client photos and the gallery are one (GitHub issue #14), and the tools' BioFlex® claims follow Patrick's rulings.**
- The gallery (Tools, Artwork Gallery & Flash) shows the same photos as each client's "Work and photos" tab: one store (`clientTattooWork`), the gallery API is a view over it. A photo added in either place shows in both; deleting removes it from both. Gallery photos saved before 1.0.29 join the client photos at the first start (linked by client id, or by the exact client name).
- A client name typed in the gallery upload links the photo when it matches a client exactly (any case); otherwise the save says no client has that name. No sample artist or "Walk-in Client" is filled in any more; ids are max + 1.
- Gallery: Delete on every work and flash design; View mode "By Client" groups the works under each client.
- The in-page delete confirmation (`data-deletion-confirm-modal`) was missing from the page, so those deletes used the browser's confirm box, and its button cleared the pending action before running it. Both fixed (client photos, staff notes, gallery).
- Thai: tool screens show the Thai tool name with the English name under it, smaller (`public/tools/shared/tool-name.js`, names in each tool's script tag; site #189); the Tools cards do the same (`.tool-name-en`, shown when `<html lang="th">`, skipped by the phrase translator). Jewelry data sheets: metals are MR Conditional, not "MRI Safe" (site #188).
- Profile "Work and photos": Zoom looks the photo up by id (the image address inside the button broke it for SVG photos).
- Tools: BioFlex® wording per the rulings of 2026-10-21 (site #187), all eight languages: standards as "resin holds USP Class VI, meets Ph. Eur. 3.2.2, certified as passing the ISO 10993 biological tests"; "made in one piece, with no joints or glued parts"; MRI: no metal, not magnetic, the radiology staff decide; Healing Discs without antimicrobial or prevention claims; "implant grade" for metals only.

### 1.0.28

**The last English inside the tools.** Brought over from the website's tools, all eight languages:
- Coverage calculator: the embeddable version and the main tool's result panels, data tables, history and messages are translated; the result redraws when the language changes.
- Medication checker: the printable brief and PDF use the reviewed per-medicine texts and the page language for dates; in Thai, the PDF button prints the page (the PDF fonts cannot draw Thai).
- Form builder: the remaining messages and validation texts. Angle guide: the comparison print sheet. Jewelry visualizer: gauge-table labels.
- Screen-reader labels: 53 control labels in 12 tools (menus, close buttons, search boxes, diagrams) follow the tool's language (`a11y.*` keys in each tool's dictionary).
- Still English on purpose: medical protocol sentences, the jewelry clinical data sheets, the form builder's medical callouts, ink brand names, and the two tools with no language option (equipment compatibility, touch-up timeline).

### 1.0.27

**Drawn icons inside the tools.** The tool files in `public/tools/` now use the same drawn icons as the CRM screens, matching the website's tools:
- HTML tools: emojis replaced by the shared sprite `public/tools/shared/icons.svg` (referenced as `../shared/icons.svg#i-<name>`, stroke follows each tool's own light/dark theme). Text that cannot hold an icon (options, tooltips, canvas, toasts) kept its words without the emoji; translation entries that held only an emoji are empty, so a tool's own translator leaves the page's icon in place.
- Compiled tools (stencil calculator, pricing benchmark, booth rent, SEA ink checker, font previewer): rebuilt from source with lucide-react icons, the icon set they already used. The price estimator's bundle renders sprite icons. The stencil calculator ships its full stylesheet again (its previous one was a 4.5 KB stub, so the tool showed unstyled).
- Copy and submit buttons get their icon back after their confirmation message.
- Form builder: the CRM bridge's Save to client and Send to kiosk buttons and the privacy note carry icons; the scanner field shows a drawn icon. The client's name on the Save button is still written as plain text.
- Two unreferenced old bundles removed (booth rent, font previewer). Screenshots retaken.

### 1.0.26

**Anodised Titanium**, the new look of the whole CRM (uiDesign 3; phases A to C, PRs #37, #38, #39):
- Colours: graphite base, one blue accent, status colours taken from real anodising (bronze, purple, blue, gold, rose, green); health alerts stay a clear red. Tokens `--ti-*` in `public/css/04-titanium.css`, written as `var(--ti-x, #original)` so prints, PDFs and the kiosk keep paper colours. Satoshi and JetBrains Mono bundled. Dark only: the theme switch in the top bar and its keyboard shortcut are gone.
- Icons: the emojis in the CRM screens are one drawn SVG sprite (87 icons; tattoo machine, cartridge, needle, captive ring, autoclave pouch, gloves, consent sheet and pen among them); status dots are CSS dots. Text that cannot hold an icon (toasts, dialogs, options, PDF labels) lost its emoji and kept its words; the phrase dictionaries in 7 languages and `i18n.json` changed with it, so translations still match.
- Tool families: each tool card and each tool window's title bar carries its family (Sterile Field, Anodised Titanium, Stencil, Consent Paper, Front Desk Ledger). The tool files in `public/tools/` are unchanged and keep their own look on the website.
- Guides (8 languages): a paragraph on the tool families; the Aftercare sheet button named without its emoji. Screenshots retaken.

### 1.0.25

- **Health Alerts** (Clients, Henry's screenshots of 2026-10-15): `renderClientDirectoryModal` (`public/app-features.js`) ignored the search box and both tick boxes and showed no health detail. The search now runs as you type (name, phone, email, allergy, condition, artist), **Latex Allergy** shows the latex allergies, **Medical Flags** anyone with an allergy or a condition, flagged clients first with their allergy and condition, names escaped, and "No client matches" when nothing does. A value of "none", "n/a" or "no" is not a flag.
- The **Client Portal Self-Service View** box on the Clients screen was a heading over nothing (no button ever shows `#tab-portal`): hidden (`#clients-portal-embed`); its markup stays because the portal scripts look up its ids. **Portal Lookup** is the way in.
- The top bar's search button said ⌘K on every computer: now **Ctrl K**, ⌘K on a Mac.
- **Ink regulation checkers** (Tools): one group, `#ink-regulation-checkers`, with the **US Tattoo Ink Checker** (new in the CRM, the website's build), the **REACH SVHC Pigment Checker** and the new **Southeast Asia Tattoo Ink Checker** (Thailand; eight languages, Thai included), each copied byte-identical from the website and opened in a window, as the other tools. The group's cards are not numbered `<!-- Tool N -->`, so `integrate-tool.js` adds later tools before it.
- The Southeast Asia checker's data was checked on 2026-10-20 against the Royal Gazette text of the MOPH Notification on substances prohibited in cosmetics B.E. 2559 (Vol. 133, Special Part 114 Ng): 23 substances kept, each cited with its entry number; formaldehyde, MIT, BIT and six colours that are on the permitted colour list (MOPH Notification B.E. 2564) removed. It screens against the cosmetics list as the nearest national reference, since no Thai list for tattoo ink was found, and says so.

### 1.0.24

**A Staff login reached Finance** (Henry, 2026-10-19: Maya, Staff, chose the administrator in Switch Staff User, clicked Finance in the second it showed, read the money records and recorded $150). Four faults:
- `GET /api/accounting/*` (the QuickBooks and Sage exports) was open to every login: `needLevel` now asks `finance` for it, like the other money reports.
- Until `/api/access` answered, `screenAllowed` treated the device as an administrator and the menu showed every screen: a click in that second opened Finance. The screens that need a role are now hidden from the first paint (CSS on `body:not([data-level])`) and refused until the role is known (`accessLoaded`). `navigateToDestination` (`js/04-navigation.js`) loads before `staff.js`: until `screenAllowed` exists it opens only the dashboard (it let every screen through, found by CI 1 time in 5).
- With staff logins, **Select** in the staff list only changed the name in the top bar ("At the screen now: ...", nothing on the server), which looked like switching to the administrator. With logins it is gone: changing person is **Sign out** (new in the staff window, for everyone once the studio password is set; it was only in Settings, which staff do not see), then that person's name and password. Edit, Remove and Add staff member are shown to administrators only (the server refused them already).
- Recording a payment stays in **Clients and bookings** (taking payments at the desk); no route changes or deletes an existing payment without the **Delete records** area.

### 1.0.23

**Autoclave log** (`POST /api/compliance/autoclave-logs`): a sterilization record keeps only what was entered. A missing temperature, pressure, duration or cycle number is `null`, a missing spore test is "not recorded" (`status: NOT_RECORDED`), never PASS; it filled in 134 °C, 2.1 bar, 18 minutes, PASS, an indicator strip that "turned black", an autoclave, a station and a technician nobody entered. An empty cycle is refused. `GET` gives no compliance rate (`null`, not inspector ready) until a spore test is recorded (it said 100%), and counts only the cycles with a result. The vault window shows the technician (it looked for an `operator` the log never had).

### 1.0.22

**Roles** (Henry, 2026-10-19: "a checkbox for what each role can access", and roles of the studio's own). `needLevel(method, path)` in `src/access.js` now answers what a request needs: `kiosk`, `any` (any signed-in person), `admin`, or one of the areas in `PERMISSIONS`: `clients` (clients, bookings, waivers, payments taken, aftercare given, sending to a kiosk), `stock`, `compliance`, `rota`, `forms` (consent form designs, aftercare sheets), `finance` (money reports, payment methods, accounting) and `delete`. A role is a name and a set of areas, kept in `app_state.staffRoles`; a staff login's `level` is the role's id. Front desk (`clients`) and Staff (`clients`, `stock`, `compliance`, `rota`, `forms`) are built in, with what they could do before as their default, and keep their names; the studio adds its own (`r_<hex>` ids). Administrator is not a role in the list: it has every area and is the only one that may change settings, the team, the logins, the roles, stations, imports, backups and CSV sync (`/api/sync` writes were open to everyone before). `PUT /api/access/roles` saves the whole list and refuses to remove a role someone still has. `GET /api/access` gives each device its `role` (name and areas) and, to an administrator, the `roles`. The screens follow the areas: Clients and Calendar need `clients`, Stock `stock`, Compliance `compliance`, Finance `finance`, Settings an administrator (`screenAllowed` in `public/js/staff.js`, also used by `navigateToDestination`). Reading data (`GET`) stays open to anyone signed in, except the money reports. Front desk no longer sees the Stock and Compliance screens unless an administrator ticks them.

### 1.0.21

From Henry's emails of 2026-10-19:

- **Staff logins** start with the first one: they waited for an administrator login (`loginsOn` in `src/access.js`), so a studio that gave its staff logins but not itself had a sign-in page with no names, and refused every staff password. The studio password is now first on the sign-in list and still signs in as administrator. Signing in with it after a staff login takes that person's name off the top bar.
- **Forms saved before 1.0.19** kept the sample studio ("Poli International ...", "104 Studio Plaza", "100 Artisan Boulevard") in their studio fields, and only empty fields were filled. `isSampleStudioValue` (form builder, `form-preview.js`) treats those values as empty: drafts are cleaned when loaded (`getAutoSavedData`), the preview fills them, the server's `fillStudioFields` replaces them on a form sent to a tablet, and the PDF header uses Settings, Studio details instead of a sample studio when a form has no studio field. Also on the website.
- **Ink mixer**, Gradient Caps: the cap sizes' values (`small`, `medium`, `large`) were not the formula's keys (`cap_9`, `cap_12`, `cap_16`), so every size was medium; a new size or count now redraws the formula. Reference Studio: the photo's area was never shown, so a chosen photo showed nothing. Also on the website.
- **Work and photos** (client profile): **Take or choose a photo** (the device's pictures, or the camera on a phone or tablet), made smaller like the gallery's photos and kept as a data URL, instead of a box for an image address. `POST /api/clients/:id/tattoo-work` refuses an entry with no photo (it used a stock photo and named a sample artist) and keeps the notes; `DELETE /api/clients/:id/tattoo-work/:workId` was missing, so Delete did nothing.
- **Release workflow:** a release crawls only the tools changed since the last release tag (all of them when `public/tools/shared` or `tests/click` changed); every tool is crawled on Mondays.

### 1.0.20

**Scanner field** (Henry, 2026-10-18: his TWAIN scanners): a field type in the form builder, offered only inside the CRM (`window.POLI_CRM`, set by `crm-bridge.js`), with its own **Button text** ("SCAN NOW" by default). A browser cannot reach a scanner, so the CRM server scans (`src/scanner.js`): on Windows through WIA, built into Windows, which almost every TWAIN scanner also installs a driver for (PowerShell `WIA.DeviceManager`, one page, JPEG); on Linux through SANE (`scanimage`); not yet on macOS. `GET /api/scanner/devices`, `POST /api/scanner/scan` (one scan at a time, two-minute limit; a kiosk tablet may scan for the form it is filling in). The scanner must be plugged into the CRM computer. Scanned pages are kept like the Photo ID field's photos (`[{ name, dataUrl }]`): shown in the form, on the client's record and in the PDF. `STUDIO_CRM_FAKE_SCANNER=1` gives a pretend scanner for the tests. Not tested with a real scanner.

### 1.0.19

From Henry's emails of 2026-10-18, and Patrick:

- **Studio details** (Settings): name, address, phone, email, health permit or licence, kept in `poli_studio_profile`. The consent forms are filled from them (`studioFieldValue` in the form builder's `form-preview.js`): the name in a studio name field, address and contact in the others (every field with "studio" in its id got the name). A form sent to a kiosk tablet gets them on the server (`fillStudioFields`), since a tablet cannot read the settings, with the practitioner (`practitioner_name`) from the artist of the client's appointment, the coming one first (it said "Senior Resident Artist"). The templates carried sample studio details ("Poli International Certified Studio", "104 Studio Plaza", permit numbers), and the form builder fell back to "Poli International Tattoo & Piercing Studio, 100 Artisan Boulevard": both removed (also in the website's form builder).
- **Form builder:** a form chosen in the list while the preview was open was loaded behind it and never shown, so Sign Waiver for the next client kept showing the last form (`common.js`, also on the website).
- **Stations** (Settings): add, rename and remove stations (`POST /api/stations`, `PATCH`/`DELETE /api/stations/:id`, administrators), each with a type and a usual artist. The booking form lists the studio's stations (it listed typed-in "Station 1, 2, 3, Piercing Room"), and booking an artist chooses their usual station.
- **Aftercare sheets:** from the client's profile, a sheet from the studio's aftercare templates (tattoo, piercing, fine line, PMU), printed with the studio's details, the client's name and the procedure, and recorded on the client (`POST /api/clients/:id/aftercare`: sheet, appointment, who, when; `AFTERCARE_GIVEN` in the activity log). Each appointment shows whether aftercare was given. **Aftercare sheet** (Clients) prints one with no client, recording nothing. The sheet is printed from a frame of its own (`printAftercareSheet`), not the whole page.
- **Aftercare sheets in every language, editable** (Patrick, 2026-10-19): each template keeps its English text and a `translations` object per language (`src/aftercare-texts.js`, unit tests). The four built-in sheets come in all eight languages (translated by Claude, not native-checked); `addAftercareTranslations` runs after the database is restored and only fills languages a sheet lacks, so a studio's own wording is never replaced. **Settings, Aftercare sheets** edits a sheet one language at a time (`PATCH /api/aftercare/templates/:id` with `lang`), adds and deletes sheets; an empty language prints the English. A sheet is printed in the language chosen next to it (the screen's by default), with its labels in that language too (read from `i18n/<lang>.json`).
- **Ink mixer**, Diluent Formulator: every container size gave 60 ml, on screen and on the label (the list's values are millilitres, looked up as "8oz" keys). Also on the website.
- **Autoclave tool:** the "Google Sheets & Firestore sync" is removed (its buttons, status card and settings tab). It invented a connected user and a sheet id, said "synced", and sent nothing. The monthly audit email said "dispatched" when it only opens the studio's email program, and the report claimed "cloud mirrors": both corrected. Also on the website.

### 1.0.18

Clients under 18 and ID checks (`src/consent-age.js`, unit tests):

- The client's age comes with the client (`age` on `GET /api/clients` and the profile), from `dob`. It is shown in the client list (**Under 18**), the profile and the booking form (under the client's name).
- Under 18 (`GUARDIAN_AGE`), a consent form needs a signature field for a parent or guardian (`isGuardianForm`: a signature whose id or label says guardian or parent). The desk's Save (`POST /api/clients/:id/consent-forms`) and **Send to kiosk** (`POST /api/kiosk/send`) refuse a form without one (409, the reason shown at the desk; it showed only "failed"). A form signed on the tablet is never refused: if the birth date the client wrote makes them under 18, it is saved with `minorWithoutGuardian`, marked red in the profile, the form view and the PDF, and logged (`MINOR_WITHOUT_GUARDIAN`).
- A birth date written on a form (`dob`, `client_dob`, `date_of_birth`, `birth_date`, `birthdate`, `minor_dob`) fills the client's record when it had none.
- **Record an ID check** in the profile (`POST /api/clients/:id/id-check`, front desk): the type of ID and at most its last 4 letters or digits (a longer number is refused), the birth date on the ID, who checked and when. Never the whole number or a photo.
- Each consent form keeps `ageAtSigning` and `idCheck` as they were when it was signed; the form view and the PDF ("Age and ID check" section) show them.
- An empty allergies/medical field shows "Not recorded: ask the client" (yellow) in the profile and the client list; it showed a green "None Reported" / "None Recorded".

### 1.0.17

A blank cell stays blank (CSV sync and the stock CSV import):

- Clients from the automatic sync: an empty email, phone, birth date, allergies or medical history stays empty. They were filled with a made-up email and phone "555-0000", birth date 1990-01-01 (an adult, past any under-18 check) and allergies "None" ("unknown" shown as "no allergies"). A sync no longer counts as a visit.
- Stock: a blank quantity, price, reorder point or category leaves an existing item's value alone. The sync set a blank quantity to 10, the import set a blank price to 15.00, stock to 0 and the reorder point to 5. A new item gets 0 / 0.00 / 5 and `SKU-<id>` (was a random SKU).
- `GET /api/inventory` returns the items as entered. Each came back with an invented order history (purchase orders, past prices, usage rate, stockout date); no screen used it.

Backups (`src/backups.js`, Settings > Database Backup):

- A daily automatic backup (`auto_<date>_<time>.sqlite` in `storage/backups/`), made a minute after the start and checked every hour; the last 30 are kept. Backups made by hand or before an update are never deleted. Not run in an update's trial start (`STUDIO_CRM_TRIAL`).
- **Also copy every backup to**: a second folder (USB stick, other disk, synced cloud folder). It must be a full path the CRM can write to (`POST /api/database/backup-folder`, administrators). Daily, manual and before-update backups are copied there; a failed copy is shown on the card and in the activity log.
- The card shows the last backup, the daily backups kept and the last copy. "Last backup" started at "26 hours ago" on a new install; it is now "no backup yet".

Also:

- **Start with an empty studio** clears the CSV sync's run history (its settings stay).
- Client search in the booking and waiver forms (`handleClientAutocomplete`): each key typed fetched the client list again; on a slow computer the answers for earlier letters came back after the client was picked and cleared the pick, so the booking was saved with no client (seen twice on macOS runners). One request now serves every key, only the last key acts, and it reads the field as it is then. The booking flow reproduces it with a slow client list.
- `escapeHtml` moved from `js/06-modals-tabs.js` (end of the page) to `app-features.js` (loaded first): on a slow computer an early server answer hit "escapeHtml is not defined" (seen once in the install test on Windows).

### 1.0.16

Automatic CSV sync:

- Off on a new install (`SYNC_ENABLED=true` turns it on from `.env`); it was on everywhere, with no address to sync from.
- Its settings (on/off, both CSV addresses, the interval) are saved in the database (`syncConfig` in `app_state`) and the schedule starts after they are restored. They lived in memory only, so a restart forgot them.
- The **Remote CSV Auto-Sync** tab of Import Data saves to `/api/sync/config` and shows `/api/sync/status`. Save Config read fields that do not exist and wrote to the browser's storage, so the server never got an address; the status card was fixed text ("Idle / Active", "Never").
- The Settings badge and the Inventory switch say on or off from the server; both said "ACTIVE" whatever the setting.
- A sync with no CSV address does not run; it was recorded as a successful run.

### 1.0.15

Content nobody entered, found by opening every screen and all 93 windows of an emptied studio:

- Staff Notes "author": the studio's own staff from `/api/staff` (`fillNoteAuthors`); the list was typed in with the demo staff (Jaxon Vance, Maya Lin, Dr. Elena Rostova...).
- Low-stock cards on the Inventory screen: the studio's items at or below their reorder level (`renderLowStockGrid`, same rule as the low-stock CSV). Three invented items were typed into the page.
- The reorder list ("Quick reorder") copied four invented products with real brand names; it now lists the studio's low stock.
- Stock labels (was "Printable QR Tags"): one text label per stock item (name, SKU, lot, expiry). It printed one invented label with a "barcode" of | characters. Scannable codes need a code generator the CRM does not ship.
- Settings, automatic CSV sync: the card showed "Background sync is active (every 30 minutes)" and drew the switch on whatever the server's setting; it now shows `/api/sync/status` (`renderSyncSettingsCard`), and the switch is redrawn when changed.
- Daily summary footer: today's date (it said 2026-07-29).
- Emptying the studio renames the demo stations to "Station 1-4" and the demo owner "Admin Manager" (admin@studiocrm.com) to "Studio owner" (no email). `logActivity` records "Admin Manager" (written into ~50 routes as the actor) as the studio's owner.
- The empty-studio click flow checks all of these.

### 1.0.14

From Henry's first 1.0.13 test (2026-10-17 06:18):

- The kiosk tablet reloads itself after an update: `/api/kiosk/next` returns the server `version`; kiosk.html keeps the first one it sees and reloads when it changes, only while waiting (never with a form open). The kiosk page stays open for days and keeps the form builder loaded, so the first form after an update ran on the old code (1.0.12 did not enforce required questions without a PIN).
- No "required" stars on the studio-details page (`studio_*` sections) on the kiosk: those fields are not asked of the client, and the stars read as required questions the kiosk let the client skip.
- An appointment's note also shows in the profile's Staff Notes, marked "From appointment: <service>", with the appointment date and no delete button (it belongs to the appointment).

### 1.0.13

From Henry's kiosk tests (2026-10-17):

- Required questions on the kiosk: `kioskMissing()` in form-preview.js checks the page on screen. `validateAll()` scans the form behind the kiosk, which is not drawn in kiosk mode, so it found nothing, and the CRM bridge saved on Complete before the kiosk's own check ran. Each page must be complete before Next; Complete checks the last page. Sections whose id starts with `studio_` (the studio's own details: studio name, address, practitioner) are not checked on the kiosk, the client cannot know them.
- Medical answers: a `medical_section` is an empty marker in a form; its questions come from `MedicalHistorySystem`. The bridge saves the form with those questions filled in (client's language), and `/api/kiosk/submit` takes only the medical questions from the tablet (`withTabletMedicalQuestions`), keeping the form the desk sent. "View answers" shows them under the medical heading (older forms: the answers without a question go under that heading too).
- Attached photos (a list of `{ name, dataUrl }`) show as pictures in View answers (they showed `[object Object]`).
- Profile, Waivers: a PDF button on each saved form, the full laid-out PDF from the form builder (`PDFGenerator.generateFormPDF`, run in a hidden form-builder frame) with the client's signature.
- A signed form adds its allergies, conditions, medication, blood-thinner and pregnancy answers to the client's `allergies` and `medical_history`, and fills an empty `emergency_contact` (`mergeMedicalInto` in src/utils/crm-utils.js). Added, never replacing.
- The form builder put today's date into any box whose label mentioned a date ("Physician Name, Clinic & Clearance Date"): now only date boxes, or fields whose id is a date.
- The Clients table is drawn again each time Clients is opened and when a profile is closed (a kiosk form only showed after a page refresh).
- Completed on an appointment with a price opens "Record a payment", filled in with the client and the price ("Total spent" counts payments, and nothing was recorded). The profile's appointments show the deposit, the balance and the appointment note.

### 1.0.12

- Updates from inside the CRM (`src/update.js`, `scripts/apply-update.cjs`), for the ready-to-run download only (the folder has `runtime/`; not in Docker or a source checkout, where Settings says to update the way it was installed). `GET /api/admin/update` (administrator) compares `package.json` with the latest GitHub release (`STUDIO_CRM_UPDATE_FEED` overrides the feed; the click tests use it). `POST /api/admin/update` downloads `studio-crm-<os>-<arch>.zip`, checks its SHA-256 against the release asset digest, unpacks it with `fflate` into `.update/new/`, backs up the database to `storage/backups/before-update-to-<version>_<time>.sqlite`, starts the new version on a copy of that backup on a spare port (it must answer within a minute), writes `.update/ready` and exits with code 75.
- The starters loop on exit code 75: when `.update/ready` exists they copy the new `node` to `.update/` and run the new `scripts/apply-update.cjs`, which renames every top-level program file or folder to `.update/previous/` and the new one in. `data/`, `storage/` and the starters themselves (one is running) are never touched. A failed rename undoes every rename already made. The result is logged in `data/update.log`. `.update/previous/` is kept until the next update.
- Any failure before the swap (download, checksum, unpack, version, backup, trial start) leaves the installed folder unchanged and the CRM running; Settings shows the reason. Versions before 1.0.12 have no updater: they update once by hand.

### 1.0.11

- Kiosk tablets stay signed in, and a form waiting on a tablet stays there, when the CRM restarts (an update, a power cut).
- Settings, Kiosk Tablets shows the server's network address for the tablet (it showed `localhost` when opened on the server itself), what to do about the "not private" warning, a plain `http://` address for a tablet or kiosk browser that keeps stopping on the warning, and a reminder to give the server a fixed address in the router. The guide says the same in 8 languages.

### 1.0.10

- PDFs in the chosen language: the fixed wording of the PDFs (signed waiver, appointment receipt, healing pipeline, activity log, session durations, inventory manifest, purchase order, and the consent form's header, legal declaration, signature block, footer and page numbers) now follows the language. The CRM's PDFs look their labels up in `public/i18n/<lang>.json` through `pdfLabel()`; the consent form PDF reads `pdf_doc` in the form builder's `i18n.json`. The consent form's signature block grows when the declaration runs to more lines. The schema mapping guide (a technical sheet) stays English.
- Kiosk privacy: a tablet signed in with the kiosk password is held to its own name, so it cannot ask for, or complete, a form waiting on another tablet.

### 1.0.9

- Kiosk tablets (asked for by a studio): a tablet on a stand opens `/kiosk`, signs in once with its own kiosk password and waits. The desk opens the form builder for a client, picks the form and taps **Send to kiosk**; the form opens on the tablet in the tablet kiosk mode; **Complete** checks it and saves it to that client, then the tablet waits again. Several tablets, each with a name; a waiting form can be taken back. A kiosk sign-in reaches nothing else of the CRM. Works in any browser (Android, Windows, iPad), nothing to install on the tablet.
- Settings: **Kiosk Tablets** (the address to open, the kiosk password). The guide explains it in the 8 languages.
- On the kiosk the last button reads Complete (not "Complete & Review PDF") and no PDF is saved on the tablet.

### 1.0.8

- Thai in the form builder: its whole interface, the tablet kiosk screens and the wording of the built-in consent forms (355 form texts, about 1,270 interface texts). Translated with AI (Gemini) and not yet read by a native Thai speaker.
- Thai letters in every PDF the app makes (signed waiver, consent form, reports): jsPDF's built-in fonts have no Thai, so `public/js/vendor/thai-pdf-font.js` embeds Sarabun (SIL Open Font License, `Sarabun-OFL.txt`) and uses it for any text that contains Thai; other text keeps its font.
- Known limits of Thai in PDFs: jsPDF places Thai vowel and tone marks without OpenType positioning, so stacked marks can sit slightly off; long Thai lines wrap at spaces, and a very long run with no space breaks between letters.

### 1.0.7

- The sign-in and first-start password pages follow the language chosen on that device (the browser's language before any choice); their words are inside the page, because the password gate blocks the translation files.
- About 110 interface phrases translated in the 7 other languages: stock and supplier lists, the signed waiver window, the Tablet Kiosk PIN card, the client profile, the download card and more.
- The tablet kiosk (form builder) translates its own screens: steps, Previous / Next / Complete, the staff PIN lock and the Thank you screen; the form builder follows the language chosen in the CRM.
- Removed copies of the website demo that an old sync had added at the top of the repository (`js/`, `css/`, `assets/`, `manifest.json`, `i18n.json`, `demo-data.json`); the app only ever served `public/`.

### 1.0.6

- The first start asks for the studio password (it can be skipped and set later in Settings).
- Idle lock: Settings choice (off, 5, 10, 15, 30 minutes); a device not used for that long signs out. The tablet kiosk is never locked.
- Staff logins with three levels (Front desk, Staff, Administrator), checked by the server on every request.

### 1.0.5

- Signed waivers can be viewed (answers and signature) and downloaded as PDF; the client list counts consent forms signed on the tablet.
- Tablet Kiosk PIN: leaving Kiosk Mode and the "form submitted" screen need it.
- Calendar: Edit on every appointment; Book Appointment links a client picked from the list.
- Record Payment is a real form; a window opened from another one comes to the front.
- Inventory: a list of every stock item with Add item and Edit; suppliers with Add supplier and Edit.
- Healing Pipeline built from completed appointments (days since the session), with View Profile and a PDF; it used to show fixed sample counts.
- Calendar list: Deposit and To pay columns.

### 1.0.4

- Every button inside the 31 embedded tools clicked and fixed where it was dead or broken; the release check crawls every tool.
- Per-form designs reach every device; double taps save once; the top bar fits a phone; every field has a name for screen readers.

### 1.0.3

- HTTPS on port 3443 for tablets, optional studio password, form designs saved with the studio data, screens that showed sample figures now show the studio's own records, real Back up now. The sidebar shows the running version (it used to read `v2.5`).

### 1.0.2

- Client profile, New Client, Edit and Delete; staff list; appointments list; tablet kiosk signing and saving; real exports and Print buttons. A click test in a real browser blocks any release with a dead button.

### 1.0.1

- Ready-to-run downloads for Windows, macOS and Linux with Node.js inside.

### 1.0.0

- Initial documented release. Sidebar footer displays `v2.5`.
- Eight destinations: Dashboard, Clients, Calendar, Inventory, Compliance, Finance, Tools, Settings.
- Five global top-bar controls: mobile menu, command palette search, staff switcher, language selector, sync status.
- Client profiles with overview, private staff notes, appointments and waivers tabs.
- D3 procedure and session progression timeline.
- Digital waiver signature pad.
- Inventory with lots, expiry dates, suppliers, camera scanner and purchase orders.
- Sterile medical audit widget with expired / expiring ≤30 days / compliant counts.
- Tip calculator splitting 80% artist, 15% apprentice, 5% desk.
- CSV and PDF exports for activity log, low stock, shifts and session durations.
- Eight interface languages: English, French, Italian, German, Spanish, Dutch, Portuguese, Thai.
- JSON-LD WebApplication and FAQ schemas.
- Online demo with session-scoped sample data and a clear demo banner.

---

## Support / Contact

For help with installation, self-hosting, backups or translations, contact:

**support@poliinternational.com**

Source repository: `github.com/Poli-International/studio-crm`
