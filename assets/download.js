/* Elite Console — "Download" button: saves the tables as a CSV file that opens in Excel. */
(function () {
  "use strict";
  const q = v => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = rows => "﻿" + rows.map(r => r.map(q).join(",")).join("\r\n");
  function save(name, rows) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv(rows)], { type: "text/csv;charset=utf-8" }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const p = v => (v === null || v === undefined ? "" : v + "%");
  const tag = d => `${d.start}_to_${d.end}`;

  window.EliteDownload = {
    dashboard(d) {
      const T = d.lead_types, rows = [];
      rows.push([`Elite Console — ${d.start} to ${d.end}`]);
      rows.push([]);
      rows.push(["LEAD TO ENROLLMENT CONVERSION"]);
      rows.push(["Owner", ...T.flatMap(t => [`${t} Leads`, `${t} Enrolled`, `${t} Conv.`]), "Total Leads", "Total Enrolled", "Total Conv."]);
      for (const r of d.conversion.rows.concat([d.conversion.total]))
        rows.push([r.owner, ...T.flatMap(t => [r.types[t].assign, r.types[t].enroll, p(r.types[t].conv)]), r.total.unique, r.total.enroll, p(r.total.conv)]);
      rows.push([]);
      rows.push(["FUP CONVERSION"]);
      rows.push(["Owner", "Follow up", "Enrollment", "Conversion"]);
      for (const r of d.fup.rows.concat([d.fup.total])) rows.push([r.owner, r.fup, r.enroll, p(r.conv)]);
      rows.push([]);
      rows.push(["REVENUE BY OWNER"]);
      rows.push(["Owner", "New enrollments", "Balance payments", "New revenue", "Balance revenue", "Total revenue"]);
      for (const r of d.revenue.rows.concat([d.revenue.total])) rows.push([r.owner, r.new, r.balance, r.new_revenue, r.balance_revenue, r.revenue]);
      if (d.stages && window.EliteData) {
        for (const split of d.stages.splits) {
          const pv = window.EliteData.stagePivot(d.stages, split, "");
          if (!pv.rows.length) continue;
          rows.push([]);
          rows.push([`PRESENT STAGE BY SOURCE — ${split.toUpperCase()} (leads by Assigned On in LeadSquared)`]);
          rows.push([split, "Total", ...pv.stages]);
          for (const r of pv.rows.concat([pv.total])) rows.push([r.source, r.total, ...pv.stages.map(g => r.by[g] || 0)]);
        }
      }
      if (d.calling && d.calling.leads.length && window.EliteData) {
        const cs = window.EliteData.callingSummary(d.calling, "", d.owners);
        rows.push([]);
        rows.push(["WATI & COURSE CLOSURE CALLING"]);
        rows.push(["Owner", "Leads", "Called today", "Not called today", "Dials today", "LSQ dials", "Avg LSQ dials", "Never dialled", "Enrolled", ...cs.stages]);
        for (const r of cs.rows.concat([cs.total])) rows.push([r.owner, r.leads, r.called, r.not_called, r.dials_today, r.lsq_dials,
          r.avg_lsq === null ? "" : r.avg_lsq, r.never, r.enrolled, ...cs.stages.map(g => r.by[g] || 0)]);
        rows.push([]);
        rows.push(["WATI & COURSE CLOSURE LEADS"]);
        rows.push(["Date", "Type", "Owner", "Name", "Phone", "Present stage", "LSQ dials", "Calls today", "Enrolled"]);
        for (const l of d.calling.leads) rows.push([l.date, l.type, l.owner, l.name, l.phone, l.stage, l.lsq, l.today, l.enrolled ? "Yes" : "No"]);
      }
      rows.push([]);
      rows.push(["ENROLLMENTS"]);
      rows.push(["Date", "Owner", "Type", "Student", "Course", "Source", "Amount"]);
      for (const r of d.enrollments) rows.push([r.date, r.owner, r.type, r.name, r.course, r.source, r.amount]);
      save(`Elite_Console_${tag(d)}.csv`, rows);
    },
    followups(d) {
      const rows = [["Owner", "Lead", "Phone", "Email", "Source", "Moved from", "Moved to FUP on", "Current stage",
        "Stage changed by", "Stage date", "Days in stage", "Phone call counter", "Last called", "Enrolled", "Enrolled on", "Course", "Comment", "Prospect ID"]];
      for (const r of d.rows) rows.push([r.owner, r.name, r.phone, r.email, r.source, r.from_stage, r.fup_date, r.stage, r.stage_by,
        r.stage_date, r.days_in_stage, r.calls, r.last_called, r.enrolled ? "Yes" : "No", r.enrolled_on, r.course, r.comment, r.pid]);
      save(`Elite_Followups_${tag(d)}.csv`, rows);
    },
  };
})();
