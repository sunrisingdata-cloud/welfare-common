// 시트 칸 값을 비교용 문자열로 — 시트가 '2026년 11월' 같은 값을 날짜로 바꿔 둔 경우도 같은 모양으로 맞춘다.
function _hobongCellStr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'GMT+9', "yyyy년 MM월");
  return String(v == null ? '' : v).trim();
}

function getHobongData() {
  requireStaff_();
  const masterSheet = getActiveSheetByName('호봉관리');
  const detailSheet = getActiveSheetByName('경력상세');
  
  const masterData = masterSheet.getDataRange().getValues();
  const detailData = detailSheet.getDataRange().getValues();
  
  let employees = [];
  let hobongResult = {}; 
  let careerList = {};   
  let rawCareers = {};
  const today = new Date();

  // [A] 마스터 데이터 읽기
  for (let i = 1; i < masterData.length; i++) {
    let empId = masterData[i][0] ? masterData[i][0].toString() : null;
    let empName = masterData[i][1];
    let empGrade = masterData[i][2] || '미정';
    let empHobon = masterData[i][3] || ''; // 호봉
    let empPosition = masterData[i][8] || ''; // I열(index 8) = 직급
    
    if (empId && empName) {
      let certText = (masterData[i][5] || '').toString();
      let certDateRaw = masterData[i][7]; // H열: 자격증취득일
      // 취득일 익월 1일이 지났는지 판정 (취득한 달 다음 달부터 적용)
      let certApplied = _certEffective_(certDateRaw, today);
      let hasCert = certApplied && certText.includes('정신건강사회복지사');
      let hasSocialWorker = certApplied && certText.includes('사회복지사'); // 정신건강사회복지사도 '사회복지사' 포함
      employees.push({ id: empId, name: empName, grade: empGrade, hobon: empHobon, position: empPosition, hasCert: hasCert, hasSocialWorker: hasSocialWorker });
      careerList[empId] = [];
      rawCareers[empId] = [];
    }
  }

  // [B] 경력 데이터 원시 수집
  for (let i = 1; i < detailData.length; i++) {
    let empId = detailData[i][0] ? detailData[i][0].toString() : null;
    let workplace = detailData[i][1];
    let startRaw = detailData[i][2];
    let endRaw = detailData[i][3];
    let ratio = parseFloat(detailData[i][4]);

    if (!empId || !rawCareers[empId] || !startRaw) continue;

    let startDate = new Date(startRaw);
    if (isNaN(startDate.getTime())) continue; 

    let isEmployed = false;
    let endDate = null;
    
    if (!endRaw || endRaw.toString().trim() === '' || endRaw.toString().trim() === '재직중') {
      isEmployed = true;
    } else {
      endDate = new Date(endRaw);
      if (isNaN(endDate.getTime())) { isEmployed = true; }
    }

    rawCareers[empId].push({
      uid: i, 
      workplace: workplace,
      start: startDate,
      end: isEmployed ? today : endDate,
      isEmployed: isEmployed,
      ratio: ratio
    });
  }

  // [C] 직원별 역월 계산 및 기산일(Virtual Hire Date) 도출
  for (let i = 1; i < masterData.length; i++) {
    let empId = masterData[i][0] ? masterData[i][0].toString() : null;
    if (!empId || !rawCareers[empId]) continue;
    
    let empData = employees.find(e => e.id === empId);
    let empCareers = rawCareers[empId];
    
    let anchorSeg = empCareers.find(c => c.isEmployed);
    if (!anchorSeg && empCareers.length > 0) {
      empCareers.sort((a,b) => b.start.getTime() - a.start.getTime());
      anchorSeg = empCareers[0];
    }

    let pastDays = 0;
    let otherSegs = empCareers.filter(c => c !== anchorSeg);
    
    otherSegs.forEach(seg => {
      let endP1 = new Date(seg.end);
      endP1.setDate(endP1.getDate() + 1);
      
      let dy = endP1.getFullYear() - seg.start.getFullYear();
      let dm = endP1.getMonth() - seg.start.getMonth();
      let dd = endP1.getDate() - seg.start.getDate();
      
      if(dd < 0) { dm -= 1; dd += 30; }
      if(dm < 0) { dy -= 1; dm += 12; }
      
      let sDays = (dy * 12 + dm) * 30 + dd;
      let recog = Math.floor(sDays * seg.ratio / 100);
      pastDays += recog;
      
      careerList[empId].push({
        uid: seg.uid, workplace: seg.workplace, 
        start: Utilities.formatDate(seg.start, "GMT+9", "yyyy-MM-dd"), 
        end: Utilities.formatDate(seg.end, "GMT+9", "yyyy-MM-dd"),
        ratio: seg.ratio, recogDays: recog
      });
    });

    let currentStart = today;
    let currentRatio = 100;
    if (anchorSeg) {
      currentStart = anchorSeg.start;
      currentRatio = anchorSeg.ratio;
    }

    // 3. 컴퓨터의 0월 버그를 해결한 완벽한 수동 역산
    let pY = Math.floor(pastDays / 360);
    let pM = Math.floor((pastDays % 360) / 30);
    let pD = pastDays % 30;

    let vY = currentStart.getFullYear();
    let vM = currentStart.getMonth() + 1; 
    let vD = currentStart.getDate();

    vD -= pD;
    if (vD < 1) { 
      vM -= 1; 
      vD += 30; 
    }
    
    vM -= pM;
    if (vM < 1) { 
      vY -= 1; 
      vM += 12; 
    }
    vY -= pY;

    // 4. 익월 승급 규칙 적용
    let promoMonth = (vD === 1) ? vM : (vM + 1);
    if (promoMonth > 12) { promoMonth -= 12; }

    let todayY = today.getFullYear();
    let todayM = today.getMonth() + 1;
    let todayD = today.getDate();

    let nextPromoYear = todayY;
    if (todayM > promoMonth || (todayM === promoMonth && todayD > 1)) {
        nextPromoYear += 1; 
    }
    
    let promoMonthStr = (promoMonth < 10 ? '0' : '') + promoMonth;
    let nextMonthStr = `${nextPromoYear}년 ${promoMonthStr}월`;

    // 5. 현재 총 인정 경력 계산 (익월 1일 승급: 이번 달에 채운 연차는 다음 달 반영 위해 이번 달 1일까지 계산)
    let currentDays = 0;
    if (anchorSeg) {
      const calcBase = new Date(today.getFullYear(), today.getMonth(), 1);
      let endAnchor = anchorSeg.isEmployed ? calcBase : anchorSeg.end;
      let endAnchorP1 = new Date(endAnchor);
      endAnchorP1.setDate(endAnchorP1.getDate() + 1);
      
      let c_dy = endAnchorP1.getFullYear() - currentStart.getFullYear();
      let c_dm = endAnchorP1.getMonth() - currentStart.getMonth();
      let c_dd = endAnchorP1.getDate() - currentStart.getDate();
      
      if(c_dd < 0) { c_dm -= 1; c_dd += 30; }
      if(c_dm < 0) { c_dy -= 1; c_dm += 12; }
      
      let c_Days = (c_dy * 12 + c_dm) * 30 + c_dd;
      currentDays = Math.floor(c_Days * currentRatio / 100);
      
      careerList[empId].push({
        uid: anchorSeg.uid, workplace: anchorSeg.workplace, 
        start: Utilities.formatDate(anchorSeg.start, "GMT+9", "yyyy-MM-dd"), 
        end: anchorSeg.isEmployed ? '재직중' : Utilities.formatDate(anchorSeg.end, "GMT+9", "yyyy-MM-dd"),
        ratio: anchorSeg.ratio, recogDays: currentDays
      });
    }

    let totalDays = pastDays + currentDays;
    let calcYears = Math.floor(totalDays / 360);
    let calcMonths = Math.floor((totalDays % 360) / 30);
    let calcDays = totalDays % 30;

    let finalStep = calcYears + 1 + (empData.hasCert ? 1 : 0);
    let currentGrade = empData.grade;


    // ★ [추가] 5급 -> 4급 자동 승급 로직
    if (empData.hasCert && finalStep >= 4 && currentGrade.trim() === '5급') {
      currentGrade = '4급';
      masterSheet.getRange(i + 1, 3).setValue(currentGrade);
      empData.grade = currentGrade;
    }

    hobongResult[empId] = {
      totalDays: totalDays,
      finalStep: finalStep,
      nextMonth: nextMonthStr,
      calcText: `${calcYears}년 ${calcMonths}개월 ${calcDays}일 인정`,
      grade: currentGrade
    };

    // 값이 그대로면 쓰지 않는다(2026-10-31) — 앱을 열 때마다 전 직원 칸을 다시 써서 첫 화면이 느렸다.
    if (String(masterData[i][3]).trim() !== finalStep + ' 호봉') masterSheet.getRange(i + 1, 4).setValue(finalStep + ' 호봉');
    if (_hobongCellStr_(masterData[i][4]) !== String(nextMonthStr)) masterSheet.getRange(i + 1, 5).setValue(nextMonthStr);
  }

  return { employees: employees, careers: careerList, results: hobongResult };
}

