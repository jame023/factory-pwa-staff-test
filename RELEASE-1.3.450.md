# SIP 1.3.450 — การกู้คืน LINE Login และข้อปรับปรุง 4 จุด

ฐานเผยแพร่: 1.3.449 commit `46751b0af74305394bebb9a9af733eac99202178`, tree `dd0f269aa2774e1245890824175e14b1fbd4d9a2` ใน `jame023/factory-pwa-staff-test` โฟลเดอร์ชุดนี้แยกจากชุดเดิมและสร้าง baseline จาก Git tree ที่ตรวจตรงแล้ว

ผู้ใช้อนุญาตให้แก้ทั้ง 4 จุดในวันที่ 14 ธันวาคม 2026 ยังไม่มีการเปลี่ยน Main หรือเผยแพร่รุ่นนี้ ข้อยกเว้น codex review รุ่นก่อนหน้าไม่ถือเป็นผลผ่านรุ่นนี้

## พฤติกรรมที่แก้

1. เมื่อ Auth ตอบ 503/429 หรือเครือข่ายขาดช่วงรับผลยืนยัน จะเก็บเฉพาะ ciphertext ที่ผูกกับกุญแจ PWA เดิมเพื่อให้ลองใหม่ได้โดยไม่ยืนยัน LINE อีกรอบ เก็บสถานะ HTTP ของข้อผิดพลาดเดิมเพื่อให้ session manager แยกความผิดพลาดชั่วคราวออกจากการปฏิเสธตัวตน
2. RPC เพิ่ม receive_retryable และ ack รับผลซ้ำได้เฉพาะ reader เดิม ภายในอายุคำขอเดิม 5 นาที หลังยืนยันสำเร็จล้างข้อมูลกู้คืนในเครื่องก่อนส่ง ack แบบ best effort ส่วน receive ของรุ่นเก่ายังลบผลครั้งเดียวเหมือนเดิม
3. จำกัดการเริ่มเข้าสู่ระบบ 60 ครั้งต่อ 5 นาทีต่อเครือข่าย รองรับพนักงานปัจจุบัน 17 บัญชีที่อาจใช้ Wi-Fi ร่วมกัน คืน HTTP 429 เมื่อเกินโควตาหรือคิวเต็ม แยก IPv6 เป็นเครือข่าย /64 และล้าง counter ที่หมดอายุ เก็บ hash แทน IP ดิบในตาราง private ที่ไม่มีสิทธิ์อ่านโดย anon/authenticated
4. หน้ายืนยัน LINE แสดงรูปและชื่อ ใช้ HTTPS รูปจาก line-scdn.net เท่านั้น หากไม่มีรูป/โหลดไม่สำเร็จแสดงไอคอน SIP แทน ไม่ใช้ชื่อหรือรูปเป็นตัวตัดสินสิทธิ์
5. ลบดัชนี item_names_normalized_name_key เมื่อยืนยันว่าเทียบเท่า item_names_name_unique และไม่มี dependency รักษา unique invariant และข้อมูลสินค้าเดิม มีสคริปต์ย้อนกลับ

## ขอบเขตการป้องกันและความเข้ากันได้

- ไม่เก็บ LINE token แบบ plaintext ใน URL, log หรือ browser storage ผลที่เก็บเพื่อ retry เป็น ciphertext ที่ผูกกับ request ID และ private CryptoKey ที่ export ไม่ได้
- การรับผลยังต้องมี sessionStorage marker ของหน้าที่เริ่มคำขอ และใช้ session lock เดิม หาก OS ทำลาย document/sessionStorage ต้องเริ่มใหม่ ไม่ย้ายผลไปให้ Chrome อีกแท็บ
- Logout/เริ่มใหม่ล้าง local recovery; เกินเวลาและ token ไม่ผ่านไม่ให้สิทธิ์เข้าทำงาน การออก session ยังผ่าน Supabase OIDC/getUser และการตรวจสิทธิ์ server เดิม
- โควตาใช้ X-Forwarded-For จาก gateway ตามแนวทาง Supabase ต้องรักษา proxy trust boundary และควบคุมไม่ให้ client ปลอมส่วน IP ที่ใช้แบ่ง quota การป้องกันนี้ไม่ได้รับรองการต้าน distributed DoS หรือป้องกันผู้โจมตีจากหลาย IP ทั้งหมด
- Header หายหรือผิดรูปใช้ bucket unknown ที่มีเพดานเดียวกัน ไม่มีช่องทางข้าม quota แบบไม่จำกัด
- ไม่เพิ่ม provider, subscription, paid service หรือ billing setting ไม่เปลี่ยน RLS ของข้อมูลพนักงาน และไม่แก้การบันทึกเวลาหรือการลา

## การทดสอบ

Regression checks ใหม่ล้มเหลวบนฐาน 1.3.449 ก่อนแก้: ไม่เก็บ error 503, ผลหายหลัง receive response สูญหาย, ไม่มี retryable receive และไม่มี per-network quota; รูป LINE ไม่แสดง ก่อนแก้ทั้งสอง DOM checks ไม่ผ่าน

ชุดใหม่ทดสอบ WebCrypto จริง + PostgreSQL/PGlite: 503 retry, response loss, ack/replay, logout, expiry, wrong recipient, terminal rejection, ack failure, network isolation/expiry/ACL, compatibility ของ receive เดิม และ rollback รวมทั้ง DOM รูป/ชื่อ/URL/fallback และ uniqueness ของสินค้า ผลรวมสดอยู่ review/test-output.txt

ยังไม่ใช่ผลทดสอบ LINE token จริงบนมือถือของรุ่น 1.3.450 ผู้ใช้ยืนยันมือถือจริงผ่านแล้วสำหรับฐาน 1.3.449

## ลำดับเผยแพร่

1. ตรวจ source/manifest/bundle และผ่าน independent review + codex review หรือข้อยกเว้นที่อนุมัติเฉพาะรุ่นนี้
2. ใช้สคริปต์ supabase/changes/login_transfer_resilience_1_3_450.sql บน Main แล้วตรวจ RPC, ACL/RLS และ compatibility กับ 1.3.449
3. ใช้สคริปต์ supabase/changes/dedupe_item_index_1_3_450.sql ซึ่งตรวจ preflight และ dependency ก่อนลบ index
4. ตรวจ backend พร้อม receive_retryable/ack ก่อนเผยแพร่ frontend bundle 1.3.450 ไป main / GitHub Pages เดิม
5. ตรวจ deployment และเลขรุ่นบนเว็บ ทดสอบไอคอน PWA → LINE → แตะกลับ SIP และกรณีเน็ตสะดุดบนมือถือจริง

ย้อนกลับ frontend เป็น 1.3.449 ก่อนใช้ supabase/rollbacks/login_transfer_resilience_1_3_450.sql; ย้อนคืน index ได้ด้วย supabase/rollbacks/dedupe_item_index_1_3_450.sql ไม่มีการลบข้อมูลพนักงานหรือสินค้าจากสคริปต์ทั้งสอง
