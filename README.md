# Elite Console (web)

The Elite team's console as a website: revenue, lead-to-enrollment conversion by
lead type, FUP conversion and the follow-up leads list, read live from the
Google Sheets in the viewer's browser. Nothing runs on anyone's PC.

* **Dashboard:** `index.html`
* **Follow-up leads:** `followups.html`

## Change owners or sheet links

Edit **`assets/config.js`** here on GitHub (pencil icon → *Commit changes*).
The site updates within a minute or two.

* **New month:** add the new *Elite Call Audits* sheet's **Leads** tab at the top of `audit`.
* Revenue rolls over by itself (Curr Month + Prev Month tabs).
* Every sheet must stay shared as **Anyone with the link → Viewer**.

## How the numbers are counted

* **Leads** — Elite Call Audits → Leads tab (category from its Category column), by Date.
  A lead counts once in each category it came in as; *Leads* in Grand Total counts each lead once.
  Rows with Stage **Not With Elite** are left out. Tabs without a Category column (November's
  All Stages Audits) take the category from the original lead sheets. Days no audit tab covers
  yet are counted from the original lead sheets.
* **Enrollment** — revenue sheet "New enrollment" rows, counted once, in the column of the
  revenue sheet's Source (Chat, Incoming, Email, Referral → Others, anything else → Priority).
* **Follow ups** — leads moved to *Follow Up For Closure* by the owner (each lead once).
* **Revenue** — *Retained revenue* of the owner's rows (new + balance payments).

The data code is in `assets/data.js`.

> This site is public: anyone with the link can open it.