// 자격증 취득일이 '익월 1일'을 지났는지 판정. 취득한 달의 다음 달 1일부터 true
function _certEffective_(certDateRaw, today) {
  if (!certDateRaw) return false;
  let d;
  if (Object.prototype.toString.call(certDateRaw) === '[object Date]') {
    d = certDateRaw;
  } else {
    const s = certDateRaw.toString().trim();
    const m = s.match(/(\d{4})[-.\/]\s*(\d{1,2})/);
    if (!m) return false;
    d = new Date(parseInt(m[1]), parseInt(m[2]) - 1, 1);
  }
  if (isNaN(d.getTime())) return false;
  const effective = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  return today >= effective;
}
// =========================================================================
// 월별 호봉 계산 (인정일수 360일=1년, 환산율 반영, 익월 1일 승급)
// =========================================================================
// 급수 → 기본급표 조회 키. 숫자가 있으면 숫자(5급→5), 없으면 이름 그대로(관리직→관리직)
function _gradeKey_(grade) {
  const s = (grade == null ? '' : grade.toString()).trim();
  const num = s.replace(/\D/g, '');
  return num !== '' ? num : s;
}
// 기본급표 조회 — 호봉이 그 급수 표의 맨 끝 호봉을 넘으면 맨 끝 호봉 금액을 쓴다(2026-11-14: 원장은 30호봉이 최대라 31호봉부터는 계속 30호봉 단가).
//   표에 있는 칸은 그대로, 없는 칸 중 '그 급수의 최고 호봉보다 큰 경우'만 최고 호봉 금액으로 대신한다(중간이 비어 있는 경우는 예전처럼 없음 = undefined).
function _basicMaxHobong_(map, g) {          // 그 급수 기본급표에 금액이 있는 가장 큰 호봉(없으면 0)
  const pre = g + '-';
  let max = 0;
  for (const k in map) {
    if (k.indexOf(pre) !== 0) continue;
    const rest = k.slice(pre.length);
    if (!/^\d+$/.test(rest)) continue;
    if (!(parseInt(map[k], 10) > 0)) continue;      // 금액이 비었거나 0·'-' 인 칸(자리만 있는 호봉)은 없는 호봉으로 본다
    const n = parseInt(rest, 10);
    if (n > max) max = n;
  }
  return max;
}
function _capHobong_(map, g, h) {            // 화면 표기용: 호봉이 최고 호봉을 넘으면 최고 호봉으로
  const hn = parseInt(h, 10), max = _basicMaxHobong_(map, g);
  return (hn && max > 0 && hn > max) ? max : h;
}
function _basicAt_(map, g, h) {
  const direct = map[g + '-' + h];
  if (parseInt(direct, 10) > 0) return direct;
  const hn = parseInt(h, 10);
  if (!hn) return direct;
  const max = _basicMaxHobong_(map, g);
  return (max > 0 && hn > max) ? map[g + '-' + max] : direct;
}
function _loadCareerSegs_() {
  const ss = SpreadsheetApp.openById(SS_ID);
  const sheet = ss.getSheetByName('경력상세');
  const map = {};
  if (!sheet) return map;
  const d = sheet.getDataRange().getValues();
  for (let i = 1; i < d.length; i++) {
    const id = d[i][0] ? d[i][0].toString() : '';
    if (!id || !d[i][2]) continue;
    const s = new Date(d[i][2]);
    if (isNaN(s.getTime())) continue;
    const endRaw = d[i][3];
    let isEmployed = false, e = null;
    if (!endRaw || endRaw.toString().trim() === '' || endRaw.toString().trim() === '재직중') {
      isEmployed = true;
    } else {
      e = new Date(endRaw);
      if (isNaN(e.getTime())) isEmployed = true;
    }
    if (!map[id]) map[id] = [];
    map[id].push({ start: s, end: e, isEmployed: isEmployed, ratio: parseFloat(d[i][4]) || 100 });
  }
  return map;
}
function _recogDaysAt_(segs, atDate) {
  let total = 0;
  (segs || []).forEach(function (seg) {
    const s = seg.start;
    if (s > atDate) return;
    let e = seg.isEmployed ? atDate : seg.end;
    if (!e || e > atDate) e = atDate;
    const eP1 = new Date(e.getFullYear(), e.getMonth(), e.getDate() + 1);
    let dy = eP1.getFullYear() - s.getFullYear();
    let dm = eP1.getMonth() - s.getMonth();
    let dd = eP1.getDate() - s.getDate();
    if (dd < 0) { dm -= 1; dd += 30; }
    if (dm < 0) { dy -= 1; dm += 12; }
    const days = (dy * 12 + dm) * 30 + dd;
    if (days > 0) total += Math.floor(days * seg.ratio / 100);
  });
  return total;
}
function _hobonAt_(segs, atDate, certText, certDateRaw) {
  const days = _recogDaysAt_(segs, atDate);
  const years = Math.floor(days / 360);
  const on = _certEffective_(certDateRaw, atDate);
  const hasCert = on && (certText || '').toString().indexOf('정신건강사회복지사') !== -1;
  return years + 1 + (hasCert ? 1 : 0);
}
// 특정 날짜 기준 급수 (현재 급수에서 역산. 자격증 효력 전이면 이전 급수)
function _gradeAt_(segs, atDate, curGrade, certText, certDateRaw) {
  const g = (curGrade || '').toString().trim();
  const ct = (certText || '').toString();
  const on = _certEffective_(certDateRaw, atDate);
  const hasMental = ct.indexOf('정신건강사회복지사') !== -1;
  const hasSocial = ct.indexOf('사회복지사') !== -1;
  // 4급: 정신건강사회복지사 + 4호봉 이상이라야 4급. 그 전엔 5급
  if (g === '4급' && hasMental) {
    const hobon = _hobonAt_(segs, atDate, certText, certDateRaw);
    if (!on || hobon < 4) return '5급';
    return '4급';
  }
  // 관리직·기능직 → 사회복지사 취득 익월 1일부터 5급 (이미 5급 이상인 직원은 건드리지 않음)
  if ((g === '관리직' || g === '기능직') && hasSocial && on) return '5급';
  return g;
}
function _checkHobon() {
  requireStaff_();
  const segs = _loadCareerSegs_();
  const ms = SpreadsheetApp.openById(SS_ID).getSheetByName('호봉관리');
  const md = ms.getDataRange().getValues();
  [].forEach(function (id) {
    let ct = '', cd = null;
    for (let i = 1; i < md.length; i++) {
      if (md[i][0] && md[i][0].toString() === id) { ct = md[i][5]; cd = md[i][7]; break; }
    }
    let cg = '';
    for (let i = 1; i < md.length; i++) {
      if (md[i][0] && md[i][0].toString() === id) { cg = md[i][2]; break; }
    }
    let out = id + '(' + cg + '): ';
    for (let m = 1; m <= 12; m++) {
      const dt = new Date(2026, m - 1, 1);
      out += m + '월=' + _gradeAt_(segs[id], dt, cg, ct, cd) + ' ' + _hobonAt_(segs[id], dt, ct, cd) + '호 ';
    }
    Logger.log(out);
  });
}
function addEmployeeWeb(empId, name, grade, hasCert) {
  requireHrWrite_();
  const sheet = getActiveSheetByName('직원마스터');
  sheet.appendRow([empId, name, grade, hasCert ? 'O' : 'X', '', '']);
  return getHobongData(); 
}

