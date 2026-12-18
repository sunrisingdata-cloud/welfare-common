# CLAUDE.md — 공용 서비스기록 (기관 중립 템플릿)

사회복지시설 일지 전반(회원 개별지원·소그룹·ISP·회의록 등)을 다루는 Google Apps Script 웹앱 템플릿이다.
다른 기관용으로 갈라낸 공용판이며, **기관 이름·스프레드시트 ID·배포 주소·연락처를 코드에 넣지 않는다**(스크립트 속성·기관 설정으로 지정).

> 이 파일은 공용판 정리(묶음 A) 중 임시로 짧게 둔 것이다. 묶음 I 에서 공용판 기준으로 다시 쓴다.

## 구조
- 서버: 번호 접두사 붙은 `*.js` (Apps Script 가 알파벳 순으로 합침 — `00_config.js` 먼저).
- 프론트: `index.html` (LitElement + SheetJS). 화면 기준은 `DESIGN.md`.
- 데이터: `데이터_SS_ID` 한 파일에 회원·프로그램·일지·ISP 등 전부. 직원명부는 스크립트 속성 `ERP_SS_ID` 로 지정(기본값 없음).
- 컬럼은 열 번호가 아니라 1행 제목으로 찾는다(`_rows_`, `_headerMap_` in `01_lib.js`).
- 기관 유형 기본값은 `standard`(`99_main.js` `_INST_PROFILES_`).
- 직원용 Q&A 안내문은 `docs/staff-guide.md`·`docs/qna-faq-seed.md` → `node tools/gen-qna-guide.cjs` 로 `56_qna_guide.js` 를 만든다.
