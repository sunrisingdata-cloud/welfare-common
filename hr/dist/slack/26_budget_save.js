// =========================================================================
// 인건비 예산 저장 - 시트 '인건비예산_보조금' (연도별 누적, 그 연도 재작성)
// rows: 클라이언트 예산 계산 결과 배열 (+ 복지포인트)
// =========================================================================
function saveBudgetData(year, rows) {
  requireAdmin_();
  try {
    year = parseInt(year, 10);
    if (typeof rows === 'string') rows = JSON.parse(rows);
    rows = rows || [];
    const ss = SpreadsheetApp.openById(SS_ID);
    const headers = ['연도','직원ID','이름','직급','승급월',
      '승급전호봉','승급전단가','승급전근무월','승급후호봉','승급후단가','승급후근무월','기본급계',
      '명절휴가비','가족대상인원','가족수당합계','가족세부내역','연관리자수당','연정액급식비',
      '시간외단가','시간외근무시간','시간외합계','총인건비','퇴직금충당금',
      '건강보험','장기요양','국민연금','고용보험','산재보험','보험료합계','복지포인트'];
    let sheet = ss.getSheetByName('인건비예산_보조금');
    if (!sheet) {
      sheet = ss.insertSheet('인건비예산_보조금');
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
      sheet.setFrozenRows(1);
    } else if (sheet.getRange(1, 1).getValue() !== '연도') {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    }

    // 그 연도 기존 행 삭제
    const data = sheet.getDataRange().getValues();
    _deleteRowsGrouped_(sheet, data.map(function (r, i) { return i >= 1 && r[0] == year ? i + 1 : 0; }).filter(Boolean));

    const values = rows.map(r => [
      year, r.empId, r.name, r.grade, r.promoMonth || '',
      r.preHobon || '', r.preRate || 0, r.preMonths || 0, r.postHobon || '', r.postRate || 0, r.postMonths || 0, r.basicTotal || 0,
      r.holiday || 0, r.familyCount || 0, r.familySum || 0, r.familyDetail || '', r.manager || 0, r.meal || 0,
      r.otUnit || 0, r.otHours || 0, r.otTotal || 0, r.laborTotal || 0, r.retirement || 0,
      r.health || 0, r.longterm || 0, r.pension || 0, r.employment || 0, r.industrial || 0, r.insuranceTotal || 0, r.welfare || 0
    ]);
    if (values.length) {
      sheet.getRange(sheet.getLastRow() + 1, 1, values.length, headers.length).setValues(values);
    }
    return { success: true, message: year + '년 인건비 예산 ' + values.length + '건 저장' };
  } catch (e) {
    return { success: false, message: '저장 실패: ' + e.toString() };
  }
}

// =========================================================================
// 소요예산 재수립 → 현재 예산 교체 (2026-10-23)
//   소요예산 재수립 화면은 계산만 한다. 이 두 함수는 사용자가 [현재 예산을 소요예산으로 변경] 을 눌렀을 때만 쓴다.
//   현재 예산 = 시트 '인건비예산_보조금' 에 지금 저장돼 있는 그 연도 산출본(처음 저장한 값일 수도, 이미 한 번 소요예산으로 바꾼 값일 수도 있다 — '본 예산'이라
//   부르면 두 번째 변경이 처음 예산에서 바뀌는 것처럼 오해하므로 항상 '현재 예산'). 변경은 늘 현재 예산을 기준으로 이어진다.
//   교체 전 현재 예산은 '인건비예산_변경전백업' 탭에 복사해 두고, 무엇을 어떻게 바꿨는지는 '소요예산변경이력' 탭에 남긴다. 복지포인트는 기존 저장값을 직원별로 그대로 이어 쓴다. 제수당 설정은 바꾸지 않는다.
//   overrides: {overtimeHourLimit, overtimeChangeStart, overtimeChangeEnd, overtimeChangeLimit}
// =========================================================================
const BUDGET_SHEET_ = '인건비예산_보조금';
const BUDGET_BACKUP_SHEET_ = '인건비예산_변경전백업';
const BUDGET_LOG_SHEET_ = '소요예산변경이력';

// 저장된 그 연도 현재 예산 {headers, rows(행 배열), 직원수, 총계(총인건비+퇴직금충당금+보험료합계), 복지: {직원ID: 포인트}}
function _savedBudgetOf_(year) {
  const ss = SpreadsheetApp.openById(SS_ID);
  const out = { headers: [], rows: [], count: 0, total: 0, welfare: {} };
  const sheet = ss.getSheetByName(BUDGET_SHEET_);
  if (!sheet || sheet.getLastRow() < 2) return out;
  const data = sheet.getDataRange().getValues();
  const H = data[0], idx = {}; H.forEach(function (h, i) { idx[h] = i; });
  out.headers = H;
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] != year) continue;
    out.rows.push(data[i]);
    out.total += (Number(data[i][idx['총인건비']]) || 0) + (Number(data[i][idx['퇴직금충당금']]) || 0) + (Number(data[i][idx['보험료합계']]) || 0);
    out.welfare[String(data[i][idx['직원ID']])] = Number(data[i][idx['복지포인트']]) || 0;
  }
  out.count = out.rows.length;
  return out;
}
function _budgetTotalOf_(rows) {
  return rows.reduce(function (a, r) { return a + (Number(r.laborTotal) || 0) + (Number(r.retirement) || 0) + (Number(r.insuranceTotal) || 0); }, 0);
}