function addCareerWeb(empId, workplace, start, end, ratio) {
  requireHrWrite_();
  const sheet = getActiveSheetByName('경력상세');
  let finalEnd = end;
  if (!end || end.trim() === '') finalEnd = '재직중';
  sheet.appendRow([empId, workplace, start, finalEnd, ratio]);
  return getHobongData();
}

function deleteCareerWeb(rowIndex) {
  requireHrWrite_();
  const sheet = getActiveSheetByName('경력상세');
  sheet.deleteRow(rowIndex + 1); 
  return getHobongData();
}

function updateCertWeb(empId, hasCert) {
  requireHrWrite_();
  const sheet = getActiveSheetByName('직원마스터');
  const data = sheet.getDataRange().getValues();
  for(let i = 1; i < data.length; i++) {
    if(data[i][0].toString() === empId.toString()) {
      sheet.getRange(i + 1, 4).setValue(hasCert ? 'O' : 'X');
      break;
    }
  }
  return getHobongData();
}


// 직원명부에서 모든 직원 조회
function getAllEmployeesFromMaster() {
  requireStaff_();
  const masterSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  const data = masterSheet.getDataRange().getValues();
  
  let employees = [];
  for (let i = 1; i < data.length; i++) {
    let empId = data[i][0] ? data[i][0].toString() : null;
    let empName = data[i][1];
    let status = data[i][23]; // X열 (재직여부)
    
    if (empId && empName) {
      employees.push({ id: empId, name: empName, status: status });
    }
  }
  return employees;
}

