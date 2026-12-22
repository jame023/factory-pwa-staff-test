// Select before importing the business app: LINE is an authentication surface only.
const query=new URLSearchParams(location.search);
const state=query.get('liff.state')||'';
if(query.get('sip_liff')==='1'||query.has('sip_transfer')||state.includes('sip_transfer=')) {
  await import('./line-confirmation.js?v=1.3.452');
} else {await import('./app.js?v=1.3.452');}
