// ============================================================================
// 한글(hwpx) 파일에서 계획서·평가서 항목 읽기 (2026-12-17) — AI 를 거치지 않고 파일 안의 제목·표를 직접 읽는다(외부로 보내지 않음).
//   · hwpx = zip 안의 Contents/section*.xml. 읽기(_peHwpxRead_·_peXmlTree_)만 구글 서비스를 쓰고, 나머지는 순수 함수라 node vm 으로 시험한다(tools/plan_eval_hwpx.test.cjs).
//   · 흐름: XML → 나무 {n:이름, a:속성, c:[자식|글]} → _peHwpxBlocks_(문단·표 목록) → _peHwpxMap_(제목·표를 칸에 맞춤) → 87_plan_eval.js _peAiClean_(PDF 경로와 같은 정리).
//   · 문서에 없는 항목은 비워 둔다(지어내지 않음). 계산하지 않는다. 최상위에서 구글 서비스를 부르지 않는다(시험 때문).
// ============================================================================
var PE_HWPX_MAX_SECTION_ = 8 * 1024 * 1024;          // section 파일 하나(압축 푼 뒤)
var PE_HWPX_MAX_TOTAL_ = 20 * 1024 * 1024;           // section 합계
var PE_HWPX_MAX_NODES_ = 200000;
var PE_HWPX_MAX_CELLS_ = 10000;
var PE_HWPX_SKIP_ = { secPr: 1, pic: 1, header: 1, footer: 1, footNote: 1, endNote: 1 };          // 머리말·꼬리말·각주·그림은 읽지 않는다

// ── 구글 전용(얇게) ─────────────────────────────────────────────────────────
// bytes → { ok, trees:[section 나무...], cut } | { ok:false, message }
function _peHwpxRead_(bytes) {
  if (!bytes || bytes.length < 4) return { ok: false, message: '파일이 비어 있습니다.' };
  if ((bytes[0] & 255) === 0xD0 && (bytes[1] & 255) === 0xCF && (bytes[2] & 255) === 0x11 && (bytes[3] & 255) === 0xE0) return { ok: false, message: '옛 한글(.hwp) 파일은 읽을 수 없습니다. 한글에서 [다른 이름으로 저장 › HWPX] 또는 PDF로 저장해 올려 주세요.' };
  if ((bytes[0] & 255) !== 0x50 || (bytes[1] & 255) !== 0x4B) return { ok: false, message: '한글(hwpx) 파일 형식이 아닙니다.' };
  var blobs;
  try { blobs = Utilities.unzip(Utilities.newBlob(bytes, 'application/zip', 'a.zip')); } catch (e) { return { ok: false, message: '파일이 너무 크거나 열 수 없습니다.' }; }
  var secs = [], total = 0, i, nm, mm;
  for (i = 0; i < blobs.length; i++) {
    nm = String(blobs[i].getName() || '');
    if (/manifest\.xml$/i.test(nm) && /encryption-data/i.test(blobs[i].getDataAsString('UTF-8').slice(0, 200000))) return { ok: false, message: '배포용·암호 문서는 읽을 수 없습니다. 한글에서 일반 문서로 저장해 올려 주세요.' };
    mm = /(?:^|\/)Contents\/section(\d+)\.xml$/i.exec(nm);
    if (mm) secs.push({ n: Number(mm[1]), b: blobs[i] });
  }
  if (!secs.length) return { ok: false, message: '한글 문서 내용을 찾지 못했습니다(배포용·암호 문서일 수 있습니다).' };
  secs.sort(function (a, b) { return a.n - b.n; });
  var trees = [], bud = { n: 0, max: PE_HWPX_MAX_NODES_, cut: false };
  for (i = 0; i < secs.length; i++) {
    var sz = secs[i].b.getBytes().length;
    total += sz;
    if (sz > PE_HWPX_MAX_SECTION_ || total > PE_HWPX_MAX_TOTAL_) return { ok: false, message: '문서가 너무 커서 읽을 수 없습니다. 계획서 부분만 저장해 올려 주세요.' };
    var xml = secs[i].b.getDataAsString('UTF-8');
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return { ok: false, message: '읽을 수 없는 형식의 문서입니다.' };
    try { trees.push(_peXmlTree_(XmlService.parse(xml).getRootElement(), bud)); } catch (e2) { return { ok: false, message: '한글 문서를 읽지 못했습니다.' }; }
    if (bud.cut) break;
  }
  return { ok: true, trees: trees, cut: bud.cut };
}
// XML 요소 → 나무. 글과 요소가 섞인 순서를 그대로 둔다(hp:t 안의 탭·줄바꿈).
function _peXmlTree_(el, bud) {
  var node = { n: el.getName(), a: {}, c: [] }, at = el.getAttributes(), i;
  for (i = 0; i < at.length; i++) node.a[at[i].getName()] = at[i].getValue();
  var kids = el.getAllContent();
  for (i = 0; i < kids.length; i++) {
    var t = kids[i].getType();
    if (t === XmlService.ContentTypes.TEXT) { var s = kids[i].asText().getText(); if (s) node.c.push(s); }
    else if (t === XmlService.ContentTypes.ELEMENT) {
      if (++bud.n > bud.max) { bud.cut = true; return node; }
      node.c.push(_peXmlTree_(kids[i].asElement(), bud));
      if (bud.cut) return node;
    }
  }
  return node;
}

