/*
 * 新插件的 Node 测试/探活共用外壳：用 linkedom 提供 Park.html，用 vm 执行插件本体。
 * 只在开发与 CI 中使用（linkedom 是 devDependency），不进入 App。
 */
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { parseHTML } from 'linkedom';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

/** Park.html：linkedom 文档 + 纯文本读取。 */
export const htmlApi = {
  parse(text) {
    return parseHTML(String(text || '')).document;
  },
  text(node) {
    return node ? String(node.textContent || '').replace(/\s+/g, ' ').trim() : '';
  },
  unescape(value) {
    return String(value || '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  },
};

/** 与 App 一致：只接受声明域（含子域）内、无凭据的 HTTPS 443 地址。 */
export function belongs(host, domains) {
  const value = String(host || '').toLowerCase();
  return (domains || []).some((entry) => {
    const wildcard = String(entry).startsWith('*.');
    const domain = String(entry).replace(/^\*\./, '').toLowerCase();
    return wildcard
      ? value.endsWith(`.${domain}`) && value.split('.').length === domain.split('.').length + 1
      : value === domain || value.endsWith(`.${domain}`);
  });
}

export const urlApi = {
  parse(value, base, domains) {
    try {
      const url = new URL(String(value || ''), base);
      if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
      const host = url.hostname.toLowerCase();
      if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':') ||
          host === 'localhost' || host.endsWith('.local')) return null;
      return belongs(host, domains) ? {href: url.href} : null;
    } catch (_) {
      return null;
    }
  },
};

export function createStore(initial = {}) {
  const box = {...initial};
  return {
    box,
    get(key, fallback) { return key in box ? box[key] : fallback; },
    set(key, value) { box[key] = value; },
    async flush() { box.flushed = true; },
  };
}

/** 近似 App 的 this.http：params 拼接、可选手动 30x、统一 body/text/json。 */
export function createHttp(fetchImpl = fetch) {
  return {
    async get(url, opts = {}) {
      const target = new URL(url);
      for (const [key, value] of Object.entries(opts.params || {})) {
        target.searchParams.set(key, String(value));
      }
      const headers = {'User-Agent': UA, ...(opts.headers || {})};
      const res = await fetchImpl(target, {
        headers,
        redirect: opts.followRedirects === false ? 'manual' : 'follow',
        signal: AbortSignal.timeout(opts.timeout || 20000),
      });
      const body = await res.text();
      const responseHeaders = {};
      res.headers.forEach((value, key) => { responseHeaders[key.toLowerCase()] = value; });
      return {
        ok: res.ok,
        status: res.status,
        headers: responseHeaders,
        url: res.url,
        body,
        text: () => body,
        json: () => JSON.parse(body),
      };
    },
  };
}

/** 在隔离 context 执行插件，返回 manifest 与带 store/http/log 的调用上下文。 */
export function loadPlugin(file) {
  let manifest = null;
  const logs = [];
  const Park = {
    register(value) { manifest = value; return value; },
    error(code, message, extra) {
      const err = new Error(message || code);
      err.code = code;
      if (extra && extra.params) err.params = extra.params;
      return err;
    },
    html: htmlApi,
    url: urlApi,
    utils: {},
    crypto: {},
  };
  const sandbox = {
    Park,
    console,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    Date,
    Math,
    JSON,
    RegExp,
    Object,
    Array,
    String,
    Number,
    setTimeout,
    clearTimeout,
    fetch,
    atob: (value) => Buffer.from(String(value), 'base64').toString('binary'),
    btoa: (value) => Buffer.from(String(value), 'binary').toString('base64'),
  };
  sandbox.globalThis = sandbox;
  runInContext(readFileSync(file, 'utf8'), createContext(sandbox), {filename: file, timeout: 5000});
  if (!manifest) throw new Error(`插件没有调用 Park.register：${file}`);
  const store = createStore();
  const http = createHttp();
  const ctx = {...manifest, _base: '', store, http, log: (entry) => logs.push(entry)};
  return {manifest, ctx, store, http, logs, Park};
}

/** 把 HTML 解析成带 __origin 的文档。 */
export function parseDoc(html, origin = 'https://haijiaowang.com') {
  const doc = htmlApi.parse(html);
  doc.__origin = origin;
  return doc;
}
