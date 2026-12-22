# SIP 1.3.447 — LIFF local candidate

สถานะ: เตรียม local candidate ที่เปิดทางเลือก LIFF สำหรับทดสอบแล้ว แต่ยังไม่เผยแพร่ สร้าง LIFF ใน LINE ใช้ SQL กับ Main และเพิ่ม OIDC provider ตามอนุมัติแยกแล้ว ไม่ใช่การยืนยันว่าปัญหาล็อกอินบนมือถือหายแล้ว

ฐาน main ที่ตรวจ: b00db3ace1fc89a26e6638be348c12abf31f59c1 (1.3.446)

## พฤติกรรมที่เตรียม

- คง Supabase LINE PKCE เป็นปุ่มหลักและเส้นทางสำรอง การเข้าใช้งานไม่เพิ่มหน้ายืนยันบัญชี
- เพิ่มปุ่มเปิดผ่าน LINE (LIFF) เป็นทางเลือกใน local candidate โดยปุ่มเข้าสู่ระบบด้วย LINE แบบ PKCE เดิมยังเป็นเส้นทางหลักและทางสำรอง
- เปิด LIFF URL ที่มี sip_liff=1 และ UUID ของรายการล็อกอินซึ่งไม่ใช่ credential ไม่มี token ใน URL; LINE อาจเปิด SIP ใน LINE หรือ browser ภายนอก ซึ่งเป็นคนละบริบทกับ PWA
- LIFF SDK init แล้วส่ง ID token ไปยัง native Supabase Auth ผ่าน signInWithIdToken ไม่เรียก backend จำลอง /api/auth/line/session และไม่สร้าง JWT ใน browser
- หลัง Supabase ยืนยันตัวตนและออก session จะผ่าน getUser, session status, employee mapping, active status และ role/group checks เดิมทุกครั้งก่อนเปิดหน้าทำงาน
- ผู้ใช้ที่ล็อกอินไม่สำเร็จสามารถเลือก LINE บัญชีอื่นผ่าน PKCE ได้
- หากอยู่ใน LIFF browser จะเปิดหน้า SIP ที่กำหนดไว้ในเบราว์เซอร์ภายนอกก่อนใช้ PKCE ไม่สร้าง authorization URL เองใน LIFF browser หาก SDK ยังไม่พร้อมจะแนะนำให้ใช้เมนูเปิดในเบราว์เซอร์
- แยกสถานะกำลังส่งต่อ LINE ออกจาก session หมดอายุ ไม่ revoke session ระหว่าง redirect; ส่ง error code ให้หน้าล็อกอินแสดงทางเลือกเปลี่ยนบัญชีในบริบทใหม่ได้
- LIFF ไม่เรียก PKCE callback หลังสำเร็จ มี flow generation ที่ยกเลิก attempt เก่า รวมถึง legacy verifier fallback และป้องกัน popup เก่าทำลาย PKCE attempt ใหม่
- PKCE callback ในเอกสารใหม่ใช้ shared encrypted attempt ได้ โดย server ตรวจ code/verifier จริง และ callback ที่ถูกปฏิเสธจะไม่ลบ attempt ปัจจุบัน หน้า LIFF เก่าจะ claim ได้เฉพาะ flow เดิมหรือบริบทว่าง จึงไม่ทับการเลือกบัญชีที่ใหม่กว่า
- SQL candidate รองรับ provider เดิมและ provider LIFF ที่ระบุแน่นอน ปฏิเสธ subject ขัดแย้ง/ผิดรูปแบบและการจับคู่พนักงานซ้ำ มี rollback กลับนิยามเดิม
- ไม่เพิ่ม Apps Script, Edge Function หรือ dependency runtime ใหม่ ใช้ Supabase Auth ที่มีอยู่

## การตั้งค่าและสถานะอนุมัติ

ผู้ใช้อนุมัติใช้ผลผู้ตรวจอิสระแทน codex review เฉพาะ 1.3.447 พร้อมสร้าง LIFF/เพิ่ม OIDC provider/ใช้ SQL และทดสอบระบบจริง โดยยังไม่อนุญาตเผยแพร่เว็บ

สร้าง LIFF แล้วใน channel Factory SIP PWA / 2012093356 (Published): LIFF ID `2012093356-pVXpdyah`, Full, openid/profile, Add friend Off และ endpoint ตามข้อ 1

ตรวจนิยาม backend เดิมทั้ง 4 ฟังก์ชันตรงกับ rollback ด้วย MD5 ก่อนใช้ migration `factory_sip_liff_native_oidc_v1_3_447` สำเร็จ ตรวจหลังใช้แล้ว ACL เดิมคงอยู่; helper ใหม่ให้เฉพาะ postgres, anon เรียกไม่ได้, ไม่พบบัญชีถูกปฏิเสธ และ session ที่ไม่มี user ถูกปฏิเสธ ไม่มีการแก้ข้อมูลพนักงานหรือ provider เดิม