// ── 순수 1: 나무 → 블록 ─────────────────────────────────────────────────────
function _peHwpxKid_(node, name) { var c = (node && node.c) || [], i; for (i = 0; i < c.length; i++) if (c[i] && typeof c[i] !== 'string' && c[i].n === name) return c[i]; return null; }
function _peHwpxText_(t) {
  var out = '';
  ((t && t.c) || []).forEach(function (k) {
    if (typeof k === 'string') out += k;
    else if (k.n === 'tab' || k.n === 'fwSpace' || k.n === 'nbSpace') out += ' ';
    else if (k.n === 'lineBreak') out += '\n';
    else out += _peHwpxText_(k);
  });
  return out;
}
// 문단 하나의 글(안에 든 표는 ' / '로 펴서 이어 붙임) — 표 칸 안에서 쓴다
function _peHwpxFlat_(p) {
  var buf = '';
  ((p && p.c) || []).forEach(function (run) {
    if (typeof run === 'string' || run.n !== 'run') return;
    run.c.forEach(function (k) {
      if (typeof k === 'string' || PE_HWPX_SKIP_[k.n]) return;
      if (k.n === 't') buf += _peHwpxText_(k);
      else if (k.n === 'tbl') buf += ' ' + _peHwpxTblFlat_(k) + ' ';
    });
  });
  return buf;
}
function _peHwpxTblFlat_(tbl) {
  var parts = [];
  (tbl.c || []).forEach(function (tr) {
    if (typeof tr === 'string' || tr.n !== 'tr') return;
    tr.c.forEach(function (tc) { if (typeof tc !== 'string' && tc.n === 'tc') { var s = _peHwpxCell_(tc).replace(/\s*\n\s*/g, ' ').trim(); if (s) parts.push(s); } });
  });
  return parts.join(' / ');
}
function _peHwpxCell_(tc) {
  var ps = [];
  (function f(n) {
    if (typeof n === 'string' || PE_HWPX_SKIP_[n.n]) return;
    if (n.n === 'p') { ps.push(_peHwpxFlat_(n).replace(/[ \t]+/g, ' ').trim()); return; }
    n.c.forEach(f);
  })(tc);
  return ps.filter(function (s) { return s; }).join('\n');
}
// 표 → { t:'tbl', g:[[글]], o:[[원래 칸인가]] } — 병합된 칸은 원래 칸 글을 복사하고 o=false
function _peHwpxTable_(tbl) {
  var cells = [], maxR = 0, maxC = 0, rowIdx = 0;
  (tbl.c || []).forEach(function (tr) {
    if (typeof tr === 'string' || tr.n !== 'tr') return;
    var col = 0;
    tr.c.forEach(function (tc) {
      if (typeof tc === 'string' || tc.n !== 'tc') return;
      var ad = _peHwpxKid_(tc, 'cellAddr'), sp = _peHwpxKid_(tc, 'cellSpan');
      var ca = ad && ad.a.colAddr != null ? Number(ad.a.colAddr) : col, ra = ad && ad.a.rowAddr != null ? Number(ad.a.rowAddr) : rowIdx;
      var cs = Math.max(1, Number(sp && sp.a.colSpan) || 1), rs = Math.max(1, Number(sp && sp.a.rowSpan) || 1);
      if (!(ca >= 0) || !(ra >= 0)) return;
      col = ca + cs;
      cells.push({ r: ra, c: ca, cs: cs, rs: rs, s: _peHwpxCell_(tc) });
      maxR = Math.max(maxR, ra + rs); maxC = Math.max(maxC, ca + cs);
    });
    rowIdx++;
  });
  if (!cells.length) return null;
  maxC = Math.min(maxC, 100); maxR = Math.min(maxR, 1000);
  if (maxR * maxC > PE_HWPX_MAX_CELLS_) maxR = Math.floor(PE_HWPX_MAX_CELLS_ / maxC);
  var g = [], o = [], r, c;
  for (r = 0; r < maxR; r++) { g.push([]); o.push([]); for (c = 0; c < maxC; c++) { g[r].push(''); o[r].push(false); } }
  cells.forEach(function (x) {
    var dr, dc;
    for (dr = 0; dr < x.rs; dr++) for (dc = 0; dc < x.cs; dc++) {
      if (x.r + dr >= maxR || x.c + dc >= maxC) continue;
      g[x.r + dr][x.c + dc] = x.s; o[x.r + dr][x.c + dc] = (dr === 0 && dc === 0);
    }
  });
  return { t: 'tbl', g: g, o: o };
}
function _peHwpxBlocks_(tree) {
  var out = [];
  function para(p) {
    var buf = '';
    var flush = function () { var s = buf.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim(); if (s) out.push({ t: 'p', s: s }); buf = ''; };
    (p.c || []).forEach(function (run) {
      if (typeof run === 'string' || run.n !== 'run') return;
      run.c.forEach(function (k) {
        if (typeof k === 'string' || PE_HWPX_SKIP_[k.n]) return;
        if (k.n === 't') buf += _peHwpxText_(k);
        else if (k.n === 'tbl') { flush(); var tb = _peHwpxTable_(k); if (tb) out.push(tb); }
        else { flush(); walk(k); }          // 글상자(drawText)·ctrl 안 문단은 일반 문단으로
      });
    });
    flush();
  }
  function walk(n) {
    if (typeof n === 'string' || PE_HWPX_SKIP_[n.n]) return;
    if (n.n === 'p') { para(n); return; }
    if (n.n === 'tbl') { var tb = _peHwpxTable_(n); if (tb) out.push(tb); return; }
    (n.c || []).forEach(walk);
  }
  if (tree) walk(tree);
  return out;
}

