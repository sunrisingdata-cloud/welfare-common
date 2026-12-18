// ============================================================================
// 중간평가·월별기록·연말평가 PDF 양식 (2026-10-27) — 초기면담·재사정 양식과 같은 모양: 결재칸 + 제목 + 작성일·회원명·작성자 머리 표 + 번호 붙은 소제목 + 질문(굵게) 아래 글 + 목표 표 + 서명.
//   질문별 답이 비어 있으면 제목째 지우고(_pruneItemPairs_), 목표 표의 빈 줄도 지운다(_pruneEmptyGoalRows_). 토큰은 기존 양식과 같다.
//   만들기: 편집기에서 양식_중간평가생성() · 양식_월별기록생성() · 양식_연말평가생성()
// ============================================================================
// 2026-11-02 사용자 docx 양식으로 개편 — 빨간 글씨(작성 안내)는 넣지 않는다. {{키__눈금}}·{{감정__표}}·{{목표표}}·{{목표실천표}}·{{키__체크}} 는
//   60_pdf.js 가 PDF 를 만들 때 점수 막대·감정 표·목표 표·체크 표시로 바꾼다. 서명은 한 줄(작성일 | 회원 서명 | 직원 서명, sign3).
//   월별기록은 V1(2026년 10월까지 기록)과 V2(11월부터) 두 양식 — V2 는 일지정의가 아니라 스크립트 속성 PDF_월별기록V2_DocID 에 둔다.
var _ISP_DOC2_ = {
  중간평가: {
    title: '중간평가 기록지', noAppr: true, header: [['작성일', '{{평가일}}', '회원명', '{{회원명}}']],
    blocks: [
      { sec: '1. 연간 목표 및 계획 점검' },
      { items: [['1) 상반기 동안 목표를 실천하면서 나의 노력으로 잘 해낸 점은 무엇인가요?', '{{상반기잘한점}}'],
        ['2) 상반기 동안 목표를 실천하는 과정에서 방해가 되었거나 어려움을 느낀 점은 무엇인가요?', '{{상반기어려운점}}']] },
      { sec: '2. 내가 디자인해온 삶의 모습 돌아보기' },
      { items: [['1) 상반기를 보낸 지금, 나는 나 자신에 대해 어떻게 생각하고 있나요?', '{{자기평가점수__눈금}}'],
        ['2) 그렇게 생각하는 이유는 무엇인가요?', '{{도달이유}}'],
        ['3) 지금 내가 생각하는 ‘나’는 어떤 사람인가요?', '{{지금의나}}'],
        ['4) 지금 나의 삶은 연초에 내가 바라던 모습과 얼마나 가까운가요?', '{{연초모습도달__체크}}']] },
      { sec: '3. 연간 목표 및 계획 재수립' },
      { goalsDyn: true },
      { items: [['1) 하반기 목표 달성을 위해 지원이 필요한 점은 무엇인가요?', '{{하반기지원필요}}']] },
      { sec: '4. 직원 피드백', noLine: true },
      { items: [['1) 객관적 정보', '{{직원피드백_객관}}'], ['2) 사정 (강점 및 변화)', '{{직원피드백_사정}}'], ['3) 지원 계획', '{{직원피드백_계획}}'], ['', '{{직원피드백}}']] },          // 마지막은 예전 한 칸 기록용(값이 없으면 지워진다)
      { sign3: '{{평가일}}' }
    ]
  },
  월별기록: {          // V1 — 2026년 10월까지 기록
    title: '{{기록월}}월 월별기록지', noAppr: true, header: [['작성일', '{{기록일}}', '회원명', '{{회원명}}'], ['구분', '{{구분__체크}}']],
    blocks: [
      { sec: '1. ' + _instName_() + ' 활동 소감' },
      { items: [['1) 이번 달 부서활동과 일중심일과에 대한 소감을 작성해주세요.', '{{활동소감1}}'], ['2) 이번 달 소그룹 활동에 대한 소감을 작성해주세요.', '{{활동소감2}}'],
        ['3) 이번 달 ' + _instName_() + '에서 직원 또는 회원과의 관계에 대한 소감을 작성해주세요.', '{{활동소감3}}'], ['4) 이번 달 ' + _instName_() + ' 활동에서 아쉬웠던 점은 무엇인가요?', '{{활동소감4}}']] },
      { sec: '2. 목표 점검 및 실천 계획' },
      { goalsDyn: true },
      { items: [['1) 이번 달 목표 달성을 위해 실천했거나 노력한 점은 무엇인가요?', '{{이번달실천노력}}'], ['2) 다음 달 목표 달성을 위해 노력하거나 보완할 점은 무엇인가요?', '{{다음달보완점}}']] },
      { sec: '3. 개인 생활의 변화' },
      { items: [['1) 약물변경, 증상의 변화 또는 월별만남에서 추가로 나누고 싶은 주제', '{{개인생활변화}}']] },
      { sec: '4. 직원 피드백' },
      { items: [['회원의 목표 실천 과정에서 관찰된 강점, 아쉬운점, 지원 계획 등', '{{직원피드백}}']] },
      { sign3: '{{기록일}}' }
    ]
  },
  월별기록V2: {        // V2 — 2026년 11월부터 기록
    title: '{{기록월}}월 월별기록지', noAppr: true, header: [['작성일', '{{기록일}}', '회원명', '{{회원명}}'], ['구분', '{{구분__체크}}']],
    blocks: [
      { sec: '1. ' + _instName_() + ' 활동 소감' },
      { sub: '1) 전반적인 소감' },
      { items: [['(1) 이번 달 전반적인 감정 상태는 어땠나요?', '{{감정__표}}'],
        ['(2) 선택한 감정 중 주로 느낀 감정과 어떤 상황에서 그러한 감정을 느꼈는지 적어주세요.', '{{주요감정상황}}']] },
      { sub: '2) 관계' },
      { items: [['(1) 이번 달 ' + _instName_() + ' 사람들과의 관계에 만족한다.', '{{관계만족__눈금}}'],
        ['(2) 그렇게 점수를 준 이유는 무엇인가요? 떠오르는 사람과의 순간이 있다면 함께 적어주세요.', '{{관계만족이유}}']] },
      { sub: '3) 자발적 참여' },
      { items: [['(1) 이번 달 나는 ' + _instName_() + ' 활동에 내 의지로 참여했다.', '{{자발적참여__눈금}}'],
        ['(2) 그렇게 점수를 준 이유는 무엇인가요? 내 의지로 참여했다고 느낀 때나 그렇지 않았다고 느낀 때가 있다면 함께 적어주세요.', '{{자발적참여이유}}']] },
      { sub: '4) 활동별 소감' },
      { items: [['(1) 일중심의일과', '{{일중심소감}}'], ['(2) 소그룹활동', '{{소그룹소감}}']] },
      { sub: '5) 기타' },
      { items: [['(1) 이번 달 ' + _instName_() + '에서 활동하며 아쉬웠던 점', '{{아쉬운점__체크}}'],
        ['(2) 가장 아쉬웠던 한 가지와, 그 때 필요했던 것은 무엇인가요?', '{{가장아쉬운점}}']] },
      { sec: '2. 목표 점검 및 실천 계획' },
      { goalsDyn: true },
      { items: [['1) 이번 달 목표 달성을 위해 실천했거나 노력한 점은 무엇인가요?', '{{목표실천표}}'], ['2) 다음 달 목표 달성을 위해 노력하거나 보완할 점은 무엇인가요?', '{{목표보완표}}']] },
      { sec: '3. 개인 생활의 변화' },
      { items: [['1) 회원 변화 기록', '{{회원변화기록}}'],
        ['2) 앞의 내용과 관련이 없더라도 직원과 나누고 싶은 개인적 고민이 있다면 편하게 적어주세요.', '{{개인적고민}}']] },
      { sec: '4. 직원 피드백', noLine: true },
      { items: [['1) 객관적 정보', '{{직원피드백_객관}}'], ['2) 사정 (강점 및 변화)', '{{직원피드백_사정}}'], ['3) 지원 계획', '{{직원피드백_계획}}']] },
      { sign3: '{{기록일}}' }
    ]
  },
  연말평가: {
    title: '연말평가 기록지', noAppr: true, header: [['작성일', '{{평가일}}', '회원명', '{{회원명}}']],
    blocks: [
      { sec: '1. 자기점검 보드 살펴보기' },
      { items: [['1) 자기점검 보드를 보며, 올해 나에게 어떤 변화가 있었는지 자유롭게 적어보세요.', '{{올해변화}}']] },
      { sec: '2. 내가 디자인해온 삶의 모습 돌아보기' },
      { items: [['1) 올 한 해를 보낸 지금, 나는 나 자신에 대해 어떻게 생각하고 있나요?', '{{자기평가점수__눈금}}'],
        ['2) 그렇게 생각하는 이유는 무엇인가요?', '{{도달이유}}'],
        ['3) 지금 내가 생각하는 ‘나’는 어떤 사람인가요?', '{{지금의나}}'],
        ['4) 지금 나의 삶은 연초에 내가 바라던 모습과 얼마나 가까운가요?', '{{도달정도__체크}}']] },
      { sec: '3. 연간 목표 및 계획 점검' },
      { sub: '1) 연간 목표 달성도' },
      { goalsDyn: true },
      { items: [['2) 회원 종합 소감', '{{회원종합소감}}'], ['3) 직원 종합 소감 — ① 객관적 정보', '{{직원종합소감_객관}}'], ['3) 직원 종합 소감 — ② 사정 (강점 및 변화)', '{{직원종합소감_사정}}'], ['3) 직원 종합 소감 — ③ 지원 계획', '{{직원종합소감_계획}}'], ['3) 직원 종합 소감 (예전 기록)', '{{직원종합소감}}']] },
      { sec: '4. 미래 희망 계획(선택)', noLine: true },
      { items: [['', '{{미래희망계획}}']] },
      { sign3: '{{평가일}}' }
    ]
  }
};
// 서명 한 줄(2026-11-02) — 예전엔 작성일·회원·직원이 세로로 늘어서 있었다. [작성일 | 회원 서명 | 직원 서명] 머리 줄 + 서명 그림 줄.
function _dxSign3_(dateTok) {
  var FILL = String(_FORM_LABEL_BG_).replace('#', ''), w = [2400, 3720, 3720];
  var lab = function (t, wd) { return _dxCell_(t, { w: wd, fill: FILL, size: 20, bold: true, align: 'center', keep: true }); };
  return _dxP2_('', 10, false, 160, 0) + _dxTable_(w, _dxRow_(400, lab('작성일', w[0]) + lab('회원 서명', w[1]) + lab('직원 서명', w[2])) +
    _dxRow_(1100, _dxCell_(dateTok, { w: w[0], size: 20, align: 'center' }) + _dxCell_('{{회원서명}}', { w: w[1], size: 20, align: 'center' }) + _dxCell_('{{직원서명}}', { w: w[2], size: 20, align: 'center' })), true);
  // 예전 '{{서명표기}}'(회원 서명 일시·입회 직원) 줄은 뺐다(2026-11-02 사용자: 필요 없음) — 그 정보는 시트(회원서명일시·서명입회직원)에 그대로 남는다.
}
function _ispItemLabels_(code) {
  var set = {}, cfg = _ISP_DOC2_[code]; if (!cfg) return set;
  cfg.blocks.forEach(function (b) { (b.items || []).forEach(function (it) { if (it[0]) { set[it[0]] = 1; set[_ddNoNum_(it[0])] = 1; } }); });          // 문서형 양식(94_isp_cards.js)은 질문 앞 번호를 뗀 글로 쓴다
  return set;
}
function _ispSubLabels_(code) {          // 소제목 글(번호 뗀 것) — 아래 질문이 모두 지워진 소제목을 같이 지울 때 쓴다(60_pdf_isp.js _ddPruneLonelySubs_)
  var set = {}, cfg = _ISP_DOC2_[code]; if (!cfg) return set;
  cfg.blocks.forEach(function (b) { if (b.sub) set[_ddNoNum_(b.sub)] = 1; });
  return set;
}
function _ispSecLabels_(code) {
  var set = {}, cfg = _ISP_DOC2_[code]; if (!cfg) return set;
  cfg.blocks.forEach(function (b) { if (b.sec) set[b.sec] = 1; });
  return set;
}
// 월별기록·중간평가·연말평가 PDF 글 위계(2026-11-03): 큰 제목(굵은 파랑 13pt + 아래 선) > 소제목(굵은 파랑 12pt) > 질문(굵게 10.5pt) > 본문(10pt, 질문보다 안으로 들여 쓰고 줄 간격 1.4).
//   o: {size, bold, color, before, after, keep, left(twip), line(240=한 줄 간격), border(아래 선)}
function _dxP3_(text, o) {
  var run = _dxRun_(text, o.size, !!o.bold); if (o.color) run = run.replace('<w:sz ', '<w:color w:val="' + o.color + '"/><w:sz ');
  return '<w:p><w:pPr>' + (o.keep ? '<w:keepNext/>' : '') + (o.border ? '<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="2" w:color="1B2B66"/></w:pBdr>' : '') +
    '<w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after || 0) + '"' + (o.line ? ' w:line="' + o.line + '" w:lineRule="auto"' : '') + '/>' + (o.left ? '<w:ind w:left="' + o.left + '"/>' : '') + (o.align ? '<w:jc w:val="' + o.align + '"/>' : '') + '</w:pPr>' + run + '</w:p>';
}
function _dxSecTitle_(t, noLine) { return _dxP3_(t, { size: 22, bold: true, color: '1B2B66', before: 320, after: 20, keep: true }); }          // noLine: 아래 선 없이(질문 표가 바로 이어지는 '4. 직원 피드백')
function _dxSubTitle_(t, afterSec) { return _dxP3_(t, { size: 22, bold: true, color: '1B2B66', before: afterSec ? 40 : 140, after: 40, keep: true, left: 100 }); }          // 큰 제목보다 한 칸 안쪽
function _dxQuestion_(t) { return _dxP3_(t, { size: 20, bold: true, before: 160, after: 60, keep: true }); }
function _dxAnswer_(t, indent) { return _dxP3_(t, { size: 20, before: 0, after: 60, left: indent ? 280 : 0, line: 336 }); }
function _ispDoc2Xml_(code) {
  var cfg = _ISP_DOC2_[code], FILL = String(_FORM_LABEL_BG_).replace('#', ''), TOTAL = 9840, out = '', ap = cfg.noAppr ? { 라벨들: [], 토큰들: [] } : _apprLabelsFor_(code);          // noAppr: 결재를 받지 않는 양식(결재칸 없음)
  if (ap.라벨들.length >= 2) {
    var cw = 1120, innerW = ap.라벨들.length * cw, padW = TOTAL - innerW - 40;
    var innerRows = _dxRow_(480, ap.라벨들.map(function (l) { return _dxCell_(l, { w: cw, fill: FILL, size: 18, align: 'center', mh: 40 }); }).join('')) + _dxRow_(880, ap.토큰들.map(function (t) { return _dxCell_(t, { w: cw, size: 18, align: 'center', mh: 40, mv: 40 }); }).join(''));
    out += _dxTable_([padW, innerW + 40], _dxRow_(300, _dxCell_('', { w: padW, mh: 0, mv: 0 }) + _dxCell_('', { w: innerW + 40, mh: 20, mv: 20, inner: _dxTable_(ap.라벨들.map(function () { return cw; }), innerRows, true, null, null, null, true) })), false);
  }
  out += _dxPara_('', 20) + _dxPara_(cfg.title, 34, true, 'center') + _dxPara_('', 20);
  var lab = function (t, w) { return _dxCell_(t, { w: w, fill: FILL, size: 20, bold: true, align: 'center' }); };
  if (cfg.header.some(function (h) { return h.length === 6; })) {          // 한 줄에 셋(작성일 · 회원명 · 구분) — 재사정 머리 표와 같은 폭
    var hw = [1100, 2000, 1100, 2300, 1100, 2240];
    out += _dxTable_(hw, cfg.header.map(function (h) { return _dxRow_(440, [0, 1, 2].map(function (i) { return lab(h[i * 2], hw[i * 2]) + _dxCell_(h[i * 2 + 1], { w: hw[i * 2 + 1], size: 20 }); }).join('')); }).join(''), true);
  } else {
    var LW = 1300, VW = 3620;
    var hrows = cfg.header.map(function (h) { return _dxRow_(440, lab(h[0], LW) + _dxCell_(h[1], h[2] ? { w: VW, size: 20 } : { w: VW + LW + VW, span: 3, size: 20 }) + (h[2] ? lab(h[2], LW) + _dxCell_(h[3], { w: VW, size: 20 }) : '')); }).join('');
    out += _dxTable_([LW, VW, LW, VW], hrows, true);
  }
  var prevSec = false;
  cfg.blocks.forEach(function (b) {
    var wasSec = prevSec; prevSec = !!b.sec;
    if (b.sec) out += _dxSecTitle_(b.sec);
    else if (b.sub) out += _dxSubTitle_(b.sub, wasSec);
    else if (b.goalsDyn) out += _dxP2_('{{목표표}}', 20, false, 60, 40);          // 60_pdf.js 가 목표 표(달성도 막대 포함)로 바꾼다
    else if (b.sign3) out += _dxSign3_(b.sign3);
    else if (b.items) b.items.forEach(function (it) { out += (it[0] ? _dxQuestion_(it[0]) : '') + _dxAnswer_(it[1], !!it[0]); });
    else if (b.goals) {
      var gw = [1600, 3300, 3300, 1640], gr = _dxRow_(420, b.goals.map(function (h, i) { return _dxCell_(h, { w: gw[i], fill: FILL, size: 20, bold: true, align: 'center' }); }).join(''));
      for (var g = 1; g <= 8; g++) gr += _dxRow_(480, [1, 2, 3, 4].map(function (c, i) { return _dxCell_('{{목표' + g + '_c' + c + '}}', { w: gw[i], size: 20 }); }).join(''));
      out += _dxP2_('', 10, false, 40, 0) + _dxTable_(gw, gr, true);
    } else if (b.signature) {
      out += _dxSecTitle_('서명') + _dxTable_([4920, 4920], _dxRow_(420, lab('직원 서명', 4920) + lab('회원 서명', 4920)) + _dxRow_(1300, _dxCell_('{{직원서명}}', { w: 4920, size: 20, align: 'center' }) + _dxCell_('{{회원서명}}', { w: 4920, size: 20, align: 'center' })), true);
    }
  });
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + out +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="760" w:right="1000" w:bottom="760" w:left="1000" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>';
}
function _ispMakeDoc2_(code) {
  _requireSuperAdmin_();
  var sh = _sheet_('기초정보_SS_ID', '일지정의'), hm = _headerMap_(sh), def = _rows_(sh).filter(function (x) { return x['일지종류코드'] === code; })[0];
  if (!def) { var e = '일지정의에 ' + code + ' 행이 없습니다.'; Logger.log(e); return e; }
  var old = String(def['PDF양식DocID'] || ''), r = _dxUploadDoc_(['월별기록', '중간평가', '연말평가'].indexOf(code) >= 0 ? _ispCardXml_(code) : _ispDoc2Xml_(code), '[일지 양식] ' + _ISP_DOC2_[code].title.replace(/\{\{|\}\}/g, ''));
  sh.getRange(def._row, hm['PDF양식DocID'] + 1).setValue(r.docId);
  if (old && old !== r.docId) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e2) {} }
  var msg = code + ' 양식을 만들었습니다 → ' + r.url; Logger.log(msg); return msg;
}
function 양식_월별기록V2생성() {
  _requireSuperAdmin_();
  var props = PropertiesService.getScriptProperties(), old = props.getProperty('PDF_월별기록V2_DocID') || '';
  var r = _dxUploadDoc_(_ispCardXml_('월별기록V2'), '[일지 양식] 월별기록지 V2');
  props.setProperty('PDF_월별기록V2_DocID', r.docId);
  if (old && old !== r.docId) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e2) {} }
  var msg = '월별기록 V2 양식(2026년 11월 기록부터)을 만들었습니다 → ' + r.url; Logger.log(msg); return msg;
}
// 2026-11-02 양식 개편분을 한 번에 다시 만든다(편집기에서 1회) — 재사정·중간평가·월별기록(V1·V2)·연말평가·초기면담
function 양식_ISP개편생성() {
  _requireSuperAdmin_();
  var out = [양식_재사정보드생성(), 양식_중간평가생성(), 양식_월별기록생성(), 양식_월별기록V2생성(), 양식_연말평가생성(), 양식_초기면담생성()];
  Logger.log(out.join('\n')); return out.join('\n');
}
// 중간평가는 2026년분이 예전 양식으로 이미 진행됐으므로 일지정의의 양식(예전)을 덮어쓰지 않고, 2027년 평가부터 쓰는 새 양식을 따로 만든다(60_pdf.js 가 평가연도로 고른다).
function 양식_중간평가V2생성() {
  _requireSuperAdmin_();
  var props = PropertiesService.getScriptProperties(), old = props.getProperty('PDF_중간평가V2_DocID') || '';
  var r = _dxUploadDoc_(_ispCardXml_('중간평가'), '[일지 양식] 중간평가 기록지 V2');
  props.setProperty('PDF_중간평가V2_DocID', r.docId);
  if (old && old !== r.docId) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e2) {} }
  var msg = '중간평가 V2 양식(2027년 평가부터)을 만들었습니다 → ' + r.url + ' (2026년 중간평가는 예전 양식 그대로)'; Logger.log(msg); return msg;
}
function 양식_중간평가생성() { return 양식_중간평가V2생성(); }          // 예전 이름 — 예전 양식을 덮어쓰지 않게 새 양식(V2) 생성으로 연결
function 양식_월별기록생성() { return _ispMakeDoc2_('월별기록'); }
function 양식_연말평가생성() { return _ispMakeDoc2_('연말평가'); }

