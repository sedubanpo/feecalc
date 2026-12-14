# 싱크로에스 월별 시간표 조회

싱크로에스 App Hosting의 `build-2026-12-13-002`를 기준으로 추가한 읽기 전용 연동이다. 2026년 12월 14일 `build-2026-12-14-001`에 포함했다. 이후 배포는 이 변경이 포함된 최신 운영 소스를 기준으로 한다.

- 기존 `GET /api/portal/student-timetables`에서 관리자·실무자 인증을 통과한 뒤 `mode=fee-month`를 처리한다. 계산기 명부의 `firebaseStudentId`와 `month`가 필수다. 이름으로 다른 학생을 찾지 않는다.
- 계산 월과 일치하는 태그가 하나면 해당 태그를 선택한다. 여러 개이거나 없으면 사용자에게 태그 선택을 요청한다. 다른 월로 명시된 태그는 제외한다.
- `calendarFor`와 `displayLessons`로 학생 달력에 나타나는 수업만 읽는다. 수강료 단가와 납부 내역은 시간표에서 결정하지 않는다. 계산기는 적용 직전에 같은 태그의 시간표를 다시 조회한다.
- 과거 소스에 변경분을 이식할 때는 `feeMonth.ts`를 싱크로에스 앱의 `lib/server/feeMonth.ts`로 복사하고 앱 루트에서 `portal.patch`를 `patch -p1`로 적용한다. 이미 반영된 빌드에 중복 적용하지 않는다.

## 검증

계산기 저장소에서 `SYNCHRO_APP`을 변경분이 반영된 싱크로에스 앱 루트로 지정하고 `node server/synchro-month/verify.cjs`를 실행한다. 앱에 설치된 esbuild와 실제 달력 모듈을 사용한다. 테스트는 가상 학생의 15일, 19건, 55시간을 계산기 날짜별 회차로 변환해 대조한다.

`node --test tests/synchro-month.test.cjs`는 금액·날짜·인증 검증을 실행한다. `node tests/synchro-month.browser.cjs`는 Playwright와 Chrome을 사용해 가상 명부, 시간표, 잔액, 수납으로 안내서까지 확인한다.