// ── 순수 2: 제목·표 → 칸 ────────────────────────────────────────────────────
// 제목 정규화 — 앞 번호·글머리·괄호·공백·끝 ':'·위첨자를 지운다
//   양식에 인쇄된 안내 괄호 — "(사업계획서 내용 그대로 기재)" "(해당 항목에만 기재)" "(이자수입 포함)" "(단위: 천원)" — 도 지운다
var PE_HWPX_GUIDE_RE_ = /[(（][^()（）]*(?:기재|작성|포함|제외|선택|단위)[^()（）]*[)）]/g;
function _peHwpxNorm_(s) {
  s = String(s == null ? '' : s).replace(/[¹²³⁴⁵]/g, '').replace(PE_HWPX_GUIDE_RE_, '').trim();
  var bul = /^[○●◎□■◇◆▶▷►•·※\-\s]+/;
  s = s.replace(bul, '').replace(/^(?:\d{1,2}(?:[-.]\d{1,2})*|[Ⅰ-Ⅹ]|[가-하])\s*[.)]\s*/, '').replace(/^\(\s*[\d가-하]\s*\)\s*/, '').replace(/^[①-⑳]\s*/, '').replace(bul, '');
  return s.replace(/[\[\]【】<>「」『』《》()（）]/g, '').replace(/\s+/g, '').replace(/[:：]+$/, '');
}
// 칸 별칭(정규화 꼴) — 계획서·평가서. '@' 로 시작하는 건 칸이 아니라 뒤따르는 표의 종류를 알려 주는 제목.
var PE_HWPX_ALIAS_ = {
  '계획서': {
    사업명: ['사업명', '프로그램명', '사업명칭'], 지원기관: ['지원기관', '공모처', '후원기관'],
    사업목적: ['목적', '사업목적', '추진목적', '사업의목적'], 사업목표: ['목표', '사업목표', '추진목표', '세부목표'],
    필요성: ['필요성', '사업필요성', '사업의필요성', '실시배경', '추진배경', '사업배경', '사업계획배경', '배경및필요성', '필요성및배경', '문제제기'],
    차별성: ['차별성', '기존유사사업과의차별성'], 기관강점: ['기관강점', '수행경험'],
    대상: ['참여자', '참여대상', '사업대상', '대상', '대상자', '참석자', '핵심참여자'], 목표인원: ['인원', '참여인원', '목표인원', '참석인원'],
    선정기준: ['선정기준', '대상선정기준', '참여자선정기준'], 주변참여자: ['주변참여자'], 모집방법: ['모집방법', '참여자모집방법'],
    기간: ['사업기간', '기간', '수행기간', '추진기간'], 사업장소: ['장소', '사업장소', '수행장소'],
    수행방법: ['사업내용및방법', '세부사업내용', '사업내용', '추진내용', '세부추진내용', '프로그램내용', '사업내용및추진방법', '세부추진계획'],
    예산총액: ['총액', '총사업비', '예산', '소요예산', '사업예산', '예산계획'], 신청액: ['신청액', '신청금액'], 자부담액: ['자부담', '자부담액', '기관부담'], 자부담재원: ['재원', '자부담재원'],
    인건비: ['인건비', '인건비합계'], 사업비: ['사업비', '사업비합계'], 관리운영비: ['관리운영비', '관리운영비합계'],
    평가방법: ['평가계획', '평가방법', '모니터링및평가'], 홍보방법: ['홍보', '홍보방법', '홍보계획'],
    예상어려움: ['예상되는어려움', '예상문제점및대응', '위험요인및대응', '예상어려움'], 기대효과: ['기대효과', '기대성과'],
    결과활용계획: ['향후계획', '결과활용계획', '결과활용', '지속가능성'],
    '@묶음': ['사업개요', '목적및목표'], '@세부사업': ['세부사업'], '@산출목표': ['산출목표'], '@성과목표': ['성과목표'], '@수행인력': ['수행인력', '투입인력', '인력구성'], '@협력기관': ['협력기관'],
    '@일정': ['추진일정', '사업일정', '사업진행일정', '세부추진일정', '진행일정', '일정']
  },
  '평가서': {
    사업명: ['사업명', '프로그램명', '사업명칭'], 지원기관: ['지원기관', '공모처', '후원기관'],
    사업목적: ['목적', '사업목적', '추진목적', '사업의목적'], 사업목표: ['목표', '사업목표', '추진목표', '세부목표'],
    기간: ['계획사업기간', '계획기간', '총사업기간'], 실제기간: ['사업보고기간', '보고기간', '사업기간', '실제사업기간', '운영기간', '실제기간', '실시기간', '기간'],
    목표인원: ['계획인원', '목표인원'], 실인원: ['실인원', '실참여인원', '실제인원', '참여인원', '인원'], 연인원: ['연인원'], 참여율: ['참여율', '출석률'],
    일정변경사유: ['일정변경사유', '변경사유', '계획대비차이와원인', '계획대비차이및원인'],
    예산총액: ['계획예산', '총사업비', '예산액', '예산'], 예산집행액: ['집행액', '예산집행액', '집행금액'], 집행률: ['집행률', '예산집행률'], 재원별집행: ['재원별집행', '재원별집행내역', '총지원액', '현재까지지원액'],
    인력협력실적: ['인력협력실적', '협력실적', '연계실적', '수행인력및협력기관실적', '사업수행인력및기타투입인력', '사업수행인력', '기관연계협력'],
    홍보실적: ['홍보실적', '홍보'], 만족도: ['만족도', '만족도조사결과', '만족도조사'],
    참여자변화사례: ['질적성과', '참여자변화', '변화사례', '성과사례', '영향력및기여도', '주요성공사례', '성공사례'],
    개선점: ['개선점', '개선방안', '어려웠던점', '문제점및개선방안', '어려웠던점과개선방안'], 다음해반영: ['향후계획', '향후과제', '제언', '다음해반영'], 기타: ['기타의견', '기타사항', '과정평가'],
    '@참여자': ['사업참여자', '참여대상및인원', '선정기준및모집방법'], '@묶음': ['목표및평가', '사업의효과및향후계획'],
    '@세부사업': ['사업추진내용', '세부사업별추진내용', '계획대비추진결과', '세부사업', '세부사업내용', '사업내용', '사업내용및방법', '추진내용', '추진실적', '사업실적', '세부사업실적'], '@산출목표': ['산출목표'], '@성과목표': ['성과목표', '성과목표실적', '성과달성도'],
    '@일정': ['추진일정', '사업일정', '사업진행일정', '진행일정', '일정']
  }
};
// 줄 표의 열 별칭 — 종류마다. 성명·연락처 같은 열은 별칭이 없어 저절로 버려진다.
var PE_HWPX_COLS_ = {
  세부사업: { 세부사업명: ['세부사업', '세부사업명', '프로그램명', '사업명', '구분'], 활동내용: ['내용', '활동내용', '세부내용', '수행방법', '주요내용'], 시기: ['시기', '일정', '추진시기', '계획시기'],
    횟수: ['횟수', '회기', '계획횟수'], 참여인원: ['인원', '참여인원', '대상', '계획인원'], 산출목표: ['산출목표', '계획산출목표'], 모니터링방법: ['모니터링방법'], 금액: ['예산', '금액', '소요예산', '예산원'],
    실제시기: ['실제시기', '실시시기'], 실제횟수: ['실제횟수', '실시횟수'], 실인원: ['실인원', '실참여인원'], 연인원: ['연인원'], 산출실적: ['산출실적', '실적', '추진실적', '결과'], 달성률: ['달성률'] },
  성과목표: { 성과목표: ['성과목표', '목표'], 평가도구: ['평가도구', '측정도구', '측정방법', '평가도구및방법'], 평가결과: ['평가결과'], 목표치: ['목표치', '목표값'], 측정시기: ['측정시기'], 사전값: ['사전', '사전값'], 사후값: ['사후', '사후값'], 달성여부: ['달성', '달성여부'] },
  인력: { 직위: ['직위', '직책', '소속', '소속및직위'], 역할: ['역할', '담당업무', '역할분장', '사업내역할', '사업내역할분장'] },
  협력기관: { 기관명: ['기관명', '협력기관'], 맡는세부사업: ['세부사업'], 역할: ['역할', '협력내용'] }
};
var PE_HWPX_NAMECOL_ = { 세부사업: '세부사업명', 성과목표: '성과목표', 인력: '직위', 협력기관: '기관명' };
var PE_HWPX_HINT_ = { '@세부사업': '세부사업', '@산출목표': '세부사업', '@성과목표': '성과목표', '@수행인력': '인력', '@협력기관': '협력기관' };
var PE_HWPX_DUP_ALT_ = { 횟수: '실제횟수', 시기: '실제시기', 참여인원: '실인원', 산출목표: '산출실적' };          // 평가서 2단 머리글(계획|실적)에서 같은 열 이름이 두 번 나오면 두 번째는 실적
var PE_HWPX_MONEY_ = { 예산총액: 1, 신청액: 1, 자부담액: 1, 인건비: 1, 사업비: 1, 관리운영비: 1, 예산집행액: 1 };
var PE_HWPX_DROP_ = ['성명', '이름', '연락처', '전화', '전화번호', '핸드폰', '휴대폰', '휴대전화', '이메일', '메일', '주소', '담당자', '작성자', '주민등록번호', '생년월일', '대표자', '작성자담당자', '작성자연락처', 'E-mail', 'FAX', '팩스'];
var PE_HWPX_SUM_ = ['계', '합계', '소계', '총계', '총합계'];
// 예산표 — 이름 열 제목 · 열 이름 → 칸 · 줄 이름(…비, 자부담 따위)
var PE_HWPX_BUDNAME_ = ['구분', '항목', '비목', '세목', '목', '과목', '예산과목', '예산항목', '내역'];
var PE_HWPX_BUDCOL_ = {
  '계획서': { 예산총액: ['금액', '예산', '예산액', '소요예산', '총액', '계', '합계', '총예산', '총사업비', '사업비'], 신청액: ['신청액', '신청금액', '지원금', '보조금', '지원금액'], 자부담액: ['자부담', '자부담액', '기관부담'] },
  '평가서': { 예산총액: ['예산', '예산액', '계획', '계획예산', '예산총액'], 예산집행액: ['집행액', '집행금액', '집행', '결산', '결산액', '결과'], 집행률: ['집행률', '집행율', '달성률'] }
};
var PE_HWPX_BUDROW_RE_ = /(?:비|비용|료|수당|급여|보조금|지원금|자부담|자부담액|신청액|후원금)$/;
var PE_HWPX_UNIT_ = { 원: 1, 천원: 1000, 만원: 10000, 백만원: 1000000 };
// 글 안의 "단위: 천원" → '천원'. 열 제목은 끝 괄호 "예산(천원)" 도 본다
function _peHwpxUnit_(s, head) {
  var t = String(s == null ? '' : s).replace(/\s+/g, ''), m = /단위[:：]?(백만원|천원|만원|원)/.exec(t) || (head ? /[(（](백만원|천원|만원|원)[)）]$/.exec(t) : null);
  return m ? m[1] : '';
}
// 숫자만 있는 금액에 표의 단위를 곱한다("2,400"·천원 → "2,400,000원"). 단위가 따로 적힌 값은 그대로 둔다.
function _peHwpxMoneyU_(s, unit) {
  var t = String(s == null ? '' : s).replace(/[,\s]/g, ''), mul = PE_HWPX_UNIT_[unit] || 1;
  if (mul === 1 || !/^\d+(?:\.\d+)?$/.test(t)) return s;
  return String(Math.round(Number(t) * mul)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
}
// 양식에 인쇄된 안내 상자(• … 기재) — 지우지 않고 낸 문서에서 내용으로 읽지 않게
function _peHwpxGuideBox_(b) {
  var s = [], r, c;
  for (r = 0; r < b.g.length; r++) for (c = 0; c < b.g[r].length; c++) if (b.o[r][c] && String(b.g[r][c]).trim()) s.push(String(b.g[r][c]).trim());
  return s.length === 1 && /^[•※]/.test(s[0]) && /(?:기재|작성|표시|표기|체크|기입|기술|제시|첨부)/.test(s[0]);
}
var _peHwpxMemo_ = {};
// [별칭, 키] 목록 — 긴 별칭 먼저
function _peHwpxLook_(map, memoKey) {
  if (_peHwpxMemo_[memoKey]) return _peHwpxMemo_[memoKey];
  var l = [];
  Object.keys(map).forEach(function (k) { map[k].forEach(function (a) { l.push([_peHwpxNorm_(a), k]); }); });
  l.sort(function (x, y) { return y[0].length - x[0].length; });
  return (_peHwpxMemo_[memoKey] = l);
}
// 정규화한 글이 별칭 제목인가 — 같거나, 별칭으로 시작하고 나머지가 6자 이하(숫자·조사로 시작하면 문장이라 아님). 키 또는 ''.
function _peHwpxHeadKey_(norm, look) {
  if (!norm || norm.length > 20) return '';
  var i, al, rest;
  for (i = 0; i < look.length; i++) if (norm === look[i][0]) return look[i][1];
  if (/[다.음]$/.test(norm)) return '';
  for (i = 0; i < look.length; i++) {
    al = look[i][0];
    if (norm.indexOf(al) !== 0) continue;
    rest = norm.slice(al.length);
    if (rest.length <= 6 && !/^(?:[\d을를은는이가에로와과도의]|변경)/.test(rest) && !/\d/.test(rest)) return look[i][1];
  }
  return '';
}
// 글 → { key, value } — '목적 : 내용' 한 줄이면 콜론 앞이 제목. 제목이 아니면 key ''.
function _peHwpxLabel_(text, look) {
  var s = String(text == null ? '' : text).trim(), m = /^([^:：\n]{1,24})[:：]\s*([\s\S]*)$/.exec(s), k;
  if (m) { k = _peHwpxHeadKey_(_peHwpxNorm_(m[1]), look); if (k) return { key: k, value: m[2].trim(), norm: _peHwpxNorm_(m[1]) }; }
  s = s.replace(PE_HWPX_GUIDE_RE_, '').trim();
  if (s.indexOf('\n') >= 0) return { key: '', value: '' };
  var n = _peHwpxNorm_(s); k = _peHwpxHeadKey_(n, look);
  return k ? { key: k, value: '', norm: n } : { key: '', value: '' };
}
function _peHwpxUnknownHead_(s) {
  if (s.indexOf('\n') >= 0 || s.length > 30) return false;
  var n = _peHwpxNorm_(s);
  return /^(?:\d{1,2}\s*[.)]|[Ⅰ-Ⅹ]|[가-하]\s*[.)]|\(\s*[\d가-하]\s*\)|[①-⑳]|[■□◆◇▶▷►◎])/.test(s.trim()) && n.length > 0 && n.length <= 20 && !/[다.음]$/.test(n);
}
function _peHwpxMonths_(list) {          // [3,4,5,9] → '3~5월, 9월'
  var out = [], i = 0;
  while (i < list.length) { var j = i; while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++; out.push(j > i ? list[i] + '~' + list[j] + '월' : list[i] + '월'); i = j + 1; }
  return out.join(', ');
}