// 재직자 현황(2026-11-02) — 인사정보 '재직자 현황' 탭: 재직 중인 직원의 이름·팀·직급·입사일·연락처를 한 번에. 읽기 전용(관리자만).
//   직원명부 열: A직원ID B이름 C연락처 L이메일 I팀 J직급 K권한(일반·열람자·관리자) V입사일 X재직중('N' = 퇴사). 재직중 칸이 비어 있어도 퇴사일(W)이 없으면 재직으로 본다.
function getEmployeeRoster() {
  requireStaff_();
  const sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  if (!sheet || sheet.getLastRow() < 2) return [];
  const data = sheet.getDataRange().getValues();
  const out = [];
  for (let i = 1; i < data.length; i++) {
    const r = data[i];
    const id = r[0] ? String(r[0]).trim() : '', name = r[1] ? String(r[1]).trim() : '';
    if (!id || !name) continue;
    if (String(r[23] || '').trim().toUpperCase() === 'N') continue;          // 퇴사
    if (!String(r[23] || '').trim() && r[22]) continue;                       // 재직중 칸이 비었는데 퇴사일이 있으면 퇴사
    out.push({ id: id, name: name, team: String(r[8] || '').trim(), position: String(r[9] || '').trim(), joinDate: formatDateOnly(r[21]), phone: String(r[2] || '').trim(), email: String(r[11] || '').trim(), authority: String(r[10] || '').trim() || '일반' });
  }
  return out;
}

// 입퇴사 처리
function updateEmploymentStatus(empId, action, date) {
  requireHrWrite_();
  if (action === 'leave') _requireOrgNameForLeave_();          // 직원명부에 쓰기 전에 확인
  const masterSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  const hobongSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('호봉관리');
  const data = masterSheet.getDataRange().getValues();
  
  // 직원명부에서 찾아서 업데이트
  for (let i = 1; i < data.length; i++) {
    if (data[i][0].toString() === empId.toString()) {
      if (action === 'join') {
        masterSheet.getRange(i + 1, 23).setValue('Y'); // 입사일
        masterSheet.getRange(i + 1, 24).setValue(date); // 입사일 저장
        addToHobongSheet(empId, i); // 호봉관리에 추가
      } else if (action === 'leave') {
        masterSheet.getRange(i + 1, 23).setValue('N'); // 퇴사
        masterSheet.getRange(i + 1, 25).setValue(date); // 퇴사일 저장
        recordOrgCareer(empId, date); // 호봉관리 삭제 전에 이 기관 경력 보존
        removeFromHobongSheet(empId); // 호봉관리에서 제거
      }
      break;
    }
  }
  return getAllEmployeesFromMaster();
}

