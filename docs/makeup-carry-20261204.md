# 결석보강 금액 누락에 따른 전월 초과금 가져오기 수정

2026-12-04 운영 조회에서 인트라넷의 11월 청구액은 1,456,250원인데 계산기는 1,400,000원과 미확인 1건을 반환했다. 11월 28일 10:00–12:00 결석보강에 등록된 시간당 28,125원을 적용하지 못한 차이였다. 전월 잔액 87,500원과 순수납액 1,450,000원을 합산하면 12월 시작 잔액은 93,750원이다. 수정 전에는 37,500원을 잠정 표시하고 가져오기를 차단했다.

## 변경 범위

- `feeCalculatorApi` revision `00047-wun`의 배포 소스를 기준으로 `feecalcBilling.generated.js`만 변경한다.
- 운영 `intranetApi` revision `00198-zor`에서 검증된 `makeupRateRecommendations`와 `applyMakeupRates`를 그대로 가져온다. 같은 단가 출처인 `makeup-course-rate`를 청구 계산에서 인정한다.
- 등록된 과목 단가, 동일 학생·월·과목·강사·유형·시간의 일치하는 정상 수업, 일치하는 기존 확정 단가 순서로 계산한다. 회차 지정액, 무료 처리, 상충 단가, 미확정 수정, 예외 메모와 시간 불일치는 기존 인트라넷 규칙을 유지한다.
- 전체 로컬 백엔드나 다른 운영 함수는 배포하지 않는다. 학생 수업·수납·저장본에 쓰지 않으며 가져오기 항목은 여전히 기본 미선택, 반영 직전 재조회한다.

재현 가능한 패치:

```sh
node server/apply-makeup-carry-fix.mjs /path/to/verified-calculator-source /path/to/verified-intranet-source
```

패치는 계산기 원본 전체 SHA-256과 인트라넷 함수 구간 SHA-256을 확인하고 다른 기준 버전에는 적용을 거부한다. 적용 후 계산 모델 버전도 갱신한다.

## 검증

- 읽기 전용 운영 자료 비교: 9·10월 결과 유지, 11월 누락 56,250원 해소, 미확인 0건, 12월 시작 잔액 93,750원.
- 익명 합성 자료로 17개 수업의 초과금, 인접 수업과 단가 구분, 무료·회차 지정액, 미확정·상충·단가 없음 차단, 원본 변경 시 fingerprint 갱신을 검증한다.
- 계산기 관련 테스트 48건 및 백엔드 가져오기·진행형·잔액 정책 테스트 36건 통과.
- 운영 배포: `feecalculatorapi-00048-gep`, 소스 generation `1796376750235016`. 배포 소스를 다시 내려받아 후보와 전 파일 일치 및 청구 모델 파일 하나만 변경된 것을 확인했다.
- 실제 사용 중인 12월 계산 화면에서 `11월 초과금 +93,750원`이 조회되고 체크박스가 활성화됨을 확인했다. 선택·반영·저장은 실행하지 않았다.

```sh
FEE_HISTORY_SERVER_DIR=/path/to/verified-candidate node --test tests/makeup-carry-server.test.mjs tests/opening-balance-server.test.mjs tests/monthly-history/server.test.mjs tests/auth-gateway.test.mjs tests/financial-core.test.mjs tests/request-sharing.test.mjs
```

운영 화면의 잔액은 입력 수업과 수납으로 계산한 예상 잔액이며 별도 월마감이나 수납 확인의 완료를 의미하지 않는다.
