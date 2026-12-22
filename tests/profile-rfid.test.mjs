import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const plain = file => fs.readFileSync(new URL('../'+file,import.meta.url),'utf8')
  .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\r?\n/gm,'')
  .replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|let))/g,'');
const escapeHtml = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
test('profile shows active card UIDs instead of employee code and escapes values',()=>{
  const scope=vm.createContext({escapeHtml});
  vm.runInContext(plain('pages/attendance/index.js'),scope);
  const profile={name:'Test',code:'OLD-CODE',rfidUids:['A123','<UID>'],mainGroup:'ผลิต',groups:['ผลิต']};
  const html=scope.renderProfile(profile);
  assert.ok(html.includes('<dt>UID บัตร RFID</dt><dd>A123 · &lt;UID&gt;</dd>'));
  assert.ok(!html.includes('OLD-CODE'));
  assert.ok(scope.renderProfile({...profile,rfidUids:[]}).includes('ยังไม่ผูกบัตร'));
});
test('profile request scopes active RFID cards to the authenticated employee and removes duplicates',async()=>{
  const id='11111111-1111-4111-8111-111111111111';
  const payload=Buffer.from(JSON.stringify({app_metadata:{employee_id:id,role:'employee'}})).toString('base64url');
  const urls=[];
  const scope=vm.createContext({URLSearchParams,atob,decodeURIComponent,Intl,Date,Set,
    SUPABASE_URL:'https://example.invalid',SUPABASE_PUBLISHABLE_KEY:'test',
    getSupabaseLineAccessToken:()=>`test.${payload}.test`,
    fetch:async url=>{
      const parsed=new URL(url);urls.push(parsed);
      let data;
      if(parsed.pathname.endsWith('/employees'))data=[{id,employee_name:'Test',employee_code:'OLD',active:true,main_group:'ผลิต'}];
      else if(parsed.pathname.endsWith('/employee_groups'))data=[{group_name:'ผลิต',active:true}];
      else if(parsed.pathname.endsWith('/employee_rfid_cards'))data=[{card_uid:' A123 ',active:true},{card_uid:'A123',active:true},{card_uid:'OLD',active:false}];
      else throw new Error('Unexpected request');
      return {ok:true,status:200,text:async()=>JSON.stringify(data)};
    }});
  vm.runInContext(plain('js/supabase-app-api.js'),scope);
  const profile=await scope.createSupabaseAppApi().request('package10','profile.read');
  assert.deepEqual(Array.from(profile.rfidUids),['A123']);
  const cards=urls.find(url=>url.pathname.endsWith('/employee_rfid_cards'));
  assert.equal(cards.searchParams.get('employee_id'),'eq.'+id);
  assert.equal(cards.searchParams.get('active'),'eq.true');
  assert.equal(cards.searchParams.get('select'),'card_uid,active');
});
