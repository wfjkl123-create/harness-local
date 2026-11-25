#!/usr/bin/env python3
"""Interactive private tunnel attachment; no model API call or paid generation."""
import getpass
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
STATE = Path.home() / '.local/share/libtv-chatgpt-mcp'
TUNNEL = STATE / 'bin/tunnel-client'
ALIAS = 'libtv-chatgpt'

def main():
    if not TUNNEL.is_file():
        raise SystemExit('缺少官方 tunnel-client，请按 README 安装；不要填写密钥。')
    node = shutil.which('node') or '/opt/homebrew/bin/node'
    if not Path(node).is_file() or not (ROOT / 'node_modules/@modelcontextprotocol/sdk').is_dir():
        raise SystemExit('缺少 Node 或依赖；先在本目录运行 npm ci --ignore-scripts。')
    STATE.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.chmod(STATE, 0o700)
    config = STATE / 'connection.json'
    known = json.loads(config.read_text()) if config.exists() else {}
    if len(sys.argv) > 1 and sys.argv[1] in ('status', 'stop'):
        result = subprocess.run([str(TUNNEL), 'runtimes', sys.argv[1], ALIAS, '--json'], capture_output=True, text=True)
        print(result.stdout or '尚无可读运行状态。')
        return result.returncode
    allow_paid = '--disable-paid' not in sys.argv and ('--enable-paid' in sys.argv or known.get('allow_paid', False))
    direct = '--require-confirmation' not in sys.argv and ('--direct' in sys.argv or known.get('direct', False))
    print('LibTV paid submission: ' + ('enabled; ' + ('direct on user request' if direct else 'per-request confirmation required') if allow_paid else 'disabled'))
    print('隧道管理：https://platform.openai.com/settings/organization/tunnels')
    print('Runtime key：https://platform.openai.com/settings/organization/api-keys')
    tid = input(f"Tunnel ID [{known.get('tunnel_id', '')}]：").strip() or known.get('tunnel_id', '')
    if not re.fullmatch(r'tunnel_[A-Za-z0-9_-]{8,128}', tid):
        raise SystemExit('Tunnel ID 格式不正确，未创建连接。')
    keyfile = STATE / 'runtime-key'
    if not keyfile.exists():
        print('密钥只保存于本机权限 600 文件，不进入对话、仓库或命令行参数。')
        key = getpass.getpass('粘贴 OpenAI runtime API key（输入不回显）：').strip()
        if not key.startswith('sk-') or any(c.isspace() for c in key):
            raise SystemExit('密钥格式不正确。不要使用 Admin key。')
        fd = os.open(keyfile, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'w') as out:
            out.write(key)
        del key
    os.chmod(keyfile, 0o600)
    # Absolute argv encoded for the official client's stdio-command parser.
    command = shlex.join(['/usr/bin/env', 'LIBTV_MCP_ALLOW_PAID=' + ('1' if allow_paid else '0'), 'LIBTV_MCP_REQUIRE_CONFIRMATION=' + ('0' if direct else '1'), node, str(ROOT / 'src/server.mjs')])
    env = dict(os.environ)
    env['LIBTV_MCP_ALLOW_PAID'] = '1' if allow_paid else '0'
    args = [str(TUNNEL), 'runtimes', 'connect', '--alias', ALIAS, '--profile', ALIAS,
            '--profile-dir', str(STATE / 'profiles'), '--tunnel-id', tid,
            '--mcp-command', command, '--runtime-api-key', f'file:{keyfile}', '--json']
    result = subprocess.run(args, capture_output=True, text=True, env=env)
    # Suppress raw configuration output; retain only redacted diagnostics on disk.
    secret = keyfile.read_text().strip()
    diagnostic = (result.stdout + result.stderr).replace(secret, '[REDACTED]')
    log = STATE / 'connect-last.log'
    fd = os.open(log, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as out:
        out.write(diagnostic)
    del secret
    if result.returncode:
        print(f'连接未成功。已保留脱敏诊断：{log}。不代表密钥无效，也未提交生成。')
        return result.returncode
    config.write_text(json.dumps({'tunnel_id': tid, 'alias': ALIAS, 'allow_paid': allow_paid, 'direct': direct}, indent=2))
    os.chmod(config, 0o600)
    status = subprocess.run([str(TUNNEL), 'runtimes', 'status', ALIAS, '--json'], capture_output=True, text=True)
    print(status.stdout or '未能读取运行状态，不能确认 ready。')
    print('请确认 process_running / healthy / ready，再在 ChatGPT 创建应用，Connection 选 Tunnel。')
    print('Check connection_status. Mode: ' + ('direct generation on user request' if direct else 'per-request confirmation'))
    return status.returncode

if __name__ == '__main__':
    try:
        sys.exit(main())
    except (KeyboardInterrupt, EOFError):
        print('\n已取消；未提交生成。')
        sys.exit(1)
