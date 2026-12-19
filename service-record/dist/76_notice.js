// ============================================================================
// 공지사항(게시판) — 기관에서 직원에게 전달하는 내용. 관리자만 작성, 전 직원 열람.
//   내 대시보드 상단에 작게 띄우는 용도라 크게 만들지 않는다(제목+날짜 목록,
//   클릭 시 본문 펼침). 전체 목록·작성은 관리 메뉴에서.
// ============================================================================

function _noticeSheet_() {
  return _ensureSheet_(_ss_('기초정보_SS_ID'), '공지사항',
    ['공지ID', '제목', '내용', '고정', '작성자', '작성자명', '생성일시', '수정일시']);
}

function getNotices() {
  _requireStaff_();
  return _rows_(_noticeSheet_())
    .filter(function (r) { return r['공지ID']; })
    .map(function (r) {
      return {
        공지ID: r['공지ID'], 제목: r['제목'] || '', 내용: r['내용'] || '',
        고정: String(r['고정']).toUpperCase() === 'Y',
        작성자명: r['작성자명'] || '', 생성일시: r['생성일시'] ? _ymd_(r['생성일시']) : ''
      };
    })
    .sort(function (a, b) {
      if (a.고정 !== b.고정) return a.고정 ? -1 : 1;
      return String(b.생성일시).localeCompare(String(a.생성일시));
    });
}

function saveNotice(data) {
  // 2026-09-23 전 직원 개방 — 작성자·작성자명은 그대로 기록되니 책임 소재는 남는다.
  try { _requireStaff_(); } catch (e) { return { success: false, message: e.message }; }
  data = data || {};
  if (!String(data.제목 || '').trim()) return { success: false, message: '제목을 입력하세요.' };
  var sh = _noticeSheet_();
  var me = safe_(whoAmI).employee || {};
  var obj = {
    제목: String(data.제목).trim(), 내용: String(data.내용 || '').trim(),
    고정: data.고정 ? 'Y' : 'N', 수정일시: _nowStr_()
  };
  if (data.공지ID) {
    var rows = _rows_(sh);
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i]['공지ID']) === String(data.공지ID)) {
        _updateRow_(sh, rows[i]._row, obj);
        return { success: true, 공지ID: data.공지ID };
      }
    }
    return { success: false, message: '공지를 찾을 수 없습니다.' };
  }
  obj['공지ID'] = nextSeq_('NT');
  obj['작성자'] = me.직원ID || ''; obj['작성자명'] = me.이름 || '';
  obj['생성일시'] = _nowStr_();
  _append_(sh, obj);
  return { success: true, 공지ID: obj['공지ID'] };
}

function deleteNotice(공지ID) {
  try { _requireStaff_(); } catch (e) { return { success: false, message: e.message }; }
  if (!공지ID) return { success: false, message: '공지ID가 없습니다.' };
  var sh = _noticeSheet_(), rows = _rows_(sh);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i]['공지ID']) === String(공지ID)) { sh.deleteRow(rows[i]._row); return { success: true }; }
  }
  return { success: false, message: '공지를 찾을 수 없습니다.' };
}
