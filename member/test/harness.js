// 시험 도구 — 시트·드라이브·문서를 흉내 낸 가짜 환경에 서버 파일을 올린다(실제 구글 환경은 아님).
const vm = require('vm'), fs = require('fs'), path = require('path'), crypto = require('crypto');
function makeEnv(props, shared) {
  const sheets = (shared && shared.sheets) || {}; const log = { files: [], docs: [], trashed: [], sharing: [] };
  function mkSheet(name) {
    const g = []; const s = {
      name, getName: () => name,
      _ensure(r, c) { while (g.length < r) g.push([]); g.forEach(row => { while (row.length < c) row.push(''); }); },
      getLastRow() { let n = 0; g.forEach((row, i) => { if (row.some(v => v !== '' && v != null)) n = i + 1; }); return n; },
      getLastColumn() { return g.reduce((m, row) => Math.max(m, row.length), 0); },
      getRange(r, c, nr, nc) {
        nr = nr || 1; nc = nc || 1; const self = this;
        const rg = {
          getValues() { self._ensure(r + nr - 1, c + nc - 1); return g.slice(r - 1, r - 1 + nr).map(row => row.slice(c - 1, c - 1 + nc)); },
          getValue() { self._ensure(r, c); return g[r - 1][c - 1]; },
          setValues(v) { self._ensure(r + nr - 1, c + nc - 1); v.forEach((row, i) => row.forEach((x, j) => { g[r - 1 + i][c - 1 + j] = x; })); return rg; },
          setValue(x) { self._ensure(r, c); g[r - 1][c - 1] = x; return rg; },
          setFontWeight() { return rg; }, setBackground() { return rg; }, setFontColor() { return rg; }, setNumberFormat() { return rg; }
        }; return rg;
      },
      getDataRange() { const lr = this.getLastRow(), lc = this.getLastColumn(); return this.getRange(1, 1, Math.max(lr, 1), Math.max(lc, 1)); },
      deleteRow(r) { g.splice(r - 1, 1); },          // 2026-12-07 추가(ICF 임시저장 지우기 시험용)
      appendRow(row) { const r = this.getLastRow() + 1; this._ensure(r, row.length); row.forEach((x, j) => { g[r - 1][j] = x; }); },
      getMaxColumns() { return Math.max(26, this.getLastColumn()); }, insertColumnsAfter() {}, getSheetId() { return 1; }, getParent() { return { getId: () => 'SS1' }; },
      setFrozenRows() {}, _grid: g
    }; return s;
  }
  const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = mkSheet(n)), getId: () => 'SS1' };
  const cache = {}, p = Object.assign({}, props || {});
  const folders = {};
  const mkFolder = name => folders[name] || (folders[name] = { name, _kids: {}, getFoldersByName(n) { const k = this._kids[n]; return { hasNext: () => !!k, next: () => k }; }, createFolder(n) { return (this._kids[n] = mkFolder(this.name + '/' + n)); }, createFile(blob) { const f = { id: 'F' + (log.files.length + 1), getId() { return this.id; }, getUrl() { return 'https://drive/' + this.id; }, setSharing(a, b) { log.sharing.push(a); }, blob, folder: name }; log.files.push(f); return f; } });
  const root = { hasNext: () => false };
  const ctx = {
    Session: { getActiveUser: () => ({ getEmail: () => 'data@x' }), getEffectiveUser: () => ({ getEmail: () => 'data@x' }) },          // 편집기에서 실행한 것처럼(_editorOnly_ 통과)
    console, Logger: { log: s => console.log(s) },
    SpreadsheetApp: { openById: () => ss },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in p ? p[k] : null), setProperty: (k, v) => { p[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: {
      formatDate: (d, tz, f) => { const x = new Date(d.getTime() + 9 * 3600e3), q = n => String(n).padStart(2, '0'); const ymd = x.getUTCFullYear() + '-' + q(x.getUTCMonth() + 1) + '-' + q(x.getUTCDate()); return f === 'yyyy-MM-dd' ? ymd : ymd + ' ' + q(x.getUTCHours()) + ':' + q(x.getUTCMinutes()) + ':' + q(x.getUTCSeconds()); },
      getUuid: () => crypto.randomUUID(), DigestAlgorithm: { SHA_256: 'SHA_256' }, Charset: { UTF_8: 'UTF_8' }, computeDigest: (alg, str) => Array.from(crypto.createHash('sha256').update(String(str), 'utf8').digest()).map(b => b > 127 ? b - 256 : b), base64Encode: bytes => Buffer.from(bytes).toString('base64'), base64Decode: s => Array.from(Buffer.from(s, 'base64')), newBlob: (bytes, mime, name) => ({ bytes, mime, name, setName(n) { this.name = n; return this; } })
    },
    DriveApp: {
      Access: { DOMAIN_WITH_LINK: 'DOMAIN_WITH_LINK' }, Permission: { VIEW: 'VIEW' },
      getFoldersByName: n => { const f = folders[n]; return { hasNext: () => !!f, next: () => f }; },
      createFolder: n => mkFolder(n),
      getFileById: id => ({ getSize: () => ((ctx.__files || {})[id] || Buffer.alloc(0)).length, getBlob: () => ({ getBytes: () => Array.from((ctx.__files || {})[id] || []) }), getAs: () => { const q = ctx.__pages || []; const n = q.length ? q.shift() : 1; const b = { mime: 'application/pdf', name: 'tmp.pdf', setName(n2) { this.name = n2; return this; }, getDataAsString: () => '/Type /Pages ' + '/Type /Page /Parent '.repeat(n) }; b.fromDoc = id; return b; }, setTrashed: () => log.trashed.push(id) })
    },
    DocumentApp: {
      openById: id => ctx.DocumentApp.create('reopen'),
      ParagraphHeading: { NORMAL: 'N' }, HorizontalAlignment: { CENTER: 'C', RIGHT: 'R', LEFT: 'L' }, ElementType: { PARAGRAPH: 'PARAGRAPH' }, VerticalAlignment: { CENTER: 'CENTER' },
      create: name => {
        const d = { id: 'D' + (log.docs.length + 1), name, paras: [], images: 0, calls: {} }; log.docs.push(d);
        const mk = () => new Proxy(function () {}, {
          get(_, k) {
            if (k === 'getText') return () => ''; if (k === 'getNumChildren') return () => 2; if (k === 'getType') return () => 'PARAGRAPH'; if (k === 'then') return undefined;
            if (k === 'appendText' || k === 'setText' || k === 'appendParagraph') return t => { d.paras.push({ t: String(t == null ? '' : t) }); return mk(); };
            if (k === 'appendTable') return rows => { (rows || []).forEach(r => r.forEach(x => d.paras.push({ t: String(x) }))); return mk(); };
            if (k === 'appendInlineImage') return () => { d.images++; return mk(); };
            return (...a) => { d.calls[String(k)] = (d.calls[String(k)] || 0) + 1; return mk(); };
          }, apply() { return mk(); }
        });
        const body = mk();
        return { getBody: () => body, saveAndClose() {}, getId: () => d.id };
      }
    },
    HtmlService: { XFrameOptionsMode: { ALLOWALL: 'A' }, createTemplateFromFile: n => { const t = { file: n, evaluate() { const o = { setTitle() { return o; }, addMetaTag() { return o; }, setXFrameOptionsMode() { return o; }, tpl: t }; return o; } }; return t; } },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://x/exec' }), getProjectTriggers: () => [] },
    globalThis: null
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  return { ctx, sheets, log, props: p, load(files, dir) { files.forEach(f => vm.runInContext(fs.readFileSync(path.join(dir || path.join(__dirname, '..'), f), 'utf8'), ctx, { filename: f })); } };
}
module.exports = { makeEnv };
