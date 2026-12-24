<p align="center"><img src="public/assets/studio_crm_logo.jpg" alt="Studio CRM, tattoo and piercing app" width="180"></p>

# Studio CRM

**The free studio management app for tattoo and piercing studios.** Clients, consent forms signed on a tablet, appointments and deposits, stock and lots, compliance records, and 37 studio tools, in 8 languages. It runs on one computer in your studio, and your data never leaves it.

[**Download**](#download) · [User guide](docs/USER-GUIDE.md) · [Try the online demo](https://poliinternational.com/studio-crm/#demo-start) · [Releases](https://github.com/Poli-International/studio-crm/releases)

The Studio CRM page in your language: [Français](https://poliinternational.com/studio-crm/fr/) · [Deutsch](https://poliinternational.com/studio-crm/de/) · [Español](https://poliinternational.com/studio-crm/es/) · [Italiano](https://poliinternational.com/studio-crm/it/) · [Nederlands](https://poliinternational.com/studio-crm/nl/) · [Português](https://poliinternational.com/studio-crm/pt/) · [ไทย](https://poliinternational.com/studio-crm/th/)

![The Studio CRM dashboard: today's revenue, station capacity, upcoming clients, stock alerts and expiring sterile lots](docs/screenshots/dashboard.webp)

- **Free, with nothing to sign up for.** No account, no subscription, no limits on clients or staff.
- **Your data stays in your studio.** Everything is in one file on your computer. Nothing is sent to Poli International or anyone else.
  The optional AI is off until you switch it on with your own key; each switch says what it sends, and only to the
  provider you chose (with a model on your own computer, nothing leaves it).
- **Made for the front desk.** Staff use it from any browser in the studio: the desk PC, a laptop, a tablet on a stand.
- **Updates in one click,** and your data is backed up first.

## Download

Download the ZIP for your computer, unzip it, and double-click the starter. Your browser opens on the CRM. Node.js is inside: there is nothing else to install.

| Computer | Download | Starter |
|---|---|---|
| Windows | [studio-crm-windows-x64.zip](https://github.com/Poli-International/studio-crm/releases/latest/download/studio-crm-windows-x64.zip) | `Start Studio CRM.bat` |
| Mac, Apple chip (M1 and newer) | [studio-crm-macos-arm64.zip](https://github.com/Poli-International/studio-crm/releases/latest/download/studio-crm-macos-arm64.zip) | `Start Studio CRM.command` |
| Mac, Intel | [studio-crm-macos-x64.zip](https://github.com/Poli-International/studio-crm/releases/latest/download/studio-crm-macos-x64.zip) | `Start Studio CRM.command` |
| Linux | [studio-crm-linux-x64.zip](https://github.com/Poli-International/studio-crm/releases/latest/download/studio-crm-linux-x64.zip) | `./start-studio-crm.sh` |

Keep the window that opens while you use the CRM; closing it stops the CRM. On a Mac, the first time, right-click the starter and choose **Open**. A new install opens with a demo studio so you can try every screen; **Set up my studio** on the Dashboard asks for your studio's details in five short steps, then clears the demo.

## What it does

### Clients and their safety profile

Every client with their contact details, allergies and medical history, signed forms, appointments, staff notes, work photos and total spent. Allergies show in red on the client list, so the desk sees them before the client sits down.

![The client list with allergies, signed forms and total spent](docs/screenshots/clients.webp)

![A client's profile: timeline, personal details, medical and sensitivity overview, preferred artist](docs/screenshots/client-profile.webp)

### Consent forms, signed on a tablet

Build your own consent forms, or start from ready-made tattoo, piercing and medical history templates. The desk sends a form to a tablet; the client fills it in, signs with a finger and taps Complete. The form lands on the client's record with every answer, and prints as a laid-out PDF with the signature.

- A **kiosk tablet** can only receive and return forms: it never opens the CRM or sees other clients. Several tablets each get their own forms.
- **Required questions** must be answered before the client can go on.
- What the client declares (allergies, conditions, medication) is added to their **medical overview**.
- **Clients under 18** are flagged from their date of birth, and their forms need a parent or guardian signature. The desk records an **ID check** (the type of ID and its last 4 characters only), and each signed form keeps the age and the ID check.
- Your studio's name, address and licence number on every form, set once in **Settings**, **Studio details**.
- A **Scanner** field: a page from a scanner plugged into the CRM computer (WIA on Windows, which most TWAIN scanners support; SANE on Linux), straight into the form, from the desk or a tablet.
- **Aftercare sheets** (tattoo, piercing, fine line, PMU, or your own) in your own words and in all eight languages, printed from the client's profile with their name, and recorded: each appointment shows whether aftercare was given.
- Forms in the client's language, with the PDF in that language too.

| | |
|---|---|
| ![The form builder: fields, sections, templates and form settings](docs/screenshots/form-builder.webp) | ![A medical history form on the kiosk tablet, step 3 of 7](docs/screenshots/kiosk-form.webp) |

![A completed form on the client's record: every medical answer, as the client gave it](docs/screenshots/consent-answers.webp)

### Appointments, deposits and payments

Book sessions with a price and a deposit, see what is still to pay, plan the staff rota, and record payments. Your own stations (tattoo room, piercing room, branding...), each with a usual artist who is placed there when booked. Marking a session as completed offers to record its payment, so each client's total stays right. An auto scheduler finds an artist's free slots for multi-session work.

![The calendar: appointments with price, deposit and amount to pay, and the shift rota](docs/screenshots/calendar.webp)

### Stock, lots and suppliers

Quantities, lot numbers, expiry dates and suppliers, with low-stock and expiry warnings on the dashboard. A camera QR and barcode scanner, printable stock labels, and purchase orders as PDF, ready to send.

![Stock items with lots and expiry dates, and the supplier list](docs/screenshots/inventory.webp)

### Money, worked out from your own records

Payments this month, deposits held, what is still to collect, and sessions completed, all calculated from what the studio entered. Tip splits, artist splits, VAT and tax rates, and exports to CSV and PDF.

![Finance: payments this month, deposits held, still to collect](docs/screenshots/finance.webp)

### Compliance records

Autoclave cycle log, station sanitisation checklist, signed forms and a sterile lot audit, with expired and soon-to-expire lots flagged on the dashboard.

### 37 studio tools built in

The [Poli International tools](https://poliinternational.com/tools/), inside the CRM: consent form builder, aftercare schedules, tattoo price estimator, gauge converter, stencil calculator, autoclave calculator, medication interaction checker, ink mixer, booth rent vs commission, and more.

![The studio tools inside the CRM](docs/screenshots/tools.webp)

### AI with your own key (optional)

Off until an administrator turns it on in **Settings, AI**. The studio uses its own account with an AI provider
(Claude, Gemini, OpenAI, or a model on its own computer with Ollama) and pays the provider directly, usually a
fraction of a cent per use. A monthly spending cap stops it when reached. Every feature has its own switch, and
the switch says exactly what is sent to the provider. The key is stored sealed and never shown again.

What it does: drafts replies to enquiries; answers "How do I...?" from the user guide; reads supplier invoices,
training certificates, autoclave printouts, ink labels and receipts into the CRM and its tools (you check every
value beside the photo before anything is saved); answers questions about your records ("who had lot 2311-B");
writes the month report in plain words; tidies a dictated note; translates an aftercare sheet (marked "not
checked by a native speaker" until someone has); fills a new enquiry from a pasted message; reads a jewellery
packet or mill certificate, a sharps collection note and a repair invoice into the tools that keep them; and sets
the Price Estimator, Coverage Calculator, Needle Selector and Power Supply Troubleshooter from a sentence ("half
sleeve, Japanese, full colour, senior artist").

### What the AI does not do, and why

We left these out on purpose. A studio's records hold health information and its work is regulated: an AI
answer that sounds sure but is wrong can hurt a client or fail an inspection.

**The AI never decides; the CRM's own rules do.**
- **Ask the records:** the AI only works out which question you asked. The CRM finds the answer in your records
  with its own code. The AI never sees a client record, so it cannot make an answer up or leak one.
- **The month in plain words:** every number in the summary is checked against the report; a summary with a
  number that is not in the report is refused. (A number written in words, or a small made-up number that
  happens to equal a real one, can slip through: read the summary against the figures.)
- **Reading paperwork:** the AI fills the fields; you check them beside the photo and save. On a blurred photo a
  good model leaves the field empty; a small model may guess. Use the model the Settings screen recommends for
  poor photos.
- **Say it in words:** the AI can only choose among the tool's own settings, and leaves alone what you did not
  say. The tool does the calculation; the Power Supply Troubleshooter's fixes are its own written steps, never
  the AI's.

**No AI in these tools:**
- **Health, anatomy and safety tools** (Medication Interaction Checker, Piercing Migration Risk, Healing
  Tracker symptoms, Allergy Patch Test, Nickel Release Calculator, Genital Piercing Suitability, Piercing Angle
  Guide): an AI could seem to diagnose a client or approve a placement. These tools stay exactly as written and
  checked; the client is sent to a doctor when the tool says so.
- **Skin Tone and Pigment Matcher:** judging skin from a photo is unreliable and can be biased. It stays an
  artist's opinion guide.
- **Studio Pricing Benchmark:** an AI would invent "market prices".
- **Studio Compliance Checklist:** its value is the exact legal list for each country; a paraphrase could drop
  an item an inspector checks.
- **Converters, true-scale visualizers and calculators** (Gauge Converter, Jewelry Size Visualizer, Stencil
  Calculator, Machine Voltage Configurator, Ink Mixer, Booth Rent Calculator, Equipment ROI Calculator): exact
  maths and drawings; an AI adds nothing and could round wrongly.
- **Tattoo Font Previewer:** a matter of taste, not facts.
- **Autoclave Calculator:** its cycle log fills from its own timer, with no form to type a printout into; the
  CRM's sterilisation log reads autoclave printouts instead.

**Features we chose not to build:**
- **A chat that answers clients' aftercare questions:** a client describing pain or swelling needs a person, not
  a chatbot. Aftercare stays the studio's own sheet, printed or sent as written.
- **Placement mock-ups made with image AI:** costly, often wrong on real skin, and they show the client a result
  no artist promised.
- **An AI that follows regulations for you:** it would invent rules. The ink and material checkers use curated
  lists with their sources and dates.
- **An AI that writes legal text** (consent wording, disclaimers): the studio's own wording, checked by someone
  who knows the local law, is pasted in. The AI may lay out a form, never write its legal text. A first draft of
  a form's questions from a sentence comes after the launch; until then, start from the Form Builder's tattoo,
  piercing and minor consent forms.
- **Sending client records to the AI to answer questions:** see Ask the records above.

**Where the text goes.** Text and photos you send are processed by the provider you chose, under that provider's
terms. The CRM sends only what each switch describes. With Ollama, nothing leaves the studio's computer.

### 8 languages

English, French, Italian, German, Spanish, Dutch, Portuguese (Brazil) and Thai: the screens, the user guide, the consent forms and the PDFs. Each person picks their own language.

![The dashboard in Thai](docs/screenshots/thai.webp)

### Security for a shared studio

- A **studio password** keeps other people on your network out (the first start asks for it; you can set it later). Without one, the CRM opens only on the computer it runs on.
- **Staff logins** with levels: Front desk, Staff, Administrator, checked on the server.
- A device that is not used locks itself after 5 to 30 minutes.
- **Kiosk tablets** sign in with their own password and can do nothing but forms.

### Updates in one click

When a new version is out, the menu says **update available**. **Settings**, **Updates**, **Update now**: the CRM backs up your database, tries the new version on a copy of your data, and only then installs it and restarts. Your data is never moved; if anything goes wrong, nothing changes.

![Settings: kiosk tablets, database backup and updates](docs/screenshots/settings.webp)

The CRM prepares messages (aftercare emails, reminders, supplier orders) and opens them in your own email, WhatsApp or LINE. It does not send anything by itself.

## Other ways to install

**From the source.** Requires [Node.js](https://nodejs.org/) 22 or newer (no compiler or build tools needed).

```bash
npm install
npm start
```

**With Docker.**

```bash
docker compose up -d
```

Then open `http://localhost:3000`. With Docker the CRM always asks you to create the studio password: to a container, every browser is another device. The data is kept in two volumes: `/app/data` (the database) and `/app/storage` (photos, scans and backups). If you used Docker before version 1.0.44, copy the scans out before you rebuild: `docker compose cp studio-crm:/app/storage ./storage-copy`. The CRM is its own web server: do not put the files behind Apache, nginx or PHP, the pages would load but nothing would save. Settings go in a `.env` file (copy `.env.example`): `PORT`, `SQLITE_DB_PATH`. Add `TZ` with your time zone (for example `TZ=Europe/Paris`): a container runs on UTC, and dates would be a day off in the evening or early morning. These copies are updated the way they were installed; one-click updates are for the downloads above. Versions before 1.0.12 update once by hand: download the new ZIP, unzip it to a new folder, and copy your `data` and `storage` folders from the old one into it.

## Other devices in the studio

- Computers open `http://THE-COMPUTER:3000`. **Settings**, **Kiosk Tablets** shows the computer's address.
- Tablets and phones that need the camera (the scanner) open `https://THE-COMPUTER:3443`. The certificate is made by the CRM itself, so the browser warns once: choose **Advanced**, then **Continue**. `HTTPS_PORT=0` turns https off.
- Give the CRM computer a fixed address in your router ("DHCP reservation" or "static IP"), or the tablets lose it when the address changes.
- Forgotten the studio password: create an empty file `reset-password.txt` in the `data` folder and restart; it removes the studio password and the staff logins, and the CRM asks for a new password, from any device. Use the same file when the CRM has no password and runs on a computer without a screen (a server), where no other device can open it.

## Backups

The studio's records are in `data/studio_crm.sqlite` (or the path set in `SQLITE_DB_PATH`) and its photos are files in `storage/photos/`. To back up the studio by hand, copy both. **Back up now** in **Settings** writes a copy of the database to `storage/backups/`. The CRM also saves a copy there every day and keeps the last 30 days. In **Settings**, **Database Backup**, **Also copy every backup to** a second folder (a USB stick, another disk, or a Google Drive, OneDrive or Dropbox folder) so a dead disk or a stolen computer does not take every copy with it; the photos are copied there too, in a `photos` folder. To put a studio back, put back the database file and the `photos` folder.

## User guide

In the app under **Settings**, or in [`docs/USER-GUIDE.md`](docs/USER-GUIDE.md) and [`docs/user-guide/`](docs/user-guide/) (FR, IT, DE, ES, NL, PT, TH).

## Ideas and problems

Studio CRM is shaped by the studios that use it. [Open an issue](https://github.com/Poli-International/studio-crm/issues) or [contact us](https://poliinternational.com/contact-us/). Not all translations have been checked by native speakers yet: a sentence that reads wrong in your language is worth telling us about too.

## Development

```bash
npm test                      # unit tests
npm run test:click            # real clicks in Chrome or Edge: the daily jobs, then every button
npm run guide                 # rebuild public/guide/<lang>.html from docs/
node scripts/screenshots.mjs  # retake the screenshots in docs/screenshots
```

The click test (`tests/click/`) starts the app on a throwaway database, opens a real browser and uses the mouse. `flows.mjs` does the jobs a studio does every day (clients, staff, bookings, payments, exports, clock in, CSV import, forms on a kiosk tablet with every kind of answer), plus the awkward cases: two quick taps on Save, every screen at phone width, a restart with a form waiting on a tablet. `crawl.mjs` clicks every button it can reach and fails on one that does nothing, throws an error or is covered by something else; the release workflow does the same inside each tool. Before a release is published, each download is unpacked and started on Windows, macOS (Apple chip and Intel) and Linux with no Node.js on the PATH, and updates itself from Settings. A dead button or a failed update blocks the release.

Interface text is translated by `public/js/i18n-phrases.js` from `public/i18n/<lang>.json`, keyed on the exact English text.

## License

MIT, see [LICENSE](LICENSE).
