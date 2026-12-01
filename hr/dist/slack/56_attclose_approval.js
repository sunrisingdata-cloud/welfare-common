// =========================================================================
// 출근부 확정 결재를 앱 안 결재 엔진에 등록(공용판 묶음 5, 2026-12-01).
//   41_attendance_close.js 가 봇 설정이 없을 때(_acUseApp_) 이 종류로 결재를 시작한다. 단계가 바뀔 때마다 _acMirror_ 가 출근부 시트를 맞춘다.
//   이 파일은 50_approval_core.js(AP_KINDS 를 만듦)보다 뒤에 읽혀야 해서 따로 둔다.
// =========================================================================

AP_KINDS['출근부확정'] = {
  doc: '출근부 확정', label: '출근부 확정',
  summary: function (c) { return c.year + '년 ' + c.month + '월 출근부 확정'; },          // 메일·결재대기(이름·사유 없이)
  detail: function (c) { return c.summary || ''; },          // 결재함: 점검 요약·예외(결재하는 분만)
  recheck: function (rec) { var st = _acState_(+rec.content.year, +rec.content.month); return (st.docId === String(rec.content.acDocId) && st.status === '결재중') ? '' : '이 출근부 결재는 회수·해제되었습니다. 새로고침해 주세요.'; },
  onChange: function (rec, event) { _acMirror_(rec, event); }
};
