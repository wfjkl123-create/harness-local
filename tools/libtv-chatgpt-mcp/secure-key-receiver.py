"""One-shot loopback form to store the explicitly authorized tunnel runtime key."""
from http.server import HTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs
import secrets, os, re, threading, json
STATE=Path.home()/'.local/share/libtv-chatgpt-mcp'
STATE.mkdir(parents=True,exist_ok=True,mode=0o700)
os.chmod(STATE,0o700)
ROUTE='/save/'+secrets.token_urlsafe(24)
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def answer(self,status,body):
        self.send_response(status); self.send_header('Content-Type','text/html; charset=utf-8'); self.send_header('Cache-Control','no-store'); self.send_header('Content-Security-Policy',"default-src 'none'; form-action 'self'; frame-ancestors 'none'"); self.end_headers(); self.wfile.write(body.encode())
    def valid(self):
        return self.path==ROUTE and self.headers.get('Host')==f'127.0.0.1:{self.server.server_port}'
    def do_GET(self):
        if not self.valid(): return self.answer(404,'Not found')
        self.answer(200,'<!doctype html><meta charset="utf-8"><title>LibTV 本机密钥配置</title><h1>LibTV 本机密钥配置</h1><p>仅保存到本机权限受限的配置文件；不会提交图片或视频生成。</p><form method="post"><label>OpenAI 隧道运行密钥 <input type="password" name="key" autocomplete="off" required></label><button type="submit">保存到本机</button></form>')
    def do_POST(self):
        if not self.valid() or self.headers.get('Origin')!=f'http://127.0.0.1:{self.server.server_port}': return self.answer(403,'Forbidden')
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 1<=n<=8192: raise ValueError()
            key=parse_qs(self.rfile.read(n).decode()).get('key',[''])[0].strip()
            if not re.fullmatch(r'sk-[A-Za-z0-9_-]{20,}',key): raise ValueError()
            fd=os.open(STATE/'runtime-key',os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
            with os.fdopen(fd,'w') as out: out.write(key)
            del key
        except FileExistsError: return self.answer(409,'已有密钥文件；未覆盖。')
        except Exception: return self.answer(400,'未保存：格式或本机写入检查失败。')
        self.answer(200,'<!doctype html><meta charset="utf-8"><title>LibTV 密钥已保存</title><h1>密钥已保存到本机</h1><p>未在页面、聊天或日志中显示密钥。接下来由助手启动隧道。</p>')
        print('KEY_SAVED_PRIVATE_FILE',flush=True)
        threading.Thread(target=self.server.shutdown,daemon=True).start()
server=HTTPServer(('127.0.0.1',0),Handler)
print(f'http://127.0.0.1:{server.server_port}{ROUTE}',flush=True)
server.serve_forever();server.server_close()