// 제목 줄 "2026년도 ○○사업 계획서" → { 사업명, 연도 }. 문서 앞쪽 문단과 앞쪽 표(제목 상자)의 글만 본다. 순수 함수.
//   shortcut: 제목이 "…계획서/평가서/결과보고서" 로 끝나는 한 줄일 때만 — 표지에 사업명이 따로 있으면 표 라벨('사업명')이 우선이고, 둘 다 없으면 빈 값(직원이 직접 입력).
var PE_HWPX_TITLE_RE_ = /^[\[【(<「『"'\s]*(?:(20\d{2})\s*(?:학년도|년도|년)?)?[\]】)>」』"'\s]*(.{2,80}?)[\]】)>」』"'\s]*(?:계획서|평가서|결과\s*보고서|성과\s*보고서)[\]】)>」』"'\s]*$/;
//   "2027년도 단위사업계획(안)" 처럼 '서'가 없는 제목은 앞에 연도가 있을 때만 본다.
var PE_HWPX_TITLE2_RE_ = /^[\[【(<「『"'\s]*(20\d{2})\s*(?:학년도|년도|년)[\]】)>」』"'\s]*(.{2,80}?)[\]】)>」』"'\s]*(?:계획|평가|결과\s*보고)\s*(?:서)?\s*(?:\(안\))?\s*$/;
function _peHwpxTitle_(blocks) {
  var cand = [], nb = 0;
  (blocks || []).forEach(function (b) {
    if (!b || cand.length > 14 || nb > 40) return; nb++;
    if (b.t === 'p') cand.push(String(b.s == null ? '' : b.s));
    else if (b.t === 'tbl' && b.g && nb <= 4) b.g.forEach(function (row, r) { row.forEach(function (c, i) { if (b.o && b.o[r] && b.o[r][i]) cand.push(String(c == null ? '' : c)); }); });
  });
  for (var i = 0; i < cand.length; i++) {
    var line = cand[i].split('\n').map(function (x) { return x.trim(); }).filter(String)[0] || '';
    if (line.length > 90) continue;
    var m = PE_HWPX_TITLE_RE_.exec(line) || PE_HWPX_TITLE2_RE_.exec(line); if (!m) continue;
    var name = String(m[2]).replace(/\s+사업$/, '').replace(/^[\s·\-–—:]+|[\s·\-–—:]+$/g, '').trim();          // "자립지원 사업계획서" 의 '사업'은 문서 종류
    if (name.length < 2 || /^[\d\s.]+$/.test(name) || /^사업$/.test(name)) continue;
    if (/^(?:단위|세부|연간|추진|세부\s*추진)(?:\s*사업)?$/.test(name) || /^확산형/.test(name)) { if (m[1]) return { 사업명: '', 연도: m[1] }; continue; }          // 문서 종류일 뿐 사업 이름이 아니다
    return { 사업명: name, 연도: m[1] || '' };
  }
  return { 사업명: '', 연도: '' };
}
// blocks → { a:{칸:값, 양식종류, 양식근거, notes}, b:{줄 목록, notes} } — Gemini 답과 같은 모양
function _peHwpxMap_(kind, blocks) {
  var look = _peHwpxLook_(PE_HWPX_ALIAS_[kind] || PE_HWPX_ALIAS_['계획서'], 'a' + kind), colLook = {};
  Object.keys(PE_HWPX_COLS_).forEach(function (rk) { colLook[rk] = _peHwpxLook_(PE_HWPX_COLS_[rk], 'c' + rk); });
  var A = {}, rows = { 세부사업: [], 성과목표: [], 인력: [], 협력기관: [] }, gantt = [], na = [], nb = [], seenHead = {};
  var cur = '', lock = false, unit = '', extra = [], lostTbl = [], perfBg = false, perfCol = false, outCol = false, noColor = false;
  var T = function (s) { return String(s == null ? '' : s).trim(); };
  var blank = function (s) { return /^(?:[%\s]*|[(（][^()（）]*기재[)）])$/.test(T(s)); };          // 양식에 인쇄된 '%'·"(… 기재)" 만 있는 칸은 빈 칸
  var isDrop = function (s) { return PE_HWPX_DROP_.indexOf(_peHwpxNorm_(s)) >= 0; };
  var put = function (key, text) {
    text = T(text);
    if (!text || !key || key.charAt(0) === '@' || /^해당\s*(?:사항\s*)?없음$/.test(text)) return;
    if (PE_HWPX_MONEY_[key]) text = T(_peHwpxMoneyU_(text, unit));
    if (PE_HWPX_MONEY_[key] && (!/\d/.test(text) || A[key])) return;          // 금액 칸은 숫자가 든 첫 값만
    if (A[key]) { if (('\n' + A[key] + '\n').indexOf('\n' + text + '\n') >= 0) return; A[key] += '\n' + text; } else A[key] = text;
  };
  var putL = function (key, norm, text) {          // 지원액은 어느 금액인지 이름을 붙여 둔다
    var nm2 = { 총지원액: '총 지원액', 현재까지지원액: '현재까지 지원액' }[norm];
    if (nm2) { if (/\d/.test(T(text))) put(key, nm2 + ': ' + T(_peHwpxMoneyU_(text, unit))); } else put(key, text);
  };
  var flag = function (norm) { if (norm === '사업계획배경') perfBg = true; };
  var rowKey = function (rk, name) { return _peHwpxNorm_(name).toLowerCase(); };
  var addRows = function (rk, recs) {
    recs.forEach(function (rec) {
      var nk = PE_HWPX_NAMECOL_[rk], hit = null;
      if ((rk === '세부사업' || rk === '성과목표') && T(rec[nk])) rows[rk].forEach(function (x) { if (!hit && rowKey(rk, x[nk]) === rowKey(rk, rec[nk])) hit = x; });
      if (hit) { Object.keys(rec).forEach(function (k) { if (!T(hit[k]) && T(rec[k])) hit[k] = rec[k]; }); }          // 같은 이름 줄은 빈 칸만 채운다
      else rows[rk].push(rec);
    });
  };
  // 줄 표 — 머리글 판정. 반환 { rk, h, keys, two }
  var detectRows = function (g, o) {
    var best = null, hint = PE_HWPX_HINT_[cur] || '', r, rk;
    for (r = 0; r < Math.min(3, g.length); r++) {
      for (rk in PE_HWPX_COLS_) {
        var keys = [], seen = {}, matched = 0, other = 0, c;
        for (c = 0; c < g[r].length; c++) {
          var s = T(g[r][c]); if (!s || !o[r][c] || isDrop(s)) continue;
          var k = _peHwpxHeadKey_(_peHwpxNorm_(s), colLook[rk]);
          if (k) { matched++; if (!seen[k]) { seen[k] = 1; keys.push(k); } } else other++;
        }
        var nameOk = !!seen[PE_HWPX_NAMECOL_[rk]];
        if (!nameOk || other * 2 > matched || !(keys.length >= 2 || (keys.length >= 1 && hint === rk))) continue;
        var sc = keys.length * 10 + (hint === rk ? 5 : 0) - r;
        if (!best || sc > best.sc) best = { rk: rk, h: r, sc: sc };
      }
      if (best) break;
    }
    return best;
  };
  var parseRows = function (g, o, d) {
    var rk = d.rk, R = g.length, C = g[0].length, start = d.h + 1, colKey = [], c, used = {}, nameKey = PE_HWPX_NAMECOL_[rk];
    var keyOf = function (r, c2) { var s = T(g[r][c2]); return s && !isDrop(s) ? _peHwpxHeadKey_(_peHwpxNorm_(s), colLook[rk]) : ''; };
    var two = false;
    if (d.h + 1 < R) {          // 2단 머리글 — 다음 행도 대부분 별칭이면 합친다(아래 단이 더 구체적이라 먼저 본다)
      var ne = 0, mt = 0; for (c = 0; c < C; c++) { var s2 = T(g[d.h + 1][c]); if (s2 && !isDrop(s2)) { ne++; if (keyOf(d.h + 1, c)) mt++; } }
      two = mt >= 1 && mt * 2 >= ne;
    }
    for (c = 0; c < C; c++) {
      var k = (two ? keyOf(d.h + 1, c) : '') || keyOf(d.h, c);
      if (k && used[k] && kind === '평가서' && PE_HWPX_DUP_ALT_[k] && !used[PE_HWPX_DUP_ALT_[k]]) k = PE_HWPX_DUP_ALT_[k];
      if (k && used[k]) k = '';
      if (k) used[k] = 1;
      colKey.push(k);
    }
    if (two) start++;
    if (rk === '성과목표' && used['평가도구']) perfCol = true;
    if (rk === '세부사업' && used['산출목표']) outCol = true;
    var recs = [], prev = null, merge = rk === '세부사업' || rk === '성과목표', r;
    for (r = start; r < R; r++) {
      var first = '', any = false, nOrig = 0;
      for (c = 0; c < C; c++) if (T(g[r][c])) { if (!first) first = T(g[r][c]); any = true; if (o[r][c]) nOrig++; }
      if (!any) continue;
      var fn = _peHwpxNorm_(first);
      if (PE_HWPX_SUM_.indexOf(fn) >= 0) continue;
      if (colKey.indexOf('금액') >= 0 && T(g[r][colKey.indexOf('금액')])) { var mc = colKey.indexOf('금액'); g[r][mc] = _peHwpxMoneyU_(g[r][mc], _peHwpxUnit_(g[d.h][mc], true) || unit); }
      if (nOrig === 1 && _peHwpxHeadKey_(fn, look) && !_peHwpxHeadKey_(fn, colLook[rk])) break;          // 칸 하나짜리 제목 줄이 나오면 표 끝
      var rec = {}, has = false;
      for (c = 0; c < C; c++) if (colKey[c] && !blank(g[r][c])) { if (rec[colKey[c]] === undefined) rec[colKey[c]] = T(g[r][c]); has = true; }
      if (!has) continue;
      if (merge && prev && (!T(rec[nameKey]) || rowKey(rk, rec[nameKey]) === rowKey(rk, prev[nameKey]))) {          // 병합 칸 복사로 같은 이름이 이어지면 한 줄로
        Object.keys(rec).forEach(function (k2) { if (prev[k2] === undefined) prev[k2] = rec[k2]; else if (('\n' + prev[k2] + '\n').indexOf('\n' + rec[k2] + '\n') < 0) prev[k2] += '\n' + rec[k2]; });
      } else { prev = rec; recs.push(rec); }
    }
    addRows(rk, recs);
  };
  var detectGantt = function (g, o) {
    var r, c;
    for (r = 0; r < Math.min(3, g.length); r++) {
      var mc = {}, n = 0;
      for (c = 0; c < g[r].length; c++) { var m = /^(?:\S{2,5}[.년]\s*)?(\d{1,2})월?$/.exec(T(g[r][c])); if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12 && o[r][c]) { mc[c] = Number(m[1]); n++; } }
      if (n >= 6) return { h: r, mc: mc };
    }
    return null;
  };
  var parseGantt = function (g, o, d) {
    var C = g[0].length, c, r, nameCol = -1, marks = 0;
    for (r = 0; r <= d.h && nameCol < 0; r++) for (c = 0; c < C; c++) if (!d.mc[c] && /(?:세부사업명?|프로그램명)$/.test(_peHwpxNorm_(g[r][c]))) { nameCol = c; break; }          // "기간 / 세부 사업명" 칸
    for (r = 0; r <= d.h && nameCol < 0; r++) for (c = 0; c < C; c++) if (!d.mc[c] && _peHwpxHeadKey_(_peHwpxNorm_(g[r][c]), colLook['세부사업']) === '세부사업명') { nameCol = c; break; }
    if (nameCol < 0) for (c = 0; c < C; c++) if (!d.mc[c]) { nameCol = c; break; }
    for (r = d.h + 1; r < g.length; r++) {
      var name = nameCol >= 0 ? T(g[r][nameCol]) : '', ms = [];
      for (c = 0; c < C; c++) if (d.mc[c] && T(g[r][c]) && o[r][c]) ms.push(d.mc[c]);
      if (!name || PE_HWPX_SUM_.indexOf(_peHwpxNorm_(name)) >= 0) continue;
      if (!ms.length) continue;
      var pr = ''; for (c = 0; c < C; c++) if (!d.mc[c] && c !== nameCol && /^(?:계획|결과|실적|실시)$/.test(_peHwpxNorm_(g[r][c]))) pr = _peHwpxNorm_(g[r][c]);
      ms.sort(function (x, y) { return x - y; }); ms = ms.filter(function (v, i) { return !i || v !== ms[i - 1]; });
      marks += ms.length;
      gantt.push({ name: name, when: _peHwpxMonths_(ms), key: pr && pr !== '계획' && kind === '평가서' ? '실제시기' : '시기' });          // 계획|결과 두 줄로 나뉜 일정표
    }
    if (!marks) noColor = true;
  };
  // 칸 표 — 이름|값 줄, 가로 항목 표(제목 줄 + 값 줄). 한 칸이라도 맞으면 true
  var parseFields = function (g, o) {
    var R = g.length, C = g[0].length, hit = false, r, c;
    var cellsOf = function (rr) { var l = []; for (var cc = 0; cc < C; cc++) if (o[rr][cc] && T(g[rr][cc])) l.push({ c: cc, s: T(g[rr][cc]) }); return l; };
    for (r = 0; r < R; r++) {
      var cells = cellsOf(r); if (!cells.length) continue;
      var labs = cells.map(function (x) { return _peHwpxLabel_(x.s, look); });
      var nl = labs.filter(function (x) { return x.key; }).length;
      if (nl >= 2 && nl === cells.length && !labs.some(function (x) { return x.value; }) && r + 1 < R && !cells.some(function (x) { return _peHwpxLabel_(g[r + 1][x.c], look).key; })) {          // 가로 항목 표
        cells.forEach(function (x, i) { putL(labs[i].key, labs[i].norm, g[r + 1][x.c]); flag(labs[i].norm); });
        hit = true; r++; continue;
      }
      var key = '', kn = '';
      cells.forEach(function (x, i) {
        var lb = labs[i];
        if (lb.key) { key = lb.key; kn = lb.norm; hit = true; flag(lb.norm); if (lb.value) put(key, lb.value); }
        else if (isDrop(x.s)) key = '';
        else if (key) putL(key, kn, x.s);
      });
    }
    return hit;
  };
  // 예산표 — 비목|금액 꼴. 인건비·사업비 줄과 합계 줄을 예산 칸에 넣는다(세부사업 줄로 만들지 않는다). 더하지 않는다. 예산표면 true
  var parseBudget = function (g, o) {
    var R = g.length, C = g[0].length, h, c, r, nameC = -1, col = {}, cu = {}, defs = PE_HWPX_BUDCOL_[kind] || PE_HWPX_BUDCOL_['계획서'];
    for (h = 0; h < Math.min(3, R); h++) {
      nameC = -1; col = {}; var act = false;
      for (c = 0; c < C; c++) {
        if (!o[h][c] || !T(g[h][c])) continue;
        var hn = _peHwpxNorm_(g[h][c]).replace(/(?:백만원|천원|만원|원)$/, ''), k = '';
        if (nameC < 0 && PE_HWPX_BUDNAME_.indexOf(hn) >= 0) { nameC = c; continue; }
        Object.keys(defs).forEach(function (x) { if (defs[x].indexOf(hn) >= 0) k = x; });
        if (k && col[k] === undefined) { col[k] = c; cu[k] = _peHwpxUnit_(g[h][c], true); }
        if (/^(?:활동내용|세부내용|주요내용|횟수|회기|시기|산출목표|인원|참여인원)$/.test(hn)) act = true;
      }
      if (nameC >= 0 && Object.keys(col).length && !act) break;
      nameC = -1;
    }
    if (nameC < 0) return false;
    var first = C; Object.keys(col).forEach(function (x) { first = Math.min(first, col[x]); });
    if (first <= nameC) return false;
    var recs = [], nItem = 0, nBud = 0;
    for (r = h + 1; r < R; r++) {
      var n1 = _peHwpxNorm_(g[r][nameC]), n2 = ''; if (!n1) continue;
      for (c = nameC + 1; c < first; c++) if (T(g[r][c]) && (o[r][c] || !n2)) n2 = _peHwpxNorm_(g[r][c]);
      var sum = PE_HWPX_SUM_.indexOf(n1) >= 0;
      if (!sum) { nItem++; if (PE_HWPX_BUDROW_RE_.test(n1)) nBud++; }
      recs.push({ n1: n1, sub: !sum && PE_HWPX_SUM_.indexOf(n2) >= 0, sum: sum, r: r });
    }
    if (!nBud || nBud * 2 < nItem) return false;
    var tu = unit; for (r = 0; r < R && !tu; r++) for (c = 0; c < C && !tu; c++) tu = _peHwpxUnit_(g[r][c]);
    var val = function (x, k) { return col[k] === undefined ? '' : T(_peHwpxMoneyU_(g[x.r][col[k]], cu[k] || tu)); };
    recs.forEach(function (x) {
      if (x.sum) { if (x.n1 !== '소계') Object.keys(col).forEach(function (k) { put(k, k === '집행률' ? T(g[x.r][col[k]]) : val(x, k)); }); return; }
      if (kind !== '계획서') return;
      var key = _peHwpxHeadKey_(x.n1, look), grp = recs.filter(function (y) { return y.n1 === x.n1; });
      if (PE_HWPX_MONEY_[key] && (grp.length === 1 || x.sub)) put(key, val(x, '예산총액'));          // 한 비목이 여러 줄이면 소계 줄만
    });
    return true;
  };
  // 평가서의 계획|결과 표(모금회 결과보고서 꼴) — 왼쪽 이름에 따라 참여자·세부사업·협력 기관·선정 기준으로 나눈다
  var parseReport = function (g, o) {
    var C = g[0].length, R = g.length, p = -1, q = -1, rate = -1, c, r, h0 = _peHwpxNorm_(g[0][0]);
    for (c = 0; c < C; c++) {
      var n = o[0][c] ? _peHwpxNorm_(g[0][c]) : '';
      if (c + 1 < C && !o[0][c + 1]) continue;          // 옆으로 합친 머리글(계획 | 실적 아래 2단)은 줄 표가 읽는다
      if (n === '계획' && p < 0) p = c; else if ((n === '결과' || n === '실적') && q < 0) q = c; else if (n === '달성률') rate = c;
    }
    if (p < 1 || q < 0) return false;
    var body = []; for (r = 1; r < R; r++) if (T(g[r][0]) && o[r][p]) body.push({ n: T(g[r][0]).replace(/\s*\n\s*/g, ' '), k: _peHwpxNorm_(g[r][0]), n2: p > 1 ? T(g[r][1]) : '', p: blank(g[r][p]) ? '' : T(g[r][p]), q: blank(g[r][q]) ? '' : T(g[r][q]), rt: rate >= 0 && /\d/.test(g[r][rate]) ? T(g[r][rate]) : '' });
    if (!body.length) return true;          // 이름 칸이 다 빈 양식
    var one = function (s) { return s.replace(/\s*\n\s*/g, ' '); };
    if (h0 === '기관명') { body.forEach(function (x) { if (x.p || x.q) extra.push('협력 기관 ' + x.n + (x.n2 ? '(' + one(x.n2) + ')' : '') + ': ' + (x.p ? '계획 ' + one(x.p) : '') + (x.p && x.q ? ' / ' : '') + (x.q ? '결과 ' + one(x.q) : '')); }); return true; }
    if (body.every(function (x) { return /참여자$|^참여대상$|^대상자?$/.test(x.k); })) {
      var join = function (f) { return body.filter(function (x) { return x[f]; }).map(function (x) { return (body.length > 1 ? x.n + ' ' : '') + one(x[f]); }).join(', '); };
      put('목표인원', join('p')); put('실인원', join('q')); put('참여율', join('rt')); return true;
    }
    if (body.every(function (x) { return /^(?:선정기준|모집방법)$/.test(x.k); })) { body.forEach(function (x) { if (x.p || x.q) put('기타', x.n + ': ' + (x.p ? '계획 ' + one(x.p) : '') + (x.p && x.q ? ' / ' : '') + (x.q ? '결과 ' + one(x.q) : '')); }); return true; }
    if (/^(?:세부사업명?|프로그램명)$/.test(h0) || (h0 === '구분' && cur === '@세부사업')) {
      addRows('세부사업', body.filter(function (x) { return PE_HWPX_SUM_.indexOf(x.k) < 0 && (x.p || x.q); }).map(function (x) { return { 세부사업명: x.n, 계획글: x.p, 결과글: x.q, 달성률: x.rt }; }));
      return true;
    }
    return false;
  };
  // 계획 대비 차이 표(구분 | 주요 차이 및 원인)
  var parseDiff = function (g, o) {
    if (g[0].length !== 2 || !/차이.*(?:원인|사유)/.test(_peHwpxNorm_(g[0][1]))) return false;
    for (var r = 1; r < g.length; r++) if (T(g[r][1]) && !/^해당\s*없음$/.test(T(g[r][1]))) put('일정변경사유', T(g[r][0]).replace(/\s*\n\s*/g, ' ') + ': ' + T(g[r][1]));
    return true;
  };
  var flatText = function (g, o) {
    var C = g[0].length, drop = {}, r, c, lines = [];
    for (r = 0; r < Math.min(2, g.length); r++) for (c = 0; c < C; c++) if (isDrop(g[r][c])) drop[c] = 1;
    for (r = 0; r < g.length; r++) {
      var cs = []; for (c = 0; c < C; c++) if (o[r][c] && !drop[c] && T(g[r][c])) cs.push(T(g[r][c]).replace(/\s*\n\s*/g, ' '));
      if (cs.length) lines.push(cs.join(' | '));
    }
    return lines.join('\n');
  };
  blocks.forEach(function (b) {
    if (!b) return;
    if (b.t === 'p') {
      var s = T(b.s), lb = _peHwpxLabel_(s, look), u = _peHwpxUnit_(s, _peHwpxNorm_(s).length <= 12);
      if (u) { unit = u; if (!_peHwpxNorm_(s)) return; }          // "(단위: 천원)" 은 바로 뒤 표에만 쓴다
      if (lb.key) { cur = lb.key; lock = false; flag(lb.norm); if (lb.value) put(cur, lb.value); return; }
      if (_peHwpxUnknownHead_(s)) { cur = ''; lock = false; var nn = _peHwpxNorm_(s).slice(0, 30); if (!seenHead[nn] && na.length < 8) { seenHead[nn] = 1; na.push('정리하지 못한 제목이 있습니다: ' + nn); } return; }
      if (cur && cur.charAt(0) !== '@' && !PE_HWPX_MONEY_[cur] && !lock) put(cur, s);
      return;
    }
    if (b.t !== 'tbl' || !b.g || !b.g.length || !b.g[0].length) return;
    if (_peHwpxGuideBox_(b)) return;
    if (b.g.length === 1 && b.g[0].length === 1 && _peHwpxUnit_(b.g[0][0]) && !_peHwpxNorm_(b.g[0][0])) { unit = _peHwpxUnit_(b.g[0][0]); return; }
    table(b.g, b.o); unit = '';
  });
  function table(g, o) {
    var gt = detectGantt(g, o);
    if (gt) { parseGantt(g, o, gt); lock = true; return; }
    if (parseBudget(g, o) || (kind === '평가서' && (parseReport(g, o) || parseDiff(g, o)))) { lock = true; return; }
    var dr = detectRows(g, o);
    if (dr) { parseRows(g, o, dr); lock = true; return; }
    if (parseFields(g, o)) { lock = true; return; }
    if (cur && cur.charAt(0) !== '@' && !PE_HWPX_MONEY_[cur] && !lock) { put(cur, flatText(g, o)); return; }
    var hd = [], body = false, r, c;          // 어느 칸에도 못 넣은 표는 직원에게 알린다
    for (r = 0; r < g.length; r++) for (c = 0; c < g[r].length; c++) if (o[r][c] && T(g[r][c])) { if (r) body = true; else if (hd.length < 3) hd.push(_peHwpxNorm_(g[r][c]).slice(0, 12)); }
    if (body && hd.length && lostTbl.length < 3) lostTbl.push('칸에 옮기지 못한 표가 있습니다: ' + hd.join('·'));
  }
  if (kind === '평가서') {          // 평가서에는 인력·협력 기관 줄 표가 없다 → '수행 인력·협력 기관 실적' 칸에 글로
    rows.인력.forEach(function (x) { if (T(x.직위) || T(x.역할)) put('인력협력실적', '수행 인력 ' + [T(x.직위), T(x.역할)].filter(String).join(': ').replace(/\s*\n\s*/g, ' ')); });
    rows.협력기관.forEach(function (x) { if (T(x.기관명)) put('인력협력실적', '협력 기관 ' + [T(x.기관명), T(x.역할)].filter(String).join(': ').replace(/\s*\n\s*/g, ' ')); });
    extra.forEach(function (x) { put('인력협력실적', x); });
  }
  na = lostTbl.concat(na);
  // 일정표(간트) → 같은 이름 세부사업의 시기. 세부사업 줄이 하나도 없으면 줄을 만든다.
  var lost = 0, had = rows.세부사업.length;
  gantt.forEach(function (x) {
    var hit = null; rows.세부사업.forEach(function (r) { if (!hit && rowKey('세부사업', r.세부사업명) === rowKey('세부사업', x.name)) hit = r; });
    if (hit) { if (!T(hit[x.key])) hit[x.key] = x.when; }
    else if (!had) { var nr = { 세부사업명: x.name }; nr[x.key] = x.when; rows.세부사업.push(nr); }
    else lost++;
  });
  if (lost) nb.push('일정표에서 세부사업 표와 이름이 맞지 않는 항목이 ' + lost + '개 있어 넣지 못했습니다.');
  if (noColor) nb.push('일정표 칸 색은 읽지 못했습니다(글자나 기호가 있는 칸만 읽습니다).');
  var form = '', basis = '';
  if (perfBg || (perfCol && rows.성과목표.length)) { form = '성과중심형'; basis = '한글 파일의 제목·표 열로 판단(성과목표·평가 도구 또는 사업계획배경)'; }
  else if (outCol) { form = '산출중심형'; basis = '한글 파일의 제목·표 열로 판단(세부사업별 산출목표)'; }
  var a = { notes: na, 양식근거: basis }; if (form) a.양식종류 = form;
  Object.keys(A).forEach(function (k) { a[k] = A[k]; });
  var tt = _peHwpxTitle_(blocks), nm = T(a.사업명).split('\n')[0].trim() || tt.사업명;          // 표의 사업명 칸이 우선, 없으면 제목 줄
  var ym = /(20\d{2})\s*(?:학년도|년도|년)/.exec(nm);
  if (nm) a.사업명 = nm; else delete a.사업명;
  a.연도 = tt.연도 || (ym ? ym[1] : '');
  var b = { notes: nb }, pick = function (src, keys) { var o2 = {}; keys.forEach(function (k) { o2[k] = T(src[k]); }); return o2; };
  if (kind === '계획서') {
    b.세부사업 = rows.세부사업.map(function (r) { return pick(r, ['세부사업명', '활동내용', '시기', '횟수', '참여인원', '산출목표', '모니터링방법', '금액']); });
    b.성과목표 = rows.성과목표.map(function (r) { return pick(r, ['성과목표', '평가도구', '목표치', '측정시기']); });
    b.수행인력 = rows.인력.map(function (r) { return pick(r, ['직위', '역할']); });
    b.협력기관 = rows.협력기관.map(function (r) { return pick(r, ['기관명', '맡는세부사업', '역할']); });
  } else {
    b.세부사업실적 = rows.세부사업.map(function (r) {
      var o3 = pick(r, ['세부사업명', '실제시기', '실제횟수', '실인원', '연인원', '산출실적', '달성률']);
      var pt = T(r.계획글), qt = T(r.결과글), once = function (s, re) { var m = s.match(re); return m && m.length === 1 ? m[0].replace(/^[^\d]*/, '').trim() : ''; };          // 글에 딱 한 번 적힌 값만 옮긴다
      if (pt) { if (!T(r.횟수)) r.횟수 = once(pt, /총\s*\d+\s*회/g); if (!T(r.시기)) r.시기 = (/^\d{1,2}\s*월?\s*[~∼-]\s*\d{1,2}\s*월/.exec(pt) || [''])[0]; r.산출목표 = T(r.산출목표) ? r.산출목표 + '\n추진 계획: ' + pt : pt; }
      if (qt) { if (!o3.실제횟수) o3.실제횟수 = once(qt, /총\s*\d+\s*회/g); if (!o3.실제시기) o3.실제시기 = (/^\d{1,2}\s*월?\s*[~∼-]\s*\d{1,2}\s*월/.exec(qt) || [''])[0]; o3.산출실적 = o3.산출실적 ? o3.산출실적 + '\n추진 결과: ' + qt : qt; }
      if (!o3.연인원) o3.연인원 = once(o3.산출실적, /연인원\s*[\d,]+\s*명/g);
      o3.계획횟수 = T(r.횟수); o3.계획시기 = T(r.시기); o3.계획산출목표 = T(r.산출목표); if (!o3.실인원) o3.실인원 = T(r.참여인원);
      return o3;
    });
    b.성과목표실적 = rows.성과목표.map(function (r) {
      var o4 = pick(r, ['성과목표', '목표치', '평가도구', '사전값', '사후값']), v = T(r.달성여부) || T(r.평가결과), ev = T(r.평가결과);
      if (ev) { if (!o4.사후값) o4.사후값 = ev; if (!o4.사전값) { var pv = /사전\s*(?:값|평균|점수)?\s*[:은]?\s*(\d[\d.,]*\s*(?:점|일|명|회|%|시간)?)/.exec(ev); if (pv) o4.사전값 = pv[1].trim(); } }          // 평가 결과 글은 사후 칸에 그대로
      o4.달성여부 = /미\s*달성|달성하지\s*못|못\s*(?:미|달성)/.test(v) ? '미달성' : /부분/.test(v) ? '부분달성' : /달성|○|O|예/.test(v) ? '달성' : '';
      return o4;
    });
  }
  return { a: a, b: b };
}


// ── 워드(docx) — 같은 블록 모양으로 바꿔 _peHwpxMap_ 를 그대로 쓴다 ─────────────
// bytes → { ok, trees:[document 나무], cut } | { ok:false, message }
function _peDocxRead_(bytes) {
  if (!bytes || bytes.length < 4) return { ok: false, message: '파일이 비어 있습니다.' };
  if ((bytes[0] & 255) === 0xD0 && (bytes[1] & 255) === 0xCF) return { ok: false, message: '옛 워드(.doc) 파일이나 암호가 걸린 파일은 읽을 수 없습니다. 워드에서 [다른 이름으로 저장 › Word 문서(.docx)] 또는 PDF로 저장해 올려 주세요.' };
  if ((bytes[0] & 255) !== 0x50 || (bytes[1] & 255) !== 0x4B) return { ok: false, message: '워드(docx) 파일 형식이 아닙니다.' };
  var blobs;
  try { blobs = Utilities.unzip(Utilities.newBlob(bytes, 'application/zip', 'a.zip')); } catch (e) { return { ok: false, message: '파일이 너무 크거나 열 수 없습니다.' }; }
  var doc = blobs.filter(function (b) { return /^word\/document\.xml$/i.test(String(b.getName() || '')); })[0];
  if (!doc) return { ok: false, message: '워드 문서 내용을 찾지 못했습니다.' };
  if (doc.getBytes().length > PE_HWPX_MAX_TOTAL_) return { ok: false, message: '문서가 너무 커서 읽을 수 없습니다. 계획서 부분만 저장해 올려 주세요.' };
  var xml = doc.getDataAsString('UTF-8');
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return { ok: false, message: '읽을 수 없는 형식의 문서입니다.' };
  var bud = { n: 0, max: PE_HWPX_MAX_NODES_, cut: false }, tree;
  try { tree = _peXmlTree_(XmlService.parse(xml).getRootElement(), bud); } catch (e2) { return { ok: false, message: '워드 문서를 읽지 못했습니다.' }; }
  return { ok: true, trees: [tree], cut: bud.cut };
}
var PE_DOCX_SKIP_ = { pPr: 1, rPr: 1, sectPr: 1, tblPr: 1, tblGrid: 1, trPr: 1, del: 1, instrText: 1, delText: 1, footnoteReference: 1, endnoteReference: 1 };
// 문단 글 — w:t 글, w:tab → ' ', w:br·w:cr → '\n'. 글상자(txbxContent) 문단은 onBox 로 넘긴다
function _peDocxParaText_(p, onBox) {
  var buf = '';
  (function f(n) {
    if (typeof n === 'string' || PE_DOCX_SKIP_[n.n]) return;
    if (n.n === 't') { buf += (n.c || []).filter(function (k) { return typeof k === 'string'; }).join(''); return; }
    if (n.n === 'tab') { buf += ' '; return; }
    if (n.n === 'br' || n.n === 'cr') { buf += '\n'; return; }
    if (n.n === 'txbxContent') { if (onBox) onBox(n); return; }
    (n.c || []).forEach(f);
  })(p);
  return buf.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
}
function _peDocxAttr_(node, name) { var k = _peHwpxKid_(node, name); return k ? (k.a.val != null ? String(k.a.val) : '') : null; }
function _peDocxCell_(tc) {
  var ps = [];
  (function f(n) {
    if (typeof n === 'string' || PE_DOCX_SKIP_[n.n] || n.n === 'tcPr') return;
    if (n.n === 'p') { var s = _peDocxParaText_(n); if (s) ps.push(s); return; }
    if (n.n === 'tbl') { var parts = []; _peDocxRows_(n).forEach(function (r) { r.forEach(function (x) { var t = x.s.replace(/\s*\n\s*/g, ' ').trim(); if (t) parts.push(t); }); }); if (parts.length) ps.push(parts.join(' / ')); return; }
    (n.c || []).forEach(f);
  })(tc);
  return ps.join('\n');
}
// 행마다 칸 [{ s, cs, vm:'restart'|'cont'|'' }]
function _peDocxRows_(tbl) {
  var rows = [];
  (function f(n) {
    (n.c || []).forEach(function (k) {
      if (typeof k === 'string') return;
      if (k.n === 'tr') {
        var r = [];
        (function g(m) { (m.c || []).forEach(function (x) { if (typeof x === 'string') return; if (x.n === 'tc') { var pr = _peHwpxKid_(x, 'tcPr'), vm = pr ? _peDocxAttr_(pr, 'vMerge') : null; r.push({ s: _peDocxCell_(x), cs: Math.max(1, Number(pr && _peDocxAttr_(pr, 'gridSpan')) || 1), vm: vm === null ? '' : vm === 'restart' ? 'restart' : 'cont' }); } else if (x.n === 'sdt' || x.n === 'sdtContent' || x.n === 'customXml') g(x); }); })(k);
        rows.push(r);
      } else if (k.n === 'sdt' || k.n === 'sdtContent' || k.n === 'customXml') f(k);
    });
  })(tbl);
  return rows;
}
// 표 → hwpx 와 같은 { t:'tbl', g, o } — gridSpan 은 옆으로, vMerge(이어짐)는 위 칸 글을 복사하고 o=false
function _peDocxTable_(tbl) {
  var rows = _peDocxRows_(tbl).slice(0, 1000), g = [], o = [], maxC = 0;
  rows.forEach(function (r) { var w = 0; r.forEach(function (x) { w += x.cs; }); maxC = Math.max(maxC, w); });
  maxC = Math.min(maxC, 100);
  if (!rows.length || !maxC) return null;
  if (rows.length * maxC > PE_HWPX_MAX_CELLS_) rows = rows.slice(0, Math.floor(PE_HWPX_MAX_CELLS_ / maxC));
  rows.forEach(function (r, ri) {
    var gr = [], or = [], c;
    for (c = 0; c < maxC; c++) { gr.push(''); or.push(false); }
    c = 0;
    r.forEach(function (x) {
      for (var d = 0; d < x.cs && c + d < maxC; d++) {
        if (x.vm === 'cont' && ri > 0) { gr[c + d] = g[ri - 1][c + d]; or[c + d] = false; }
        else { gr[c + d] = x.s; or[c + d] = d === 0; }
      }
      c += x.cs;
    });
    g.push(gr); o.push(or);
  });
  return { t: 'tbl', g: g, o: o };
}
function _peDocxBlocks_(tree) {
  var out = [];
  function walk(n) {
    if (typeof n === 'string' || PE_DOCX_SKIP_[n.n]) return;
    if (n.n === 'p') { var boxes = [], s = _peDocxParaText_(n, function (b) { boxes.push(b); }); if (s) out.push({ t: 'p', s: s }); boxes.forEach(walk); return; }
    if (n.n === 'tbl') { var tb = _peDocxTable_(n); if (tb) out.push(tb); return; }
    (n.c || []).forEach(walk);
  }
  if (tree) walk(tree);
  return out;
}
