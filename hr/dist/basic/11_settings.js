// =========================================================================
// 설정 저장/로드 (PropertiesService)
// =========================================================================

function saveSettings(settingsJson, year) {
  requireAdmin_();
  const properties = PropertiesService.getUserProperties();
  const key = year ? 'settingsData_' + year : 'settingsData';
  properties.setProperty(key, settingsJson);
  return { success: true, message: '설정이 저장되었습니다.' };
}

function loadSettings(year) {
  requireAdmin_();
  const properties = PropertiesService.getUserProperties();
  const key = year ? 'settingsData_' + year : 'settingsData';
  let settingsJson = properties.getProperty(key);
  // 연도별 설정이 없으면 레거시 단일 설정으로 폴백
  if (!settingsJson && year) {
    settingsJson = properties.getProperty('settingsData');
  }
  return settingsJson || null;
}

// ===== 개인연봉설정 시트 관리 =====

// ===== 제수당 시트 조회 =====

function getAllowancesByYear(year) {
  requireAdmin_();
  try {
    const sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('제수당');
    if (!sheet) return [];
    
    const data = sheet.getDataRange().getValues();
    const allowances = [];
    
    for (let i = 1; i < data.length; i++) {
      const yearVal = data[i][0];
      const name = data[i][1];
      const frequency = data[i][2];
      const amount = data[i][3];
      
      if (yearVal == year && name && name !== '가족수당' && name !== POS_OT_ROW && name !== POS_MGR_ROW) {
        allowances.push({
          name: name,
          frequency: frequency,
          amount: amount
        });
      }
    }
    
    return allowances;
  } catch (error) {
    return [];
  }
}

function getFamilyAllowances(year) {
  requireAdmin_();
  try {
    const sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('제수당');
    if (!sheet) return null;
    
    const data = sheet.getDataRange().getValues();
    
    for (let i = 1; i < data.length; i++) {
      const yearVal = data[i][0];
      const name = data[i][1];
      const jsonStr = data[i][4]; // E열: JSON 형식 비고
      
      if (yearVal == year && name === '가족수당' && jsonStr) {
        try {
          return JSON.parse(jsonStr);
        } catch (e) {
          return null;
        }
      }
    }
    
    return null;
  } catch (error) {
    return null;
  }
}

// ===== 개인연봉설정 관련 함수 =====

// 직원명부에서 입사일(V)·퇴사일(W) 조회
function _getJoinLeave_(empId) {
  try {
    const sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
    if (!sheet) return { join: '', leave: '' };
    const d = sheet.getDataRange().getValues();
    for (let i = 1; i < d.length; i++) {
      if (d[i][0] && d[i][0].toString() === empId.toString()) {
        return { join: d[i][21] ? formatDateOnly(d[i][21]) : '', leave: d[i][22] ? formatDateOnly(d[i][22]) : '' };
      }
    }
    return { join: '', leave: '' };
  } catch (e) { return { join: '', leave: '' }; }
}
function getHobongInfo(empId) {
  requireAdmin_();
  try {
    const hobongSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('호봉관리');
    if (!hobongSheet) return null;
    
    const data = hobongSheet.getDataRange().getValues();
    
    for (let i = 1; i < data.length; i++) {
      const idVal = data[i][0];
      
      if (idVal == empId) {
        const promo = parsePromoMonth_(data[i][4]); // E: 다음 승급 예정월
        const info = {
          empId: idVal,
          empName: data[i][1],
          grade: data[i][2],      // C: 급수
          hobon: data[i][3],      // D: 현재호봉
          position: data[i][8],   // I: 직급
          promoYear: promo.year,
          promoMonth: promo.month,
          joinDate: _getJoinLeave_(idVal).join,
          leaveDate: _getJoinLeave_(idVal).leave
        };
        return info;
      }
    }
    
    return null;
  } catch (error) {
    return null;
  }
}


function initPersonalSalarySheet() {
  requireAdmin_();
  try {
    let sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('개인연봉설정');
    if (!sheet) {
      sheet = SpreadsheetApp.openById(SS_ID).insertSheet('개인연봉설정', 0);
      sheet.getRange(1, 1, 1, 5).setValues([['직원ID', '이름', '연도', '기본급', '제수당']]);
    }
    return sheet;
  } catch (error) {
    return null;
  }
}

// 직원ID(A)·연도(C)가 맞는 첫 줄을 한 번의 읽기로 찾는다 → { row, v: [A..] } 또는 null. 칸마다 읽으면 줄 수만큼 서버를 오가 몇 초씩 걸렸다.
function _empYearRow_(sheet, empId, year, width) {
  const last = sheet.getLastRow();
  if (last < 2) return null;
  const v = sheet.getRange(2, 1, last - 1, width).getValues();
  for (let i = 0; i < v.length; i++) if (v[i][0] == empId && v[i][2] == year) return { row: i + 2, v: v[i] };
  return null;
}