// 목표 표에서 모든 칸이 빈 줄을 지운다(머리 줄은 남김). 첫 칸 머리글이 욕구순위·욕구·우선순위인 표만.
function _pruneEmptyGoalRows_(body) {
  try {
    body.getTables().forEach(function (t) {
      // 월별기록 '목표별 실천·노력한 점 / 다음 달 보완할 점' 표(94_isp_cards.js _cdPractice_) — 맨 위 줄은 질문, 둘째 줄은 '목표 | 이번 달 실천…', 그 아래 6줄 고정이라 목표가 6개보다 적으면 빈 줄이 남았다(2026-11-23 고침).
      //   채운 줄만 남기고, 하나도 안 채웠으면 표(질문 포함)째 지운다.
      if (t.getNumRows() >= 4 && t.getRow(1).getNumCells() === 2 && t.getRow(1).getCell(0).getText().trim() === '목표' && /실천|보완/.test(t.getRow(1).getCell(1).getText())) {
        var anyFilled = false;
        for (var r2 = t.getNumRows() - 1; r2 >= 2; r2--) {
          var rw = t.getRow(r2), emp = !rw.getCell(0).getText().trim() && !rw.getCell(1).getText().trim();
          if (!emp) anyFilled = true; else if (r2 >= 3) t.removeRow(r2);
        }
        if (!anyFilled) t.removeFromParent();
        return;
      }
      var h = t.getRow(0).getCell(0).getText().trim();
      if (['욕구순위', '욕구', '우선순위'].indexOf(h) < 0 && !(h === '목표' && t.getRow(0).getNumCells() >= 3 && t.getRow(0).getCell(1).getText().trim() === '계획')) return;          // + 월별기록 카드 양식 목표 표(목표|계획|목표 달성도)
      for (var r = t.getNumRows() - 1; r >= 1; r--) {
        var row = t.getRow(r), empty = true;
        for (var c = 0; c < row.getNumCells(); c++) if (row.getCell(c).getText().trim()) { empty = false; break; }
        if (empty && t.getNumRows() > 2) t.removeRow(r);
      }
    });
  } catch (e) {}
}


