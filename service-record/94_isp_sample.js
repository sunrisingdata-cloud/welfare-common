// ============================================================================
// ISP 양식 '내용이 채워진' 견본 PDF (2026-10-29) — 양식만 봐서는 실제 일지가 입력됐을 때 모양(쪽 나뉨 등)이 안 그려진다는 담당자 점검 요청.
//   지금 쓰는 PDF 양식 5종을 **실제와 같은 만들기 경로(renderPdf_)** 로 견본 내용을 채워 PDF 로 만든다.
//   · 회원·직원은 전부 가상('견본 회원' 등) — 실제 회원 정보·일지 시트·목표관리를 읽거나 쓰지 않는다.
//   · 분량 두 가지: '보통'(칸마다 3줄) · '많이 쓴 경우'(칸마다 7줄) — 쪽이 어디서 넘어가는지 비교.
//   · 결과 폴더: PDF 루트 아래 '양식 검토용' > '견본 yyyy-MM-dd HH:mm'. 편집기에서 양식_ISP견본PDF만들기() — 최고관리자만, 5~8분 걸릴 수 있다(시간이 모자라면 다시 실행).
// ============================================================================
var _SAMPLE_LINES_ = [
  '규칙적인 일과를 유지하며 부서 활동에 꾸준히 참여하고 있음',
  '소그룹 모임에서 자기 의견을 표현하는 횟수가 늘었음',
  '동료 회원과 갈등이 생겼을 때 직원에게 도움을 요청해 해결함',
  '아침 기상 시간이 불규칙해 출근이 늦어지는 날이 있음',
  '가족의 지지가 있으나 경제적 부담에 대한 걱정이 큼',
  '약물 복용을 스스로 챙기고 증상 변화를 직원에게 공유함',
  '취업에 관심이 높아 직무 탐색 활동에 참여하고 싶어 함',
  '체력 관리를 위해 주 2회 운동 모임에 참여하고 있음'
];
function _견본글_(n, seed) {
  var out = []; for (var i = 0; i < n; i++) out.push('- ' + _SAMPLE_LINES_[(i + (seed || 0)) % _SAMPLE_LINES_.length]);
  return out.join('\n');
}
function _견본목표_(code, n) {
  var cnt = n > 3 ? 6 : 3, rows = [], i;
  for (i = 1; i <= cnt; i++) {
    var goal = '견본 목표 ' + i + ' — 규칙적인 출근과 일중심의일과 참여를 이어가며 자신감을 키운다', plan = _견본글_(n > 3 ? 3 : 2, i);
    if (code === '재사정') rows.push([String(i), goal, plan, '직원의 주 1회 면담과 소그룹 참여 격려']);
    else if (code === '월별기록') rows.push([String(i), goal, plan, String(5 + (i % 4))]);
    else if (code === '연말평가') rows.push([String(i), goal, plan, String(50 + i * 7) + '%']);
    else if (code === '중간평가') rows.push([String(i), goal, plan, i % 2 ? '달성' : '부분 달성']);
  }
  if (code === '중간평가') rows.push(['7', '견본 신규 목표 — 하반기 직무 체험에 참여한다', _견본글_(2, 3), '신규']);
  return rows;
}
function _견본행_(code, n, ver) {
  var T = ISP_TYPES[code], row = { 회원명: '견본 회원', 라벨: '견본 회원_' + code, 회원ID: '', 일지ID: '' };
  (T.fields || []).forEach(function (f, idx) {
    var k = f.k, t = f.t, opts = f.opts || [];
    if (f.legacy) return;          // 예전 기록용 칸은 견본에 채우지 않는다
    if (['section', 'goals', 'monthgoals', 'midgoals', 'signature', 'memberinfo', 'icfcompare', 'categories', 'meds', 'admissions', 'family', 'member'].indexOf(t) >= 0) return;
    if (t === 'date') row[k] = '2026-10-20';
    else if (t === 'textarea') row[k] = _견본글_(n, idx);
    else if (t === 'select' || t === 'radio') row[k] = opts[0] || '';
    else if (t === 'checks') row[k] = opts.slice(0, 3).join(', ');
    else if (t === 'scale10') row[k] = String(5 + (idx % 4));
    else if (t === 'emotions') row[k] = [opts[3], opts[5], opts[7], opts[11], opts[16]].filter(String).join(', ');
    else if (t === 'onset') { row['Onset시기'] = '2008'; row['Onset연령'] = '18'; }
    else if (t === 'text') row[k] = /전화|연락처/.test(k) ? '010-0000-0000' : '견본 입력 내용';
  });
  row['작성자명'] = '견본 직원';
  row['기록월'] = '10'; row['구분'] = '취업회원, 정원회원'; row['자기평가점수'] = '7';
  row['도달정도'] = '어느정도 가깝다'; row['연초모습도달'] = '어느정도 가깝다';
  if (code === '재사정') row['나'] = '- 이름 : 견본 회원\n- 성별 : 남\n- 나이 : 만 36세\n- 거주 : 가족과 함께 거주\n- 이용 시작 : 2024-03';
  row['복용약물'] = '견본약 5mg 1일 1회, 견본약 10mg 취침 전';
  row['병력이력'] = '· 2019 / 견본병원 / 자의입원 / 2주\n· 2021 / 견본병원 / 비자의입원 / 1개월';
  row['가족구성원'] = '· 모 / 여 / 58세 / 무직 / 동거 / 관계질 좋음 / 지지도 높음\n· 형제 / 남 / 34세 / 회사원 / 비동거 / 관계질 보통 / 지지도 보통';
  row['회원_성별'] = '남'; row['회원_생년월일'] = '1990-01-01'; row['회원_주소'] = '서울시 강남구 견본로 1'; row['회원_연락처'] = '010-0000-0000'; row['회원_나이'] = '36';
  row['__견본변화'] = '· 11/05  약물(변경) : 견본약 10mg 취침 전\n· 11/12  증상 : 불면 — 수면 시간이 줄었다고 함\n· 11/20  주거 : 전월세 · 동거인 가족';
  row['__견본가족'] = [{ 가족관계: '모', 성별: 'F', 나이: '58', 직업: '무직', 동거여부: '동거', 관계질: '양호', 지지도: '높음', 기타정보: '주 보호자' }, { 가족관계: '형제', 성별: 'M', 나이: '34', 직업: '회사원', 동거여부: '비동거', 관계질: '보통', 지지도: '보통', 기타정보: '' }];
  row['__견본목표'] = _견본목표_(code, n);
  var set = row['__견본목표'];
  row['목표세트JSON'] = JSON.stringify(set.map(function (g) { return { 순위: g[0], 목표: g[1], 계획: g[2], 달성도: g[3] }; }));
  // 2026-11-02 개편 양식용 — 목표 표(달성도 막대·평가 결과), 월별 V2(11월 기록), 목표별 실천·보완
  var RES = ['유지', '달성', '수정', '삭제'];
  if (code === '연말평가') row['목표세트JSON'] = JSON.stringify(set.map(function (g, i) { return { 순위: g[0], 목표: g[1], 계획: g[2], 달성률: String(40 + i * 20 > 100 ? 100 : 40 + i * 20), 평가결과: RES[i % 4], 수정목표: i % 4 === 2 ? '견본 수정 목표' : '' }; }));
  if (code === '중간평가') row['목표평가JSON'] = JSON.stringify({ evals: set.filter(function (g) { return g[3] !== '신규'; }).map(function (g, i) { return { 순위: g[0], 목표기존: g[1], 계획기존: g[2], 달성률: String(30 + i * 20 > 100 ? 100 : 30 + i * 20), 평가결과: RES[i % 4], 목표: i % 4 === 2 ? '견본 수정 목표' : '' }; }),
    news: [{ 순위: '7', 목표: '견본 신규 목표 — 하반기 직무 체험에 참여한다', 계획: _견본글_(2, 3) }] });
  row['기록연도'] = '2026';
  if (code === '월별기록' && ver === 'v2') {
    row['기록월'] = '11'; row['만남방식'] = '대면';
    row['목표세트JSON'] = JSON.stringify(set.map(function (g) { return { 순위: g[0], 목표: g[1], 계획: g[2], 달성도: g[3], 실천노력: _견본글_(2, 1), 보완점: _견본글_(1, 4) }; }));
  }
  return row;
}
function _견본결재_() {
  return { state: '완료', cap: '원장', cursor: 3, updatedAt: '2026-10-20 10:00:00', line: [
    { step: 0, 직급코드: '', empId: '', name: '견본 직원', act: '작성', at: '2026-10-20' },
    { step: 1, 직급코드: '팀장', empId: '', name: '견본 팀장', act: '승인', at: '2026-10-21' },
    { step: 2, 직급코드: '원장', empId: '', name: '견본 원장', act: '승인', at: '2026-10-22' }] };
}
function 양식_ISP견본PDF만들기() {
  _requireSuperAdmin_();
  var t0 = Date.now(), out = ['■ ISP 양식 견본 PDF(가상 내용)'];
  var folder = _subFolder_(_subFolder_(_pdfRootFolder_(), '양식 검토용'), '견본 ' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'));
  var work = _subFolder_(_pdfRootFolder_(), '__견본()');
  [['보통', 3], ['많이 쓴 경우', 7]].forEach(function (v) {
    [['초기면담'], ['재사정'], ['월별기록', 'v1'], ['월별기록', 'v2'], ['중간평가'], ['연말평가']].forEach(function (cv) {
      var code = cv[0], nm = code + (cv[1] ? ' ' + cv[1].toUpperCase() : '');
      if (Date.now() - t0 > 270000) { out.push('  … 시간이 모자라 ' + v[0] + ' ' + nm + ' 부터는 만들지 못했습니다. 다시 실행하면 새 폴더에 처음부터 만듭니다.'); return; }
      try {
        var row = _견본행_(code, v[1], cv[1]), r = renderPdf_(code, row, { 회원명: '__견본', 회원ID: '', 일지ID: (v[0] === '보통' ? 'a' : 'b') + (cv[1] || ''), approval: _견본결재_() });
        if (r.skipped) { out.push('  ✗ ' + nm + ' ' + v[0] + ' — ' + r.reason); return; }
        var f = DriveApp.getFileById(r.fileId); f.setName(nm + ' 견본(' + v[0] + ').pdf'); f.moveTo(folder);
        out.push('  ✓ ' + nm + ' ' + v[0] + ' — ' + f.getUrl());
      } catch (e) { out.push('  ✗ ' + nm + ' ' + v[0] + ' — ' + e.message); }
    });
  });
  try { if (!work.getFiles().hasNext()) work.setTrashed(true); } catch (e) {}
  out.push('\n폴더: ' + folder.getUrl() + '\n※ 회원·직원은 모두 가상이고, 실제 일지·목표·회원 정보는 읽지도 쓰지도 않았습니다.');
  var text = out.join('\n'); Logger.log(text); return text;
}