// 호봉관리에 행 추가
function addToHobongSheet(empId, masterRowIndex) {
  requireHrWrite_();
  const masterSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  const hobongSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('호봉관리');
  const masterData = masterSheet.getDataRange().getValues();
  
  let row = masterData[masterRowIndex];
  hobongSheet.appendRow([
    row[0], // 직원ID
    row[1], // 이름
    row[13], // 급수
    '',     // 현재호봉 (경력상세 기반 계산)
    '',     // 다음승급예정월 (경력상세 기반 계산)
    row[16], // 자격증
    row[17], // 자격증급수
    row[18]  // 자격증취득일
  ]);
}

// 전직원호봉현황 - 호봉관리 시트 전체 읽기 (읽기 전용)
function getAllHobongStatus() {
  requireAdmin_();
  try {
    const hobongSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('호봉관리');
    if (!hobongSheet) {
      return [{ name: '시트없음', position: '-', grade: '-', hobon: '-', nextMonth: '-' }];
    }

    const data = hobongSheet.getDataRange().getValues();
    const result = [];

    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row[1]) continue;
      result.push({
        name: String(row[1]),
        position: String(row[8] || ''),
        grade: String(row[2] || ''),
        hobon: String(row[3] || ''),
        nextMonth: formatYearMonth(row[4])
      });
    }

    return result;
  } catch (e) {
    return [{ name: '에러', position: e.toString(), grade: '-', hobon: '-', nextMonth: '-' }];
  }
}

// 날짜/텍스트를 "YYYY년 M월"로 변환
function formatYearMonth(val) {
  if (!val) return '';
  // 날짜 객체인 경우
  if (val instanceof Date) {
    return val.getFullYear() + '년 ' + (val.getMonth() + 1) + '월';
  }
  // 이미 문자열이면 그대로
  return String(val);
}

// 호봉관리에서 행 제거
function removeFromHobongSheet(empId) {
  requireHrWrite_();
  const hobongSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('호봉관리');
  const data = hobongSheet.getDataRange().getValues();
  
  for (let i = 1; i < data.length; i++) {
    if (data[i][0].toString() === empId.toString()) {
      hobongSheet.deleteRow(i + 1);
      break;
    }
  }
}

// 퇴사 시 이 기관(기초 설정의 기관 이름) 경력을 경력상세 시트에 기록 (재직증명서용). 기관 이름이 설정되지 않았으면 기록하지 않는다.
// 입사일은 직원명부(V열)에서 읽어온다.
// 경력상세에 이 기관 행이 있으면 퇴사일(D열)만 갱신, 없으면 새 행 추가.
function recordOrgCareer(empId, leaveDate) {
  requireHrWrite_();
  const ss = SpreadsheetApp.openById(SS_ID);
  const masterSheet = ss.getSheetByName('직원명부');
  const detailSheet = ss.getSheetByName('경력상세');
  if (!masterSheet || !detailSheet) return;
  const orgName = _orgName_();
  if (!orgName) return;          // 기관 이름 미설정(공용: 설정 › 기초 설정에서 입력)

  // 직원명부에서 입사일(V열, 22번째) 읽기
  let joinDate = '';
  const masterData = masterSheet.getDataRange().getValues();
  for (let i = 1; i < masterData.length; i++) {
    if (masterData[i][0] && masterData[i][0].toString() === empId.toString()) {
      joinDate = formatDateOnly(masterData[i][21]); // V: 입사일
      break;
    }
  }

  // 경력상세에서 이 기관 행 찾기 (A직원ID / B근무처명 / C입사일 / D퇴사일 / E환산율)
  const detailData = detailSheet.getDataRange().getValues();
  for (let i = 1; i < detailData.length; i++) {
    const id = detailData[i][0] ? detailData[i][0].toString() : '';
    const workplace = detailData[i][1] ? detailData[i][1].toString() : '';
    if (id === empId.toString() && workplace === orgName) {
      detailSheet.getRange(i + 1, 4).setValue(leaveDate); // D: 퇴사일 갱신
      return;
    }
  }

  // 없으면 새 행 추가 (환산율 100)
  detailSheet.appendRow([empId, orgName, joinDate, leaveDate, 100]);
}

function getEmployeeDetail(empId) {
  requireStaff_();
  const masterSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  const data = masterSheet.getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    if (data[i][0].toString() === empId.toString()) {
      const r = data[i];
      return {
        id: r[0],            // A: 직원ID
        name: r[1],          // B: 이름
        phone: r[2],         // C: 연락처
        emergency: r[3],     // D: 긴급연락처
        address: r[4],       // E: 주소
        dics: r[5],          // F: DISC
        mbti: r[6],          // G: MBTI
        birthDate: formatDateOnly(r[7]),   // H: 생년월일
        teamName: r[8],      // I: 팀이름
        position: r[9],      // J: 직급
        authority: r[10],    // K: 권한
        email: r[11],        // L: 이메일
        signature: r[12],    // M: 서명
        grade: r[13],        // N: 급수
        hobon: r[14],        // O: 현재호봉
        nextMonth: formatYearMonth(r[15]), // P: 다음승급예정월
        certificate: r[16],  // Q: 자격증
        certGrade: r[17],    // R: 자격증급수
        certDate: formatDateOnly(r[18]),   // S: 자격증취득일
        license: r[19],      // T: 운전면허증
        canDrive: r[20],     // U: 운전가능여부
        gender: _empGender_(r[24]),   // Y: 성별(보건휴가 대상 판단 — 공용판 2026-12-01)
        joinDate: formatDateOnly(r[21]),   // V: 입사일
        leaveDate: formatDateOnly(r[22]),  // W: 퇴사일
        status: r[23]        // X: 재직중
      };
    }
  }
  return null;
}

