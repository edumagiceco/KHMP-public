"""Run with a verified, unpacked Electron 43.8.10 x64 runtime. Requires the Resolution archive, PHP CLI and Python 3."""
import os,sys,tempfile,pathlib,shutil,subprocess,hashlib,zipfile
w=pathlib.Path(__file__).resolve().parent
src=pathlib.Path(sys.argv[1]).resolve()
out=pathlib.Path(sys.argv[2]).resolve()
if hashlib.sha256(src.read_bytes()).hexdigest()!='19441bb2a64246c2cd19f085c7deb747de442840effda0fc54ba6d640196c28c':raise ValueError('Expected official electron-v43.8.10-win32-x64.zip')
with tempfile.TemporaryDirectory() as tmp:
 base=pathlib.Path(tmp)
 with zipfile.ZipFile(src) as z:z.extractall(base)
 (base/'electron.exe').rename(base/'FuelOffice.exe')
 (base/'resources/default_app.asar').unlink()
 subprocess.run([sys.executable,str(w/'build.py')],env=dict(os.environ,DEST=tmp),check=True)
 for name in ['SelfTest.cmd','README.txt']:(base/name).write_bytes((w/name).read_text().replace('\n','\r\n').encode())
 with zipfile.ZipFile(out,'x',zipfile.ZIP_DEFLATED,compresslevel=1) as z:
  for p in sorted(base.rglob('*')):
   if p.is_file():z.write(p,p.relative_to(base))
print(hashlib.sha256(out.read_bytes()).hexdigest(),out.name)
