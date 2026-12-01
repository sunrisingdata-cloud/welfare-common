// 전체 연봉표 - 재직 직원 전원 데이터를 한 번에 반환
// =========================================================================
// 기본급 시트 → {map:{'급수-호봉': 금액}, tableYear}.
//   기본 동작(fallback=false): 그 연도 행 + 연도 칸이 빈 행만 쓴다(예전 그대로).
//   fallback=true(차기연도 인건비): 그 연도 행도, 연도 칸이 빈 행도 없으면 가장 가까운 이전 연도 표를 쓴다 — 새 연도 인건비 테이블은 연초에 나오므로
//   당해연도 테이블로 호봉 상승분만 반영해 차기연도를 계산하기 위함. tableYear 는 실제로 쓴 표의 연도(연도 표기 없는 표는 0).
function _basicTableFor_(ss, year, fallback) {
  const out = { map: {}, tableYear: parseInt(year, 10) };
  const sheet = ss.getSheetByName('기본급');
  if (!sheet) return out;
  const bd = sheet.getDataRange().getValues();
  const rows = [];
  let hasYear = false, hasBlank = false;
  const yearsSeen = {};
  for (let i = 1; i < bd.length; i++) {
    const g = bd[i][0] ? _gradeKey_(bd[i][0]) : '';
    const h = bd[i][1] ? bd[i][1].toString().replace(/\D/g, '') : '';
    if (g === '' && h === '') continue;
    const ry = bd[i][3];
    const blank = (ry == null || ry === '');
    if (blank) hasBlank = true; else { yearsSeen[parseInt(ry, 10)] = true; if (ry == year) hasYear = true; }
    rows.push({ key: g + '-' + h, amount: bd[i][2], ry: blank ? null : parseInt(ry, 10) });
  }
  let use = parseInt(year, 10);
  if (fallback && !hasYear && !hasBlank) {
    const prev = Object.keys(yearsSeen).map(Number).filter(function (y) { return y < use; }).sort(function (a, b) { return b - a; });
    if (prev.length) { use = prev[0]; out.tableYear = use; }
  }
  rows.forEach(function (r) {
    if (r.ry != null && r.ry !== use) return;
    out.map[r.key] = r.amount;
  });
  if (!hasYear && hasBlank) out.tableYear = 0;
  return out;
}

// 사업자 부담 요율 시트의 요율 — 그 연도가 비었으면(차기연도는 요율 미발표) 이전 연도로 최대 3년까지 거슬러 올라간다. [요율, 쓴 연도]
function _taxRatesWithFallback_(year) {
  year = parseInt(year, 10);
  for (let k = 0; k <= 3; k++) {
    let r = {};
    try { r = getTaxRates(year - k) || {}; } catch (e) { r = {}; }
    if (Object.keys(r).length) return { rates: r, ratesYear: year - k };
  }
  return { rates: {}, ratesYear: year };
}

