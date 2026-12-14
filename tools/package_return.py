"""Package only existing deployment files plus the four authentication modules.
Run after the tests. Never deploy or mutate the database from this script.
"""
from pathlib import Path, PurePosixPath
import hashlib, json, re, zipfile, subprocess
root=Path(__file__).resolve().parent.parent
bundle=root/'factory-pwa-staff-test-bundle.zip'
version=re.search(r'APP_VERSION = "([^"]+)"',(root/'js/config.js').read_text(encoding='utf-8')).group(1)
baseline='46751b0af74305394bebb9a9af733eac99202178'
added={'js/login-entry.js','js/login-transfer.js','js/login-transfer-crypto.js','js/line-confirmation.js'}
with zipfile.ZipFile(bundle) as archive:
    names=set(archive.namelist())|added
shell=(root/'sw.js').read_text(encoding='utf-8').split('];',1)[0]
for item in re.findall(r'"(\./[^"]+)"',shell):
    assert (root/(item.split('?')[0] if item!='./' else 'index.html')).is_file(),item
def build(path,files):
    with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED) as archive:
        for name in sorted(files):
            p=PurePosixPath(name)
            assert not p.is_absolute() and '..' not in p.parts and ':' not in name and '\\' not in name,name
            info=zipfile.ZipInfo(name,(2026,12,14,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED
            archive.writestr(info,(root/name).read_bytes())
    with zipfile.ZipFile(path) as archive:
        assert archive.testzip() is None
        for name in files:assert archive.read(name)==(root/name).read_bytes(),name
build(bundle,names)
files=set(subprocess.check_output(['git','ls-files','--cached','--others','--exclude-standard'],cwd=root).decode().splitlines())
files={f for f in files if not f.endswith('.zip') and not f.startswith('review/')}|{'factory-pwa-staff-test-bundle.zip','review/test-output.txt'}
hashes={name:hashlib.sha256((root/name).read_bytes()).hexdigest() for name in sorted(files)}
review=root/('Factory-SIP-'+version+'-PWA-Return-Review.zip')
(root/'review'/'manifest.json').write_text(json.dumps({'version':version,'baseline':baseline,'files':hashes},indent=2),encoding='utf-8')
build(review,files|{'review/manifest.json'})
print(json.dumps({'deployment_entries':len(names),'review_entries':len(files)+1,'review_sha256':hashlib.sha256(review.read_bytes()).hexdigest()}))