// ISP 양식 검토용 파일 내보내기(2026-10-28) — 담당자가 양식을 점검하도록 지금 쓰는 ISP 양식 5종을 PDF·워드(.docx)로 저장해 폴더 하나에 모아 준다.
//   양식에는 {{재사정일}} 같은 채움 자리 표시가 그대로 보인다(실제 회원 정보는 없음). 폴더는 PDF 루트 아래 '양식 검토용'. 다시 실행하면 새 폴더(날짜 시각)를 만든다.
function 양식_ISP검토파일만들기() {
  _requireSuperAdmin_();
  var defs = _rows_(_sheet_('기초정보_SS_ID', '일지정의')), out = ['■ ISP 양식 검토용 파일'];
  var folder = _subFolder_(_subFolder_(_pdfRootFolder_(), '양식 검토용'), Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'));
  ['초기면담', '재사정', '월별기록', '중간평가', '연말평가'].forEach(function (code) {
    var def = defs.filter(function (x) { return x['일지종류코드'] === code; })[0], id = def ? String(def['PDF양식DocID'] || '') : '';
    if (!id) { out.push('  ✗ ' + code + ' — 양식이 없습니다'); return; }
    try {
      var pdf = DriveApp.getFileById(id).getAs('application/pdf').setName(code + ' 양식.pdf'), pf = folder.createFile(pdf);
      var res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=' + encodeURIComponent('application/vnd.openxmlformats-officedocument.wordprocessingml.document'), { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
      var wf = res.getResponseCode() === 200 ? folder.createFile(res.getBlob().setName(code + ' 양식.docx')) : null;
      out.push('  ✓ ' + code + ' — PDF ' + pf.getUrl() + (wf ? ' · 워드 ' + wf.getUrl() : ' · (워드 변환 실패 ' + res.getResponseCode() + ')') + ' · 구글 문서 https://docs.google.com/document/d/' + id + '/edit');
    } catch (e) { out.push('  ✗ ' + code + ' — ' + e.message); }
  });
  out.push('\n폴더: ' + folder.getUrl());
  var text = out.join('\n'); Logger.log(text); return text;
}