// 전체 연봉표 - 재직 직원 전원 데이터를 한 번에 반환
//   opts.fallback=true 이면(차기연도 인건비 등) 기본급 표·제수당 설정·개인별 수당 선택·요율이 그 연도에 없을 때 가장 가까운 이전 연도 것을 쓰고,
//   어느 연도를 썼는지 basis 로 알려 준다. 호봉 상승은 월별 호봉 계산(경력 세그먼트)이 그 연도 기준으로 알아서 반영한다.
function getAllSalaryData(year, opts) { requireAdmin_(); return _allSalaryData_(year, opts); }
function _allSalaryData_(year, opts) {
  const fb = !!(opts && opts.fallback);
  const ss = SpreadsheetApp.openById(SS_ID);
  const props = PropertiesService.getUserProperties();

  // 1. 해당 연도 제수당 설정 (제수당 시트)
  const settingsYear = fb ? _latestSettingsYear_(year) : parseInt(year, 10);
  const settings = _buildSettingsRaw_(settingsYear);

  // 2. 기본급 시트 → {급수숫자-호봉숫자: 금액}. D열(연도) 있으면 해당 연도만(fallback 이면 없을 때 이전 연도 표)
  const bt = _basicTableFor_(ss, year, fb);
  const basicMap = bt.map;

  // 3. 개인연봉설정 시트 → {직원ID: selections 객체}
  let selYear = parseInt(year, 10);
  const selMap = {};
  const reducedMap = {};
  const depMap = {};   // 소득세 부양가족 수(본인 포함) — 급여설정 화면에서 직원별·연도별로 저장
  const personalSheet = ss.getSheetByName('개인연봉설정');
  if (personalSheet) {
    const pd = personalSheet.getDataRange().getValues();
    // fallback 이면 그 연도 설정이 하나도 없을 때 가장 가까운 이전 연도 설정을 쓴다(차기연도는 아직 개인별 수당·재원을 안 정했으므로)
    selYear = parseInt(year, 10);
    if (fb) {
      let hasSel = false, best = 0;
      for (let i = 1; i < pd.length; i++) {
        if (!pd[i][0]) continue;
        const yy = parseInt(pd[i][2], 10);
        if (yy === selYear) { hasSel = true; break; }
        if (yy < selYear && yy > best) best = yy;
      }
      if (!hasSel && best) selYear = best;
    }
    for (let i = 1; i < pd.length; i++) {
      const id = pd[i][0] ? pd[i][0].toString() : '';
      const y = pd[i][2];
      if (!id || y != selYear) continue;
      const allowancesJson = pd[i][4];
      let selections = null;
      let reduced = [];
      if (allowancesJson) {
        try {
          const parsed = JSON.parse(allowancesJson);
          if (parsed && parsed.selections) selections = parsed.selections;
          if (parsed && Array.isArray(parsed.reducedWork)) reduced = parsed.reducedWork;
          const dp = parsed ? parseInt(parsed.dependents, 10) : NaN;
          if (dp >= 1 && dp <= 11) depMap[id] = dp;
        } catch (e) {}
      }
      selMap[id] = selections;
      reducedMap[id] = reduced;
    }
  }

  // 3-2. 직원명부 → 입사일(V=22번째, idx21) / 퇴사일(W=23번째, idx22)
  const joinMap = {}, leaveMap = {}, teamMap = {};
  const empMasterSheet = ss.getSheetByName('직원명부');
  if (empMasterSheet) {
    const md = empMasterSheet.getDataRange().getValues();
    for (let i = 1; i < md.length; i++) {
      const mid = md[i][0] ? md[i][0].toString() : '';
      if (!mid) continue;
      if (md[i][21]) joinMap[mid] = formatDateOnly(md[i][21]);
      if (md[i][22]) leaveMap[mid] = formatDateOnly(md[i][22]);
      teamMap[mid] = (md[i][8] || '').toString().trim();   // I열: 팀이름 (급여대장 팀별 묶음용)
    }
  }
  // 4. 호봉관리 시트 = 재직 직원 목록 (A:ID, B:이름, C:급수, D:호봉, I:직급)
  const careerSegs = _loadCareerSegs_();   // 월별 호봉 계산용 경력 세그먼트
  const employees = [];
  const hobongSheet = ss.getSheetByName('호봉관리');
  if (hobongSheet) {
    const hd = hobongSheet.getDataRange().getValues();
    for (let i = 1; i < hd.length; i++) {
      const id = hd[i][0] ? hd[i][0].toString() : '';
      const name = hd[i][1];
      if (!id || !name) continue;
      const grade = hd[i][2];
      const hobon = hd[i][3];
      const position = hd[i][8];
      const gNum = _gradeKey_(grade);
      const hNum = hobon ? hobon.toString().replace(/\D/g, '') : '';
      const D = hNum ? parseInt(hNum, 10) : 0;
      const basicD = _basicAt_(basicMap, gNum, D) || 0;
      const promo = parsePromoMonth_(hd[i][4]); // E: 다음 승급 예정월
      const Y = parseInt(year, 10);
      let basicPre = basicD, basicPost = basicD, promoMonth = 0;
      let preHobonForLabel = D;   // 표기용 승급 전 호봉 (기본은 현재 호봉)
      if (promo.year && promo.month && D) {
        promoMonth = promo.month;
        const preHobon = D + (Y - promo.year);   // 해당 연도 승급월 직전 호봉
        const postHobon = preHobon + 1;          // 승급월부터 호봉
        preHobonForLabel = preHobon;
        const bPre = _basicAt_(basicMap, gNum, preHobon);
        const bPost = _basicAt_(basicMap, gNum, postHobon);
        basicPre = (bPre != null && bPre !== '') ? bPre : basicD;
        basicPost = (bPost != null && bPost !== '') ? bPost : basicD;
      }
      // 월별 급수·호봉·기본급 (인정일수 360일=1년, 환산율·자격증 익월1일 반영)
      const _certText = hd[i][5];   // F: 자격증
      const _certDate = hd[i][7];   // H: 자격증취득일
      const _segs = careerSegs[id];
      const gradeByMonth = [], hobonByMonth = [], basicByMonth = [];
      for (let _m = 1; _m <= 12; _m++) {
        const _dt = new Date(Y, _m - 1, 1);
        const _g = _gradeAt_(_segs, _dt, grade, _certText, _certDate);
        const _h = _hobonAt_(_segs, _dt, _certText, _certDate);
        const _gn = _gradeKey_(_g);
        const _b = _basicAt_(basicMap, _gn, _h);
        gradeByMonth.push(_g);
        hobonByMonth.push(_capHobong_(basicMap, _gn, _h));
        basicByMonth.push((_b != null && _b !== '') ? parseInt(_b, 10) : 0);
      }
      employees.push({
        id: id,
        name: name,
        grade: grade,
        hobon: hobon,
        position: position,
        otPay: _posPay_(settings, position).otPay, mgrPay: _posPay_(settings, position).mgrPay,          // 제수당 설정의 직급별 수당 대상
        gradeByMonth: gradeByMonth,
        hobonByMonth: hobonByMonth,
        basicByMonth: basicByMonth,
        basicPre: basicPre,
        basicPost: basicPost,
        promoMonth: promoMonth,
        preHobon: preHobonForLabel,
        joinDate: joinMap[id] || '',
        leaveDate: leaveMap[id] || '',
        selections: selMap[id] || null,
        reducedWork: reducedMap[id] || [],
        dependents: depMap[id] || null,   // 없으면 null (월급 계산에서 1명으로 보고 화면에 "미설정"으로 표시)
        team: teamMap[id] || ''
      });
    }
  }

  // 5. 그 해 퇴사자 추가 (결산용). 직원명부 X열='N' 이고 퇴사일 연도 == 조회연도
  if (empMasterSheet) {
    const Y2 = parseInt(year, 10);
    const md2 = empMasterSheet.getDataRange().getValues();
    for (let i = 1; i < md2.length; i++) {
      const rid = md2[i][0] ? md2[i][0].toString() : '';
      if (!rid) continue;
      const active = (md2[i][23] || '').toString().trim().toUpperCase();
      if (active !== 'N') continue;
      const lv = md2[i][22] ? formatDateOnly(md2[i][22]) : '';
      if (!lv || parseInt(lv.split('-')[0], 10) !== Y2) continue;
      if (employees.some(e => e.id === rid)) continue;
      const rgrade = md2[i][13];
      const rhobon = md2[i][14];
      const rpos = md2[i][9];
      const rpromo = parsePromoMonth_(md2[i][15]);
      const rgNum = _gradeKey_(rgrade);
      const rhNum = rhobon ? rhobon.toString().replace(/\D/g, '') : '';
      const rD = rhNum ? parseInt(rhNum, 10) : 0;
      const rBasicD = _basicAt_(basicMap, rgNum, rD) || 0;
      let rBasicPre = rBasicD, rBasicPost = rBasicD, rPromoMonth = 0, rPreHobon = rD;
      if (rpromo.year && rpromo.month && rD) {
        rPromoMonth = rpromo.month;
        const rPre = rD + (Y2 - rpromo.year);
        rPreHobon = rPre;
        const rbP = _basicAt_(basicMap, rgNum, rPre);
        const rbQ = _basicAt_(basicMap, rgNum, (rPre + 1));
        rBasicPre = (rbP != null && rbP !== '') ? rbP : rBasicD;
        rBasicPost = (rbQ != null && rbQ !== '') ? rbQ : rBasicD;
      }
      employees.push({
        id: rid,
        name: md2[i][1],
        grade: rgrade,
        hobon: rhobon,
        position: rpos,
        otPay: _posPay_(settings, rpos).otPay, mgrPay: _posPay_(settings, rpos).mgrPay,
        basicPre: rBasicPre,
        basicPost: rBasicPost,
        promoMonth: rPromoMonth,
        preHobon: rPreHobon,
        joinDate: md2[i][21] ? formatDateOnly(md2[i][21]) : '',
        leaveDate: lv,
        selections: selMap[rid] || null,
        reducedWork: reducedMap[rid] || [],
        dependents: depMap[rid] || null,
        team: (md2[i][8] || '').toString().trim()
      });
    }
  }

  // 사업자 부담 4대보험·퇴직적립금 요율(세금/퇴직금 시트) — 재원별 보수열람표가 쓴다. 요율 시트가 없으면 빈 객체.
  let taxRates = {}, ratesYear = parseInt(year, 10);
  if (fb) { const tr = _taxRatesWithFallback_(year); taxRates = tr.rates; ratesYear = tr.ratesYear; }
  else { try { taxRates = getTaxRates(year) || {}; } catch (e) { taxRates = {}; } }
  return { settings: settings, employees: employees, taxRates: taxRates,
    basis: { year: parseInt(year, 10), tableYear: bt.tableYear, settingsYear: settingsYear, selectionsYear: selYear, ratesYear: ratesYear, positionRulesSet: !!settings.positionRulesSet } };
}