// 날짜를 YYYY-MM-DD로 변환 (input type=date용)
function formatDateOnly(val) {
  if (!val) return '';
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = ('0' + (val.getMonth() + 1)).slice(-2);
    const d = ('0' + val.getDate()).slice(-2);
    return y + '-' + m + '-' + d;
  }
  return String(val);
}


function saveEmployeeInfo(empId, joinDate, leaveDate) {
  requireHrWrite_();
  if (leaveDate) _requireOrgNameForLeave_();          // 직원명부에 쓰기 전에 확인
  const masterSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  const data = masterSheet.getDataRange().getValues();
  
  for (let i = 1; i < data.length; i++) {
    if (data[i][0].toString() === empId.toString()) {
      if (joinDate) {
        masterSheet.getRange(i + 1, 22).setValue(joinDate);
        masterSheet.getRange(i + 1, 24).setValue('Y');
        addToHobongSheet(empId, i);
      }
      
      if (leaveDate) {
        masterSheet.getRange(i + 1, 23).setValue(leaveDate);
        masterSheet.getRange(i + 1, 24).setValue('N');
        recordOrgCareer(empId, leaveDate); // 호봉관리 삭제 전에 이 기관 경력 보존
        removeFromHobongSheet(empId);
      }
      
      break;
    }
  }
  
  return getEmployeeDetail(empId);
}

// 직원상세 - 전체 필드 수정 저장 (A~X 24열)
function updateEmployeeFull(data) {
  requireHrWrite_();
  const masterSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  const rows = masterSheet.getDataRange().getValues();
  // 행정담당자는 권한(K)·이메일(L)을 못 바꾼다 — 바꿀 수 있으면 자기 계정을 마스터 관리자로 만들 수 있다. 기존 값을 그대로 둔다.
  if (!isMaster_()) {
    for (let k = 1; k < rows.length; k++) {
      if (rows[k][0].toString() === String(data.id)) { data.authority = rows[k][10]; data.email = rows[k][11]; break; }
    }
  }

  // 새 권한 체계로 전환한 뒤에는 새 이름만 받는다 — 열어 둔 화면이 옛 값('회계'·'열람자')을 다시 쓰는 것을 막는다(2026-11-30)
  if (_roleSwitched_() && ['', '일반', '행정담당자', '회계담당자', '관리자', '마스터관리자'].indexOf(String(data.authority || '').replace(/\s+/g, '')) < 0) throw new Error("권한은 일반·행정담당자·회계담당자·관리자·마스터 관리자 중에서 골라 주세요. 화면을 새로 고친 뒤 다시 저장해 주세요.");
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0].toString() === data.id.toString()) {
      const rowNum = i + 1;
      // 기존 값 유지가 필요한 열(현재호봉 O, 다음승급예정월 P)은 시트 값 보존
      const curHobon = rows[i][14];   // O: 현재호봉
      const curNext = rows[i][15];    // P: 다음승급예정월
      const curStatus = rows[i][23];  // X: 재직중 (이전 값)

      // 퇴사일 유무로 재직중(X) 판정: 퇴사일 있으면 'N', 없으면 'Y'
      const isLeaving = data.leaveDate && data.leaveDate.toString().trim() !== '';
      const newStatus = isLeaving ? 'N' : 'Y';
      if (newStatus === 'N' && curStatus !== 'N') _requireOrgNameForLeave_();          // 새 퇴사면 직원명부 한 행을 쓰기 전에 기관 이름 확인

      const newRow = [
        data.id,                       // A: 직원ID
        data.name,                     // B: 이름
        data.phone,                    // C: 연락처
        data.emergency,                // D: 긴급연락처
        data.address,                  // E: 주소
        data.dics,                     // F: DISC
        data.mbti,                     // G: MBTI
        data.birthDate,                // H: 생년월일
        data.teamName,                 // I: 팀이름
        data.position,                 // J: 직급
        data.authority,                // K: 권한
        data.email,                    // L: 이메일
        data.signature,                // M: 서명
        data.grade,                    // N: 급수
        curHobon,                      // O: 현재호봉 (보존)
        curNext,                       // P: 다음승급예정월 (보존)
        data.certificate,              // Q: 자격증
        data.certGrade,                // R: 자격증급수
        data.certDate,                 // S: 자격증취득일
        data.license,                  // T: 운전면허증
        data.canDrive,                 // U: 운전가능여부
        data.joinDate,                 // V: 입사일
        data.leaveDate,                // W: 퇴사일
        newStatus                      // X: 재직중 (퇴사일 기준 갱신)
      ];

      // A~X 한 행 전체 쓰기
      masterSheet.getRange(rowNum, 1, 1, newRow.length).setValues([newRow]);
      if (data.gender !== undefined) masterSheet.getRange(rowNum, 25).setValue(_empGender_(data.gender));          // Y: 성별(화면이 보낼 때만 — 공용판 2026-12-01)

      if (newStatus === 'N') {
        // 퇴사: 신규 퇴사인 경우 태화해뜨는샘 경력 보존, 그 후 호봉관리에서 제거
        if (curStatus !== 'N') {
          recordOrgCareer(data.id, data.leaveDate);
        }
        removeFromHobongSheet(data.id);
      } else {
        // 재직: 이전이 퇴사 상태였다면 호봉관리에 다시 추가 (중복 방지 위해 제거 후 추가)
        if (curStatus === 'N') {
          removeFromHobongSheet(data.id);
          addToHobongSheet(data.id, i);
        }
        // 호봉관리 시트의 급수/직급/자격증 동기화
        syncHobongFromMaster(data.id, data.grade, data.position, data.certificate, data.certGrade, data.certDate);
      }
      break;
    }
  }

  return getEmployeeDetail(data.id);
}

