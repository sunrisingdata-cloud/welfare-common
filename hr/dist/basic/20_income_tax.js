// =========================================================================
// 근로소득 간이세액표 - 소득세 조회
// 시트명 '간이세액표': A=급여이상, B=급여미만, C~M=부양가족 1인~11인 세액
// (헤더 1행: 급여이상/급여미만/1인/2인/.../11인)
// =========================================================================
// 간이세액표를 한 번만 읽어 [급여이상, 급여미만, 1인~11인 세액] 배열로 만든다.
// (직원 수만큼 시트를 다시 읽으면 전 직원 계산이 몇십 초씩 걸려서 분리했다)
function _taxTableLoad_() {
  const sheet = SpreadsheetApp.openById(SS_ID).getSheetByName('간이세액표');
  if (!sheet) return { error: '간이세액표 시트 없음' };
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return { error: '간이세액표 데이터 없음' };
  return { data: data };
}
function _taxNum_(v) {
  if (v == null || v === '') return NaN;
  if (typeof v === 'number') return v;
  return parseFloat(v.toString().replace(/,/g, '').trim());
}
// table(_taxTableLoad_ 결과)에서 과세급여(원)·부양가족 수의 세액을 찾는다.
function _taxLookupIn_(table, taxableSalary, dependents) {
  if (table.error) return { found: false, tax: 0, message: table.error };
  const data = table.data;
  // 급여이상/급여미만은 천원 단위 → 과세급여(원)를 천원 단위로 변환해 비교
  const salThousand = (parseFloat(taxableSalary) || 0) / 1000;
  let dep = parseInt(dependents, 10) || 1;
  if (dep < 1) dep = 1;
  if (dep > 11) dep = 11;
  const col = 1 + dep;         // C열(index2)=1인

  for (let i = 1; i < data.length; i++) {
    const lo = _taxNum_(data[i][0]);
    const hi = _taxNum_(data[i][1]);
    if (isNaN(lo)) continue;
    if (salThousand >= lo && (isNaN(hi) || salThousand < hi)) {
      return { found: true, tax: Math.round(_taxNum_(data[i][col]) || 0), dependents: dep };
    }
  }
  // 최고구간 초과 → 마지막 행
  const last = data[data.length - 1];
  const lastLo = _taxNum_(last[0]);
  if (!isNaN(lastLo) && salThousand >= lastLo) {
    return { found: true, tax: Math.round(_taxNum_(last[col]) || 0), dependents: dep, note: '최고구간' };
  }
  return { found: false, tax: 0, message: '해당 급여구간 없음' };
}

function lookupIncomeTax(taxableSalary, dependents) {
  requireAdmin_();
  return _taxLookupIn_(_taxTableLoad_(), taxableSalary, dependents);
}

// 여러 직원 일괄 조회용 — 시트는 한 번만 읽는다.
function lookupIncomeTaxBatch(items) {
  requireAdmin_();
  // items: [{taxable, dependents}]
  const table = _taxTableLoad_();
  return (items || []).map(it => _taxLookupIn_(table, it.taxable, it.dependents));
}

// 전 직원 월급 계산용 — 과세급여마다 부양가족 1~11인의 세액을 한꺼번에 돌려준다.
//   반환: [{found, taxes:[1인, 2인, …, 11인]}]  (구간을 못 찾으면 found:false)
//   부양가족 수가 아직 저장되지 않은 직원은 저장된 월급표의 소득세와 맞는 인원 수를
//   찾아(역산) 채우는 데 쓴다.
function lookupIncomeTaxAllDeps(taxables) {
  requireAdmin_();
  const table = _taxTableLoad_();
  return (taxables || []).map(function (t) {
    const taxes = [];
    let found = true;
    for (let d = 1; d <= 11; d++) {
      const r = _taxLookupIn_(table, t, d);
      if (!r.found) { found = false; break; }
      taxes.push(r.tax);
    }
    return { found: found, taxes: found ? taxes : [] };
  });
}