// 교체하기 전에 보여 줄 요약: 현재 예산(저장본) 총계 vs 소요예산(같은 산출 방식) 총계 + 현재 예산이 마지막으로 바뀐 때
function previewReplanBudget(year, overrides) {
  requireAdmin_();
  year = parseInt(year, 10);
  const saved = _savedBudgetOf_(year);
  const rows = getBudgetData(year, overrides).rows || [];
  // 현재 예산이 마지막으로 소요예산으로 바뀐 기록(그 연도) — 없으면 처음 저장한 그대로
  let last = null;
  const lg = SpreadsheetApp.openById(SS_ID).getSheetByName(BUDGET_LOG_SHEET_);
  if (lg && lg.getLastRow() > 1) {
    const d = lg.getDataRange().getValues();
    for (let i = d.length - 1; i >= 1; i--) {
      if (d[i][2] == year) { last = { 일시: String(d[i][0]), 월한도: d[i][3], 변경시작: d[i][4], 변경종료: d[i][5], 변경한도: d[i][6] }; break; }
    }
  }
  return { year: year, 저장된본예산있음: saved.count > 0, 저장된직원수: saved.count, 저장된총계: saved.total, 소요예산직원수: rows.length, 소요예산총계: _budgetTotalOf_(rows), 최근변경: last };
}

function applyReplanBudget(year, overrides) {
  requireAdmin_();
  year = parseInt(year, 10);
  overrides = overrides || {};
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const ss = SpreadsheetApp.openById(SS_ID);
    const now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
    let who = ''; try { who = Session.getActiveUser().getEmail() || ''; } catch (e) {}
    const saved = _savedBudgetOf_(year);
    const rows = (getBudgetData(year, overrides).rows || []).map(function (r) { return Object.assign({}, r, { welfare: saved.welfare[String(r.empId)] || 0 }); });
    if (!rows.length) throw new Error('소요예산을 계산할 직원이 없습니다.');
    const newTotal = _budgetTotalOf_(rows);

    // 1) 교체 전 현재 예산을 백업 탭에 복사(앞에 변경일시·변경자·구분 3열)
    if (saved.count) {
      let bk = ss.getSheetByName(BUDGET_BACKUP_SHEET_);
      const head = ['변경일시', '변경자', '구분'].concat(saved.headers);
      if (!bk) {
        bk = ss.insertSheet(BUDGET_BACKUP_SHEET_);
        bk.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#9ca3af').setFontColor('#ffffff');
        bk.setFrozenRows(1);
      }
      const vals = saved.rows.map(function (r) { return [now, who, '소요예산 변경 전 현재 예산'].concat(r); });
      bk.getRange(bk.getLastRow() + 1, 1, vals.length, head.length).setValues(vals);
    }

    // 2) 현재 예산 교체 (그 연도 행을 소요예산 산출 결과로 다시 씀)
    const res = saveBudgetData(year, JSON.stringify(rows));
    if (!res || !res.success) throw new Error((res && res.message) || '예산 저장 실패');

    // 3) 변경 이력
    let lg = ss.getSheetByName(BUDGET_LOG_SHEET_);
    const lh = ['변경일시', '변경자', '연도', '월 시간외 한도', '한도 변경 시작월', '한도 변경 종료월', '변경 한도', '직원수', '교체 전 현재 예산 총계', '교체 후 총계(소요예산)', '비고'];
    if (!lg) {
      lg = ss.insertSheet(BUDGET_LOG_SHEET_);
      lg.getRange(1, 1, 1, lh.length).setValues([lh]).setFontWeight('bold').setBackground('#4472c4').setFontColor('#ffffff');
      lg.setFrozenRows(1);
    }
    lg.appendRow([now, who, year, overrides.overtimeHourLimit == null ? '' : overrides.overtimeHourLimit, overrides.overtimeChangeStart || '', overrides.overtimeChangeEnd || '',
      overrides.overtimeChangeLimit || '', rows.length, saved.count ? saved.total : '', newTotal, saved.count ? '교체 전 현재 예산은 ' + BUDGET_BACKUP_SHEET_ + ' 탭에 보관' : '저장된 예산이 없어 새로 저장']);
    return { success: true, year: year, 직원수: rows.length, 교체전총계: saved.count ? saved.total : null, 교체후총계: newTotal, 백업함: saved.count > 0,
      message: year + '년 현재 예산을 소요예산으로 변경했습니다. (' + rows.length + '명)' };
  } finally { lock.releaseLock(); }
}