// 호봉관리 시트의 급수(C)/자격증(F,G,H)/직급(I) 동기화
function syncHobongFromMaster(empId, grade, position, cert, certGrade, certDate) {
  requireHrWrite_();
  const hobongSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('호봉관리');
  if (!hobongSheet) return;
  const rows = hobongSheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] && rows[i][0].toString() === empId.toString()) {
      const rowNum = i + 1;
      hobongSheet.getRange(rowNum, 3).setValue(grade);      // C: 급수
      hobongSheet.getRange(rowNum, 6).setValue(cert);       // F: 자격증
      hobongSheet.getRange(rowNum, 7).setValue(certGrade);  // G: 자격증급수
      hobongSheet.getRange(rowNum, 8).setValue(certDate);   // H: 자격증취득일
      hobongSheet.getRange(rowNum, 9).setValue(position);   // I: 직급
      break;
    }
  }
}

// 신규 직원 ID 자동 생성: 직원명부의 EMP 번호 중 최대값 + 1
// 형식: EMP + 2자리 0 패딩 (예: 마지막이 EMP18이면 EMP19). 100 이상이면 EMP100.
function getNextEmployeeId() {
  requireStaff_();
  const masterSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  if (!masterSheet) return 'EMP01';
  const data = masterSheet.getDataRange().getValues();

  let maxNum = 0;
  for (let i = 1; i < data.length; i++) {
    const id = data[i][0] ? data[i][0].toString() : '';
    if (!id) continue;
    const numStr = id.replace(/\D/g, ''); // EMP 뒤 숫자만 추출
    if (numStr === '') continue;
    const num = parseInt(numStr, 10);
    if (num > maxNum) maxNum = num;
  }

  const nextNum = maxNum + 1;
  const padded = nextNum < 10 ? '0' + nextNum : '' + nextNum;
  return 'EMP' + padded;
}

function addNewEmployee(data) {
  requireHrWrite_();
  if (!isMaster_()) data.authority = '일반';   // 권한은 마스터 관리자만 준다
  const masterSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('직원명부');
  
  masterSheet.appendRow([
    data.id,          // A: 직원ID
    data.name,        // B: 이름
    data.phone,       // C: 연락처
    data.emergency,   // D: 긴급연락처
    data.address,     // E: 주소
    data.dics,        // F: DISC
    data.mbti,        // G: MBTI
    data.birthDate,   // H: 생년월일
    data.teamName,    // I: 팀이름
    data.position,    // J: 직급
    data.authority,   // K: 권한
    data.email,       // L: 이메일
    data.signature,   // M: 서명
    data.grade,       // N: 급수
    '',               // O: 현재호봉
    '',               // P: 다음승급예정월
    data.certificate, // Q: 자격증
    data.certGrade,   // R: 자격증급수
    data.certDate,    // S: 자격증취득일
    data.license,     // T: 운전면허증
    data.canDrive,    // U: 운전가능여부
    data.joinDate,    // V: 입사일
    '',               // W: 퇴사일
    'Y',              // X: 재직중
    _empGender_(data.gender)   // Y: 성별(공용판 2026-12-01)
  ]);
  
  // ✅ 호봉관리에 자동 추가 (A직원ID/B이름/C급수/D현재호봉/E다음승급예정월/F자격증/G자격증급수/H자격증취득일/I직급)
  const hobongSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('호봉관리');
  hobongSheet.appendRow([
    data.id,           // A: 직원ID
    data.name,         // B: 이름
    data.grade,        // C: 급수
    '',                // D: 현재호봉 (경력 계산 후 입력)
    '',                // E: 다음승급예정월
    data.certificate,  // F: 자격증
    data.certGrade,    // G: 자격증급수
    data.certDate,     // H: 자격증취득일
    data.position      // I: 직급
  ]);

  return getAllEmployeesFromMaster();
}

