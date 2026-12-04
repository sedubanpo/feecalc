# 인트라넷 잔액 조회 오류 수정

2026-12-04. 반포관 외 다른 관에서 수납한 정상 영수증 때문에 다음 달 시작 잔액 조회가 HTTP 500으로 실패하던 문제를 수정한다.

## 원인과 수정

- 계산기 함수 `feecalculatorapi-00046-puq`의 수납 검증은 반포·반포관만 허용했다. 실제 실패를 읽기 전용으로 재현하면 전월 수납에 `수납 관 확인 필요`가 생겨 정산 계산에서 일반 예외가 발생했다.
- 인트라넷 운영 함수 `intranetapi-00198-zor`에는 이미 반포·세곡·압구정·대치 수납을 처리하는 규칙이 있었다. 이 운영 소스의 `deskPayment` 함수와 계산기 후보가 정확히 같음을 비교했다.
- `server/apply-opening-balance-fix.mjs`는 검증한 운영 소스에 두 파일만 수정한다. `contracts.js`에는 관 정규화·허용 목록·관 정보 보존을, `feecalcBalancePolicy.js`에는 기존 수납 차단 사유를 HTTP 409로 전달하는 처리를 적용한다.
- 자동 조회 실패 안내도 서버에서 받은 구체적인 원인을 표시한다. 미확인 학생 연결·관·날짜·금액은 계속 차단한다.
- 저장된 시작 잔액 우선, 수납·환불 부호, 출처 fingerprint, 반영 전 재조회, 기본 미선택, 원본 읽기 전용 규칙을 유지한다. 운영 학생의 수납·수업·계산 기록은 수정하지 않는다.

## 검증

- 검증 후보: `/tmp/feecalc-opening-fix-20261204/candidate`
- 운영 계산기 소스 generation: `1796111125819023`
- 인트라넷 비교 소스 generation: `1796364416571233`
- 기존 서버 회귀 36개 및 계산기 인증·수납·히스토리·동시 조회·신규 회귀 46개 통과.
- 브라우저 `reset-message.browser.cjs` 12항목 통과. 구체적 오류 표시, 조회 실패 시 계산 보존, 재조회 후 미선택, 새 계산 초기화 및 진행 중 반영 취소를 확인했다.
- 실제 문제가 발생한 학생·월에 대해 수정 전 예외와 수정 후 정상 잔액 계산을 확인했다. 조회 과정에서 원본과 잔액 캐시에 쓰지 않는다.
- 배포 후보는 운영 소스와 비교해 `contracts.js`, `feecalcBalancePolicy.js`만 다르다. 인접 인트라넷 프로젝트의 다른 수정은 포함하지 않는다.

## 재현 및 배포

```sh
node server/apply-opening-balance-fix.mjs /path/to/verified-function-source
FEE_HISTORY_SERVER_DIR=/path/to/verified-function-source node --test tests/opening-balance-server.test.mjs tests/monthly-history/server.test.mjs tests/financial-sources-core.test.cjs tests/auth-gateway.test.mjs tests/request-sharing.test.mjs
NODE_PATH=/tmp/fee-planner-qa/node_modules node tests/reset-message.browser.cjs
```

서버 배포 대상은 `fir-lms-prod` / `asia-northeast3`의 `feeCalculatorApi` 하나다. 프런트엔드는 기존 GitHub Pages 경로로 배포한다. 데이터 마이그레이션은 없다.
