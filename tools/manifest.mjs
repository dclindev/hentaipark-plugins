/*
 * 共享工具：在隔离 context 里读取插件 manifest（不联网、不执行方法）+ 常量。
 * 被 check-source.mjs / install-to-upstream.mjs 复用。
 */
import { createHash } from 'node:crypto';
import { runInContext, createContext } from 'node:vm';

export const TYPES = ['comic', 'video', 'voice', 'novel', 'tavern', 'game', 'article'];
export const CATEGORIES = ['feed', 'gallery', 'illustration', 'doujin', 'anime', 'jav', 'adult', 'shortvideo',
  'aiDrama', 'recording', 'live', 'asmr', 'novel', 'tavern', 'onlineGame', 'game', 'other'];
export const LANGS = ['zh-Hant', 'ja', 'ko', 'en', 'es', 'ru', 'ar'];
export const LANG_ALL = ['zh-Hans', ...LANGS];
export const VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
export const KEY_RE = /^[A-Za-z0-9_-]{1,100}$/;
export const API_VERSION = 2;

export function sha256(text) {
  return createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
}

/** 返回 { manifest } 或 { error }。 */
export function readManifest(code, file = 'plugin.js') {
  let captured = null;
  const noop = () => undefined;
  const park = new Proxy({
    register(manifest) { captured = manifest; return manifest; },
    error: (code, message) => Object.assign(new Error(message || code), { code }),
  }, { get: (t, k) => (k in t ? t[k] : noop) });

  const sandbox = {
    Park: park,
    console: { log: noop, warn: noop, error: noop, info: noop, debug: noop },
    URL, URLSearchParams, TextEncoder, TextDecoder, Date, Math, JSON, RegExp, Object, Array, String, Number,
    atob: (value) => Buffer.from(String(value), 'base64').toString('binary'),
    btoa: (value) => Buffer.from(String(value), 'binary').toString('base64'),
    setTimeout, clearTimeout,
  };
  sandbox.globalThis = sandbox;
  createContext(sandbox);
  try {
    runInContext(code, sandbox, { filename: file, timeout: 5000 });
  } catch (err) {
    return { error: `执行顶层代码失败: ${err.message}` };
  }
  if (!captured || typeof captured !== 'object') return { error: '没有调用 Park.register(manifest)' };
  return { manifest: captured };
}

export function placeholders(text) {
  return [...String(text).matchAll(/\{([A-Za-z0-9_]+)\}/g)].map(x => x[1]).sort().join(',');
}

/** 占位符是否还是模板原样（SITE_ 前缀），用于阻止把骨架直接发布出去。 */
export function looksLikeTemplate(manifest) {
  return /^SITE_/.test(String(manifest.key || '')) || /^SITE_/.test(String(manifest.name || ''))
    || /SITE_HOST|VIDEO_HOST/.test(String(manifest.homepage || ''));
}
