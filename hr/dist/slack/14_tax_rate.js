// B2에 '국민연금'이 있는 시트 = 세금/퇴직금 시트. 탭마다 B2 를 읽어 보는 것은 느려서 찾은 이름을 6시간 기억한다(기억이 틀리면 다시 훑는다).
function _taxSheet_(ss) {
  const isTax = function (s) { const b2 = s.getRange('B2').getValue(); return !!b2 && b2.toString().indexOf('국민연금') !== -1; };
  let cache = null, name = '';
  try { cache = CacheService.getScriptCache(); name = cache.get('taxSheetName') || ''; } catch (e) {}
  if (name) { const s = ss.getSheetByName(name); if (s && isTax(s)) return s; }
  const sheets = ss.getSheets();
  for (let i = 0; i < sheets.length; i++) {
    if (isTax(sheets[i])) { try { cache.put('taxSheetName', sheets[i].getName(), 21600); } catch (e) {} return sheets[i]; }
  }
  return null;
}

// =========================================================================
// 세금/퇴직금 시트에 2026년 요율 자동 입력 (B열 항목 매칭 → C열 비율)
// Apps Script 편집기에서 fillTaxRates 실행 (연도 기본값 현재연도)
// =========================================================================
function fillTaxRates(year) {
  requireAdmin_();
  year = year || new Date().getFullYear();
  const ss = SpreadsheetApp.openById(SS_ID);

  const sheet = _taxSheet_(ss);
  if (!sheet) return { success: false, message: '세금/퇴직금 시트를 찾을 수 없습니다 (B2에 국민연금(근) 필요).' };

  // 2026년 기준 요율(%). 장기요양은 건강보험료 대비 %, 주민세는 소득세 대비 %.
  const rates = {
    '국민연금(근)': 4.75,
    '국민연금(사)': 4.75,
    '건강보험(근)': 3.595,
    '건강보험(사)': 3.595,
    '장기요양(근)': 13.14,   // 건강보험료 × 13.14%
    '장기요양(사)': 13.14,
    '고용보험(근)': 0.9,
    '고용보험(사)': 1.15,    // 실업급여 0.9 + 고용안정·직능 0.25 (150인 미만)
    '산재보험(사)': 0.66,    // 사회복지서비스업 0.6 + 출퇴근재해 0.06 (실제율은 공단 확인)
    '퇴직적립금(사)': 8.33,  // 월 평균임금의 1/12
    '주민세': 10             // 소득세 × 10% (지방소득세)
    // '소득세'는 간이세액표 기반이라 단일 비율로 넣지 않음 (별도 처리)
  };

  const data = sheet.getDataRange().getValues();
  let updated = 0;
  for (let i = 1; i < data.length; i++) {
    const y = data[i][0];
    const item = data[i][1] ? data[i][1].toString().trim() : '';
    if (y == year && rates.hasOwnProperty(item)) {
      sheet.getRange(i + 1, 3).setValue(rates[item]); // C열
      updated++;
    }
  }
  return { success: true, message: updated + '개 요율 입력 완료 (소득세 제외)' };
}

// 월급계산용: 세금/퇴직금 시트의 연도별 요율을 {항목: 비율} 객체로 반환
function getTaxRates(year) {
  requireAdmin_();
  year = year || new Date().getFullYear();
  const ss = SpreadsheetApp.openById(SS_ID);
  const sheet = _taxSheet_(ss);
  if (!sheet) return {};
  const data = sheet.getDataRange().getValues();
  const rates = {};
  for (let i = 1; i < data.length; i++) {
    const y = data[i][0];
    const item = data[i][1] ? data[i][1].toString().trim() : '';
    if (y == year && item) rates[item] = data[i][2];
  }
  return rates;
}