ผู้ใช้กรอก Client Secret และกดสร้าง provider บน Supabase เองแล้ว ตรวจ metadata จริงว่า custom:factory-pwa-line-liff เป็น oidc, client_id=2012093356, issuer=https://access.line.me, enabled=true, scopes=openid/profile, email_optional=true และ skip_nonce_check=false โดยไม่ได้อ่าน secret ออกมา

ทดสอบ native /auth/v1/token?grant_type=id_token ด้วย token จำลองที่ไม่มีสิทธิ์ 3 กรณี (missing/malformed/forged signature) ระบบจริงปฏิเสธ HTTP 400 ทั้งหมด ไม่มีการสร้างบัญชีหรือ session ทดสอบนี้ไม่ใช่ผลยืนยันว่า LINE token จริงเข้าสู่ระบบสำเร็จ

1. สร้าง LIFF ใน channel นี้เท่านั้น: ชื่อ Factory SIP PWA, ขนาด Full, endpoint `https://jame023.github.io/factory-pwa-staff-test/index.html?sip_liff=1`, scopes openid/profile, Add friend Off, ไม่ใช้ chat_message.write ไม่คัดลอก ID จาก Delivery
2. จด LIFF ID ที่ LINE ออกจริงและตรวจ parent channel/audience ห้ามใช้ Channel ID แทน LIFF ID
3. สร้าง Supabase custom OIDC provider ตาม `supabase/liff-provider-candidate.json` โดยคง provider OAuth2 เดิมไว้ ต้องตั้ง client secret ของ channel SIP ผ่านหน้าตั้งค่าที่ปลอดภัย ไม่ใส่ใน source/report/ZIP และยังไม่เปิด provider จนตรวจ hook รองรับแล้ว
4. ตรวจ drift ของนิยาม private.factory_line_access_token_hook, factory_session_state, registration_identity และ registration_plan กับ rollback ก่อนใช้ `supabase/changes/liff_native_oidc.sql` ห้ามรัน SQL อัตโนมัติจากเอกสารนี้
5. ทดสอบ native Supabase id_token grant ว่าตรวจลายเซ็น issuer `https://access.line.me`, audience `2012093356`, expiration, subject และ nonce ตามการตั้งค่าจริง ห้ามปิด nonce validation เพื่อให้ผลทดสอบผ่าน หาก LIFF token/เวอร์ชัน Auth ยังไม่รองรับ ให้หยุดเปิดใช้และคง PKCE
6. เมื่อ backend/channel ผ่านแล้วจึงใส่ LIFF ID และเปิดทางเลือก LIFF ใน candidate ใหม่ สร้าง ZIP/hash ใหม่และตรวจใหม่ก่อนขอเผยแพร่สำหรับทดสอบมือถือ
7. จะเปลี่ยน LIFF เป็นเส้นทางหลักได้เมื่อผ่านมือถือจริงตาม matrix เท่านั้น

ณ เวลาตรวจ มี custom provider เดิม 2 ตัว เอกสาร Supabase ระบุ Free plan รองรับ 3 ตัว การเพิ่มตัวนี้จะใช้ช่องที่เหลือหนึ่งช่อง ห้าม upgrade หรือเปิดบริการเสียเงินถ้า quota/plan ไม่ตรงกับที่ตรวจ

## วิธีใช้หลังเปิดทางเลือก LIFF แล้ว

พนักงานเปิด SIP → เลือกเปิดผ่าน LINE (LIFF) → อนุญาต openid/profile ถ้า LINE ขอ → Supabase ตรวจบัญชี → SIP ตรวจพนักงานและสิทธิ์ → เปิดหน้าทำงานโดยตรง หากเปิด LINE ไม่สำเร็จหรือบัญชีไม่ตรง ให้กลับ SIP เลือกเข้าสู่ระบบด้วย LINE หรือใช้ LINE อื่น

การเปิด SIP ใน LINE ไม่ใช่การกลับเข้า standalone PWA โดยอัตโนมัติ session และ storage อาจอยู่คนละบริบท ห้ามส่ง token ใน URL เพื่อย้าย session และยังไม่รับรองว่าการปิดแล้วเปิดจากไอคอนจะคง session เดียวกันทุกเครื่อง

