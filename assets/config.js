/*
 * Elite Console — settings.
 * Edit this file on GitHub (pencil icon → Commit changes) to change owners or
 * sheet links. The website picks up the change within a minute or two.
 *
 * Every sheet must stay shared as "Anyone with the link → Viewer".
 * A sheet link is written as { id: "<the long id in the link>", gid: "<the number after gid=>" }.
 */
window.ELITE_CONFIG = {
  team: "Elite",

  // Owners shown on the console, in this order.
  owners: [
    "Faisal Bashir", "Pratishta Yadav", "Priya Singh", "Rawshid Amin Khan", "Rohit Agarwal",
    "Shaziya Khan", "Sonali Singh", "Suhail Showkat", "Swati Jha", "Piyush Singh",
  ],

  // Other spellings the sheets use:  "wrong spelling": "Right Name"
  aliases: {
    "Pratishata": "Pratishta Yadav",
    "Rawsheed": "Rawshid Amin Khan",
  },

  refreshMinutes: 5,

  // "Fetch from LSQ" button: the web app URL of the Elite LSQ Assigned Leads sheet's script (Deploy → Web app).
  lsqSyncUrl: "",

  sheets: {
    // Combined Revenue Sheet (2026-27): Curr Month + Prev Month tabs.
    revenue: [
      { id: "1fFdwIWzS_JOcDLQ8ZP0BlNUm__OTW2vT99JB9hDukJA", gid: "1398111871" },
      { id: "1fFdwIWzS_JOcDLQ8ZP0BlNUm__OTW2vT99JB9hDukJA", gid: "465366398" },
    ],

    // Leads given — Elite Call Audits, one link per month (newest first).
    // December: Leads tab (has a Category column). November: All Stages Audits tab.
    // NEXT MONTH: add the new month's Leads tab at the top of this list.
    audit: [
      { id: "1Ww1jflJhfwKHjP6PCXA4JEINuDNZFCqLFhhPOawnqkU", gid: "1456079805" },
      { id: "1YRt02JIvSDhOjDxusOFlp-0VTTJagiFkJlDCqdXxXcU", gid: "0" },
    ],

    // FUP / stage-change log: Sheet1 (very large — read with a date filter) and Present day stages.
    fup: { id: "1v_ull28r-ryWHT5eIJkkpvOXyW5336v9FXwmZfEbAew", gid: "0" },
    fupToday: { id: "1v_ull28r-ryWHT5eIJkkpvOXyW5336v9FXwmZfEbAew", gid: "1374498339" },

    // Present stage by source — "Elite LSQ Assigned Leads" sheet, LSQ Assigned tab.
    // Filled from LeadSquared (leads by Assigned On) by the sheet's Apps Script every 30 minutes.
    lsq: { id: "1E4uq-NuB2Xeqx_7PV6zv-Sc2ew_uEshDpsZSi48H5vg", gid: "0" },
    // Present stage of each lead — same sheet, "LSQ Stages" tab, filled from LeadSquared by the sheet's
    // script (menu Elite LSQ). The console matches it to its leads by phone number.
    lsqStages: { id: "1E4uq-NuB2Xeqx_7PV6zv-Sc2ew_uEshDpsZSi48H5vg", gid: "105" },
    // Wati Calling + Course Closure leads — Elite Call Audits sheet, "Console Other Leads" tab
    // (combines its Wati Leads and Course Closure Leads tabs; Owner = present owner from MTD Data).
    // NEXT MONTH: point this at the new month's Console Other Leads tab.
    other: { id: "1Ww1jflJhfwKHjP6PCXA4JEINuDNZFCqLFhhPOawnqkU", gid: "990001" },
    // Today's calls page — Elite Call Audits sheet, "Current Day Call Log" tab (Ozonetel, today's calls).
    // NEXT MONTH: point this at the new month's Current Day Call Log tab.
    callLog: { id: "1Ww1jflJhfwKHjP6PCXA4JEINuDNZFCqLFhhPOawnqkU", gid: "697385701" },

    // Original lead sheets — give the category for audit tabs without one (November),
    // and the leads for any day no audit tab covers yet.
    hp: { id: "1rMkcaLBki5vyNRkl-RAz9gCNp4O20wD1Ku5Cdi4Bd_M", gid: "0" },
    // SQE Community – Elite Team Leads (Zoho, Unique leads tab), pulled into this Google Sheet by IMPORTDATA.
    sqe: { id: "19eDxlYlC4QS1pOojiz2iv2zjwmFNSlQ4_wUVGCzg5ps", gid: "0" },
    // Priority leads – Master sheet (Combined + Incoming_leads tabs). Turned off because the sheet
    // is no longer shared publicly. To use it again, share it as "Anyone with the link → Viewer"
    // and remove the two // below.
    // cer: { id: "1_McSSR9c37327IZ3m5c0lfg7ObCTl6MyOyMlbDlep_4", gid: "591755391" },
    // incoming: { id: "1_McSSR9c37327IZ3m5c0lfg7ObCTl6MyOyMlbDlep_4", gid: "1507068629" },
  },
};
