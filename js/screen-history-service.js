const DAY_MS = 86400000;
function day(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
}
export function validateScreenHistoryRange({from, to} = {}) {
  const start = day(from), end = day(to);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) {
    throw new Error('เลือกวันเริ่มและวันสิ้นสุดให้ถูกต้อง');
  }
  if ((end - start) / DAY_MS > 365) throw new Error('เลือกช่วงวันที่ไม่เกิน 366 วัน');
  return {from, to};
}
export function summarizeScreenHistory(rows, range) {
  validateScreenHistoryRange(range);
  if (!Array.isArray(rows)) throw new Error('รูปแบบข้อมูลสกรีนไม่ถูกต้อง');
  const totals = {packs: 0, screenDefects: 0, productionDefects: 0};
  const seen = new Set();
  const sorted = rows.filter(row => {
    if (!row || !Number.isFinite(day(row.date)) || row.date < range.from || row.date > range.to) {
      throw new Error('ข้อมูลสกรีนอยู่นอกช่วงวันที่ที่เลือก กรุณาโหลดใหม่');
    }
    if (row.id && seen.has(row.id)) return false;
    if (row.id) seen.add(row.id);
    for (const [field, total] of [['enteredPack','packs'], ['missingBottles','screenDefects'], ['productionDamagedBottles','productionDefects']]) {
      const value = row[field] == null || row[field] === '' ? 0 : Number(row[field]);
      if (!Number.isFinite(value) || value < 0) throw new Error('จำนวนสกรีนไม่ถูกต้อง กรุณาตรวจข้อมูลต้นทาง');
      totals[total] += value;
    }
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')) || String(b.id || '').localeCompare(String(a.id || '')));
  return {rows: sorted, totals};
}
