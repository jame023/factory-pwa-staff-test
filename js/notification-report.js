const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;

// A notification opens its stored snapshot, never a recomputed current total.
export function notificationReport(row) {
  if (!['daily_report', 'weekly_report'].includes(row?.kind)) throw new Error('รายการนี้ไม่ใช่รายงานสรุป');
  const report = row.data?.report;
  if (!report || typeof report !== 'object' || Array.isArray(report) || !report.categories ||
      typeof report.categories !== 'object' || Array.isArray(report.categories)) throw new Error('แจ้งเตือนนี้ไม่มีฉบับรายงานที่บันทึกไว้');
  const from = report.source?.from || row.data?.from;
  const to = report.source?.to || row.data?.to;
  if (!validDate(from) || !validDate(to) || from > to ||
      (row.kind === 'daily_report' && from !== to) ||
      (row.kind === 'weekly_report' && (Date.parse(to) - Date.parse(from)) / 86400000 > 6) ||
      (row.data?.from && row.data.from !== from) || (row.data?.to && row.data.to !== to)) throw new Error('ช่วงวันที่ของรายงานที่บันทึกไว้ไม่ถูกต้อง');
  for (const value of Object.values(report.categories)) {
    if (value != null && (typeof value !== 'object' || Array.isArray(value))) throw new Error('ข้อมูลหมวดงานในรายงานที่บันทึกไว้ไม่ถูกต้อง');
  }
  if (!['attendance','leave','calendar','workSessions','screen','production','delivery','overtime']
    .some(key => report.categories[key] && typeof report.categories[key] === 'object' && !Array.isArray(report.categories[key]))) throw new Error('รายงานนี้ไม่มีข้อมูลหมวดงานที่อ่านได้');
  return {...report, source: {...report.source, from, to}, notificationKind: row.kind};
}
