/*
 * Elite Console — data engine.
 * Reads the Google Sheets straight from the browser and works out every number
 * on the console. Same rules as the original Python console.
 */
(function () {
  "use strict";
  const CFG = window.ELITE_CONFIG;
  const LEAD_TYPES = ["Priority", "Chat", "Incoming", "Email", "SQE", "Wati Calling", "Course Closure", "Others"];
  const OTHER_TYPES = ["Wati Calling", "Course Closure"];     // counted from the "Other Leads" tab
  const ORDER = ["Chat", "Incoming", "Email", "SQE", "Priority", "Others"];
  const FUP_STAGE = "follow up for closure";
  const GS = "https://docs.google.com/spreadsheets/d/";

  // ------------------------------------------------------------------ helpers
  const norm = s => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const phone10 = v => { const d = String(v ?? "").replace(/\D/g, ""); return d.length >= 10 ? d.slice(-10) : ""; };
  const pct = (n, d) => (d ? Math.round(10000 * n / d) / 100 : null);
  const money = v => { const n = parseFloat(String(v ?? "").replace(/[^\d.\-]/g, "")); return isFinite(n) ? n : 0; };

  /** dd/mm/yyyy or d/m/yyyy or dd-mm-yyyy (optionally followed by a time) → "yyyy-mm-dd" or "". */
  function day(v) {
    const raw = String(v ?? "").trim();
    if (/^\d{5}(\.\d+)?$/.test(raw)) {            // spreadsheet serial date, e.g. 46370.79
      const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(+raw) * 864e5);
      return t.toISOString().slice(0, 10);
    }
    const first = raw.split(" ")[0];
    const m = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/.exec(first);
    if (!m) return "";
    const d = +m[1], mo = +m[2];
    if (d < 1 || d > 31 || mo < 1 || mo > 12) return "";
    return `${m[3]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  /** "dd/mm/yyyy hh:mm:ss" → sortable "yyyy-mm-dd hh:mm:ss". */
  function stamp(v) {
    const s = String(v ?? "").trim(), d = day(s);
    if (!d) return "";
    const t = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s.slice(s.indexOf(" ") + 1));
    return d + " " + (t ? `${t[1].padStart(2, "0")}:${t[2]}:${t[3] || "00"}` : "00:00:00");
  }
  const inRange = (d, a, b) => !!d && d >= a && d <= b;

  function parseCSV(t) {
    const rows = []; let row = [], f = "", q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
      else if (c !== "\r") f += c;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    return rows;
  }

  /** A table: { h: [header names], r: [rows] } with lookups by column name. */
  function table(rows) {
    const h = (rows[0] || []).map(x => String(x).trim());
    return { h, r: rows.slice(1).filter(r => r.some(x => String(x).trim() !== "")) };
  }
  /** Index of the first column named like one of `names` (exact, then prefix; case-insensitive). */
  function col(t, ...names) {
    if (!t) return -1;
    const low = t.h.map(x => x.toLowerCase());
    for (const n of names) { const i = low.indexOf(n.toLowerCase()); if (i >= 0) return i; }
    for (const n of names) { const i = low.findIndex(x => x.startsWith(n.toLowerCase())); if (i >= 0) return i; }
    return -1;
  }
  const cell = (r, i) => (i >= 0 ? String(r[i] ?? "") : "");

  // ------------------------------------------------------------------ loading
  const cache = new Map();          // url -> {at, promise}
  const TTL = 3 * 60 * 1000;

  async function getText(url, label, force) {
    const hit = cache.get(url);
    if (hit && !force && Date.now() - hit.at < TTL) return hit.promise;
    const p = fetch(url).then(async r => {
      const t = await r.text();
      if (!r.ok || /^\s*<(!doctype|html)/i.test(t))
        throw new Error(`${label} could not be read. Make sure it is shared as "Anyone with the link → Viewer".`);
      return t;
    });
    cache.set(url, { at: Date.now(), promise: p });
    p.catch(() => cache.delete(url));
    return p;
  }
  const exportUrl = s => `${GS}${s.id}/export?format=csv&gid=${s.gid}`;

  async function readSheet(s, label, force) {
    return table(parseCSV(await getText(exportUrl(s), label, force)));
  }

  /** The FUP log's Sheet1 is very large: ask Google for only the rows from `fromDay` on. */
  async function readFupLog(s, fromDay, force) {
    const label = "the FUP sheet";
    const meta = await getText(`${GS}${s.id}/gviz/tq?tqx=out:json&headers=1&gid=${s.gid}&tq=${encodeURIComponent("select * limit 1")}`, label, force);
    const json = JSON.parse(meta.slice(meta.indexOf("{"), meta.lastIndexOf("}") + 1));
    const cols = json.table.cols.map(c => ({ id: c.id, label: String(c.label || "").trim() }));
    const want = ["Timestamp", "ProspectID", "FirstName", "EmailAddress", "Phone", "Source", "Old_Contact_Stage",
      "New_Contact_Stage", "Phone call counter", "Last Called Date", "Stage Changed By", "Comments", "Date"];
    const pick = want.map(w => cols.find(c => c.label.toLowerCase() === w.toLowerCase())).filter(Boolean);
    const dateCol = cols.find(c => c.label.toLowerCase() === "date");
    if (!dateCol || pick.length < 5) throw new Error("The FUP sheet's columns have changed — the follow-up count could not be read.");
    const tq = `select ${pick.map(c => c.id).join(",")} where ${dateCol.id} >= date '${fromDay}'`;
    const csv = await getText(`${GS}${s.id}/gviz/tq?tqx=out:csv&headers=1&gid=${s.gid}&tq=${encodeURIComponent(tq)}`, label, force);
    return table(parseCSV(csv));
  }

  async function loadAll(start, force) {
    const S = CFG.sheets, errors = [];
    const safe = (p) => p.catch(e => { errors.push(e.message || String(e)); return null; });
    const many = (list, label) => Promise.all((list || []).map((s, i) =>
      safe(readSheet(s, list.length > 1 ? `${label} (link ${i + 1})` : label, force))));
    const [revenue, audit, fup, fupToday, hp, cer, incoming, sqe, lsq, other, lsqStages] = await Promise.all([
      many(S.revenue, "The revenue sheet"),
      many(S.audit, "The Elite Call Audits sheet"),
      S.fup ? safe(readFupLog(S.fup, start, force)) : null,
      S.fupToday ? safe(readSheet(S.fupToday, "The FUP 'Present day stages' tab", force)) : null,
      S.hp ? safe(readSheet(S.hp, "The High Priority leads sheet", force)) : null,
      S.cer ? safe(readSheet(S.cer, "The Chat/Email leads sheet", force)) : null,
      S.incoming ? safe(readSheet(S.incoming, "The Incoming leads sheet", force)) : null,
      S.sqe ? safe(readSheet(S.sqe, "The SQE leads sheet", force)) : null,
      S.lsq ? safe(readSheet(S.lsq, "The Elite LSQ Assigned Leads sheet", force)) : null,
      S.other ? safe(readSheet(S.other, "The Other Leads tab (Wati Calling, Course Closure)", force)) : null,
      S.lsqStages ? safe(readSheet(S.lsqStages, "The LSQ Stages tab", force)) : null,
    ]);
    // One-way keys (SHA-256) of the source sheets' emails, to match leads to LeadSquared by email when the number doesn't match.
    const emailKey = new Map();
    if (lsqStages && sqe && window.crypto && crypto.subtle) {
      const cEm = col(sqe, "Email");
      const ems = cEm < 0 ? [] : [...new Set(sqe.r.map(r => String(r[cEm] ?? "").trim().toLowerCase()).filter(e => e.includes("@")))];
      await Promise.all(ems.map(async e => {
        const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e));
        emailKey.set(e, [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""));
      }));
    }
    return { data: { revenue: revenue.filter(Boolean), audit: audit.filter(Boolean), fup, fupToday, hp, cer, incoming, sqe, lsq, other, lsqStages, emailKey }, errors };
  }

  // ------------------------------------------------------------------ owners
  function ownerMatcher(owners, aliases) {
    const exact = new Map(owners.map(o => [norm(o), o]));
    const al = new Map(Object.entries(aliases || {}).map(([k, v]) => [norm(k), v]));
    const firsts = {};
    owners.forEach(o => { const f = norm(o).split(" ")[0]; (firsts[f] = firsts[f] || []).push(o); });
    const memo = new Map();
    return name => {
      const k = norm(name);
      if (memo.has(k)) return memo.get(k);
      let hit = exact.get(k) || al.get(k) || null;
      if (!hit && k && !["#na", "#n/a", "na"].includes(k) && !k.includes(" ") && firsts[k] && firsts[k].length === 1) hit = firsts[k][0];
      if (hit && !owners.includes(hit)) hit = exact.get(norm(hit)) || null;
      memo.set(k, hit);
      return hit;
    };
  }

  const leadType = t => { const s = norm(t); return s === "chat" ? "Chat" : s === "email" ? "Email" : "Others"; };
  const anyType = t => {
    const s = norm(t);
    if (s.includes("priority")) return "Priority";
    if (s.includes("chat")) return "Chat";
    if (s.includes("incoming")) return "Incoming";
    if (s.includes("email")) return "Email";
    return "Others";
  };
  const enrollmentType = src => {
    const s = norm(src);
    if (s.includes("sqe")) return "SQE";
    if (s.includes("chat")) return "Chat";
    if (s.includes("incoming")) return "Incoming";
    if (s.includes("email") || s.includes("e-mail")) return "Email";
    if (s.includes("referral")) return "Others";
    return "Priority";
  };

  // ------------------------------------------------------------------ dashboard numbers
  function build(data, start, end) {
    const owners = CFG.owners, match = ownerMatcher(owners, CFG.aliases), team = CFG.team;
    const warnings = [];
    const assign = {}, enroll = {}, revenue = {}, fup = {}, unique = {};
    owners.forEach(o => {
      assign[o] = Object.fromEntries(LEAD_TYPES.map(t => [t, 0]));
      enroll[o] = Object.fromEntries(LEAD_TYPES.map(t => [t, 0]));
      revenue[o] = { new: 0, balance: 0, revenue: 0, balance_revenue: 0 };
      fup[o] = 0; unique[o] = new Set();
    });
    const days = {};
    const dayRow = d => (days[d] = days[d] || { date: d, leads: 0, enrollments: 0, revenue: 0, fup: 0 });
    { // a bar for every day of short ranges
      const a = new Date(start + "T00:00:00"), b = new Date(end + "T00:00:00");
      if ((b - a) / 864e5 <= 92) for (let x = new Date(a); x <= b; x.setDate(x.getDate() + 1)) dayRow(isoOf(x));
    }

    // --- which type each phone came in as, per day (from the original lead sheets)
    const sameDay = new Map(), anyDay = new Map();
    const learn = (t, cPh, cDt, typeOf) => {
      if (!t || cPh < 0 || cDt < 0) return;
      for (const r of t.r) {
        const p = phone10(r[cPh]); if (!p) continue;
        const d = day(r[cDt]), ty = typeOf(r);
        const k = p + "|" + d;
        if (!sameDay.has(k)) sameDay.set(k, new Set()); sameDay.get(k).add(ty);
        if (!anyDay.has(p)) anyDay.set(p, new Set()); anyDay.get(p).add(ty);
      }
    };
    const { hp, cer, incoming } = data;
    if (hp) learn(hp, col(hp, "Phone Number", "Phone"), col(hp, "Timestamp", "Assigned on Date"), () => "Priority");
    if (cer) { const cT = col(cer, "Type"); learn(cer, col(cer, "Lead_Phone_Number", "Phone"), col(cer, "Date"), r => leadType(r[cT])); }
    if (incoming) learn(incoming, col(incoming, "Phone Number", "Phone"), col(incoming, "Call Date", "Date"), () => "Incoming");
    const category = (k, d) => {
      const pool = sameDay.get(k + "|" + d) || anyDay.get(k) || new Set(["Priority"]);
      return ORDER.find(t => pool.has(t));
    };

    // --- leads given: Elite Call Audits (Leads / All Stages Audits tabs)
    const covered = new Set();
    const seenLead = new Set();
    const auditRows = [];
    for (const t of data.audit) {
      const cO = col(t, "Owner"), cD = col(t, "Date"), cN = col(t, "Lead Number", "Number"),
        cC = col(t, "Category"), cS = col(t, "Stage");
      if (cO < 0 || cD < 0 || cN < 0) { warnings.push("An Elite Call Audits tab is missing the Owner, Date or Lead Number column."); continue; }
      for (const r of t.r) {
        const d = day(r[cD]);
        if (d && String(r[cO] ?? "").trim()) covered.add(d);
        if (!inRange(d, start, end)) continue;
        const o = match(r[cO]); if (!o) continue;
        if (cS >= 0 && norm(r[cS]) === "not with elite") continue;
        const k = phone10(r[cN]) || String(r[cN] ?? "").trim();
        const c = cC >= 0 ? String(r[cC] ?? "").trim() : "";
        auditRows.push({ o, d, k, t: c ? anyType(c) : category(k, d) });
      }
    }
    auditRows.sort((a, b) => a.d.localeCompare(b.d));
    for (const x of auditRows) {
      const key = x.k + "|" + x.t;                    // once in each category it came in as
      if (seenLead.has(key)) continue;
      seenLead.add(key);
      assign[x.o][x.t]++; dayRow(x.d).leads++; unique[x.o].add(x.k);
    }

    // --- days no audit tab covers yet: count from the original lead sheets
    const takenRows = [];                         // every lead counted below, for the LSQ stage table
    const take = (rows) => {
      takenRows.push(...rows);
      const seen = new Set();
      rows.sort((a, b) => a.d.localeCompare(b.d));
      for (const x of rows) {
        const key = x.o + "|" + x.t + "|" + x.k;
        if (seen.has(key)) continue; seen.add(key);
        assign[x.o][x.t]++; dayRow(x.d).leads++; unique[x.o].add(x.k);
      }
    };
    const uncovered = d => inRange(d, start, end) && !covered.has(d);
    if (hp) {
      const cO = col(hp, "Lead Assigned to"), cD = col(hp, "Assigned on Date", "Timestamp"),
        cP = col(hp, "Prospect ID", "ProspectID"), cPh = col(hp, "Phone Number", "Phone");
      const rows = [], seenP = new Set();
      for (const r of hp.r) {
        const d = day(cell(r, cD)), o = match(cell(r, cO));
        if (!o || !uncovered(d)) continue;
        const pid = cell(r, cP); if (pid && seenP.has(o + pid)) continue; seenP.add(o + pid);
        rows.push({ o, d, t: "Priority", k: phone10(cell(r, cPh)) || pid || Math.random() });
      }
      take(rows);
    }
    if (cer) {
      const cO = col(cer, "Owner"), cD = col(cer, "Date"), cT = col(cer, "Type"),
        cPh = col(cer, "Lead_Phone_Number", "Phone"), cM = col(cer, "Email");
      const rows = [];
      for (const r of cer.r) {
        const d = day(cell(r, cD)), o = match(cell(r, cO));
        if (!o || !uncovered(d)) continue;
        rows.push({ o, d, t: leadType(cell(r, cT)), k: phone10(cell(r, cPh)) || norm(cell(r, cM)) || Math.random() });
      }
      take(rows);
    }
    if (incoming) {
      const cO = col(incoming, "Owner"), cD = col(incoming, "Call Date", "Date"), cPh = col(incoming, "Phone Number", "Phone");
      const rows = [];
      for (const r of incoming.r) {
        const d = day(cell(r, cD)), o = match(cell(r, cO));
        if (!o || !uncovered(d)) continue;
        rows.push({ o, d, t: "Incoming", k: phone10(cell(r, cPh)) || cell(r, cPh) || Math.random() });
      }
      take(rows);
    }

    // --- SQE leads (SQE Community sheet, Unique leads tab): always counted from their own sheet
    if (data.sqe) {
      const t = data.sqe, cO = col(t, "Current Caller", "Owner"), cD = col(t, "Last Assigned At", "Assigned On", "Date"),
        cN = col(t, "Lead Number", "Phone"), cPh = col(t, "Phone"), cS = col(t, "Contact Stage", "Stage"),
        cPid = col(t, "ProspectID", "Prospect ID"), cEm = col(t, "Email");
      if (cO < 0 || cD < 0) warnings.push("The SQE leads sheet is missing 'Current Caller' or 'Last Assigned At'.");
      else {
        const rows = [];
        for (const r of t.r) {
          const d = day(r[cD]); if (!inRange(d, start, end)) continue;
          const o = match(r[cO]); if (!o) continue;
          if (cS >= 0 && norm(r[cS]) === "not with elite") continue;
          rows.push({ o, d, t: "SQE", k: phone10(cell(r, cPh)) || cell(r, cN).trim() || Math.random(),
            pid: cPid >= 0 ? cell(r, cPid).trim() : "", em: cEm >= 0 ? cell(r, cEm).trim().toLowerCase() : "" });
        }
        take(rows);
      }
    }

    // --- Wati Calling and Course Closure leads (Other Leads tab): always counted from their own lists
    const otherByPhone = new Map();                 // phone -> [{d, t}] for matching enrollments
    const otherEnrolled = new Map();                // phone -> type, for every audit lead at stage "Course Enrolled"
    const auditEnrolls = [];                        // audit leads in the period at stage "Course Enrolled"
    const callLeads = [];                           // Wati / Course Closure leads with their calling status
    if (data.other) {
      const t = data.other, cT = col(t, "Type"), cD = col(t, "Date"), cO = col(t, "Owner"), cPh = col(t, "Phone"),
        cSt = col(t, "Lead stage", "Present stage"), cLsq = col(t, "LSQ dials"), cTd = col(t, "Calls today"), cNm = col(t, "Name");
      if (cT < 0 || cD < 0 || cO < 0 || cPh < 0) warnings.push("The Other Leads tab is missing 'Type', 'Date', 'Owner' or 'Phone'.");
      else {
        const rows = [];
        for (const r of t.r) {
          const ty = OTHER_TYPES.find(x => norm(x) === norm(r[cT])); if (!ty) continue;
          const d = day(r[cD]), p = phone10(r[cPh]);
          if (p && d) { if (!otherByPhone.has(p)) otherByPhone.set(p, []); otherByPhone.get(p).push({ d, t: ty }); }
          const isEnr = cSt >= 0 && norm(r[cSt]) === "course enrolled";
          if (isEnr && p) otherEnrolled.set(p, ty);
          if (!inRange(d, start, end)) continue;
          const o = match(r[cO]); if (!o) continue;
          if (isEnr) auditEnrolls.push({ o, d, t: ty, p, name: cell(r, cNm).trim() });
          rows.push({ o, d, t: ty, k: p || cell(r, cPh).trim() || Math.random() });
          callLeads.push({ type: ty, date: d, owner: o, phone: p || cell(r, cPh).trim(), name: cell(r, cNm).trim(),
            stage: cell(r, cSt).trim() || "(no stage)", lsq: cLsq >= 0 ? cell(r, cLsq).trim() : "",
            today: Number(cell(r, cTd)) || 0 });
        }
        take(rows);
      }
    }
    /** The Wati / Course Closure list a number was on most recently, on or before `d`. */
    const otherTypeOf = (p, d) => {
      const hits = (otherByPhone.get(p) || []).filter(x => x.d <= d).sort((a, b) => b.d.localeCompare(a.d));
      return hits.length ? hits[0].t : null;
    };

    // --- revenue & enrollments
    const enrollRows = [], unmatched = {};
    for (const t of data.revenue) {
      const cCaller = col(t, "Caller name"), cD = col(t, "Date"), cE = col(t, "Enrollment"), cS = col(t, "Source"),
        cTeam = col(t, "Team Name", "Team"), cA = col(t, "Retained revenue", "Fee paid", "Total fees paid"),
        cName = col(t, "Name"), cCourse = col(t, "Course"), cPhone = col(t, "Contact No", "Contact_No");
      if (cCaller < 0 || cD < 0 || cE < 0) { warnings.push("A revenue tab is missing 'Caller name', 'Date' or 'Enrollment'."); continue; }
      for (const r of t.r) {
        const d = day(r[cD]); if (!inRange(d, start, end)) continue;
        const o = match(r[cCaller]);
        if (!o) {
          if (cTeam >= 0 && team && norm(r[cTeam]) === norm(team)) {
            const n = String(r[cCaller] ?? "").trim() || "(blank)"; unmatched[n] = (unmatched[n] || 0) + 1;
          }
          continue;
        }
        const kind = norm(r[cE]), amt = money(cell(r, cA));
        if (kind === "new enrollment") {
          let ty = enrollmentType(cell(r, cS));
          revenue[o].new++; dayRow(d).enrollments++;
          // Wati Calling / Course Closure enrollments are counted from the Elite Call Audits sheet (Lead stage
          // "Course Enrolled"), below. A revenue row for one of those numbers is not counted again in another column.
          const ph = phone10(cell(r, cPhone));
          if (!otherEnrolled.has(ph)) {
            enroll[o][ty]++;
            enrollRows.push({ date: d, owner: o, type: ty, name: cell(r, cName), course: cell(r, cCourse), source: cell(r, cS), amount: amt });
          }
        } else if (kind.includes("balance")) {
          revenue[o].balance++; revenue[o].balance_revenue += amt;
        }
        revenue[o].revenue += amt; dayRow(d).revenue += amt;
      }
    }

    // Wati Calling / Course Closure enrollments: audit leads in the period at stage "Course Enrolled", by lead date
    // and present owner. Course and amount come from the revenue sheet's "New enrollment" row for the number, if any.
    {
      const revByPhone = new Map();
      for (const t of data.revenue) {
        const cPh = col(t, "Contact No", "Contact_No"), cE = col(t, "Enrollment"), cD = col(t, "Date"), cS = col(t, "Source"),
          cC = col(t, "Course"), cA = col(t, "Retained revenue", "Fee paid", "Total fees paid");
        if (cPh < 0 || cE < 0) continue;
        for (const r of t.r) if (norm(r[cE]) === "new enrollment") {
          const p = phone10(r[cPh]); if (p && !revByPhone.has(p))
            revByPhone.set(p, { date: day(r[cD]), course: cell(r, cC), source: cell(r, cS), amount: money(cell(r, cA)) });
        }
      }
      const seenE = new Set();
      for (const x of auditEnrolls) {
        const key = x.o + "|" + x.t + "|" + x.p; if (seenE.has(key)) continue; seenE.add(key);
        enroll[x.o][x.t]++;
        const rv = revByPhone.get(x.p);
        enrollRows.push({ date: rv && rv.date ? rv.date : x.d, owner: x.o, type: x.t, name: x.name,
          course: rv ? rv.course : "", source: rv ? rv.source + " · audit: Course Enrolled" : "Audit sheet: Course Enrolled (not in revenue sheet)",
          amount: rv ? rv.amount : 0 });
      }
    }
    // --- follow ups
    {
      const seen = new Set(), rows = [];
      for (const t of [data.fup, data.fupToday]) {
        if (!t) continue;
        const cB = col(t, "Stage Changed By"), cS = col(t, "New_Contact_Stage"), cD = col(t, "Date"), cP = col(t, "ProspectID", "Phone");
        if (cB < 0 || cS < 0 || cD < 0) { warnings.push("The FUP sheet is missing 'Stage Changed By', 'New_Contact_Stage' or 'Date'."); continue; }
        for (const r of t.r) {
          if (norm(r[cS]) !== FUP_STAGE) continue;
          const d = day(r[cD]); if (!inRange(d, start, end)) continue;
          const o = match(r[cB]); if (!o) continue;
          rows.push({ o, d, p: cell(r, cP) });
        }
      }
      rows.sort((a, b) => a.d.localeCompare(b.d));
      for (const x of rows) {
        const key = x.o + "|" + x.p; if (x.p && seen.has(key)) continue; seen.add(key);
        fup[x.o]++; dayRow(x.d).fup++;
      }
    }

    // --- assemble
    const convRows = [], totA = {}, totE = {};
    LEAD_TYPES.forEach(t => { totA[t] = 0; totE[t] = 0; });
    for (const o of owners) {
      const row = { owner: o, types: {} };
      for (const t of LEAD_TYPES) {
        const a = assign[o][t], e = enroll[o][t]; totA[t] += a; totE[t] += e;
        row.types[t] = { assign: a, enroll: e, conv: pct(e, a) };
      }
      const la = sum(Object.values(assign[o])), le = sum(Object.values(enroll[o])), lu = unique[o].size;
      row.total = { assign: la, unique: lu, enroll: le, conv: pct(le, lu) };
      convRows.push(row);
    }
    const ga = sum(Object.values(totA)), ge = sum(Object.values(totE)), gu = sum(owners.map(o => unique[o].size));
    const convTotal = { owner: "Total", types: Object.fromEntries(LEAD_TYPES.map(t => [t, { assign: totA[t], enroll: totE[t], conv: pct(totE[t], totA[t]) }])),
      total: { assign: ga, unique: gu, enroll: ge, conv: pct(ge, gu) } };

    const fupRows = owners.map(o => ({ owner: o, fup: fup[o], enroll: revenue[o].new, conv: pct(revenue[o].new, fup[o]) }));
    const tf = sum(fupRows.map(r => r.fup)), te = sum(fupRows.map(r => r.enroll));

    const revRows = owners.map(o => { const r = revenue[o]; return { owner: o, new: r.new, balance: r.balance,
      revenue: round2(r.revenue), balance_revenue: round2(r.balance_revenue), new_revenue: round2(r.revenue - r.balance_revenue) }; })
      .sort((a, b) => b.revenue - a.revenue);
    const revTotal = { owner: "Total" };
    ["new", "balance", "revenue", "balance_revenue", "new_revenue"].forEach(k => revTotal[k] = round2(sum(revRows.map(r => r[k]))));

    if (Object.keys(unmatched).length)
      warnings.push(`Revenue rows for team ${team} with a caller not on the owner list: ` +
        Object.entries(unmatched).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} (${v})`).join(", ") +
        ". Add them to the owner list in assets/config.js if they belong here.");

    enrollRows.sort((a, b) => (b.date + b.owner).localeCompare(a.date + a.owner));

    // Wati / Course Closure calling status: mark leads that have enrolled (any revenue "New enrollment" on or after the lead date)
    const enrolledOn = new Map();
    for (const t of data.revenue) {
      const cPh = col(t, "Contact No", "Contact_No"), cE = col(t, "Enrollment"), cD = col(t, "Date");
      if (cPh < 0 || cE < 0 || cD < 0) continue;
      for (const r of t.r) if (norm(r[cE]) === "new enrollment") {
        const p = phone10(r[cPh]), d = day(r[cD]); if (p && d && (!enrolledOn.has(p) || d < enrolledOn.get(p))) enrolledOn.set(p, d);
      }
    }
    callLeads.forEach(l => { const e = enrolledOn.get(phone10(l.phone)); l.enrolled = norm(l.stage) === "course enrolled" || !!(e && e >= l.date); });
    callLeads.sort((a, b) => (b.date + a.owner).localeCompare(a.date + b.owner));
    const calling = { types: OTHER_TYPES, leads: callLeads };

    const stages = data.lsqStages ? lsqStageLeads(data.lsqStages, auditRows.concat(takenRows), warnings, data.emailKey, match) : stageLeads(data.lsq, start, end, match, warnings);
    return {
      stages, calling,
      start, end, owners, lead_types: LEAD_TYPES,
      kpis: { revenue: revTotal.revenue, enrollments: ge, balance_payments: revTotal.balance, leads: gu, lead_rows: ga,
        lead_conv: pct(ge, gu), fup: tf, fup_conv: pct(te, tf), top: revRows[0] && revRows[0].revenue > 0 ? revRows[0].owner : null },
      conversion: { rows: convRows, total: convTotal },
      fup: { rows: fupRows, total: { owner: "Total", fup: tf, enroll: te, conv: pct(te, tf) } },
      revenue: { rows: revRows, total: revTotal },
      days: Object.keys(days).sort().map(k => days[k]),
      enrollments: enrollRows, warnings,
    };
  }

  // ------------------------------------------------------------------ present stage by source
  // Leads from the "LSQ Assigned" tab (LeadSquared, by Assigned On), Elite owners only, one row per lead.
  const STAGE_SPLITS = ["Lead category", "Report Type", "Campaign", "Funnel", "Enquired course"];

  /** Present stage of the console's leads (Elite Call Audits etc., in the period), from the LSQ Stages tab.
   *  Matched by Prospect ID (when the source sheet has it), else the 10-digit phone number (country code dropped),
   *  else the email (compared as one-way SHA-256 keys, so no email is stored in the sheet). */
  function lsqStageLeads(t, auditRows, warnings, emailKey, match) {
    const cPh = col(t, "Phone"), cSt = col(t, "Present stage"), cO = col(t, "LSQ owner"), cN = col(t, "Lead name"),
      cF = col(t, "Fetched at (IST)", "Fetched at"), cM = col(t, "Modified On (IST)"), cPid = col(t, "Prospect ID"), cEk = col(t, "Email key");
    if (cPh < 0 || cSt < 0) { warnings.push("The LSQ Stages tab is missing 'Phone' or 'Present stage'."); return null; }
    const byPh = new Map(), byPid = new Map(), byEk = new Map(); let fetched = "", rowsN = 0;
    const add = (m, k, v) => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
    for (const r of t.r) {
      if (!fetched && cF >= 0) fetched = cell(r, cF).trim();
      const v = { stage: cell(r, cSt).trim() || "(no stage)", owner: cO >= 0 ? cell(r, cO).trim() : "", name: cN >= 0 ? cell(r, cN).trim() : "",
        modified: cM >= 0 ? cell(r, cM).trim() : "" };
      const p = phone10(cell(r, cPh)), pid = cPid >= 0 ? cell(r, cPid).trim() : "", ek = cEk >= 0 ? cell(r, cEk).trim() : "";
      if (p || pid) rowsN++;
      add(byPh, p, v); add(byPid, pid, v); add(byEk, ek, v);
    }
    // newest LeadSquared change first ("dd/mm/yyyy hh:mm" → sortable)
    const modKey = s => { const m = String(s || "").match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/); return m ? m[3] + m[2] + m[1] + m[4] + m[5] : ""; };
    const seen = new Set(), leads = [];
    for (const x of auditRows) {
      const ek = x.em && emailKey ? emailKey.get(x.em) : "";
      const hits = (x.pid && byPid.get(x.pid)) || byPh.get(x.k) || (ek && byEk.get(ek)) || [];
      const h = hits.slice().sort((a, b) => modKey(b.modified).localeCompare(modKey(a.modified)))[0];
      // Present owner = the lead's owner in LeadSquared now, when that is an Elite owner; otherwise the owner it was assigned to.
      const now = h && match ? match(h.owner) : "";
      const owner = now || x.o;
      const key = owner + "|" + x.t + "|" + x.k; if (seen.has(key)) continue; seen.add(key);   // once per owner and source
      leads.push({ owner, Owner: owner, assigned: x.o, date: x.d, phone: x.k, name: h ? h.name : "", "Lead category": x.t,
        lsq_owner: h ? h.owner : "", modified: h ? h.modified : "", stage: h ? h.stage : "Not found in LSQ" });
    }
    return { lsq: true, splits: ["Lead category", "Owner"], leads, fetched_at: fetched, lsq_rows: rowsN };
  }

  function stageLeads(t, start, end, match, warnings) {
    if (!t) return null;
    const ix = { ph: col(t, "Phone"), pid: col(t, "Prospect ID"), o: col(t, "Owner"), d: col(t, "Assigned date", "Assigned On"),
      st: col(t, "Present stage") };
    const splitIx = Object.fromEntries(STAGE_SPLITS.map(s => [s, col(t, s)]));
    if (ix.o < 0 || ix.d < 0 || ix.st < 0) {
      warnings.push("The LSQ Assigned tab is missing 'Owner', 'Assigned date' or 'Present stage'.");
      return null;
    }
    const seen = new Set(), leads = [];
    for (const r of t.r) {
      const d = day(r[ix.d]); if (!inRange(d, start, end)) continue;
      const o = match(r[ix.o]); if (!o) continue;
      const key = cell(r, ix.pid).trim() || phone10(cell(r, ix.ph)); if (key && seen.has(key)) continue; seen.add(key);
      const lead = { owner: o, date: d, stage: cell(r, ix.st).trim() || "(no stage)" };
      for (const s of STAGE_SPLITS) lead[s] = cell(r, splitIx[s]).trim() || "(blank)";
      leads.push(lead);
    }
    return { splits: STAGE_SPLITS, leads };
  }

  /** Owner rows for the Wati / Course Closure calling card. `type` "" = both. */
  function callingSummary(calling, type, owners) {
    const leads = (calling ? calling.leads : []).filter(l => !type || l.type === type);
    const stCount = new Map(); leads.forEach(l => stCount.set(l.stage, (stCount.get(l.stage) || 0) + 1));
    const stages = [...stCount.keys()].sort((a, b) => stCount.get(b) - stCount.get(a) || a.localeCompare(b));
    const one = (owner, mine) => {
      const lsqTot = sum(mine.map(l => Number(l.lsq) || 0));
      return { owner, leads: mine.length, called: mine.filter(l => l.today > 0).length, not_called: mine.filter(l => !l.today).length,
        dials_today: sum(mine.map(l => l.today)), lsq_dials: lsqTot, avg_lsq: mine.length ? round2(lsqTot / mine.length) : null,
        never: mine.filter(l => !(Number(l.lsq) > 0)).length, enrolled: mine.filter(l => l.enrolled).length,
        by: Object.fromEntries(stages.map(g => [g, mine.filter(l => l.stage === g).length])) };
    };
    const rows = owners.map(o => one(o, leads.filter(l => l.owner === o))).filter(r => r.leads);
    return { type: type || "", stages, rows, total: one("Total", leads), leads };
  }

  /** Rows = values of `split`, columns = present stages, both ordered by count. */
  function stagePivot(stages, split, owner) {
    const leads = (stages ? stages.leads : []).filter(l => !owner || l.owner === owner);
    const cnt = new Map(), stTot = new Map(), srcTot = new Map();
    for (const l of leads) {
      const s = l[split] || "(blank)", g = l.stage;
      cnt.set(s + "\u0000" + g, (cnt.get(s + "\u0000" + g) || 0) + 1);
      stTot.set(g, (stTot.get(g) || 0) + 1); srcTot.set(s, (srcTot.get(s) || 0) + 1);
    }
    const byCount = m => [...m.keys()].sort((a, b) => m.get(b) - m.get(a) || a.localeCompare(b));
    const cols = byCount(stTot), rowsK = byCount(srcTot);
    const rows = rowsK.map(s => ({ source: s, total: srcTot.get(s), by: Object.fromEntries(cols.map(g => [g, cnt.get(s + "\u0000" + g) || 0])) }));
    return { split, owner: owner || "", stages: cols, rows,
      total: { source: "Total", total: leads.length, by: Object.fromEntries(cols.map(g => [g, stTot.get(g)])) } };
  }

  // ------------------------------------------------------------------ follow-up leads page
  function buildFollowups(data, start, end, today) {
    const owners = CFG.owners, match = ownerMatcher(owners, CFG.aliases), warnings = [];
    const tables = [data.fup, data.fupToday].filter(Boolean);
    if (!tables.length) return { rows: [], summary: [], stages: [], total: { owner: "Total", total: 0, by: {}, enrolled: 0, stale: 0 }, owners, warnings: ["The FUP sheet could not be read."], start, end };
    const log = [];
    for (const t of tables) {
      const c = n => col(t, n);
      const ix = { ts: c("Timestamp"), pid: c("ProspectID"), name: c("FirstName"), mail: c("EmailAddress"), ph: c("Phone"),
        src: c("Source"), old: c("Old_Contact_Stage"), stage: c("New_Contact_Stage"), calls: c("Phone call counter"),
        last: c("Last Called Date"), by: c("Stage Changed By"), cm: c("Comments"), d: c("Date") };
      if (ix.pid < 0 || ix.stage < 0 || ix.by < 0 || ix.d < 0) { warnings.push("The FUP sheet is missing columns the follow-up page needs."); continue; }
      for (const r of t.r) {
        const pid = cell(r, ix.pid).trim(); if (!pid) continue;
        const d = day(cell(r, ix.d));
        log.push({ pid, d, ts: stamp(cell(r, ix.ts)) || (d + " 00:00:00"), o: match(cell(r, ix.by)), by: cell(r, ix.by),
          stage: cell(r, ix.stage).trim(), from: cell(r, ix.old), name: cell(r, ix.name), mail: cell(r, ix.mail),
          ph: cell(r, ix.ph), src: cell(r, ix.src), calls: cell(r, ix.calls), last: cell(r, ix.last), cm: cell(r, ix.cm) });
      }
    }
    log.sort((a, b) => a.ts.localeCompare(b.ts));
    const latest = new Map(), picked = new Map();
    for (const x of log) {
      latest.set(x.pid, x);
      if (norm(x.stage) === FUP_STAGE && x.o && inRange(x.d, start, end)) picked.set(x.pid, x);
    }
    const enrolled = new Map();
    for (const t of data.revenue) {
      const cPh = col(t, "Contact No", "Contact_No"), cE = col(t, "Enrollment"), cD = col(t, "Date"), cC = col(t, "Course");
      if (cPh < 0 || cE < 0) continue;
      for (const r of t.r) if (norm(r[cE]) === "new enrollment") { const p = phone10(r[cPh]); if (p) enrolled.set(p, { date: cell(r, cD), course: cell(r, cC) }); }
    }
    const rows = [];
    for (const [pid, x] of picked) {
      const now = latest.get(pid), lastDay = now.d || x.d;
      const enr = enrolled.get(phone10(x.ph)) || enrolled.get(phone10(now.ph));
      rows.push({ owner: x.o, pid, name: x.name, phone: x.ph, email: x.mail, source: x.src, from_stage: x.from, fup_date: x.d,
        stage: now.stage || "—", stage_by: now.by, stage_date: lastDay,
        days_in_stage: lastDay ? Math.round((new Date(today + "T00:00:00") - new Date(lastDay + "T00:00:00")) / 864e5) : null,
        calls: now.calls, last_called: now.last, comment: String(now.cm || x.cm || "").slice(0, 400),
        enrolled: !!enr, enrolled_on: enr ? enr.date : "", course: enr ? enr.course : "" });
    }
    rows.sort((a, b) => (b.fup_date + b.owner).localeCompare(a.fup_date + a.owner));
    const stages = [...new Set(rows.map(r => r.stage))].sort((a, b) => ((norm(a) !== FUP_STAGE) - (norm(b) !== FUP_STAGE)) || a.localeCompare(b));
    const stale = r => norm(r.stage) === FUP_STAGE && !r.enrolled && (r.days_in_stage || 0) >= 3;
    const summary = owners.map(o => {
      const mine = rows.filter(r => r.owner === o);
      return { owner: o, total: mine.length, by: Object.fromEntries(stages.map(s => [s, mine.filter(r => r.stage === s).length])),
        enrolled: mine.filter(r => r.enrolled).length, stale: mine.filter(stale).length };
    });
    const total = { owner: "Total", total: rows.length, by: Object.fromEntries(stages.map(s => [s, sum(summary.map(r => r.by[s]))])),
      enrolled: sum(summary.map(r => r.enrolled)), stale: sum(summary.map(r => r.stale)) };
    return { start, end, owners, rows, stages, summary, total, warnings };
  }

  // ------------------------------------------------------------------ public
  function sum(a) { return a.reduce((x, y) => x + y, 0); }
  function round2(n) { return Math.round(n * 100) / 100; }
  function isoOf(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
  const nowText = () => new Date().toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

  // colour for the SQE column (the pages' stylesheets predate it)
  if (typeof document !== "undefined") {
    const st = document.createElement("style");
    st.textContent = ".g-SQE{background:#d4efe9} .g-WatiCalling{background:#dcf5d3} .g-CourseClosure{background:#f9dde6}";
    document.head.appendChild(st);
  }

  window.EliteData = {
    async dashboard(start, end, force) {
      const { data, errors } = await loadAll(start, force);
      return Object.assign(build(data, start, end), { errors, generated_at: nowText() });
    },
    async followups(start, end, force) {
      const { data, errors } = await loadAll(start, force);
      return Object.assign(buildFollowups(data, start, end, isoOf(new Date())), { errors, generated_at: nowText() });
    },
    stagePivot, callingSummary,
    // exposed for checking
    _internal: { callingSummary, day, stamp, phone10, parseCSV, table, col, build, buildFollowups, ownerMatcher, stageLeads, stagePivot },
  };
})();