หากบริบทปลายทางเคยเลือก flow อื่นไว้ ระบบจะไม่เดาว่าลิงก์ LIFF ที่มาถึงเก่าหรือใหม่ ให้เริ่ม LIFF จากปุ่มในหน้าปัจจุบันอีกครั้ง การกดนี้เป็นการเริ่มล็อกอิน ไม่ใช่หน้ายืนยันบัญชีหลังตรวจสิทธิ์ กรณี LINE ไม่ส่งต่อหลัง SDK login ภายใน 15 วินาทีจะคืนปุ่มลองใหม่/เลือกบัญชี โดยไม่ revoke session เดิม

## ผลทดสอบและข้อจำกัด

- unit/regression หลังแก้: 158 ผ่าน, 0 ไม่ผ่าน รวมการตรวจ redirect/pending, stale callback, legacy fallback และการไม่ใช้ PKCE ทับ LIFF
- หลังใส่ LIFF ID จริง ก่อนเปิดทางเลือกใน candidate: auth/LIFF/session regression 71 รายการผ่านอีกครั้ง; ผลรอบเปิดทางเลือกดูรายงาน artifact ล่าสุด
- LIFF tests ใช้ SDK/Auth boundary จำลอง ยืนยันว่าฝั่ง client ปฏิเสธข้อผิดพลาดและไม่ข้าม permission checks ไม่ใช่การพิสูจน์ลายเซ็นจริงของ LINE/Supabase
- SQL integration บน PGlite: 5 ผ่าน รวม provider เดิม/ใหม่, subject ขัดแย้ง, บัญชีระงับ/ซ้ำ, สิทธิ์เปลี่ยน, applicant, revoked session และ rollback ไม่ได้เขียน Main
- รอบสุดท้ายของ candidate ที่เปิดทางเลือก LIFF รัน unit + DOM + SQL integration รวมกัน: 286 ผ่าน, 0 ไม่ผ่าน, 0 ข้าม (DOM/SQL 128 รายการ)
- ไม่มีผลล็อกอินสำเร็จด้วย LINE token จริงหรือมือถือจริง เพราะยังไม่ได้เผยแพร่ candidate ที่รองรับ LIFF; independent review ของชุดเปิดทางเลือกต้องตรวจ hash ล่าสุด; codex review รันจริงแต่ตรวจไฟล์ไม่ได้เพราะ runtime provisioning service unavailable ผู้ใช้อนุมัติข้อยกเว้นเฉพาะ 1.3.447 แล้ว
- ก่อนทดสอบ LIFF จริง ให้ปิดหน้าล็อกอิน/แท็บ SIP รุ่นเก่าและยืนยันว่าใช้ candidate ใหม่ทุกบริบท การป้องกัน callback ในชุดนี้ไม่สามารถแก้โค้ดที่กำลังรันในแท็บรุ่นเก่าได้ย้อนหลัง
- Supabase session vault เดิมยังคงใช้งานและเก็บเฉพาะ Supabase session แบบเข้ารหัสตามระบบเดิม ไม่มีการเก็บ LINE token เพิ่มในโค้ดชุดนี้ การเข้ารหัสใน browser ไม่ป้องกัน XSS

| กรณีอุปกรณ์จริง | iOS PWA | Android PWA |
| --- | --- | --- |
| LINE ติดตั้งและล็อกอินแล้ว | ยังไม่ทดสอบ | ยังไม่ทดสอบ |
| ไม่มี LINE/ยังไม่ล็อกอิน | ยังไม่ทดสอบ | ยังไม่ทดสอบ |
| App Link เปิดไม่สำเร็จ/fallback | ยังไม่ทดสอบ | ยังไม่ทดสอบ |
| มีสิทธิ์/ไม่มีสิทธิ์/inactive | ยังไม่ทดสอบ | ยังไม่ทดสอบ |
| ยกเลิก/เปลี่ยนบัญชี/logout | ยังไม่ทดสอบ | ยังไม่ทดสอบ |
| ปิดแล้วเปิดจากไอคอน/หลายแท็บ | ยังไม่ทดสอบ | ยังไม่ทดสอบ |

## เอกสารที่ใช้ออกแบบ

- https://developers.line.biz/en/docs/liff/opening-liff-app/
- https://developers.line.biz/en/reference/liff/
- https://developers.line.biz/en/docs/line-login/verify-id-token/
- https://supabase.com/docs/guides/auth/custom-oauth-providers
- https://supabase.com/docs/reference/javascript/auth-signinwithidtoken
- https://github.com/supabase/auth/blob/master/internal/api/token_oidc.go

ข้อสำคัญ: เอกสาร/source upstream อธิบาย custom OIDC native grant แต่ไม่ได้ยืนยันว่าเวอร์ชัน Supabase Main ที่ใช้งานได้ผ่านการทดสอบนี้แล้ว
