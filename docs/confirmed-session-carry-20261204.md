# 확정된 분할 수업 단가와 다음 달 잔액 연동 수정

## 원인

운영 인트라넷에는 `fillConfirmedGroupRates`가 배포되어 있지만 계산기 함수에는 이 규칙이 빠져 있었다. 11월 6일의 확정된 한 회차가 당일취소 2시간 58,333원과 출석 1시간 29,167원으로 나뉘어 기록된 경우, 인트라넷은 합계 87,500원을 이후 같은 조건의 3시간 수업에 적용했다. 계산기는 11월 13·20·27일을 미확인으로 남겨 12월 잔액 자동 반영과 최종 저장을 차단했다.

읽기 전용 운영 자료 대조 결과:

- 11월 시작 잔액: −225,000원
- 11월 수업 청구액: 350,000원 (수정 전 87,500원과 미확인 3건)
- 11월 순수납액: 125,000원
- 12월 시작 잔액: 0원

## 수정

- 운영 `feeCalculatorApi` revision `00048-gep`의 다운로드 소스를 기준으로 청구 모델 파일 하나만 수정한다.
- 운영 `intranetApi` revision `00198-zor`의 확정 분할수업 단가 규칙을 동일하게 적용한다. 전체 로컬 백엔드는 배포하지 않는다.
- 명시적으로 묶기 확정한 회차만 근거로 사용한다. 동일 학생·월·강사·과목·수업 유형·전체 시간이 일치하는 이후 수업에만 적용하고, 시간 비례 금액의 원 단위 반올림도 검증한다.
- 단가 충돌, 미확정 수정, 예외 메모, 회차 지정액과 무료 수업의 기존 규칙을 유지한다. 학생 수업·수납·저장본은 수정하지 않는다.
- 모델 버전을 갱신해 조회 fingerprint가 새 계산 기준을 반영하도록 한다.
- 자동 반영 실패 안내는 일반적인 ‘금액·학생 연결’보다 서버가 보낸 구체적인 청구 기준 사유를 우선 표시한다.

재현 가능한 패치:

```sh
node server/apply-confirmed-session-fix.mjs /path/to/verified-calculator-source /path/to/verified-intranet-source
```

패치는 계산기 원본과 가져올 함수 구간의 SHA-256을 확인하고 다른 소스에는 적용을 거부한다. 기존 결석보강과 타관 수납 수정은 그대로 유지한다.

## 검증

- 수정 전 소스로 새 회귀 테스트의 청구액·이월금 두 실패를 재현했다.
- 수정 후보에서 단위·서버 테스트 70건 통과: 확정 분할수업, 학생·월·단가 구분, 미확인 차단, 결석보강, 수납·환불·이월, 읽기 전용 조회.
- 브라우저 11개 흐름 통과: 자동 반영, 반복 재조회, 0원 이월, 실패 후 재시도, 저장본 재조회, 다음달 계산, 직접 월 변경, 늦은 응답·학생 변경 차단. 합성 자료만 사용했다.
- 운영 자료로 9·10월 계산이 유지되고 11월 미확인 0건·12월 시작 잔액 0원이 인트라넷과 일치함을 확인했다.

```sh
FEE_HISTORY_SERVER_DIR=/path/to/verified-candidate node --test tests/confirmed-session-carry-server.test.mjs tests/makeup-carry-server.test.mjs tests/opening-balance-server.test.mjs tests/monthly-history/server.test.mjs tests/financial-sources-core.test.cjs
NODE_PATH=/tmp/fee-planner-qa/node_modules node tests/financial-auto.browser.cjs
```
