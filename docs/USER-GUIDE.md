# Studio CRM user guide

Studio CRM runs on one computer in your studio. Staff open it in a web browser on that computer or on any device on the studio network. Your data stays in a file on that computer. Nothing is sent to Poli International.

## Install and start

1. Download the Studio CRM ZIP for your computer (Windows, Mac or Linux) from the [Studio CRM page](https://poliinternational.com/studio-crm/). Node.js is already inside; there is nothing else to install.
2. Unzip it. Put the `studio-crm` folder where it can stay, for example in Documents.
3. Double-click **Start Studio CRM** (`Start Studio CRM.bat` on Windows, `Start Studio CRM.command` on a Mac, `./start-studio-crm.sh` on Linux). On a Mac, the first time, right-click it and choose **Open**.
4. Your browser opens on `http://localhost:3000`. Keep the window that opened while you use the CRM; closing it stops the CRM. Other devices use the computer's network address instead of `localhost`, with `:3000` at the end.

If you downloaded the source code instead, install Node.js 22 or newer, then run `npm install` once and `npm start`. Docker users: `docker compose up -d`.

**Updating:** when a new version is out, the version number at the bottom of the menu says **update available**. Open **Settings**, **Updates**, and click **Update now** (an administrator only). The CRM downloads the new version, backs up the database into `storage/backups`, tries the new version on a copy of your data, and only then installs it and restarts by itself; the page reloads. Your data stays in the `data` and `storage` folders and is never moved. If anything goes wrong, nothing is changed and the old version keeps running. The previous version is kept in the hidden `.update/previous` folder. Versions before 1.0.12 update by hand once: download the new ZIP, unzip it to a new folder, and copy your `data` and `storage` folders from the old folder into the new one.

To use a different port, set `PORT` in a `.env` file (copy `.env.example`).

## First run: demo data

A new install opens with demo clients, appointments, stock and staff, so you can try every screen. When you are ready for real work, click **Set up my studio** on the Dashboard. Five short steps ask for your studio details, the currency, your stations, your team, and a studio password and a second backup folder (both can wait). Then the demo records are deleted; the service list, categories and templates are kept. This cannot be undone.

## Language

Choose English, French, Italian, German, Spanish, Dutch, Portuguese (Brazil) or Thai from the language menu at the top. The Poli tools inside the CRM open in the same language where they offer it (tools without Thai open in English).

## Studio settings

Open **Settings** to enter your prices, deposit rule, tax (VAT) rate, touch-up policy and stock thresholds. The price estimator, quotes and invoices read these figures, so set them first. **Export CSV** downloads your price list; edit it and use **Import CSV** to load it back. You can also upload your studio logo; it appears in the top bar.

**Studio details and stations:** in **Settings**, **Studio details**, enter your studio's name, address, phone, email and health permit or licence number: every consent form shows them, on the computer and on the kiosk tablets. In **Stations**, add, rename or remove your stations (a tattoo room, a piercing room, a branding area...), give each a type and a usual artist. The booking form lists your stations, and booking an artist chooses the station they usually work at.

**Settings** lists its groups on the left: Studio, Stations, Money and tax, Email and messages, Forms, Tablets, Backup and updates, and Help; **Team and logins** opens the Team screen. On Clients, Calendar, Inventory and Finance the main action has its own button and the others are under **More**.

## Clients

**Clients** lists everyone with their contact details, allergies and medical notes, signed waivers and total spent. Use **New Client** to add one. Search filters the list as you type. **View Profile** opens the full record. In the profile, **Edit client** changes the details. **Archive** hides the client from the list and keeps their appointments, payments and signed forms. **Archived clients** shows the hidden clients, each with **Restore**. An administrator can open an archived client's profile and use **Erase data** to remove the person's data for good: the window lists what is removed, what is kept without the name, and until when signed forms are kept. The profile also lists appointments, staff notes, signed waivers, saved consent forms and photos of the work. To add many clients at once, open **Settings**, **Import Data** and paste a list whose first line is `name,email,phone,allergies,notes`. The **Signed** count includes consent forms signed on the tablet. In **Work and photos**, **Take or choose a photo** adds a picture from the device, or from its camera on a phone or tablet. **Healing follow-ups** lists the clients whose session was marked Completed in the last 90 days, grouped by days since the session, with **View Profile** and **Download PDF**. The list shows the clients with the newest activity first, 100 at a time: **Show more clients** adds the next ones, and the search looks through every client. The profile shows how many times the client cancelled or did not come.

In **Work and photos**, **Edit** corrects the title, category, description or the photo itself, and the lists above the photos show one category or change the order. **Add your own category…** keeps a new category for every client. **Hide** takes a photo, or a page in **Scans**, out of sight and out of the Gallery: **Show hidden** shows it again until the profile is closed. In **Staff notes**, a note marked **Important** has a red bar and comes first. In **Waivers**, an administrator can **Delete** a form signed as a test or by mistake: it cannot be brought back, and the activity log keeps which form it was.

**Aftercare:** in a client's profile, under **Aftercare**, choose the sheet (tattoo, piercing, fine line, PMU) and the appointment, then **Print and record aftercare**: the sheet prints with your studio's details and the client's name, and the CRM records which sheet was given, for which appointment, by whom and when. Each appointment shows whether aftercare was given. **Aftercare sheet** in Clients prints a sheet with no client name, and records nothing. Each sheet prints in the language chosen next to it. In **Settings**, **Aftercare sheets**, change any sheet's title, description and steps in each language, or add your own sheets; a language left empty prints the English.

**Piercings:** record each piercing on the visit, under **Lots used** (from **Today** on the Dashboard, or in the Calendar list): the placement, material, gauge, length or diameter, threading, the jewellery lot, and the downsize and check-up dates. The client's profile lists them all under **Piercings**. An administrator can click **Export data** in the profile to download everything the CRM holds on that person in one file, for a data-access request.

**Enquiries:** someone asks about a tattoo or a piercing but is not a client yet? Add them in **Enquiries** with a name and an email or a phone. Move them through the stages: Enquiry, Consultation (a date and a price estimate), Quote (the estimate, unless you change it), Deposit (asked and paid), or Lost with why. **Message for this stage** prepares the right message in their language, to send from your own email, WhatsApp or LINE. **Book appointment** makes them a client (the same one if their email or phone is already on file) and opens the booking form filled in; once it is saved, the enquiry moves to Booked.

## Staff

Click the staff button at the top right (it reads **Staff Login** until someone is selected) to see your team. **Add staff member** adds a person, **Edit** changes their details and **Remove** takes them off the team. **Select** shows that person's name in the top bar, so everyone can see who is at the screen. Once a studio password is set, each person can also have their own login and access level (see below). A new staff member can be chosen straight away wherever an artist is picked, for example when you book an appointment.

The **Team** screen (administrators) gathers the team list, the studio password, roles, team messages, shifts and rota, training and new artists.

**New artists:** before you give a piercer or tattooist a work area, assess them in **Team**, **New artists**. Add the candidate, then go through the five steps: the paper check (healed work in the portfolio, licence, certificates, the last studio's reference), the conversation (questions about the work, with your notes under each one), the practical test on an empty station, the scorecard and the trial. Some items are marked **MUST PASS**: the trial can start only when every one of them is passed and nothing is scored 1. If a must-pass item does not apply in your studio, set it aside for that candidate and write why: the reason stays on the record. Items scored 2 become the training goals of the trial. **Start trial (observe stage)** adds the person to your team list; the calendar then shows the next checkpoint and the end of the trial, and at each checkpoint you score the same areas again. At the end you accept the person or stop the trial, signed with a name, and **PDF** prints the whole assessment for your files. Write your studio's own piercing rules, one per placement, under **Studio rules**, and add your own questions under **Questions**. The CRM records and you decide: this is not legal or HR advice. It never asks about a candidate's health, and the only vaccination record it keeps is the date hepatitis B vaccination was offered. For someone you do not take on, choose the date after which you will delete their record.

**Calendar on the phone:** an administrator clicks **Calendar** next to a person in the team list to get their private calendar address. Add it as a subscribed calendar on an iPhone (Settings, Calendar, Accounts, Add Subscribed Calendar), on Android with a free app such as ICSx⁵, or in a computer's calendar: their bookings appear there and update while the device is on the studio Wi-Fi. Google Calendar's From URL does not work, because Google fetches it from the internet and the CRM stays on your network. Anyone who has the address sees that person's bookings: **New address** makes a new one and the old one stops working, **Stop** turns it off.

## Tablets, phones and the studio password

Other devices in the studio open the CRM with the address shown in the window that started it. A tablet or phone that needs the camera (the scanner) must use the address that starts with `https://` and ends with `:3443`. The first time, the browser warns that the connection is not private, because the certificate was made by your own computer: choose Advanced, then Continue. On the plain `http://` address everything works except the camera.

The first time the CRM starts, it asks you to create the **studio password**. Every computer, tablet and phone then signs in once with it. You can choose **Continue without a password** and set one later in **Team**, **Studio Password**. Without a password, the CRM opens only on the computer it runs on: tablets, phones and other computers need the studio password. If you forget it, create an empty file named `reset-password.txt` in the `data` folder and start the CRM again: this removes the studio password and all staff logins. The CRM then asks you to create a new password.

**Lock a device that is not used:** in **Team**, under the studio password, choose how long a device may stay unused (5, 10, 15 or 30 minutes) before it signs out by itself. The tablet kiosk is never locked: it has its own exit PIN.

**Staff logins and levels:** with the studio password set, open the staff list, click **Edit** on a person and choose an **Access level** and a **Login password** (at least 8 characters). From the first login on, the sign-in page asks **Who are you?**: each person picks their name and signs in with their own password. The studio password stays first on that list and still signs in as administrator; give yourself the **Administrator** level too if you want your own login. To change who is at the screen, click the name at the top, then **Sign out**: the next person signs in with their own password.

**Roles:** in **Team**, **Roles**, tick what each role may open and change: clients and bookings, stock and suppliers, sterilization and compliance, the shift rota, consent forms and aftercare sheets, money and reports, deleting records. Front desk and Staff are always there and start with what they could do before; **Add role** makes one of your own ("Sterilization", "Apprentice") and **Save roles** keeps the changes. A role without an area does not see its screen, and the CRM refuses its changes there. Only an **Administrator** changes Settings, the team, the logins and the roles. A role someone still has cannot be removed: give them another role first.

- **Front desk**: clients, appointments, waivers, payments, clocking in and out.
- **Staff**: everything front desk does, plus stock, suppliers, compliance records, aftercare, the rota and the consent form designs.
- **Administrator**: everything, including deleting records, the money reports, Settings, the team, logins, backups and imports.

Front desk and Staff do not see Finance and Settings. When someone tries something their level does not allow, the CRM says so and changes nothing. To remove a login, set the level to **No login**.

## Use the CRM outside the studio

Studio CRM runs on your studio's computer, and your client records stay there. On the studio's network, phones and tablets open it with the studio password. If you also want it on your phone **outside the studio**, the safe free way is a **Cloudflare Tunnel with Cloudflare Access**. We tested this set-up from outside the studio: without the right email and password, nothing could be read.

**Before you start:**

- Studio CRM **1.0.51 or newer** (**Settings**, **Updates**).
- A **studio password**, and a **login for each person** with the right level (**Settings**, **Staff**). Never open the CRM to the internet without them.
- The **idle lock** on (**Settings**: 5 to 30 minutes), so a phone that is lost or left open signs out by itself.
- A domain name (for example `yourstudio.com`) managed by **Cloudflare**. The Cloudflare account and the parts used here are free (Access is free for up to 50 people).

**1. Install the tunnel on the CRM computer:** in the Cloudflare dashboard, **Zero Trust**, **Networks**, **Tunnels**, **Create a tunnel** (type Cloudflared). Give it a name, choose your computer's system, and run the command it shows on the CRM computer. It installs `cloudflared` as a service, so the tunnel starts with the computer.

**2. Give the CRM an address:** in the same tunnel, **Public hostname**: a sub-address such as `crm.yourstudio.com`, service **HTTP**, URL `localhost:3000`. Leave the other settings as they are.

**3. Put Cloudflare Access in front (do not skip this):** **Zero Trust**, **Access**, **Applications**, **Add an application**, **Self-hosted**. Address: the one from step 2. Rule: **Allow**, **Emails**: the email of each person who may open the CRM from outside. Anyone else is stopped by Cloudflare before they reach your computer; the people on the list receive a code by email, then see the CRM's own sign-in.

**How often the email code is asked: your choice.** In the same application, **Session duration** says how long a phone stays let in after its code (from 15 minutes to 1 month). Choose it for your studio:

- **Only you, on your own phone:** 1 week or 1 month is fine.
- **Several people, or a phone that is shared or could be lost:** keep **24 hours** (the default).

The CRM's own sign-in and its idle lock stay on, whatever you choose.

**4. Try it:** on your phone, **on mobile data** (not the studio Wi-Fi), open `https://crm.yourstudio.com`: the email code first, then the CRM sign-in with your own login.

**Good to know:**

- **The tablet kiosk:** keep it on the studio's own network address (Settings shows it): no email code at all, only the kiosk password. Through Cloudflare it would ask for the email code too, at every session end.
- **Only Cloudflare:** the CRM knows Cloudflare's tunnel. Other ways to open it to the internet (port forwarding on the router, another proxy) are not supported: do not use them.
- **No "quick tunnel"** (`trycloudflare.com`) for everyday use: its address changes and there is no Access in front.
- **No cache rules** on the CRM's address in Cloudflare. The CRM already tells Cloudflare not to keep its data.
- **To stop:** delete the tunnel in Cloudflare, or stop the `cloudflared` service on the computer. The CRM is then back on the studio network only.

**Your clients' data and Cloudflare:** through a tunnel, the pages travel encrypted to Cloudflare, are decrypted there, and travel encrypted again to your phone. Cloudflare does not keep them, but it handles them. If your studio is in the European Union (GDPR) or another place with similar rules, Cloudflare becomes a **processor** of your clients' data: their Data Processing Addendum (DPA) is part of their terms, and your privacy notice should name them. If you do not want that, use the CRM on the studio network only.

## Appointments and scheduling

**New Appointment** books a single session with artist, station, price and deposit. For multi-session work, the **Auto Scheduler** looks up the artist's free slots on a chosen day and books up to six sessions a set number of weeks apart. The Dashboard shows today's figures, upcoming bookings, station status and low stock. The Calendar lists every booked appointment, the coming ones first. **Completed** marks a session as done, so it counts in **Session lengths**, and **Remove** deletes it. **Edit** on an appointment changes its time, artist, station, price, deposit or notes. When booking, type the client's name and pick them from the list, so the appointment appears in their profile. Tapping a save button twice quickly saves once. The list also shows each appointment's deposit and the amount still to pay (price minus deposit and payments). If the artist or the station already has an appointment at that time, the CRM asks before it books. The **Auto Scheduler** offers times inside the artist's shift on the **Shift Rota** for that day (a shift can end at midnight); an artist on the rota with no shift that day is offered none. In a client's profile, **Waivers**, **Sign a consent form** opens the consent forms.

The Calendar shows the day with one column per artist (or per station: click **Stations**), or the whole week with one column per day; **List** shows the list. Each appointment is a block as long as the session, coloured by its status; two bookings at the same time for one artist or station are marked with **!** and a red border. Click a free time to book it: the form opens with the date, the time and the artist filled in. Click an appointment to change it. **Today** on the Dashboard lists the day's appointments in time order with their steps (arrived, form signed, session done, paid, aftercare given, follow-up booked) and one button for the next one: **Arrived**, **Sign the form**, **Session done**, **Take payment**, **Give aftercare** or **Book follow-up**. If the client needs no other visit, press **No follow-up needed**.

**No show**, **Cancel appointment** and **Reschedule** are next to each appointment under **Today**, and in the appointment's window in the Calendar. No show and Cancel appointment free the time and keep the appointment in the client's history; the client then owes nothing for it. If there is a deposit, the CRM asks what happens to it: **Leave it as a credit** (shown on the client's profile and offered when you book them again), **Move it to another appointment**, **Refund it** or **Keep it**. **Deposit**, next to Undo, opens the question again. **Reschedule** opens the appointment: change the date and the deposit moves with it. **Undo** sets a completed, cancelled or missed appointment back.

## Digital waivers

Open the waiver form, pick the client from the list (their allergies are filled in), confirm the age check, and have the client sign on the pad. The waiver is saved with the signature image. It will not save without a client and a signature. Opened from a client's profile, the form already has that client chosen.

To have the client fill in a consent form on a tablet, open **Clients**, **Consent Form Builder**, **Preview Form**, then **Tablet Kiosk Mode**. The client answers one section per screen, signs on the last one and taps **Complete**. The form is saved with the signature and a PDF is downloaded. If no client was chosen first, a new client is created from the name, email, phone and date of birth on the form. Saved forms are in the client's profile under **Waivers**; **View answers** shows every answer. A form you edit in the form builder is saved with the studio data, so the tablet shows the same form as the computer you edited it on.

To keep a client inside the form when you step away, set a **Tablet Kiosk PIN** in **Settings**. Leaving Kiosk Mode then needs the PIN. When the client taps **Complete**, the kiosk checks that nothing is missing, saves the form and shows "Thank you, your form has been submitted" until a staff member enters the PIN. Signed waivers are in the client's profile under **Waivers**: **View waiver** shows the answers and the signature, and **Download PDF** saves a copy to print or keep.

**Kiosk tablets:** a tablet on a stand can do nothing but forms. In **Settings**, **Kiosk Tablets**, set a kiosk password (it needs the studio password). On the tablet, open the address shown there (it ends in `/kiosk`), sign in with the kiosk password and give the tablet a name; it then shows "Please wait". To send a form, open **Clients**, **Sign Waiver** on the client, choose the form, **Preview Form**, then **Send to kiosk**. The form opens on the tablet; when the client taps **Complete** it is saved to that client (under **Waivers**) and the tablet waits again. If you send while a form is still waiting, you can **Take back** the waiting one. A kiosk sign-in cannot open the CRM or read any client data. Turn on the tablet's full-screen or kiosk mode (for example Android screen pinning, or a kiosk browser) so the client stays on the page.

**Setting up a kiosk tablet, good to know:** the first time, the tablet warns that the connection is not private: tap **Advanced**, then **Proceed** (Chrome) or **Continue** (Edge). It is your own server; it made the certificate itself. If the warning keeps coming back, or a kiosk browser stops on it, use the `http://` address that **Settings** shows below it: no warning, but the forms cross your network unencrypted, so use it only on the studio's own Wi-Fi. Give the CRM computer a fixed address in your router ("DHCP reservation" or "static IP"), or the tablets lose it when its address changes. A tablet stays signed in, and a form waiting on it stays there, when the CRM is restarted.

**Clients under 18 and ID checks:** the CRM works out each client's age from their date of birth (from the record, the ID check, or a date of birth the client writes on a form). A client under 18 is marked **Under 18** in the client list, the profile and the booking form, and their forms need a parent or guardian signature: the CRM will not save or send a form without one (the **Minor Consent & Legal Guardian Authorization** template has it). If a client writes a date of birth under 18 on the tablet, the signed form is kept but marked in red, and the activity log says so. In the client's profile, **Record an ID check** keeps the type of ID and only its last 4 letters or digits, with who checked it and when; every form signed afterwards shows the age and the ID check, on screen and in the PDF.

**Scanner field:** in the form builder, add a **Scanner** field to a form and give its button your own words. On the form, the button scans a page from the scanner plugged into the computer that runs the CRM, from the desk or from a kiosk tablet; the page is kept with the form, and printed across the width of its PDF so it can be read. When the form is saved, each scanned page is also kept at full size on the CRM computer, in the folder storage/scans inside the Studio CRM folder, named with the date, the client and the DOC ID printed at the top of the form. The client's profile has a **Scans** tab with every page scanned on their forms: click a page to zoom in, or **Download** it. On Windows it uses the scanning built into Windows (WIA): if the scanner works with the Windows Scan app, it works here. On Linux it uses SANE. Not yet on a Mac.

## Messages: sent by your email, or prepared for you to send

Studio CRM can send appointment reminders, aftercare sheets and healing check-ins itself, from your studio's own email account. An administrator sets this up in **Settings**, **Email and reminders**: the email server, the sender address and password (for Gmail, an app password), the language for clients who have none, and which messages go out and when: the reminder a number of hours before the appointment, the aftercare sheet a number of hours after a completed session, the check-in a number of days after the session. **Send me a test** sends a message to your sender address. Each message goes once, in the client's language (choose it in the client's form under **Language for messages**). A client with no email, or whose **Email reminders and aftercare** box is not ticked, is listed on the Dashboard under **To send today**, with WhatsApp, LINE and email links already written: click **Sent** once you have sent it. An email the server refused is listed there too, with the reason. Nothing is sent while the demo studio is shown.

Two more messages can be switched on there. **Deposit request** sends your payment link (Stripe, Square, PayPal or a bank QR page) to clients with a booking that has an estimated price and no deposit paid yet; it stops once a **Deposit paid** amount is entered on the appointment. **Downsize reminder** writes to a client a few days before the downsize date recorded on their piercing.

When you prepare an aftercare email, a reminder or a supplier order, a **Message ready** panel appears. Click **Email**, **WhatsApp** or **LINE** to open it in your own app with the text filled in, then press send there, or click **Copy**.

## Stock, scanner and purchase orders

**Inventory** tracks quantities, lots, expiry dates and suppliers. Items at or below their reorder level count as low stock. The **Stock items** list shows every item with its quantity, reorder level, lot, expiry and supplier; search by name, item code or supplier. **+ Add item** adds one by hand and **Edit** changes it. **Suppliers** lists your suppliers: **+ Add supplier** and **Edit**. Purchase orders are emailed to the supplier's order email, so check it.

**Lots and recall** (on the Inventory screen) keeps each delivery's lot number and expiry: **+ Receive a lot** adds the quantity to stock, and the item shows the newest lot. Record what was used on each visit with **Lots used** (from Today on the Dashboard, or in the Calendar list): choose the item, the lot and how many, and they come out of stock; **Remove** puts a mistake back. **Recall** on a lot lists every client it was used on, with their phone and email, to export as CSV or print, for example when a supplier recalls a lot. The lot number typed on a stock item is in the list too.

The scanner in **Log Activity** uses the device camera. Scan an item code or lot number to see the item, or a `CLIENT-<number>` code to open a client. You can also scan a code from a photo. Unknown codes are listed under **Error Logs**.

**Purchase Order** lists your suppliers and their low-stock items, creates a PO number, downloads a PDF and prepares the order email.

## Gallery

**Portfolio Works** holds photos of finished work, linked to the client and artist. **Flash Sheets** holds designs with their size, sitting time, price and deposit; a blank price shows as POA. Group designs into sheets, drag them into the order you want, and print a sheet or a counter price list. **Claim** reserves a design for a client from your list, with the date; **Make Available** cancels the reservation. A **Repeatable** design can be booked again and again and counts its bookings. **Export CSV** lists what sold. **Share** prepares a message for WhatsApp, LINE, X or email; the phone's share sheet can include the photo.

## Money and staff

The **Tip Calculator** splits a tip 80% artist, 15% apprentice, 5% desk and records it. Staff clock in and out with the shift button. Exports give you the activity log, low stock, shifts and session durations as CSV or PDF. On the Calendar, **Staff Shifts & Rota** shows whether a person is on shift, and the **Shift Rota** lists planned shifts: choose a person, a date and the hours, then **Add shift**. **Export Shift Roster** and, in Inventory, **Export Manifest** save a CSV or PDF file in your Downloads folder. In **Finance**, **Record Payment** records a payment: the client, the amount and how they paid. **Deposit Ledger** lists the deposits taken when appointments were booked. Type the client's name: a client on file is suggested, and any other name is kept as a walk-in. **Recent payments** lists the last 20 payments.

On the **Finance** screen, **For your accountant** downloads one month of completed payments and refunds, with refunds as negative amounts: a spreadsheet (CSV) that opens in Excel or Google Sheets, or a file for QuickBooks or Sage. Last month is chosen for you.

**Balance still owed**: when a client pays only part of a visit, type what they pay in **Record a payment**. The window shows what will still be owed and asks for the day the rest is due. The balance then shows in red at the top of the client's profile, under **Today** from that day until it is paid, and in **Still owed** on the **Finance** screen. **Take payment** records the rest; **Cancel the debt** (Money access only) lets it go. **Deposits** entered on an appointment are recorded in Finance by the CRM itself. A client who still owes from an earlier visit is flagged in red when you book them again or open their enquiry. A **balance reminder** can also go to the client by itself: tick it in Settings, Email and reminders. It goes on the day the rest is due, then again every few days (7 unless you change it), three times at most, and stops once it is paid. Clients without email are on To send today instead.

**Month report** (Finance screen) shows a month's takings per artist, appointments, no-shows and cancellations, the clients seen and how many booked again, the top services and what was spent on purchase orders. Download it as a PDF or a CSV. Last month is chosen for you.

**Counter sales:** to sell aftercare or jewellery at the desk, open **Counter sales**, scan the item's code (or type its name and press Enter), check how many and the price, choose the client or leave it as a walk-in, choose how it was paid and press **Take payment**. The stock goes down, the payment is recorded with the others, and you can **Print receipt** or **Email receipt**. At the end of the day, enter the float you started with and the cash in the drawer: **Save the count** says whether it matches the day's cash payments, or how much is over or short.

**Booth rent and pay terms:** at the end of **Finance**, **Terms** says how each person is paid: a commission (their share in percent) or a booth rent (an amount every week or month, from the date the first rent is due). For each renter the CRM shows what is due, what is late and since when; **Rent paid** records a payment (it also goes into the money ledger as studio income), and **Statement** prints every rent and payment with the balance. A new rent counts from the next period. In **Tools**, the Booth Rent vs Commission calculator can fill in an artist's real terms.

## Compliance records

The **closing checklist** records which items were done, the supervisor, the autoclave cycle number and your notes. The **Autoclave records** list sterilisation cycle records, and the Dashboard warns about stock past its expiry date. These are your own records: check your local health authority's rules for what you must keep.

The **Incident log** (on the Compliance screen) records a needlestick or sharps injury, a client reaction such as an allergy or fainting, or a complaint: the date and time, the client and staff member, what happened, what was done and any follow-up. Entries are kept as written, like a paper log. Information that comes later goes under the entry with **Add a follow-up note**, dated; the notes are in the exports too. Export the log as CSV or PDF for an inspector or your insurance.

The **Fire safety log** (on the Compliance screen) keeps the monthly checks of the smoke and CO detectors and of the fire extinguishers, and the yearly extinguisher inspection by a qualified inspector: **+ Record a check**, then what was checked, the date and time, who checked, and whether everything works (a problem needs a note of what was done). Checks are kept as written. Once the log is used, each check falls due under **Today** on the Dashboard: a month after the last one, the inspection a year after. **Download the fire safety PDF** makes the fire safety pack for the dates you choose: the checks, and when each is next due. It is separate from the inspector pack.

**Licences and documents** (on the Compliance screen) keeps what the studio must hold and keep valid: the studio licence or health permit, each artist's licence, the business licence, insurance, the clinical waste contract, booth renter agreements, and each staff member's Hepatitis B vaccination or signed refusal. **+ Add a document**: the kind, who it is for, the number, the dates, and a copy, a photo or a PDF, kept with the backups. A renewal is a new entry: the latest counts and the older ones stay as history. Each one shows under **Today** on the Dashboard 30 days before it expires.

**Your own checks** (in the fire safety log, at the bottom) adds any check your rules ask for, such as the first-aid kit or the eyewash station: a name and how often (every week, month, 3 or 6 months, or year). It falls due under **Today** from the day it is added, is recorded like a fire check and goes into the fire safety pack. **Stop this check** ends the reminders and keeps what was recorded. **Inspection day: am I ready?**, next to the inspector pack, says whether the studio is ready: red for a missing studio licence or anything overdue, amber for what is worth doing (insurance, a staff member without a Hepatitis B record, what falls due soon). It downloads the inspector pack and the fire safety pack for the dates chosen.

**Record keeping** (Compliance records): choose how long a client's records are kept after their last visit (2 to 10 years, or not set). Privacy rules such as the GDPR ask that records are not kept for ever. The clients past that time show under **Today** as records to review; **Clients to review** lists them, with their last visit, and opens each one: archive the client, then use **Erase data**. In the fire safety log, when the AI is switched on, **Fill in with AI** turns a sentence, typed or dictated with the microphone of your keyboard, into what was checked and the result, for you to check before saving.

**Compliance records** (Compliance screen) gathers what the Autoclave, Sharps Disposal, BBP Training and Machine Maintenance tools record: sterilisation cycles and spore tests (with the CRM's own autoclave records, in one list), sharps containers, staff training and machine services. They are saved on the CRM computer and in its backups. What falls due shows there and under **Today** on the Dashboard: a spore test a week after the last one, a training certificate in the 30 days before it expires, a machine service in the 14 days before it is due. **Inspector pack** makes one PDF for the dates you choose: cycles, spore tests, sharps, training, machine services, lots and incidents. Clients' names are left out unless you tick the box. The Autoclave tool no longer fills an empty log with sample records, and the samples it made before are removed. Tick **Aftercare sheets given** to add the aftercare sheets given in those dates (date, sheet, procedure, who gave it).

## Poli tools

The **Tools** screen opens the Poli International tools (aftercare schedules, consent form builder, gauge converter, price estimator and more) inside the CRM.

Type in **Search the tools** to find a tool by its name or what it does. **Pin** puts up to 5 tools at the top of the screen, under **Pinned**, in this browser. On a client's record, **Tools for this client** opens the Aftercare Schedule Generator, Tattoo Price Estimator, Healing Tracker, Allergy Patch Test, Ear Stretching Timeline or Migration Risk tool with the client named on its title bar. **Save to client**, at the bottom of the tool, keeps the result as a note in the client's **Notes**. The Equipment ROI Calculator takes the studio's currency, and the Studio Pricing Benchmark the market region that goes with it.

To make a stencil for a client, open their record, go to **Work and photos** and press **Make a stencil**. The Tattoo Stencil Calculator opens on its photo-to-stencil converter: choose a photo or drawing, set the print width in millimetres, then press **Save to client**. The stencil is kept in **Work and photos** with its true print size, and the tool's **Download true-size PDF** prints it at that size. Print the tool's test ruler once to check that your printer does not shrink it.

The tools open in the CRM's language. What a tool keeps (sharps containers, training records, machine services, autoclave cycles and spore tests, expenses, ink lots, the stock register, supplier certificates, healing logs, caliper readings, stretching plans, ink formulas, the inspection checklist) is saved on the CRM computer: it is in the backups and on every device. The expenses in the Tax Deduction Tracker are only for logins with Finance. What a browser kept before version 1.0.58 is added the first time that browser opens the tool.

Each tool card has a coloured band along its top, and the tool's window the same band on its title bar, so you can tell its family at a glance: striped indicator tape for sterilisation and compliance, the anodised colours for piercing and jewelry, stencil violet for tattoo and ink, form lines for clients and health, and ledger paper for the studio business.

The **Ink regulation checkers** group has one checker for each region: the USA (MoCRA and California Proposition 65), Europe (REACH) and Southeast Asia (Thailand, in Thai too). Each answers for its own region only.

## Backups

The studio's records are in `data/studio_crm.sqlite` (or the path set in `SQLITE_DB_PATH`) and its photos are files in `storage/photos/`. To back up the studio by hand, copy both. **Back up now** in **Settings** writes a copy of the database to `storage/backups/`. The CRM also saves a copy there every day and keeps the last 30 days. In **Settings**, **Database Backup**, **Also copy every backup to** a second folder (a USB stick, another disk, or a Google Drive, OneDrive or Dropbox folder) so a dead disk or a stolen computer does not take every copy with it; the photos are copied there too, in a `photos` folder. To put a studio back, put back the database file and the `photos` folder.

## AI with your own key (optional)

The CRM works fully without AI. With a key from an AI provider, it can also write drafts. You pay the provider directly, usually a fraction of a cent a draft; Poli International sees nothing and charges nothing.

1. In **Settings**, open **AI (your own key)**. Choose the provider (Claude is the default; Gemini, OpenAI, a model on this computer with Ollama or LM Studio, and others are in the list), paste the key, and set a **Monthly spending cap**. When the cap is reached, the AI stops until the next month.
1. Press **Try it**: the AI answers with a short greeting in the CRM's language.
1. Switch on the features you want. Beside each switch, the screen says what it sends.
1. **Model for reading documents** (optional): leave it empty to use the model above, or choose another, for example a more accurate one for poor photos. **List the models** shows the names your key can use, and the screen says which to choose for each provider.
1. Write your prices and opening hours in the box below the switches. The drafts use only those for prices and hours.

**Write with AI** is on an enquiry and on a client's record. Choose what to write (a reply to a message you paste from Instagram, Facebook, WhatsApp, LINE or email, a reminder, a deposit request...). The CRM never sends the AI the person's name, email or phone; only what you paste goes as it is. Read the draft, change it, then press **Use this**: it opens in the message panel, to send from your own email, WhatsApp or LINE.

**How do I...?** is at the top of **Help**: type a question about the CRM, and the AI answers from this guide only.

**Read with AI** turns a photo or a PDF into records: in **Inventory**, **Read an invoice with AI** makes each line of a supplier invoice or delivery note a stock line with its lot number and expiry (a line that matches an item you have is added to it, the others become new items); in **Team**, **Read a certificate with AI** adds a team member's training with its expiry date, so the reminder comes by itself; in **Compliance**, **Read a printout with AI** adds an autoclave cycle to the sterilisation log, with its own date. The values appear beside the picture: check each one, change what is wrong, then press **Save**. Nothing is saved before, and the photo is not kept.

In the **Tattoo Ink Ingredient Decoder**, the **US Tattoo Ink Checker** and the **Southeast Asia Tattoo Ink Checker**, **Read with AI** at the top reads a photo of an ink label or a safety data sheet; in the **Tax Deduction Tracker** it reads a receipt. Check the text beside the picture, then press **Put in the tool**: the ingredients go into the checker's box and the receipt into the expense form. The checker still gives its own verdict, and the expense is added only when you choose its category and add it.

**Ask the records** on the Dashboard answers questions such as "who had lot 2311-B", "downsizes due this month", "Mali's appointments next week", "stock running low", "lots out of date soon", "what compliance is due" or "enquiries still waiting". The AI only chooses which of these questions you asked and the dates or names in it; the CRM finds the answer in your records and shows first what it understood, so a wrong guess is easy to see. The AI never sees a record, and everyone sees only what their role may already read. On the **Month report** (Finance), **In plain words** writes a short summary of the month's figures against the month before; the CRM refuses a summary with a number that is not in the report.

**Tidy with AI** appears under the client note, the session notes, the piercing notes and the appointment notes once a note box is in use: dictate or type freely, press it, and the note comes back in short clear sentences; **Undo** puts yours back. Only the note is sent, and the CRM refuses a tidied note with a number that was not in yours. In **Settings, Aftercare sheets**, choose a language and press **Translate with AI**: the English sheet comes back translated, unsaved, for you to check. A saved AI translation is marked "not checked by a native speaker" on the printed and e-mailed sheet until someone ticks **Checked by a native speaker**. On a **new enquiry**, paste the person's message from Instagram, WhatsApp or e-mail and press **Fill with AI**: the name, contact details, language and what they want are filled in for you to check and save. A name, e-mail or phone that is not in the message is left empty.

**Read with AI** now also works in five more tools: the **REACH SVHC Checker** (an ink label or safety data sheet into its bulk check), the **Material Certification Checker** (the words printed on a jewellery packet or mill certificate, which the tool then judges), the **BBP Training Tracker** (a certificate into its form), the **Machine Maintenance Logbook** (a repair invoice into a service entry) and the **Sharps Disposal Tracker** (a collection note into the container's collection window: open it first with Record Collection). **Say it in words**, at the top of the **Tattoo Price Estimator**, the **Coverage Calculator**, the **Needle Selector** and the **Power Supply Troubleshooter**, sets the tool from a sentence such as "half sleeve, Japanese, full colour, senior artist". The AI can only choose among the tool's own settings and leaves alone what you did not say; the tool does its own calculation, and you check every setting.

The key stays on the CRM computer, sealed in the database: phones, tablets and browsers never see it. **Forget the key** removes it. **This month** lists each AI call with its cost, never what was written. Only an administrator can change the AI settings.