// 설정 읽기
function getSettings() {
  requireAdmin_();
  const properties = PropertiesService.getUserProperties();
  const settings = properties.getProperty('settings');
  
  if (settings) {
    return JSON.parse(settings);
  }
  
  // 기본값
  return {
    year: new Date().getFullYear(),
    startDate: new Date().getFullYear() + '.1.1',
    lastModified: new Date().toLocaleDateString('ko-KR'),
    allowances: {
      mealSubsidy: 140000,
      managerAllowance: 220000,
      spouse: 40000,
      child1: 50000,
      child2: 80000,
      child3: 120000
    },
    insurance: {
      pensionEmployee: 4.75,
      pensionEmployer: 4.75,
      healthEmployee: 3.595,
      healthEmployer: 3.595,
      ltcEmployee: 0.827,
      ltcEmployer: 0.827
    },
    salaryTable: []
  };
}

// 설정 저장
// 기본급 데이터 업로드 및 저장
function uploadBasicSalaryData(jsonDataString) {
  requireAdmin_();
  try {
    const basicSalaryData = JSON.parse(jsonDataString);
    const properties = PropertiesService.getUserProperties();
    properties.setProperty('basicSalaryData', jsonDataString);
    
    // 메타정보도 저장
    const meta = {
      uploadedDate: new Date().toLocaleDateString('ko-KR'),
      hobonCount: Object.keys(basicSalaryData).length
    };
    properties.setProperty('basicSalaryMeta', JSON.stringify(meta));
    
    return { success: true, message: '기본급 데이터 저장 완료' };
  } catch(error) {
    return { success: false, message: error.toString() };
  }
}

// 저장된 기본급 데이터 불러오기
function getBasicSalaryData() {
  requireAdmin_();
  const properties = PropertiesService.getUserProperties();
  const data = properties.getProperty('basicSalaryData');
  return data ? JSON.parse(data) : null;
}

// 특정 직원의 기본급 계산
function getSalaryFromTable(grade, hobon) {
  requireAdmin_();
  var basicSalaryData = getBasicSalaryData();
  
  if (basicSalaryData == null) {
    return 0;
  }
  
  if (basicSalaryData[hobon] == null) {
    return 0;
  }
  
  if (basicSalaryData[hobon][grade] == null) {
    return 0;
  }
  
  return basicSalaryData[hobon][grade];
}

function calculateAnnualSalary(empId) {
  requireAdmin_();
  
  const hobongSheet = SpreadsheetApp.openById(SS_ID).getSheetByName('호봉관리');
  const data = hobongSheet.getDataRange().getValues();
  
  
  const empRow = data.find(row => row[0] === empId);
  
  if (!empRow) {
    return null;
  }
  
  const empName = empRow[1];
  const grade = empRow[2];
  const hobon = empRow[3];
  
  
  const basicSalaryData = getBasicSalaryData();
  
  if (basicSalaryData) {
    if (basicSalaryData[hobon]) {
    } else {
    }
  }
  
  const baseSalary = getSalaryFromTable(grade, hobon);
  
  const settings = getSettings();
  
  const monthlySalary = {};
  for (let month = 1; month <= 12; month++) {
    monthlySalary[month] = {
      기본급: baseSalary,
      정액급식비: settings.allowances.mealSubsidy,
      명절휴가비: (month === 2 || month === 9) ? Math.floor(baseSalary * 0.6) : 0,
      가족수당: settings.allowances.spouse || 0,
      연장근로수당: 0,
      직책수당: 0,
      학위인정수당: 0,
      체력단련비: 0,
      하계휴가비: (month === 7 || month === 8) ? 50000 : 0
    };
  }
  
  
  return {
    empId: empId,
    empName: empName,
    monthlySalary: monthlySalary
  };
}


function getBasicSalary(grade, hobon) {
  requireAdmin_();
  const sheet = SpreadsheetApp.openById(SS_ID).getSheetByName("기본급");
  const data = sheet.getDataRange().getValues();
  
  // 급수와 호봉에서 숫자만 추출
  const gradeNum = _gradeKey_(grade);
  const hobonNum = hobon.toString().replace(/\D/g, "");
  
  for (let i = 1; i < data.length; i++) {
    const sheetGrade = data[i][0] ? data[i][0].toString() : "";
    const sheetHobon = data[i][1] ? data[i][1].toString() : "";
    const salary = data[i][2];
    
    const sheetGradeNum = _gradeKey_(sheetGrade);
    const sheetHobonNum = sheetHobon.replace(/\D/g, "");
    
    if (sheetGradeNum === gradeNum && sheetHobonNum === hobonNum) {
      return salary;
    }
  }
  
  return 0;
}

// 성별 값 맞추기(공용판 2026-12-01): '여'·'여성'·'F' → '여', '남'·'남성'·'M' → '남', 그 밖은 빈칸. 보건휴가 대상(53_leave_req.js)이 이 칸을 본다.
function _empGender_(v) { var s = String(v == null ? '' : v).trim(), u = s.toUpperCase(); if (s.indexOf('여') === 0 || u === 'F') return '여'; if (s.indexOf('남') === 0 || u === 'M') return '남'; return ''; }
