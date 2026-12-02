# 학부모 안내 기간 카드 · 2026-12-02

## 변경 내용

월별 수강료 히스토리의 학부모용 보기에서 안내 기간 드롭다운을 청록색 카드로 교체했다. 기존 선택 범위는 그대로 유지한다: 현재 보는 한 달, 앞의 두 달, 뒤의 두 달, 전체 세 달. 카드마다 개월 수·해당 월·연도를 표시하고, 선택한 카드는 청록색 배경과 체크 표시로 구분한다. 카드 아래에는 실제 안내 기간을 한 번 더 표시해 이미지·PDF·설명 복사의 대상을 확인할 수 있다.

모바일은 카드 네 개를 2열로 배치한다. 저장·복사 버튼은 44px 이상의 터치 영역을 확보한다. 기간 변경 시 화면을 미리보기 상단으로 되돌리지 않는다. 기본 라디오 입력을 사용해 키보드 방향키와 선택 상태를 지원하며, 금액 확인이 필요한 기간은 이유를 표시하고 선택을 막는다.

파일 생성 중에는 기간 카드와 출력 버튼을 잠시 비활성화한다. 생성 상태·실패 메시지도 해당 버튼 아래에 표시한다. 출력 문서에는 기간 선택 도구가 포함되지 않는다. 수강료 계산과 원본 자료는 변경하지 않는다.

## 검증

- `node --test tests/monthly-history/core.test.cjs tests/monthly-history/pdf.test.cjs`: 8개 통과.
- `NODE_PATH=/tmp/fee-planner-qa/node_modules node tests/monthly-history/browser.cjs`: 기간 카드 시나리오 6개와 기존 히스토리 전체 흐름 통과.
- `NODE_PATH=/tmp/fee-planner-qa/node_modules EVIDENCE_ROOT=/tmp/fee-period-month-regression node tests/month-picker.browser.cjs`: 기존 월 선택·계산 연동 시나리오 9개 통과.
- 변경 JavaScript 구문 검사와 `git diff --check` 통과.

기간 카드 검증 항목:

1. 네 선택지의 라디오 상태, 키보드 선택, 단일·비교 기간의 상세 근거 옵션.
2. 각 카드의 요약 기간·연속 달력·복사 문구 일치, 기간 변경 후 스크롤 유지.
3. 1440px·768px·390px·320px 배치, 가로 넘침 없음, 카드와 출력 버튼 터치 영역, 선택 표시.
4. 실제 이미지 생성 중 선택 잠금, 완료 후 선택 유지, PDF 요청 실패 메시지와 복구.
5. 미확인 달을 포함한 카드의 비활성 이유와 키보드 건너뛰기.
6. 연도를 넘는 두 달·세 달 표시, 조회 월 변경·미리보기 재열기 시 새 범위 적용.

기존 전체 흐름에서는 두 달·세 달 연속 달력 PNG, 한 장 비교 PDF, 한 달 PNG/PDF, 상세 근거, 많은 수업의 압축 표시, 이월·초과금 문구, 원본 변경 시 출력 중단, 조회 실패·학생·로그인 변경을 확인했다. 합성 학생과 읽기 전용 RPC를 사용했으며 운영 데이터 쓰기와 브라우저 JS 오류는 0건이다. 실제 휴대전화 대신 Chrome 뷰포트를 검증했다.

증빙: `/tmp/fee-period-cards-artifacts/results.json`, `periods-1440.png`, `periods-768.png`, `periods-390.png`, `periods-320.png`, `periods-year-rollover.png`, `periods-pending.png`, `comparison-2.png`, `comparison-3.png`, `parent.pdf`, `parent.png`.

Impeccable 정적 검사: 경고·오류 없음. 기존 DESIGN.md와 현행 청록색 화면 사이의 색·글자 크기·둥글기 권고 51건은 기존 화면과 사용자 지정 테마를 기준으로 검토했다. 데스크톱·모바일 화면을 묶어 한 차례 시각 검토했고 추가 디자인 수정은 필요하지 않았다.
