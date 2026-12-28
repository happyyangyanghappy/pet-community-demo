// 本地加密配置服务：静态托管 + 运行时解密天地图浏览器端 Key
// 项目内只保存 AES-256-GCM 密文，主密钥保存在本机用户目录，不进项目与版本库。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET_DIR = path.join(os.homedir(), '.workbuddy', 'secrets');
const MASTER_KEY_FILE = path.join(SECRET_DIR, 'tianditu.master.key');
const ENC_FILE = path.join(ROOT, 'config', 'tianditu.key.enc');
// 8765 常被本机其他服务占用，项目默认使用 8766；可用 PET_MAP_PORT 覆盖
const PORT = Number(process.env.PET_MAP_PORT || 8766);

function ensureMasterKey() {
  fs.mkdirSync(SECRET_DIR, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(MASTER_KEY_FILE)) {
    fs.writeFileSync(MASTER_KEY_FILE, crypto.randomBytes(32), { mode: 0o600 });
  }
  const key = fs.readFileSync(MASTER_KEY_FILE);
  if (key.length !== 32) throw new Error('Master key length invalid');
  return key;
}

function encryptAndSave(tk) {
  const token = String(tk || '').trim();
  if (token.length < 12) throw new Error('Key too short');
  const key = ensureMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  const payload = {
    alg: 'aes-256-gcm',
    v: 1,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: ct.toString('base64'),
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(ENC_FILE), { recursive: true });
  fs.writeFileSync(ENC_FILE, JSON.stringify(payload, null, 2) + '\n', { mode: 0o600 });
  console.log('[ok] encrypted config written:', path.relative(ROOT, ENC_FILE), 'key length:', token.length);
}

function decryptKey() {
  if (!fs.existsSync(ENC_FILE) || !fs.existsSync(MASTER_KEY_FILE)) return null;
  try {
    const p = JSON.parse(fs.readFileSync(ENC_FILE, 'utf8'));
    if (p.alg !== 'aes-256-gcm' || !p.iv || !p.tag || !p.data) return null;
    const key = fs.readFileSync(MASTER_KEY_FILE);
    if (key.length !== 32) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(p.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(p.tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(p.data, 'base64')), decipher.final()]).toString('utf8');
  } catch (_) {
    return null;
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.glb': 'model/gltf-binary', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

function isLocalRequest(req) {
  const host = String(req.headers.host || '');
  if (!/^(127\.0\.0\.1|localhost):\d+$/i.test(host)) return false;
  try {
    const origin = req.headers.origin ? new URL(req.headers.origin).host : null;
    const referer = req.headers.referer ? new URL(req.headers.referer).host : null;
    return (!origin || origin === host) && (!referer || referer === host);
  } catch (_) {
    return false;
  }
}

function startServer() {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
    if (u.pathname === '/__map_key') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (!isLocalRequest(req)) { res.statusCode = 403; res.end(JSON.stringify({ ok: false, error: 'local only' })); return; }
      const tk = decryptKey();
      res.end(JSON.stringify(tk ? { ok: true, tk } : { ok: false, error: 'not configured' }));
      return;
    }
    let rel;
    try { rel = decodeURIComponent(u.pathname); } catch (_) { res.statusCode = 400; res.end('Bad request'); return; }
    if (rel === '/' || rel.endsWith('/')) rel += 'index.html';
    const file = path.resolve(ROOT, '.' + rel);
    if (!file.startsWith(ROOT + path.sep) && file !== ROOT) { res.statusCode = 403; res.end('Forbidden'); return; }
    try {
      if (!fs.statSync(file).isFile()) { res.statusCode = 404; res.end('Not found'); return; }
      res.setHeader('Content-Type', MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-store');
      res.end(fs.readFileSync(file));
    } catch (_) {
      if (!res.headersSent) { res.statusCode = 404; res.end('Not found'); }
    }
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') console.error(`[fail] 端口 ${PORT} 已被占用；请改用 PET_MAP_PORT=其他端口 启动，或先关闭占用该端口的程序`);
    else console.error('[fail] server error:', err.message);
    process.exit(1);
  });
  server.listen(PORT, '127.0.0.1', () => {
    const configured = !!decryptKey();
    console.log(`[ok] local server: http://127.0.0.1:${PORT}/  (encrypted key: ${configured ? 'ready' : 'not configured'})`);
  });
}

const mode = process.argv[2];
if (mode === '--init-encrypt-stdin') {
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', d => { buf += d; });
  process.stdin.on('end', () => { encryptAndSave(buf); });
} else if (mode === '--check') {
  const tk = decryptKey();
  console.log(tk ? `[ok] decrypt verified, length: ${tk.length}` : '[fail] no valid encrypted key');
  process.exit(tk ? 0 : 1);
} else {
  startServer();
}
