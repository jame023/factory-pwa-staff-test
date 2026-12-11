import { readScreenHistory } from '../../adapters/package01.js?v=1.3.449';
import { validateScreenHistoryRange, summarizeScreenHistory } from '../../js/screen-history-service.js?v=1.3.449';
import { bangkokToday, escapeHtml as e, thaiDate, thaiDateTime } from '../../js/utils.js?v=1.3.449';

const PAGE_SIZE = 25;
function rowMarkup(row) {
  const items = Array.isArray(row.items) ? row.items : [];
  return '<article class="screen-record"><h3>' + e(row.sheetName || row.machine || '—') + ' • ' + e(row.operatorName || row.employee || '—') + '</h3>' +
    '<p>' + e(thaiDate(row.date)) + ' • แพ็คดี ' + e(row.enteredPack ?? '—') + ' • เสียจากสกรีน ' + e(row.missingBottles ?? '—') + ' • เสียจากผลิต ' + e(row.productionDamagedBottles ?? '—') + '</p>' +
    '<details><summary>ดูรายละเอียดข้อมูลสกรีน</summary><p>' + e(row.note || 'ไม่มีหมายเหตุ') + '</p>' +
    items.map(item => '<p>' + e(item.item_name_snapshot || 'รายการ') + ' • ' + e(item.pack_count) + ' แพ็ค • ' + e(item.work_period === 'OT' ? 'OT' : 'เวลาปกติ') + '</p>').join('') +
    '<p>บันทึกเมื่อ ' + e(row.createdAt ? thaiDateTime(row.createdAt) : '—') + '</p><p>รหัสรายการ ' + e(row.id || '—') + '</p></details></article>';
}

export async function renderScreenHistory(root, context) {
  const today = bangkokToday();
  let range = {from: today.slice(0, 8) + '01', to: today};
  let rows = [], page = 0, sequence = 0;
  root.innerHTML = '<div class="page-heading"><div><h1>ข้อมูลสกรีน</h1><p>ค้นหาข้อมูลตามวันที่ทำงาน และดูรายการย้อนหลัง</p></div></div>' +
    '<form data-manager-filters class="toolbar"><label class="field">วันที่เริ่ม<input name="from" type="date" required value="' + e(range.from) + '"></label>' +
    '<label class="field">วันที่สิ้นสุด<input name="to" type="date" required value="' + e(range.to) + '"></label><button type="submit" class="button button-primary" data-live-disabled>แสดงผล</button></form>' +
    '<p class="help-text">รวมวันเริ่มและวันสิ้นสุด • สูงสุด 366 วัน • ยอดรวมคำนวณจากทุกรายการในช่วงที่เลือก</p>' +
    '<div data-screen-summary></div><p data-screen-status role="status"></p><div class="list" data-screen-list></div>' +
    '<nav class="form-actions" aria-label="หน้ารายการสกรีน"><button class="button" type="button" data-screen-previous disabled>ก่อนหน้า</button><span data-screen-page></span><button class="button" type="button" data-screen-next disabled>ถัดไป</button></nav>';
  const form = root.querySelector('form'), summary = root.querySelector('[data-screen-summary]');
  const status = root.querySelector('[data-screen-status]'), list = root.querySelector('[data-screen-list]');
  const previous = root.querySelector('[data-screen-previous]'), next = root.querySelector('[data-screen-next]');
  const current = version => !context.signal?.aborted && root.isConnected && version === sequence;
  function drawPage() {
    const start = page * PAGE_SIZE;
    list.innerHTML = rows.slice(start, start + PAGE_SIZE).map(rowMarkup).join('') || '<p class="empty-state">ไม่พบข้อมูลสกรีนในช่วงนี้</p>';
    root.querySelector('[data-screen-page]').textContent = rows.length ? 'รายการ ' + (start + 1) + '–' + Math.min(start + PAGE_SIZE, rows.length) + ' จาก ' + rows.length : '0 รายการ';
    previous.disabled = page === 0;
    next.disabled = start + PAGE_SIZE >= rows.length;
  }
  async function load() {
    let requested;
    try { requested = validateScreenHistoryRange({from: form.elements.from.value, to: form.elements.to.value}); }
    catch (error) { status.textContent = error.message; return; }
    const version = ++sequence;
    form.querySelector('button').disabled = true; previous.disabled = true; next.disabled = true;
    status.textContent = 'กำลังโหลดข้อมูลสกรีน…'; summary.replaceChildren(); list.replaceChildren();
    try {
      const result = summarizeScreenHistory(await readScreenHistory(requested), requested);
      if (!current(version)) return;
      range = requested; rows = result.rows; page = 0;
      summary.innerHTML = '<section class="card card-pad" aria-label="ยอดรวมข้อมูลสกรีน"><h2>ยอดรวม ' + e(thaiDate(range.from)) + ' – ' + e(thaiDate(range.to)) + '</h2><p>แพ็คดี <strong>' + e(result.totals.packs) + '</strong> แพ็ค • เสียจากสกรีน <strong>' + e(result.totals.screenDefects) + '</strong> ขวด • เสียจากผลิต <strong>' + e(result.totals.productionDefects) + '</strong> ขวด</p><p>' + rows.length + ' รายการในช่วงที่เลือก</p></section>';
      status.textContent = ''; drawPage();
    } catch (error) {
      if (!current(version)) return;
      rows = []; page = 0; root.querySelector('[data-screen-page]').textContent = '';
      status.textContent = (error.message || 'โหลดข้อมูลสกรีนไม่สำเร็จ') + ' • กดแสดงผลเพื่อลองใหม่';
    } finally {
      if (current(version)) form.querySelector('button').disabled = false;
    }
  }
  form.addEventListener('submit', event => {event.preventDefault(); void load();});
  previous.addEventListener('click', () => {if (page > 0) {page--; drawPage();}});
  next.addEventListener('click', () => {if ((page + 1) * PAGE_SIZE < rows.length) {page++; drawPage();}});
  await load();
}