function saveSalaryPersonal(empId, empName, year, basicSalary, allowancesJson) {
  requireAdmin_();
  try {
    const sheet = initPersonalSalarySheet();
    if (!sheet) return { success: false, message: '시트 없음' };
    
    // 같은 직원ID + 연도 행(없으면 새 행)
    const hit = _empYearRow_(sheet, empId, year, 3);
    const targetRow = hit ? hit.row : sheet.getLastRow() + 1;
    sheet.getRange(targetRow, 1, 1, 5).setValues([[empId, empName, year, basicSalary, allowancesJson]]);
    
    return { success: true, message: '저장 완료' };
  } catch (error) {
    return { success: false, message: '저장 실패: ' + error.message };
  }
}

// 소득세 부양가족 수(본인 포함, 1~11)를 여러 직원 것 한꺼번에 저장 — 개인연봉설정의 JSON 에 "dependents" 로 합쳐 넣는다.
//   기존 수당 선택(selections)·단축근로(reducedWork)는 그대로 두고, 그 연도 행이 없으면 새로 만든다.
//   entries: [{empId, name, dependents}]
function saveDependentsBulk(year, entries) {
  requireAdmin_();
  year = parseInt(year, 10);
  if (!year) return { success: false, message: '연도를 확인하세요.' };
  const list = (entries || []).map(function (e) {
    return { empId: String(e.empId || '').trim(), name: e.name || '', dependents: parseInt(e.dependents, 10) };
  }).filter(function (e) { return e.empId && e.dependents >= 1 && e.dependents <= 11; });
  if (!list.length) return { success: false, message: '저장할 부양가족 수가 없습니다.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = initPersonalSalarySheet();
    if (!sheet) return { success: false, message: '개인연봉설정 시트를 열 수 없습니다.' };
    const last = sheet.getLastRow();
    const rows = last >= 2 ? sheet.getRange(2, 1, last - 1, 5).getValues() : [];
    const rowOf = {};
    rows.forEach(function (r, i) { if (r[2] == year) rowOf[String(r[0])] = i + 2; });

    let updated = 0, created = 0;
    list.forEach(function (e) {
      const row = rowOf[e.empId];
      if (row) {
        let parsed = {};
        const raw = sheet.getRange(row, 5).getValue();
        if (raw) { try { parsed = JSON.parse(raw) || {}; } catch (x) { parsed = {}; } }
        parsed.dependents = e.dependents;
        sheet.getRange(row, 5).setValue(JSON.stringify(parsed));
        updated++;
      } else {
        sheet.appendRow([e.empId, e.name, year, '', JSON.stringify({ dependents: e.dependents })]);
        created++;
      }
    });
    return { success: true, updated: updated, created: created, message: '부양가족 수 ' + (updated + created) + '명 저장 (기존 행 ' + updated + ' · 새 행 ' + created + ')' };
  } finally {
    lock.releaseLock();
  }
}

function loadSalaryPersonal(empId, year) {
  requireAdmin_();
  try {
    const sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('개인연봉설정');
    if (!sheet) return null;
    
    const hit = _empYearRow_(sheet, empId, year, 5);
    if (!hit) return null;
    return { empId: hit.v[0], empName: hit.v[1], year: hit.v[2], basicSalary: hit.v[3], allowances: hit.v[4] };
  } catch (error) {
    return null;
  }
}

function saveEmpAllowances(empAllowancesJson, empId, empName) {
  requireAdmin_();
  try {
    
    // 개인수당설정 시트 가져오기 (없으면 생성)
    let sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('개인수당설정');
    if (!sheet) {
      sheet = SpreadsheetApp.openById(SS_ID).insertSheet('개인수당설정', 0);
      sheet.getRange(1, 1, 1, 4).setValues([['직원ID', '이름', '연도', '설정데이터']]);
    }
    
    const year = new Date().getFullYear();
    // 같은 직원ID, 연도의 행(없으면 새 행)
    const hit = _empYearRow_(sheet, empId, year, 3);
    const targetRow = hit ? hit.row : sheet.getLastRow() + 1;
    sheet.getRange(targetRow, 1, 1, 4).setValues([[empId, empName, year, empAllowancesJson]]);
    
    return { success: true, message: '직원 수당 설정이 저장되었습니다.' };
  } catch (error) {
    return { success: false, message: '저장 실패: ' + error.message };
  }
}

function loadEmpAllowances(empId) {
  requireAdmin_();
  try {
    const sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('개인수당설정');
    if (!sheet) return null;
    
    const year = new Date().getFullYear();
    const hit = _empYearRow_(sheet, empId, year, 4);
    return hit ? hit.v[3] : null;
  } catch (error) {
    return null;
  }
}
