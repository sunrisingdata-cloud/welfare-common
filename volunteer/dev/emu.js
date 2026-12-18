// ============================================================================
// 로컬 에뮬레이터 — Apps Script 서비스(SpreadsheetApp 등)를 메모리로 흉내 낸다.
//   서버 코드(*.js)를 Node 또는 브라우저에서 그대로 돌려 테스트하기 위한 도구. Apps Script 로는 올라가지 않는다(.claspignore).
//   사용: installEmu(globalObject) → { reset(), setNow(ymdHms), setUser(email), mails, fetches, ss(id) }
// ============================================================================
(function (root) {
  function installEmu(g) {
    var RealDate = g.Date;
    var frozen = null;                         // 'yyyy-MM-dd HH:mm:ss' (Seoul) 로 고정하면 new Date() 가 그 시각
    function toSeoulParts(d) {
      var t = new RealDate(d.getTime() + 9 * 3600 * 1000);
      return { y: t.getUTCFullYear(), M: t.getUTCMonth() + 1, d: t.getUTCDate(), H: t.getUTCHours(), m: t.getUTCMinutes(), s: t.getUTCSeconds() };
    }
    function FakeDate() {
      var a = Array.prototype.slice.call(arguments);
      if (!(this instanceof FakeDate)) return String(new RealDate());
      if (a.length === 0 && frozen != null) return new RealDate(frozen);
      return new (Function.prototype.bind.apply(RealDate, [null].concat(a)))();
    }
    FakeDate.prototype = RealDate.prototype;
    FakeDate.UTC = RealDate.UTC; FakeDate.parse = RealDate.parse;
    FakeDate.now = function () { return frozen != null ? frozen : RealDate.now(); };
    g.Date = FakeDate;

    var store = {};   // id → {id,name,sheets:[Sheet]}
    var stats = { open: 0, ops: 0, cache: 0 };   // 스프레드시트 열기 / 시트 읽기·쓰기 호출 / 캐시 호출
    function pad(n) { return (n < 10 ? '0' : '') + n; }

    function Sheet(name) { this.name = name; this.data = [[]]; this.frozen = 0; this.nCols = 0; }
    Sheet.prototype.getName = function () { return this.name; };
    Sheet.prototype.getLastRow = function () { stats.ops++; var r = this.data.length; while (r > 0 && this.data[r - 1].every(function (v) { return v === '' || v == null; })) r--; return r; };
    Sheet.prototype.getLastColumn = function () { stats.ops++; var c = 0; this.data.forEach(function (row) { for (var i = row.length; i > 0; i--) if (row[i - 1] !== '' && row[i - 1] != null) { c = Math.max(c, i); break; } }); return c; };
    Sheet.prototype.getMaxRows = function () { return Math.max(1000, this.data.length); };
    Sheet.prototype.setFrozenRows = function () {};
    Sheet.prototype.clear = function () { this.data = [[]]; return this; };
    Sheet.prototype._ensure = function (r, c) {
      while (this.data.length < r) this.data.push([]);
      for (var i = 0; i < r; i++) while (this.data[i].length < c) this.data[i].push('');
    };
    Sheet.prototype.getRange = function (r, c, nr, nc) {
      var sh = this; nr = nr || 1; nc = nc || 1; stats.ops++;
      var rng = {
        getValues: function () {
          var out = [];
          for (var i = 0; i < nr; i++) { var row = []; for (var j = 0; j < nc; j++) { var v = (sh.data[r - 1 + i] || [])[c - 1 + j]; row.push(v === undefined ? '' : v); } out.push(row); }
          return out;
        },
        getValue: function () { var v = (sh.data[r - 1] || [])[c - 1]; return v === undefined ? '' : v; },
        setValues: function (vals) { sh._ensure(r - 1 + vals.length, c - 1 + vals[0].length); vals.forEach(function (row, i) { row.forEach(function (v, j) { sh.data[r - 1 + i][c - 1 + j] = v; }); }); return rng; },
        setValue: function (v) { sh._ensure(r, c); sh.data[r - 1][c - 1] = v; return rng; },
        setNumberFormat: function () { return rng; }, setFontWeight: function () { return rng; },
        setBackground: function () { return rng; }, setFontColor: function () { return rng; }
      };
      return rng;
    };
    Sheet.prototype.getDataRange = function () {
      stats.ops++;
      var sh = this, lr = sh.getLastRow(), lc = sh.getLastColumn();
      return { getValues: function () { return sh.getRange(1, 1, Math.max(lr, 1), Math.max(lc, 1)).getValues(); } };
    };
    Sheet.prototype.appendRow = function (arr) { stats.ops++; var r = this.getLastRow() + 1; this._ensure(r, arr.length); arr.forEach(function (v, i) { this.data[r - 1][i] = v; }, this); };
    Sheet.prototype.deleteRow = function (n) { this.data.splice(n - 1, 1); };

    function Spreadsheet(id, name) { this.id = id; this.name = name; this.sheets = []; }
    Spreadsheet.prototype.getId = function () { return this.id; };
    Spreadsheet.prototype.getName = function () { return this.name; };
    Spreadsheet.prototype.getSheets = function () { stats.ops++; return this.sheets.slice(); };
    Spreadsheet.prototype.getSheetByName = function (n) { stats.ops++; return this.sheets.filter(function (s) { return s.name === n; })[0] || null; };
    Spreadsheet.prototype.insertSheet = function (n) { var s = new Sheet(n); this.sheets.push(s); return s; };
    Spreadsheet.prototype.deleteSheet = function (s) { this.sheets = this.sheets.filter(function (x) { return x !== s; }); };

    g.SpreadsheetApp = { openById: function (id) { stats.open++; if (!store[id]) throw new Error('스프레드시트를 열 수 없음: ' + id); return store[id]; } };

    var props = {}, cache = {}, mails = [], fetches = [], triggers = [], emuUser = { email: '' };
    g.PropertiesService = { getScriptProperties: function () { return { getProperty: function (k) { return props[k] == null ? null : props[k]; }, setProperty: function (k, v) { props[k] = v; } }; } };
    g.CacheService = { getScriptCache: function () { return { get: function (k) { stats.cache++; return cache[k] == null ? null : cache[k]; }, put: function (k, v) { stats.cache++; cache[k] = v; }, remove: function (k) { delete cache[k]; } }; } };
    g.LockService = { getScriptLock: function () { return { waitLock: function () {}, tryLock: function () { return true; }, releaseLock: function () {} }; } };
    g.Session = { getActiveUser: function () { return { getEmail: function () { return emuUser.email; } }; } };
    g.MailApp = { sendEmail: function (o) { mails.push(o); } };
    g.UrlFetchApp = { fetch: function (url, opt) { fetches.push({ url: url, opt: opt }); return { getResponseCode: function () { return 200; }, getContentText: function () { return ''; } }; } };
    g.ScriptApp = {
      getService: function () { return { getUrl: function () { return 'https://script.example/exec'; } }; },
      getProjectTriggers: function () { return triggers.slice(); },
      deleteTrigger: function (t) { triggers = triggers.filter(function (x) { return x !== t; }); },
      newTrigger: function (fn) { var t = { getHandlerFunction: function () { return fn; } }; return { timeBased: function () { return { everyDays: function () { return { atHour: function () { return { create: function () { triggers.push(t); return t; } }; } }; } }; } }; }
    };
    g.Logger = { log: function () {} };
    g.ContentService = { MimeType: { JSON: 'json' }, createTextOutput: function (t) { return { _t: t, setMimeType: function () { return this; }, getContent: function () { return t; } }; } };
    g.HtmlService = { XFrameOptionsMode: { ALLOWALL: 'A' }, createTemplateFromFile: function (n) { var t = { file: n, evaluate: function () { var o = { tpl: t, setTitle: function (x) { o.title = x; return o; }, addMetaTag: function () { return o; }, setXFrameOptionsMode: function () { return o; } }; return o; } }; return t; } };
    g.Utilities = {
      DigestAlgorithm: { MD5: 1 },
      computeDigest: function (alg, s) { var out = []; for (var i = 0; i < String(s).length; i++) out.push(String(s).charCodeAt(i) & 255); return out; },
      base64EncodeWebSafe: function (b) { return b.join('-'); },
      formatDate: function (d, tz, fmt) {
        var p = toSeoulParts(d);
        return String(fmt).replace(/yyyy|yy|MM|dd|HH|mm|ss/g, function (t) {
          return { yyyy: p.y, yy: String(p.y).slice(2), MM: pad(p.M), dd: pad(p.d), HH: pad(p.H), mm: pad(p.m), ss: pad(p.s) }[t];
        });
      },
      getUuid: function () { return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); },
      base64Encode: function (bytes) {
        var s = '', T = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', i;
        for (i = 0; i < bytes.length; i += 3) {
          var n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
          s += T[(n >> 18) & 63] + T[(n >> 12) & 63] + (i + 1 < bytes.length ? T[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? T[n & 63] : '=');
        }
        return s;
      },
      newBlob: function (content, mime, name) {
        var b = { _c: content, _m: mime, _n: name, getAs: function (m) { return { _c: content, _m: m, _n: name, setName: function (n) { this._n = n; return this; }, getBytes: function () { return ('%PDF-EMU ' + content.length).split('').map(function (c) { return c.charCodeAt(0) & 255; }); } }; } };
        return b;
      }
    };
    g.DriveApp = {
      getFileById: function () { return { getParents: function () { return { hasNext: function () { return false; } }; } }; },
      getRootFolder: function () { return { getFoldersByName: function () { return { hasNext: function () { return false; } }; }, createFolder: function () { return { createFile: function (b) { return { getUrl: function () { return 'https://drive.example/' + b._n; } }; } }; } }; }
    };

    return {
      addSpreadsheet: function (id, name) { var s = new Spreadsheet(id, name || id); store[id] = s; return s; },
      ss: function (id) { return store[id]; },
      setNow: function (ymdHms) { // 'yyyy-MM-dd HH:mm:ss' (서울)
        if (!ymdHms) { frozen = null; return; }
        var m = ymdHms.match(/(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}):(\d{2}))?/);
        frozen = RealDate.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0) - 9, +(m[5] || 0), +(m[6] || 0));
      },
      setUser: function (email) { emuUser.email = email; },
      setProp: function (k, v) { props[k] = v; },
      mails: mails, fetches: fetches, stats: stats,
      resetStats: function () { stats.open = 0; stats.ops = 0; stats.cache = 0; },
      clearCache: function () { for (var k in cache) delete cache[k]; },
      clearMail: function () { mails.length = 0; fetches.length = 0; },
      RealDate: RealDate
    };
  }
  root.installEmu = installEmu;
  if (typeof module !== 'undefined') module.exports = installEmu;
})(typeof globalThis !== 'undefined' ? globalThis : this);
