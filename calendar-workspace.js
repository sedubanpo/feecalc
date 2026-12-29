// Revision 7 shell; existing staff auth, RPC gateway, and calculator modes remain authoritative.
(() => {
    const C=FeeCalendarCore, el=id=>document.getElementById(id), esc=escapeHtml;
    const logo='assets/brand/sedu-warm.svg';
    const money=v=>v===null?'확인 필요':Number(v).toLocaleString('ko-KR')+'원';
    const signed=v=>v===null?'확인 필요':(v>0?'+':v<0?'−':'')+money(Math.abs(v));
    const tone=v=>v>0?'positive':v<0?'negative':'neutral';
    const historyMismatch=()=>options.historySource&&((options.historySource.studentId&&options.historySource.studentId!==matchedStudent()?.id)||options.historySource.studentName!==getCurrentStudentName()||options.historySource.month!==month());
    const month=()=>`${el('targetYear').value}-${String(el('targetMonth').value).padStart(2,'0')}`;
    const priorMonth=()=>{const d=new Date(Number(el('targetYear').value),Number(el('targetMonth').value)-2,1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;};
    const rowList=()=>[...document.querySelectorAll(currentTab==='auto'?'#autoList .auto-row':'#selectList .select-row')];
    let selectedLessonId='';
    const calculationModes=['auto','select','manual','guide','first','progress','payment'];
    let view='work',lastMode='auto',lastCalculation='auto',selectedRow=0,selectedSubject='전체',selectedDays=new Set(),detailDay=1,selectedExtraId=null,undo=[],applying=false,queued=false;
    let options={layout:'compact',showComparison:false,cancelAsAttendance:false,hideNoticeCalendar:false,hideBalanceExplanation:false,hideNoticeTeachers:false,hideNoticeTimes:false,hideNoticeDurations:false,previous:null,source:null,placements:[],timetableSource:null};
    const originalReceiptHead=document.querySelector('.receipt-fee-table thead').innerHTML;
    let sourceSubject='';
    let sourceSnapshot=null,sourceContext='',candidateResult=null,candidateGroups=[],fetchToken=0,sourceTimer=0,sourceAttempt='',sourcePending='',outputPending=false,legacySnapshot=null,draftMonth=null;
    const iconPaths={calculate:'M4 3h16v18H4zM7 7h10M7 11h2m4 0h4M7 15h2m4 0h4',progress:'M4 20V10m8 10V4m8 16v-7',history:'M4 8a9 9 0 1 1-1 7M4 3v5h5m3 0v5l3 2',notice:'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6',timetable:'M5 3v4m14-4v4M3 10h18M5 5h14v16H5z',settings:'M4 7h16M4 17h16M8 4v6m8 4v6'};
    const svg=key=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${iconPaths[key]||iconPaths.calculate}"/></svg>`;
    const subjectIcon=s=>{const key=/사탐|사회|역사|지리|윤리/.test(s)?'사회':/물리|화학|생명|지학/.test(s)?'과학':s;const url=SUBJECT_ICONS[key];return url?`<img class="subject-icon" src="${esc(url)}" crossorigin="anonymous" alt="" aria-hidden="true" onerror="this.hidden=true">`:'';};
    function scheduleOf(row){try{return JSON.parse(row.dataset.schedule||'{}');}catch{return {};}}
    function readRows(){return rowList().map(row=>({name:row.querySelector('.sub-name').value,hours:getBillableDuration(row,row.querySelector('.sub-name').value,0),rate:row.querySelector('.sub-rate').value===''?null:Number(row.querySelector('.sub-rate').value),rateKnown:row.querySelector('.sub-rate').value!=='',rateMode:getRowRateMode(row),days:[...row.querySelectorAll('.day-chk:checked')].map(c=>Number(c.value)),dates:[...(selectRowDates[row.id.replace('srow-','')]||[])],excludedDates:[...(autoRowExcludedDates[row.id.replace('arow-','')]||[])],schedule:scheduleOf(row),legacyAggregate:row.dataset.legacyAggregate==='true'}));}
    function activeLessons(){
        if(currentTab==='select'&&synchroMismatch())return [];
        if(['auto','select'].includes(currentTab))return C.expand(readRows(),currentTab,month(),[...excludedDates]);
        if(currentTab==='history'&&historyMismatch())return [];
        if(currentTab==='history')return historyData.filter(r=>!r.excludeFromHistory&&r.month===Number(el('targetMonth').value)&&r.year===Number(el('targetYear').value)).map((r,i)=>({...C.info(r.subject,r.teacher),id:'history:'+i,day:r.day,hours:r.hours||0,amount:r.amount,discountParts:r.discountParts,rawName:r.subject,start:r.startTime||'',end:r.endTime||'',status:(getHistoryStatusMeta(r)?.label||r.attend||'출석').replace(/ · (과금|0원)$/,''),rate:null,rateMode:'perClass'}));
        if(currentTab==='progress'){const result=progressResult();return [...result.actual,...result.predicted].map(r=>({...C.info(r.className,r.teacher),id:r.id,day:Number(r.date.slice(-2)),hours:r.minutes===null?null:(r.minutes||0)/60,amount:r.amount,discountParts:r.discountParts,kind:r.kind,rawName:r.className,start:r.start,end:r.end,status:[r.kind&&r.kind!=='regular'?progressKind(r.kind):'',r.temporary?'임시':r.predicted?'예상':r.kind==='regular'?progressKind(r.kind):'',r.edited?'수정':''].filter(Boolean).join(' · '),edited:r.edited,rate:null,predicted:r.predicted,temporary:r.temporary}));}
        if(currentTab==='timetable')return options.timetableSource?.month===month()&&options.timetableSource?.studentName===getCurrentStudentName()?options.placements:[];
        if(currentTab==='first')return collectFirstRegistrationRows().flatMap((r,i)=>getFirstRegistrationMonthDates(r).map(day=>({...C.info(r.name),id:'first:'+i+':'+day,day,hours:r.hours,amount:C.lessonAmount(r.rateKnown?r.rate:null,r.hours,r.rateMode),rawName:r.name,start:'',end:'',status:'예정'})));
        return [];
    }
    function queue(){if(queued)return;queued=true;queueMicrotask(()=>{queued=false;refresh();});}
    function markTouched(){el('calendarWorkspace').dispatchEvent(new Event('input',{bubbles:true}));}
    function saveUndo(){undo.push({state:collectCalculatorState(),loaded:currentLoadedRecordId});if(undo.length>25)undo.shift();}
    function restoreUndo(){const item=undo.pop();if(!item)return;const rest=undo;applyCalculatorState(item.state);undo=rest;currentLoadedRecordId=item.loaded;markTouched();refresh();}
    function navigate(purpose){
        if(purpose==='monthly-history'){window.FeeMonthlyHistory?.open();return;}
        window.FeeMonthlyHistory?.close();
        if(purpose==='settings'){openAppSettings();return;}
        if(purpose==='notice'){view='notice';if(currentTab==='timetable')switchTab(lastMode);refresh();return;}
        view='work';
        if(purpose==='calculate'&&currentTab!==lastCalculation)switchTab(lastCalculation);
        if(purpose==='progress')switchTab('progress');
        if(purpose==='history')switchTab('history');
        if(purpose==='timetable')switchTab('timetable');
        refresh();
    }
    window.FeeCalendar={importSynchro,synchro:()=>options.synchro,noticeRows,noticeCalendar,exportNotice:(target,action)=>outputImage(action,target),navigate,refresh,activeLessons,changeLesson,seedNextMonth,remember:saveUndo,commit:commitCalendar,focusDay:day=>{detailDay=day;renderDay(activeLessons());}};
    function setup(){
        if(el('productHeader'))return;
        document.title='에스에듀 반포관 · 수강료 계산기';document.body.classList.add('calendar-app');
        const header=document.createElement('header');header.id='productHeader';header.innerHTML=`<div class="product-brand"><img src="assets/brand/feecalc-favicon.svg" alt="수강료 계산기 로고"><div><span>에스에듀 반포관</span><strong>수강료 계산기</strong></div></div><nav aria-label="수강료 업무 메뉴">${[['calculate','수강료 계산'],['history','수업 이력'],['notice','안내서'],['timetable','시간표'],['settings','설정']].map(([key,label])=>`<button type="button" data-purpose="${key}">${svg(key)}${label}</button>`).join('')}</nav>`;
        document.body.prepend(header);header.querySelectorAll('[data-purpose]').forEach(b=>b.onclick=()=>navigate(b.dataset.purpose));
        const controls=el('controlColumn'),grid=el('workspaceGrid');
        const work=document.createElement('section');work.id='calendarWorkspace';work.innerHTML=`
          <div class="work-heading"><div><h2 id="workTitle">월간 수업 계산</h2><p id="workSummary"></p><p id="workAmount" role="status"></p></div><div class="work-actions"><button type="button" id="toggleCalendarDetails" aria-pressed="false">캘린더 숨김</button><button type="button" id="toggleSiblingNotice" aria-pressed="false">형제/자매 함께 안내</button><button type="button" id="undoCalendar">실행 취소</button><button type="button" id="viewNotice">안내서 검토</button></div></div>
          <section id="sourceTools" class="source-tools"><div><strong>지난달 수업 가져오기</strong><span>학생을 찾으면 지난달 수업을 자동으로 보여 줍니다. 이번 달 요일이나 날짜를 선택해 적용하세요.</span></div><button type="button" id="loadSource">다시 불러오기</button><p id="sourceStatus" role="status"></p><div id="sourceCandidates" hidden></div></section>
          <div class="calendar-toolbar"><label>과목 표시<select id="calendarSubject"><option>전체</option></select></label><div id="weekdaySelect" aria-label="요일별 날짜 선택"></div><button type="button" id="clearCalendarSelection">날짜 선택 해제</button><button type="button" id="globalExcludeDays">선택 날짜 전체 휴강</button><button type="button" id="restoreGlobalDays">선택 날짜 휴강 해제</button></div>
          <div class="calendar-body"><div class="calendar-center"><img class="work-watermark" src="${logo}" alt="" aria-hidden="true"><div class="calendar-weekdays">${['일','월','화','수','목','금','토'].map(d=>`<span>${d}</span>`).join('')}</div><div id="workCalendar" class="work-calendar"></div></div><aside id="dayDetail" class="day-detail"></aside></div>
          <div id="calendarBatch" class="calendar-batch"><label hidden>적용할 수업 조건<select id="calendarTemplate"></select></label><section class="fee-course-choice"><h3 class="fee-course-title">적용할 수업 조건</h3><div id="calendarTemplateCards" class="fee-lesson-choices" role="group" aria-label="적용할 수업 조건"></div></section><label>시수<input id="calendarHours" type="number" min="0" step="0.25"></label><label>단가<input id="calendarRate" type="number" min="0" step="any"></label><span id="calendarDiff" role="status"></span><div><button type="button" id="applyCalendar" class="primary">선택 날짜에 적용</button><button type="button" id="removeCalendar">선택 수업 제외</button></div></div>
          <p class="calendar-help">날짜의 체크 상자는 여러 날짜 선택, 날짜 제목은 당일 내역 확인입니다. 수업을 누르면 해당 조건을 선택합니다.</p>`;
        controls.after(work);
        const optionFields=document.createElement('div');optionFields.id='workOptionFields';
        work.querySelector('.work-heading').after(optionFields);
        optionFields.append(el('calendarDisplayOptionArea'),el('siblingConfigArea'));
        el('calendarDisplayOptionArea').hidden=true;
        el('siblingConfigArea').querySelector(':scope > label').hidden=true;
        optionFields.after(el('adjustmentArea'));
        controls.append(el('sourceTools'));
        el('sourceTools').querySelector('strong').textContent='지난달 수업';
        el('sourceTools').querySelector('span').textContent='과목을 고르고 이번 달 요일을 선택하세요.';
        el('loadSource').textContent='새로고침';
        controls.querySelector('h2').textContent='기본 설정';
        el('smartPasteSection').querySelector('h3').innerHTML=svg('notice')+'반명 붙여넣기';
        for(const [mode,list,add] of [['auto','autoList',addAutoRow],['select','selectList',addSelectRow],['manual','manualList',addManualRow]]){
            const button=el('tab-'+mode).querySelector(':scope > button');
            button.className='new-condition-button';button.innerHTML='<span aria-hidden="true">＋</span> 새 수업 조건';
            button.onclick=()=>{
                let row=[...el(list).children].find(item=>!item.querySelector('.sub-name')?.value&&Number(item.querySelector('.sub-hours')?.value||0)===0&&Number(item.querySelector('.sub-rate')?.value||0)===0);
                if(!row){const before=new Set([...el(list).children]);add();row=[...el(list).children].find(item=>!before.has(item));}
                if(row){row.dataset.editing='true';el(list+'Subjects')?.querySelector('button')?.click();row.hidden=false;row.classList.add('condition-expanded');refresh();row.querySelector('.sub-name')?.focus();}
            };
        }
        el('toggleCalendarDetails').onclick=()=>{el('hideReceiptCalendarDetails').click();queue();};
        el('toggleSiblingNotice').onclick=()=>{el('siblingModeToggle').click();queue();};
        const auth=el('staffAuthPanel');header.append(auth);auth.setAttribute('aria-label','직원 계정');
        auth.querySelectorAll(':scope > p:not(#staffAuthStatus)').forEach(p=>p.remove());
        const staffName=document.createElement('span');staffName.id='headerStaffName';auth.prepend(staffName);
        el('staffLoginId').placeholder='이메일·휴대전화';el('staffLoginPassword').placeholder='비밀번호';
        el('staffLogout').textContent='로그아웃';el('staffLogout').title='로그아웃 및 입력 초기화';
        new MutationObserver(syncHeaderAuth).observe(el('staffAuthStatus'),{childList:true,subtree:true,characterData:true});
        el('serverRecordArea').querySelector('h3').textContent='최근 저장 기록';
        el('serverRecordArea').querySelector('.record-panel-header').parentElement.querySelector('p')?.remove();
        document.querySelectorAll('#captureArea .watermark-img,#captureArea .receipt-brand img').forEach(img=>img.src=logo);
        el('receiptSubTitle').classList.add('receipt-document-title');el('captureArea').querySelector('.receipt-header').append(el('receiptSubTitle'),el('receiptContext'));
        el('dispTotal').parentElement.classList.add('receipt-total');
        const preview=el('captureArea').parentElement;preview.id='noticeColumn';
        const memoWidget=el('studentMemoWidget');if(memoWidget)controls.append(memoWidget);
        const review=document.createElement('div');review.id='noticeControls';review.innerHTML=`<div class="notice-heading"><h2>안내서 검토</h2><button type="button" id="returnWork">계산 작업</button></div><div class="notice-options"><label>출력 배치<select id="noticeLayout"><option value="compact">금액 요약 + 전체 달력</option><option value="portrait">세로 배치</option></select></label><label><input type="checkbox" id="hideNoticeCalendar"> 캘린더 숨김</label><label><input type="checkbox" id="hideBalanceExplanation"> 이월·초과금 설명 숨김</label><label><input type="checkbox" id="hideNoticeTeachers"> 캘린더 강사명 숨김</label><label><input type="checkbox" id="hideNoticeTimes"> 캘린더 시간 숨김</label><label><input type="checkbox" id="hideNoticeDurations"> 상세 내역 시수 숨김</label><label id="noticeAttendanceOption" title="안내서 표기만 바꾸며 원본 출결과 금액은 유지합니다."><input type="checkbox" id="noticeCancelAsAttendance"> 당일취소를 출석으로 표시</label><label><input type="checkbox" id="showMonthComparison"> 전월 대비 시수 표시</label><button type="button" id="loadPreviousHours">전월 실제 시수 불러오기</button><span id="previousStatus" role="status"></span></div>`;
        const rateWarning=document.createElement('div');
        rateWarning.id='noticeDiscountWarning';
        rateWarning.hidden=true;
        rateWarning.innerHTML='<span role="status"></span> <button type="button">할인율 수정</button>';
        rateWarning.querySelector('span').textContent=el('discountRateError').textContent;
        rateWarning.querySelector('button').onclick=()=>{view='work';refresh();el('discountRate').focus();};
        const fundsWarning=document.createElement('div');
        fundsWarning.id='noticeFundsWarning';
        fundsWarning.hidden=true;
        fundsWarning.innerHTML='<span role="status"></span> <button type="button">잔액·수납 다시 확인</button>';
        fundsWarning.querySelector('button').onclick=()=>FeeFinancialAuto.ensureTimetable(true);
        review.append(rateWarning,fundsWarning);
        el('captureArea').before(review);
        const legend=document.createElement('p');legend.id='calendarReceiptLegend';legend.textContent='날짜별 수업은 달력에, 금액 산출 근거는 과목·강사별 내역에 표시합니다.';el('receiptMiniCalGrid').after(legend);
        const calendarGrid=el('receiptMiniCalGrid'),calendarWeekdays=calendarGrid.previousElementSibling;
        calendarWeekdays.classList.add('notice-calendar-weekdays');
        const calendarScroll=document.createElement('div');calendarScroll.className='notice-calendar-scroll';calendarScroll.tabIndex=0;calendarScroll.setAttribute('role','region');calendarScroll.setAttribute('aria-label','월간 수업 일정 · 좁은 화면에서는 좌우로 이동할 수 있습니다');
        calendarGrid.before(calendarScroll);calendarScroll.append(calendarWeekdays,calendarGrid);
        const scrollHint=document.createElement('p');
        scrollHint.className='notice-calendar-scroll-hint';
        scrollHint.innerHTML='<span>좌우로 밀어 일정을 확인하세요.</span><button type="button" class="jump-to-lesson">첫 수업 보기</button>';
        calendarScroll.before(scrollHint);
        // Prior-month notices clone the paper. Find the event in the clicked paper only.
        document.addEventListener('click',event=>{
            const hint=event.target.closest('.notice-calendar-scroll-hint .jump-to-lesson')?.parentElement;
            hint?.nextElementSibling?.querySelector('.notice-event')?.scrollIntoView({inline:'center',block:'nearest'});
        });
        const compare=document.createElement('section');compare.id='monthComparison';el('voucherGuideBox').after(compare);
        const output=preview.querySelector('.image-save-button').parentElement;
        output.id='noticeTools';output.setAttribute('role','complementary');output.setAttribute('aria-label','이미지 출력과 안내 문자');
        const composer=output.querySelector('.bg-gray-100');composer.id='messageComposer';composer.querySelector('.text-xs.font-bold').textContent='안내 문자';
        output.querySelector('.image-save-button').remove();const outputBar=document.createElement('div');outputBar.className='output-actions';outputBar.innerHTML=`<button type="button" id="saveNoticeImage" class="primary">이미지 저장</button><button type="button" id="copyNoticeImage">이미지 복사</button><button type="button" id="openNoticeImage" hidden>생성 이미지 열기</button><span id="imageOutputStatus" role="status"></span>`;output.prepend(outputBar);const outputTitle=document.createElement('h3');outputTitle.textContent='이미지 출력';output.prepend(outputTitle);const editGuides=document.createElement('button');editGuides.type='button';editGuides.id='editReceiptGuides';editGuides.textContent='안내 문구 편집';editGuides.onclick=()=>{openAppSettings();switchSettingsTab('guides');};output.append(editGuides);
        el('discountRate').addEventListener('input',clearPreviousImage);
        el('saveNoticeImage').onclick=()=>outputImage('save');el('copyNoticeImage').onclick=()=>outputImage('copy');
        el('undoCalendar').onclick=restoreUndo;el('viewNotice').onclick=()=>{view='notice';refresh();};el('returnWork').onclick=()=>{view='work';refresh();};
        el('calendarSubject').onchange=e=>{selectedSubject=e.target.value;renderWork();};
        el('calendarTemplate').onchange=e=>{selectedExtraId=null;selectedRow=Number(e.target.value);updateBatch();renderWork();};
        el('calendarHours').oninput=updateDiff;el('calendarRate').oninput=updateDiff;
        el('clearCalendarSelection').onclick=()=>{selectedExtraId=null;selectedDays.clear();renderWork();};
        el('applyCalendar').onclick=()=>applyDates(false);el('removeCalendar').onclick=()=>applyDates(true);el('globalExcludeDays').onclick=()=>globalDates(true);el('restoreGlobalDays').onclick=()=>globalDates(false);
        el('loadSource').onclick=()=>loadSource(false);el('loadPreviousHours').onclick=loadPrevious;
        el('noticeLayout').onchange=e=>{options.layout=e.target.value;markTouched();refresh();};
        el('hideNoticeDurations').onchange=e=>{options.hideNoticeDurations=e.target.checked;markTouched();refresh();};
        el('hideNoticeCalendar').onchange=e=>{options.hideNoticeCalendar=e.target.checked;markTouched();refresh();};
        el('hideBalanceExplanation').onchange=e=>{options.hideBalanceExplanation=e.target.checked;markTouched();refresh();};
        el('hideNoticeTeachers').onchange=e=>{options.hideNoticeTeachers=e.target.checked;markTouched();refresh();};
        el('hideNoticeTimes').onchange=e=>{options.hideNoticeTimes=e.target.checked;markTouched();refresh();};
        el('noticeCancelAsAttendance').onchange=e=>{options.cancelAsAttendance=e.target.checked;markTouched();refresh();};
        el('showMonthComparison').onchange=e=>{options.showComparison=e.target.checked;markTouched();refresh();};
        ['일','월','화','수','목','금','토'].forEach((day,i)=>{const b=document.createElement('button');b.type='button';b.textContent=day;b.setAttribute('aria-label',`${day}요일 날짜 선택`);b.onclick=()=>{selectedExtraId=null;for(let d=1;d<=C.daysInMonth(month());d++)if(C.weekday(month(),d)===i)selectedDays.add(d);renderWork();};el('weekdaySelect').append(b);});
        const tt=document.createElement('section');tt.id='timetablePlacement';tt.innerHTML=`<h3>시간표 배치</h3><p>현재 계산한 수업을 가져와 날짜·시작 시각을 직접 배치합니다. 수강료와 원본 기록은 바뀌지 않습니다.</p><button type="button" id="importTimetable">현재 계산 수업 가져오기</button><div id="timetableEditors"></div>`;el('tab-timetable').prepend(tt);el('importTimetable').onclick=importTimetable;
        const historyButton=document.createElement('button');historyButton.type='button';historyButton.className='primary intranet-history';historyButton.textContent='선택 월 인트라넷 이력 불러오기';historyButton.onclick=loadHistory;el('tab-history').prepend(historyButton);
        const subnav=el('tabNavRow');el('controlColumn').prepend(subnav);
        subnav.setAttribute('role','group');subnav.setAttribute('aria-label','계산 방식');
        const settlement=document.createElement('div');settlement.id='settlementModes';
        settlement.setAttribute('role','group');settlement.setAttribute('aria-label','진행·정산');
        settlement.innerHTML='<strong>진행·정산</strong>';
        settlement.append(el('btn-progress'),el('btn-payment'),el('btn-synchro'));
        subnav.append(settlement);
        el('btn-ai').hidden=true;const aiFields=document.createElement('div');aiFields.hidden=true;while(el('tab-ai').firstChild)aiFields.append(el('tab-ai').firstChild);el('tab-ai').append(aiFields);el('tab-ai').insertAdjacentHTML('beforeend','<p>폐기된 기능의 과거 저장본입니다. 저장 당시 내역만 열람합니다. 새 계산·덮어쓰기는 지원하지 않습니다.</p>');
        el('workspaceTopBar').classList.add('hidden');
        el('calendarGrid').parentElement.classList.add('legacy-calendar');
        document.addEventListener('input',e=>{const row=e.target.closest('.auto-row,.select-row,.manual-row,.first-reg-row');if(row)row.dataset.legacyAggregate='false';if(e.target.closest('#controlColumn,#adjustmentArea,#workOptionFields')&&!e.target.closest('#staffAuthPanel'))queue();});
        document.addEventListener('change',e=>{if(e.target.closest('#controlColumn,#adjustmentArea,#workOptionFields'))queue();if(['targetYear','targetMonth'].includes(e.target.id))scheduleSourceLookup();});
        refresh();
    }
    function decorateConditions(){
        for(const [mode,id] of [['auto','autoList'],['select','selectList']]){
            [...el(id).querySelectorAll('.'+mode+'-row')].forEach((row,i)=>{
                let heading=row.querySelector('.condition-heading');
                if(!heading){const body=document.createElement('div');body.className='condition-fields';while(row.firstChild)body.append(row.firstChild);heading=document.createElement('button');heading.type='button';heading.className='condition-heading';row.append(heading,body);if(!row.querySelector('.sub-name').value)row.classList.add('condition-expanded');heading.onclick=()=>{selectedExtraId=null;selectedRow=rowList().indexOf(row);const open=!row.classList.contains('condition-expanded');row.classList.toggle('condition-expanded',open);heading.setAttribute('aria-expanded',String(open));updateBatch();renderWork();};}
                const pristine=!row.querySelector('.sub-name').value&&!Number(row.querySelector('.sub-hours').value)&&!Number(row.querySelector('.sub-rate').value)&&!row.querySelector('.day-chk:checked')&&!(selectRowDates[row.id.replace('srow-','')]?.size);
                if(pristine&&row.dataset.editing!=='true')row.hidden=true;
                const name=row.querySelector('.sub-name').value||'새 수업 조건',hours=getBillableDuration(row,name,0),rate=row.querySelector('.sub-rate').value;
                heading.innerHTML=`<div>${subjectIcon(C.info(name).subject)}${esc(name)}<span>${hours}시간 · ${rate===''?'단가 미확인':money(Number(rate))}</span></div>`;
                heading.setAttribute('aria-expanded',String(row.classList.contains('condition-expanded')));
                row.classList.toggle('condition-selected',currentTab===mode&&i===selectedRow);
            });
        }
        el('tabNavRow').querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',String(b.id==='btn-'+currentTab)));
    }
    function renderWork(){
        FeeMonthPicker.sync();
        FeeSelectionUI.syncCutoff();
        const lessons=activeLessons(),rows=['auto','select'].includes(currentTab)?readRows():[];
        const editable=['auto','select'].includes(currentTab),subjects=[...new Set(lessons.map(r=>r.subject))];
        if(!subjects.includes(selectedSubject))selectedSubject='전체';
        el('calendarSubject').innerHTML=['전체',...subjects].map(s=>`<option ${selectedSubject===s?'selected':''}>${esc(s)}</option>`).join('');
        el('workTitle').textContent=`${el('targetMonth').value}월 · ${currentTab==='timetable'?'시간표 배치':TAB_LABELS[currentTab]||'월간 수업 계산'}`;
        const student=getCurrentStudentName()||'학생 선택';
        const hours=Number(lessons.reduce((s,r)=>s+r.hours,0).toFixed(2));
        let detail=`${lessons.length}건 · ${hours}시간`;
        if(currentTab==='progress'&&(!progressBound()||!lessons.length))detail=progressLoading?'수업 조회 중':!matchedStudent()?'등록 학생을 선택하세요':progressBound()?'입력 수업 없음':'수업 조회 대기';
        if(currentTab==='progress'&&lessons.length){
            const forecast=lessons.filter(r=>r.predicted).length;
            detail=`진행 ${lessons.length-forecast}건 · 예상 ${forecast}건 · ${hours}시간`;
        }
        if(currentTab==='manual')detail=`${[...el('manualList').querySelectorAll('.sub-count')].reduce((sum,input)=>sum+Number(input.value),0)}회`;
        if(currentTab==='guide')detail=`추산 ${collectGuideEstimateRows().length}명`;
        if(currentTab==='payment')detail=`납부·수업 내역 ${el('paymentGridBody').rows.length}건`;
        if(currentTab==='first')detail=`4주 기준 ${collectFirstRegistrationRows().reduce((n,row)=>n+getFirstRegistrationBillingCount(row),0)}회 · 달력 ${lessons.length}회`;
        el('workSummary').textContent=`${student} · ${detail}`;
        const preview=el('workAmount'),total=el('dispTotal');
        preview.hidden=['timetable','ai'].includes(currentTab);
        if(!preview.hidden){
            const issue=billingIssue(lessons)||window.FeeFinancialAuto?.issue()||(currentTab==='history'&&historyMismatch()?'학생·월 자료 재확인':'');
            const state=total.parentElement.dataset.balance;
            preview.dataset.balance=issue?'pending':state;
            preview.textContent=discountRateIssue()?'납부액 확인 필요':issue||[total.previousElementSibling.firstChild?.textContent,total.textContent].join(' ');
        }
        el('viewNotice').textContent=currentTab==='timetable'?'시간표 미리보기':'안내서 검토';el('undoCalendar').disabled=!undo.length;
        el('calendarBatch').hidden=!editable;el('sourceTools').hidden=!editable;el('weekdaySelect').hidden=!editable;
        el('calendarTemplate').innerHTML=rows.map((r,i)=>`<option value="${i}" ${selectedRow===i?'selected':''}>${esc(r.name||'미분류 수업')} · ${r.hours}h · ${r.rateKnown?money(r.rate):'단가 미확인'}</option>`).join('');
        FeeSelectionUI.renderCards(el('calendarTemplateCards'),rows.map((r,i)=>({id:i,...C.info(r.name),hours:r.hours,amount:r.rateKnown?r.rate:null,unit:r.rateMode==='perHour'?'시간당':'회당',source:currentTab==='auto'?'요일 고정 수업':'날짜 선택 수업',selected:selectedRow===i,onSelect:()=>{selectedExtraId=null;selectedRow=i;updateBatch();renderWork();decorateConditions();}})));
        const host=el('workCalendar');host.replaceChildren();
        const emptyDays=currentTab==='select'&&!synchroMismatch()&&Array.isArray(options.synchro?.emptyDays)
            ?new Set(options.synchro.emptyDays):new Set();
        for(let i=0;i<C.weekday(month(),1);i++){const b=document.createElement('div');b.className='calendar-day outside';host.append(b);}
        for(let day=1;day<=C.daysInMonth(month());day++){
            const cell=document.createElement('div');cell.className='calendar-day'+(selectedDays.has(day)?' selected-date':'');
            cell.dataset.day=day;
            if(currentTab==='progress')cell.onclick=e=>{if(!e.target.closest('button,input,label'))window.TemporaryLessons?.open(day);};
            const head=document.createElement('div');head.className='calendar-day-head';const title=document.createElement('button');title.type='button';title.textContent=day;title.setAttribute('aria-label',`${day}일 수업 내역`);title.onclick=()=>{detailDay=day;renderDay(lessons);};head.append(title);
            if(currentTab==='progress'){const add=document.createElement('button');add.type='button';add.className='calendar-add-lesson';add.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';add.setAttribute('aria-label',`${day}일 임시 수업 추가`);add.onclick=()=>window.TemporaryLessons?.open(day);head.append(add);}
            if(editable){const label=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.checked=selectedDays.has(day);box.setAttribute('aria-label',`${day}일 날짜 선택`);box.onchange=()=>{selectedExtraId=null;if(box.checked)selectedDays.add(day);else selectedDays.delete(day);cell.classList.toggle('selected-date',box.checked);updateDiff();};label.append(box);head.append(label);}cell.append(head);if(excludedDates.has(day))cell.insertAdjacentHTML('beforeend','<span class="global-holiday">전체 휴강</span>');
            if(emptyDays.has(day)&&!excludedDates.has(day)&&!lessons.some(r=>r.day===day)){
                const note=document.createElement('span');note.className='synchro-empty';note.textContent='수업 없음';cell.append(note);
            }
            for(const r of lessons.filter(r=>r.day===day&&(selectedSubject==='전체'||r.subject===selectedSubject))){const b=document.createElement('button');b.type='button';b.dataset.lessonId=r.id;b.className=`calendar-event ${getSubjectColorClass(r.subject,false,false)}${r.row===selectedRow&&editable?' active-condition':''}${r.id===selectedLessonId?' selected-lesson':''}`;b.setAttribute('aria-pressed',String(r.id===selectedLessonId));b.innerHTML=`<strong>${subjectIcon(r.subject)}${esc(r.subject)}${r.teacher?' · '+esc(r.teacher):''}</strong><span>${esc(r.start&&r.end?`${r.start}–${r.end}`:r.hours+'시간')}${r.status==='예정'?'':' · '+esc(r.status)}</span>${currentTab==='timetable'?'':`<small class="${tone(r.amount)}">${signed(r.amount)}</small>${discountNote(r)}`}`;b.onclick=()=>{selectedLessonId=r.id;detailDay=day;if(editable){selectedExtraId=null;selectedRow=r.row;updateBatch();}renderWork();if(editable||currentTab==='progress')window.CalendarLessonEditor?.open(r.id);};cell.append(b);}host.append(cell);
        }
        el('calendarWorkspace').querySelector('.calendar-help').textContent=currentTab==='progress'?'날짜의 빈 공간이나 + 버튼을 누르면 임시 수업을 추가합니다. 수업을 누르면 해당 회차를 수정하거나 삭제합니다.':'날짜의 체크 상자는 여러 날짜 선택, 날짜 제목은 당일 내역 확인입니다. 수업을 누르면 해당 회차를 수정하거나 삭제합니다.';
        el('globalExcludeDays').hidden=!editable;el('restoreGlobalDays').hidden=!editable;renderDay(lessons);updateDiff();window.ProgressActions?.decorate();
    }
    function renderDay(lessons){
        const day=el('dayDetail');day.innerHTML=`<h3>${detailDay}일 수업 내역</h3>`;
        const daily=lessons.filter(r=>r.day===detailDay);
        for(const r of daily){const line=document.createElement('div');line.className='day-lesson';line.innerHTML=`<strong>${subjectIcon(r.subject)}${esc(r.subject)} · ${esc(r.teacher||'강사 미기재')}</strong><span>${esc(r.type)} · ${r.hours}시간 · ${esc(r.status)}</span><b class="${tone(r.amount)}">${signed(r.amount)}</b>${discountNote(r)}`;
            if(['auto','select'].includes(currentTab)){
                const edit=document.createElement('button');edit.type='button';edit.textContent='이 회차 수정';edit.onclick=()=>window.CalendarLessonEditor?.open(r.id);line.append(edit);
                const remove=document.createElement('button');remove.type='button';remove.textContent='이 회차 제외';remove.onclick=()=>{saveUndo();const row=rowList()[r.row],s=scheduleOf(row);if(r.id.includes(':extra:'))s.additional=(s.additional||[]).filter(x=>r.id!==`${currentTab}:${r.row}:extra:${x.id}`);else s.removed=[...new Set([...(s.removed||[]),r.day])];row.dataset.legacyAggregate='false';row.dataset.schedule=JSON.stringify(s);commitCalendar();};line.append(remove);
            }
            if(currentTab==='progress'){const edit=document.createElement('button');edit.type='button';edit.textContent='이 회차 수정';edit.onclick=()=>window.CalendarLessonEditor?.open(r.id);line.append(edit);}
            if(currentTab==='progress'&&r.temporary){const remove=document.createElement('button');remove.type='button';remove.textContent='임시 수업 삭제';remove.onclick=()=>{saveUndo();removeProgressPrediction(r.id);commitCalendar();};line.append(remove);}
            day.append(line);
        }
        if(currentTab==='progress'){const add=document.createElement('button');add.type='button';add.textContent='임시 수업 추가';add.onclick=()=>window.TemporaryLessons?.open(detailDay);day.append(add);}
        window.ProgressActions?.pending();
        if(!daily.length)day.insertAdjacentHTML('beforeend','<p>등록된 수업이 없습니다.</p>');
        if(['auto','select'].includes(currentTab)){const b=document.createElement('button');b.type='button';b.textContent='같은 조건의 별도 회차 추가';b.onclick=()=>{const row=rowList()[selectedRow],hours=Number(el('calendarHours').value),rate=Number(el('calendarRate').value);if(!row||!validBatch())return;saveUndo();const s=scheduleOf(row);s.additional=[...(s.additional||[]),{id:crypto.randomUUID(),day:detailDay,hours,rate}];row.dataset.legacyAggregate='false';row.dataset.schedule=JSON.stringify(s);commitCalendar();};day.append(b);}
    }
    function changeLesson(id,terms){
        const lesson=activeLessons().find(r=>r.id===id);if(!lesson)throw Error('수업이 변경되었습니다. 다시 선택해 주세요.');
        if(currentTab==='progress'){
            if(!progressBound()||progressLoading)throw Error('학생·월의 수업 조회를 확인해 주세요.');
            const result=progressResult(),raw=[...result.actual,...result.predicted].find(r=>r.id===id);
            const temporary=(progressState.temporary||[]).find(r=>r.id===id);
            if(terms){
                const date=terms.date||raw.date;
                if(!ProgressCore.validDate(date)||date.slice(0,7)!==month())throw Error('선택한 월 안에서 수업 날짜를 선택해 주세요.');
                const patch={id,...(!temporary&&(date!==raw.date||(progressState.edits||[]).find(r=>r.id===id)?.movedDate)?{movedDate:date}:{}),minutes:Math.round(terms.hours*60),amount:['absence','free','cancelMakeup'].includes(terms.kind)?0:terms.rate,start:terms.start,end:terms.end,kind:terms.kind||raw.kind};
                ProgressCore.validateEdits([patch]);
                const next={...raw,...patch,date};
                if(temporary)ProgressCore.validateTemporary([next],month());
                if((temporary||date!==raw.date)&&[...result.actual,...result.predicted].some(r=>r.id!==id&&ProgressCore.overlaps(r,next)))throw Error('같은 수업의 시간이 겹칩니다.');
                saveUndo();
                if(temporary)Object.assign(temporary,patch,{date});
                else progressState.edits=[...(progressState.edits||[]).filter(r=>r.id!==id),patch];
            }else{
                saveUndo();
                if(raw.predicted)removeProgressPrediction(id);
                else progressState.removedActual=[...new Set([...(progressState.removedActual||[]),id])];
                progressState.edits=(progressState.edits||[]).filter(r=>r.id!==id);
            }
            progressStatus=terms?'현재 계산에서 수업을 수정했습니다. 인트라넷 원본은 유지됩니다.':'현재 계산에서 수업을 삭제했습니다. 실행 취소로 복구할 수 있습니다.';
            renderProgress();commitCalendar();return;
        }
        if(!['auto','select'].includes(currentTab))throw Error('계산 화면에서 수업을 선택해 주세요.');
        const row=rowList()[lesson.row],schedule=scheduleOf(row),extra=id.includes(':extra:');
        if(extra){if(terms)Object.assign(schedule.additional.find(r=>id===`${currentTab}:${lesson.row}:extra:${r.id}`),terms);else schedule.additional=schedule.additional.filter(r=>id!==`${currentTab}:${lesson.row}:extra:${r.id}`);}
        else if(terms){schedule.overrides={...schedule.overrides,[lesson.day]:terms};}
        else schedule.removed=[...new Set([...(schedule.removed||[]),lesson.day])];
        C.validateSchedule(schedule,month());saveUndo();row.dataset.schedule=JSON.stringify(schedule);row.dataset.legacyAggregate='false';commitCalendar();
    }
    function seedNextMonth(groups,snapshot){
        applying=true;
        try{
            const target=month(),planned=[];
            for(const group of groups)for(const day of group.dates){
                const clock=group.schedule.overrides[day];
                planned.push({id:`planned:${group.id}:${day}`,date:`${target}-${String(day).padStart(2,'0')}`,className:`${group.subject}-${group.type}(${group.teacher})-${group.hours}h`,teacher:group.teacher,minutes:Math.round(group.hours*60),amount:Math.round(group.amount),start:clock?.start||'',end:clock?.end||'',kind:'regular'});
            }
            ProgressCore.validatePlanned(planned,target);
            progressState={snapshot:{studentId:snapshot.studentId,month:target,lessons:[]},planned,mode:'manual',cutoff:target+'-01',endDate:ProgressCore.monthEnd(target),excluded:[],manual:[],temporary:[],edits:[],removedActual:[]};
            progressVerified=false;progressRefreshPending=true;
            options.source={studentId:snapshot.studentId,month:snapshot.month,targetMonth:target,fetchedAt:snapshot.fetchedAt,confirmedAt:new Date().toISOString(),origin:'progress-next-month',sourceIds:groups.flatMap(g=>g.sourceIds)};
            options.previous={studentId:snapshot.studentId,month:snapshot.month,hours:C.hoursBySubject(C.normalizeSnapshot(snapshot).filter(r=>r.kind!=='absence'))};
            view='work';switchTab('progress');
        }finally{applying=false;}
        renderCandidates();el('sourceStatus').textContent='진행형의 예상·반복 수업을 이어받았습니다. 이번 달 변경 일정은 달력에서 수정하세요.';updateBatch();commitCalendar();
    }
    function updateBatch(){const r=readRows()[selectedRow];if(!r)return;el('calendarHours').value=r.hours;el('calendarRate').value=r.rate??'';el('calendarTemplate').value=selectedRow;updateDiff();}
    function validBatch(){return el('calendarHours').value!==''&&Number(el('calendarHours').value)>0&&el('calendarRate').value!==''&&Number(el('calendarRate').value)>=0&&Number.isFinite(Number(el('calendarRate').value));}
    function updateDiff(){
        if(!['auto','select'].includes(currentTab))return;
        const r=readRows()[selectedRow],days=[...selectedDays].filter(d=>!excludedDates.has(d)),all=activeLessons();
        const old=all.filter(l=>l.row===selectedRow&&days.includes(l.day)&&(selectedExtraId?l.id===selectedExtraId:!l.id.includes(':extra:')));
        const sum=rows=>rows.some(r=>r.amount===null)?null:rows.reduce((n,r)=>n+r.amount,0),hours=rows=>rows.reduce((n,r)=>n+r.hours,0);
        const next=r&&validBatch()?days.length*Math.round(Number(el('calendarRate').value)*(r.rateMode==='perHour'?Number(el('calendarHours').value):1)):null;
        const amount=sum(old),allOld=all.filter(r=>selectedDays.has(r.day)),allAmount=sum(allOld);
        const restored=C.expand(readRows(),currentTab,month(),[...excludedDates].filter(d=>!selectedDays.has(d))).filter(r=>selectedDays.has(r.day)),restoreAmount=sum(restored);
        const delta=v=>(v>0?'+':v<0?'−':'')+Math.abs(Number(v.toFixed(2)));
        el('calendarDiff').textContent=`선택 ${selectedDays.size}일${selectedExtraId?' · 별도 회차 수정':''} | 적용: ${delta(days.length-old.length)}건 · ${delta(days.length*Number(el('calendarHours').value)-hours(old))}시간 · ${next===null||amount===null?'금액 확인 필요':signed(next-amount)} | 선택 수업 제외: −${old.length}건 · −${Number(hours(old).toFixed(2))}시간 · ${amount===null?'금액 확인 필요':signed(-amount)} | 전체 휴강: −${allOld.length}건 · −${Number(hours(allOld).toFixed(2))}시간 · ${allAmount===null?'금액 확인 필요':signed(-allAmount)} | 휴강 해제: +${restored.length-allOld.length}건 · +${Number((hours(restored)-hours(allOld)).toFixed(2))}시간 · ${restoreAmount===null||allAmount===null?'금액 확인 필요':signed(restoreAmount-allAmount)}`;
        el('applyCalendar').disabled=!r||!days.length||!validBatch();el('removeCalendar').disabled=!r||!old.length;
        el('globalExcludeDays').disabled=!selectedDays.size;el('restoreGlobalDays').disabled=![...selectedDays].some(d=>excludedDates.has(d));
    }
    function globalDates(exclude){if(!selectedDays.size)return;saveUndo();for(const day of selectedDays){if(exclude)excludedDates.add(day);else{excludedDates.delete(day);selectCutoffExcludedDates.delete(day);}}selectedExtraId=null;commitCalendar();}
    function applyDates(remove){
        const row=rowList()[selectedRow];if(!row||!selectedDays.size||(!remove&&!validBatch()))return;saveUndo();
        const s=scheduleOf(row);s.extraDates=s.extraDates||[];s.removed=s.removed||[];s.overrides=s.overrides||{};
        if(selectedExtraId){const id=selectedExtraId,entry=(s.additional||[]).find(x=>id===`${currentTab}:${selectedRow}:extra:${x.id}`);if(entry){if(remove)s.additional=s.additional.filter(x=>x!==entry);else{entry.hours=Number(el('calendarHours').value);entry.rate=Number(el('calendarRate').value);}}selectedExtraId=null;row.dataset.schedule=JSON.stringify(s);commitCalendar();return;}
        for(const d of selectedDays){if(excludedDates.has(d))continue;if(remove)s.removed=[...new Set([...s.removed,d])];else{s.removed=s.removed.filter(n=>n!==d);s.extraDates=[...new Set([...s.extraDates,d])];s.overrides[d]={hours:Number(el('calendarHours').value),rate:Number(el('calendarRate').value)};}}
        row.dataset.legacyAggregate='false';row.dataset.schedule=JSON.stringify(s);commitCalendar();
    }
    function commitCalendar(){markTouched();updateAll();refresh();}
    function renderGroupedReceipt(lessons){
        // Presentation only: never change the source attendance or billed amount.
        if(options.cancelAsAttendance)lessons=lessons.map(r=>({...r,status:r.status.replace(/당일취소/g,'출석')}));
        document.querySelector('.receipt-fee-table').classList.toggle('grouped-receipt',['auto','select','history','progress','first'].includes(currentTab));
        if(!['auto','select','history','progress','first'].includes(currentTab)){document.querySelector('.receipt-fee-table thead').innerHTML=originalReceiptHead;return;}
        document.querySelector('.receipt-fee-table thead').innerHTML='<tr><th>과목·강사</th><th>수업 내역</th><th id="thAmount">'+(currentTab==='first'?'4주 기준 금액':'금액')+'</th></tr>';
        const billingLessons=currentTab==='first'?C.expand(collectFirstRegistrationRows().map(r=>({...r,dates:Array.from({length:getFirstRegistrationBillingCount(r)},(_,i)=>i+1)})),'select',month()):lessons;
        el('receiptBody').innerHTML=noticeRows(billingLessons,currentTab==='history'?'건':'회');
        el('receiptMiniCalGrid').innerHTML=noticeCalendar(lessons,month(),isReceiptCalendarDetailsHidden());
    }
    // Both months use the same presentation; edits remain in their own draft.
    function discountNote(row){const text=FeeDiscount.describe(row);return text?`<small class="source-discount-note">${esc(text)}</small>`:'';}
    const noticeStatus=status=>String(status||'').split(' · ').filter(part=>!['수정','예상','출석','예정'].includes(part.trim())).join(' · ');
    function variantBasis(v, multiple){
        if(v.amount===null)return '금액 확인 필요';
        const rate=v.rate!=null&&v.amount!==0?money(v.rate)+(v.rateMode==='perHour'?'/시간':'/회'):money(v.amount)+'/회';
        const rounded=v.rate!=null&&v.rate*(v.rateMode==='perHour'?v.hours:1)!==v.amount;
        const subtotal=multiple||rounded?`<span class="variant-amount ${tone(v.amount)}">소계 ${signed(v.amount*v.count)}</span>`:'';
        return rate+subtotal;
    }
    function noticeRows(lessons,unit='회'){
        lessons=lessons.map(r=>({...r,status:noticeStatus(r.status)}));
        if(options.cancelAsAttendance)lessons=lessons.map(r=>({...r,status:r.status.replace(/당일취소/g,'출석')}));
        return C.groups(lessons,true).map(g=>`<tr><td><strong>${g.subjects.map(subject=>subjectIcon(subject)+esc(subject)).join(' · ')}</strong>${window.FeeTeacherProfiles?.badge(g.teacher)||esc(g.teacher||'강사 미기재')}</td><td><div class="receipt-variants">${[...g.variants.values()].map(v=>`<span class="receipt-variant${v.status.includes('결석예고')?' notice-absence':''}"><span class="variant-condition">${g.subjects.length>1?esc(v.subject)+' · ':''}${esc(v.type==='개별정규'?'개별':v.type)} <span class="notice-duration">${v.hours===null?'?':v.hours}시간 </span>${v.count}${unit}${!v.status||v.status==='예정'||(v.status==='출석'&&!options.cancelAsAttendance)?'':' · '+esc(v.status)}</span><small>${variantBasis(v,g.variants.size>1)}</small>${discountNote(v)}</span>`).join('')}</div></td><td class="${tone(g.total)}">${signed(g.pending?null:g.total)}</td></tr>`).join('');
    }
    function noticeCalendarStatus(row){
        const raw=String(row.status||'');
        if(/휴강/.test(raw))return '휴강';
        if(/보충|보강|프리/.test(raw))return '보충';
        if(/당일취소|당취/.test(raw))return options.cancelAsAttendance?'정규':'당취';
        if(/결석/.test(raw))return '결석';
        if(/지각/.test(raw))return '지각';
        if(/특강/.test(raw))return '특강';
        if(/자습/.test(raw))return '자습';
        const remaining=noticeStatus(raw).split(' · ').filter(part=>part!=='임시').join(' · ');
        return remaining||'정규';
    }
    function noticeCalendarDuration(row){
        const clock=value=>/^([01]\d|2[0-3]):[0-5]\d$/.test(value||'')?Number(value.slice(0,2))*60+Number(value.slice(3)):null;
        const start=clock(row.start),end=clock(row.end);
        // Calendar duration describes the scheduled lesson, including zero-charge absences.
        const hours=start!==null&&end!==null&&end>start?(end-start)/60:row.hours;
        return hours===null||hours===undefined||!Number.isFinite(Number(hours))?'시간 확인 필요':`${Number(Number(hours).toFixed(2))}시간`;
    }
    function noticeCalendar(lessons,whichMonth,hideDetails=false){
        let html='<div class="receipt-cal-cell outside"></div>'.repeat(C.weekday(whichMonth,1));
        for(let d=1;d<=C.daysInMonth(whichMonth);d++){
            html+=`<div class="receipt-cal-cell"><div class="rc-date">${d}</div>`;
            if(!hideDetails)for(const r of lessons.filter(r=>r.day===d)){
                const status=noticeCalendarStatus(r);
                html+=`<div class="notice-event ${getSubjectColorClass(r.subject,false,false)}${r.predicted?' predicted':''}${r.type==='1:1'?' notice-private':''}${status==='결석'||status==='휴강'?' notice-absence':''}"><strong>${subjectIcon(r.subject)}${esc(r.subject)}</strong><span class="notice-time">${esc(noticeCalendarDuration(r))}</span><small class="notice-meta">${r.type==='1:1'?'<span class="notice-private-label">1:1</span>':''}${r.teacher?'<span class="notice-teacher-name notice-teacher-badge'+(r.teacher.length>6?' long-teacher':'')+'">'+esc(r.teacher)+'</span>':''}<span class="notice-status" data-attendance="${esc(status)}">${esc(status)}</span></small></div>`;
            }
            html+='</div>';
        }
        return html+'<div class="receipt-cal-cell outside"></div>'.repeat((7-(C.weekday(whichMonth,1)+C.daysInMonth(whichMonth))%7)%7);
    }

    function refresh(){
        if(!el('calendarWorkspace')||applying)return;
        if(draftMonth&&draftMonth!==month()){draftMonth=month();resetAndUpdate();}draftMonth=month();
        if(sourceContext&&sourceContext!==matchedStudent()?.id+'|'+month()){sourceContext='';sourceSnapshot=null;candidateResult=null;candidateGroups=[];fetchToken++;el('sourceCandidates').hidden=true;el('sourceStatus').textContent='학생·월이 바뀌어 지난달 수업을 다시 확인합니다.';el('loadSource').disabled=false;}
        const imported=currentTab==='select'&&options.synchro;
        el('synchroEntry').hidden=!!imported||!['auto','select','manual','first','guide'].includes(currentTab);
        el('synchroSource').hidden=!imported;
        if(imported&&!synchroMismatch())window.FeeFinancialAuto?.ensureTimetable();
        const funds=synchroStatus();
        const warning=el('noticeFundsWarning');
        warning.hidden=!funds?.message;
        warning.dataset.state=funds?.state||'';
        warning.querySelector('span').textContent=funds?.message||'';
        warning.querySelector('button').hidden=!funds?.retry;
        if(imported){
            const period=FeeSynchroCore.periodLabel(imported);
            el('synchroOrigin').textContent='싱크로에스 '+period;
            el('synchroLabel').textContent=`${imported.month} · ${imported.tagName} · 출결 반영 전${synchroMismatch()?' · 학생 또는 월이 바뀌었습니다. 다시 불러오세요.':''}`;
            el('synchroFunds').hidden=!funds.retry;
            el('synchroFundsStatus').textContent=synchroMismatch()?'':funds.message;
            el('receiptContext').textContent=period+' 기준 · 출결 반영 전 예상 선납액';
        }
        el('receiptContext').hidden=!imported&&(currentTab!=='progress'||!el('receiptContext').textContent);
        const lessons=activeLessons(),editable=['auto','select'].includes(currentTab),notice=view==='notice';
        document.body.dataset.view=notice?'notice':'work';document.body.dataset.mode=currentTab;
        el('noticeColumn').hidden=!notice;el('calendarWorkspace').hidden=notice;el('controlColumn').hidden=notice;el('controlColumn').inert=!!legacySnapshot;
        el('noticeControls').querySelector('h2').textContent=currentTab==='timetable'?'시간표 검토':'안내서 검토';
        syncHeaderAuth();
        el('toggleCalendarDetails').setAttribute('aria-pressed',String(el('hideReceiptCalendarDetails').checked));
        el('toggleSiblingNotice').setAttribute('aria-pressed',String(el('siblingModeToggle').checked));
        el('toggleSiblingNotice').hidden=!['auto','select','manual','guide','first'].includes(currentTab);
        for(const b of el('productHeader').querySelectorAll('[data-purpose]'))b.setAttribute('aria-pressed',String(b.dataset.purpose===(notice?(currentTab==='timetable'?'timetable':'notice'):currentTab==='history'?'history':currentTab==='timetable'?'timetable':'calculate')));
        const calculating=calculationModes.includes(currentTab);
        el('settlementModes').hidden=!calculating;
        el('tabNavRow').querySelectorAll('button').forEach(b=>{
            const mode=b.id.slice(4);
            b.hidden=calculating?!(calculationModes.includes(mode)||mode==='synchro'):mode!==currentTab||mode==='ai';
        });
        el('hideNoticeCalendar').checked=!!options.hideNoticeCalendar;el('captureArea').classList.toggle('hide-notice-calendar',!!options.hideNoticeCalendar);
        el('captureArea').classList.toggle('portrait-notice',options.layout==='portrait');el('noticeLayout').value=options.layout;el('showMonthComparison').checked=options.showComparison;el('noticeCancelAsAttendance').checked=!!options.cancelAsAttendance;el('hideBalanceExplanation').checked=!!options.hideBalanceExplanation;el('captureArea').classList.toggle('hide-balance-explanation',!!options.hideBalanceExplanation);el('hideNoticeTeachers').checked=!!options.hideNoticeTeachers;el('captureArea').classList.toggle('hide-notice-teachers',!!options.hideNoticeTeachers);el('hideNoticeTimes').checked=!!options.hideNoticeTimes;el('captureArea').classList.toggle('hide-notice-times',!!options.hideNoticeTimes);el('hideNoticeDurations').checked=!!options.hideNoticeDurations;el('captureArea').classList.toggle('hide-notice-durations',!!options.hideNoticeDurations);el('noticeAttendanceOption').hidden=!['auto','select','history','progress','first'].includes(currentTab);
        if(editable){
            const subtotal=lessons.reduce((s,r)=>s+(r.amount||0),0),discount=getPercentDiscountInfo(subtotal),pending=lessons.some(r=>r.amount===null);
            el('dispSubtotal').textContent=signed(pending?null:subtotal);updateDiscountSummaryRow(discount);renderAdjustmentSummary();
            if(pending&&discount.amount)el('dispDiscount').textContent='확인 필요';
            renderNoticeTotal(pending?null:renderSiblingSummary(getCurrentStudentName(),FeeNoticeTotals.adjustedTotal(discount,getAdjustmentTotal())),'예상 납부액',pending?'단가 확인 필요':'');
            updateInfoText(subtotal,getAdjustmentTotal());
            rowList().forEach((r,i)=>{const count=r.querySelector('.sub-count');if(count)count.value=lessons.filter(l=>l.row===i).length;});
        }
        if(el('studentMemoWidget')?.parentElement!==el('controlColumn'))el('controlColumn').append(el('studentMemoWidget'));
        if(currentTab==='history'&&historyMismatch()){el('dispTotal').textContent='학생·월 자료 재확인';el('generatedTextArea').value='선택 학생과 수업 이력의 학생·월이 다릅니다. 선택 학생의 기록을 다시 불러온 뒤 안내 문자를 생성하세요.';}
        const rateIssue=updateDiscountValidation();
        const chargeIssue=lessonIssue(lessons);
        const pendingFunds=funds&&funds.state!=='ready';
        const pendingCharges=!!chargeIssue||funds?.state==='mismatch'||(currentTab==='progress'&&lessons.some(r=>r.amount===null));
        if(pendingFunds){
            // The saved prices determine the subtotal. Only the payable total
            // depends on the refreshed opening balance and desk receipts.
            clearPreviousImage();
            const pendingText=funds.state==='mismatch'?'학생·월 확인 필요':funds.state==='loading'?'잔액·수납 확인 중':'잔액·수납 확인 필요';
            renderNoticeTotal(null,'예상 납부액',pendingText);
            el('siblingSummaryArea')?.classList.add('hidden');
            el('dispAdjRow').replaceChildren();
        }
        if(pendingCharges){
            if(chargeIssue)renderNoticeTotal(null,'수강료',currentTab==='history'?'금액 확인 필요':'단가·조건 확인 필요');
            if(el('dispSubtotal'))el('dispSubtotal').textContent='확인 필요';
            if(el('dispDiscount'))el('dispDiscount').textContent='확인 필요';
            el('siblingSummaryArea')?.classList.add('hidden');
            const historyDiscount=el('priceSummaryArea').querySelector('.history-discount');
            if(historyDiscount)historyDiscount.lastElementChild.textContent='확인 필요';
        }
        el('noticeDiscountWarning').hidden=!rateIssue;
        const blocked=!!(rateIssue||pendingFunds||chargeIssue);
        for(const id of ['saveNoticeImage','copyNoticeImage'])el(id).disabled=outputPending||blocked;
        if(el('noticeRecordRetry'))el('noticeRecordRetry').disabled=blocked;
        if(rateIssue){
            clearPreviousImage();
            renderNoticeTotal(null,'납부액');
            el('siblingSummaryArea')?.classList.add('hidden');
        }else{
            for(const id of ['imageOutputStatus','serverRecordStatus']){
                if(el(id)?.textContent===el('discountRateError').textContent)el(id).textContent='';
            }
        }
        const messageIssue=noticeMessageIssue()||transferIssue();
        if(messageIssue)el('generatedTextArea').value=messageIssue;
        else if(currentTab==='payment'&&el('generatedTextArea').value===el('discountRateError').textContent)
            el('generatedTextArea').value='이 모드에서는 자동 생성 문자가 지원되지 않습니다.';
        document.querySelectorAll('[onclick="copyGeneratedText()"]').forEach(b=>b.disabled=!!messageIssue);
        el('customTransferAccount').setAttribute('aria-invalid',String(!!transferIssue()));
        let discountSummary=el('sourceDiscountSummary');
        if(!discountSummary){discountSummary=document.createElement('p');discountSummary.id='sourceDiscountSummary';discountSummary.className='source-discount-summary';el('priceSummaryArea').prepend(discountSummary);}
        discountSummary.textContent=FeeDiscount.summary(lessons);discountSummary.hidden=!discountSummary.textContent;
        const discountLabel=el('dispDiscountRow')?.firstElementChild;if(discountLabel)discountLabel.textContent=discountSummary.hidden?'퍼센트 할인':'추가 할인 (계산기)';
        decorateConditions();renderGroupedReceipt(lessons);renderWork();renderComparison(lessons);renderPlacements();window.ProgressActions?.explanation();
        for(const id of ['dispSubtotal','dispDiscount','dispAdj']){
            const n=el(id);if(!n)continue;
            const match=/[+−-]?\d[\d,]*(?:\.\d+)?/.exec(n.textContent);
            if(!match){n.classList.remove('positive','negative');n.classList.add('neutral');continue;}
            // A percentage annotation is metadata, never part of the monetary value.
            const num=Number(match[0].replace(/,/g,'').replace('−','-')),percent=/\([^)]*%\)/.exec(n.textContent)?.[0];
            n.textContent=signed(num)+(percent?' '+percent:'');n.classList.remove('positive','negative','neutral');n.classList.add(tone(num));
        }
        el('dispTotal')?.classList.add('expected-total');
        el('dispTotal')?.parentElement.classList.add('receipt-total');
        for(const row of el('priceSummaryArea').querySelectorAll('.flex,.payment-summary-row')){
            const label=row.firstElementChild,value=row.lastElementChild;
            if(!label||!value||label===value||!['수업 누계','수강료 소계'].includes(label.textContent.trim()))continue;
            if(pendingCharges){value.textContent='확인 필요';value.classList.remove('positive','negative');value.classList.add('neutral');continue;}
            if(!/\d/.test(value.textContent))continue;
            const amount=Number(value.textContent.replace(/[^\d.-]/g,''));value.textContent=signed(amount);value.classList.remove('positive','negative','neutral');value.classList.add(tone(amount));
        }
        if(currentTab==='ai'){el('calendarWorkspace').hidden=true;view='notice';document.body.dataset.view='notice';el('noticeColumn').hidden=false;el('controlColumn').hidden=true;el('calendarBatch').hidden=true;}
        renderSchoolIdentity();window.FeePriorNotice?.render({options,student:matchedStudent(),month:month(),priorMonth:priorMonth(),notice:view==='notice',fetchSnapshot,markTouched,schoolHtml});
        updateServerSaveModeUi();decorateRecords();if(!window.FeeMonthlyHistory?.active)scheduleSourceLookup();window.FeeMonthlyHistory?.sync();
    }
    function renderComparison(lessons){
        const host=el('monthComparison');host.hidden=!options.showComparison||!['auto','select','history','progress','first'].includes(currentTab);
        if(host.hidden)return;
        const bound=options.previous?.studentId===matchedStudent()?.id&&options.previous?.month===priorMonth();
        host.innerHTML='<h3>전월 대비 · 과목별 총 시수</h3>';
        if(!bound){host.insertAdjacentHTML('beforeend','<p>전월 자료를 불러오면 과목별 시수 변화를 표시합니다.</p>');return;}
        const baseline=options.previous.hours;
        host.insertAdjacentHTML('beforeend',`<p>${esc(options.previous.month)} 실제 기록 → ${esc(month())} ${currentTab==='history'?'실제 기록':'계산 수업'} · 전월 누락·변경 사항은 확인해 주세요.</p>`);
        for(const row of C.compareHours(C.hoursBySubject(lessons),baseline))host.insertAdjacentHTML('beforeend',`<div class="comparison-line"><span>${subjectIcon(row.subject)}${esc(row.subject)} ${row.previous??'미확인'} → ${row.current===null?'미확인':Number(row.current.toFixed(2))}시간</span><b class="${tone(row.percent)}">${row.label||((row.percent>0?'+':row.percent<0?'−':'')+Math.abs(row.percent).toFixed(1)+'%')}</b></div>`);
    }
    async function fetchSnapshot(whichMonth){
        const student=matchedStudent();if(!student||!isServerConfigured())throw Error('직원 로그인 후 등록 학생을 선택해 주세요.');
        const epoch=staffAuthEpoch,studentId=student.id,context=month();
        const {data,error}=await getSupabaseClient().rpc('feecalc_progress',{p_student_id:studentId,p_month:whichMonth});
        if(epoch!==staffAuthEpoch||studentId!==matchedStudent()?.id||context!==month())throw Error('학생·월이 바뀌어 조회를 취소했습니다.');
        if(error)throw Error(error.message);const snapshot=ProgressCore.validateSnapshot(data);
        if(snapshot.studentId!==studentId||snapshot.month!==whichMonth)throw Error('조회된 학생·월이 일치하지 않습니다.');return snapshot;
    }
    function scheduleSourceLookup(){
        if(!el('loadSource')||!['auto','select'].includes(currentTab))return;
        const student=matchedStudent();
        if(!student||!isServerConfigured()){clearTimeout(sourceTimer);sourceAttempt='';return;}
        const key=student.id+'|'+month();
        if(key===sourceContext||key===sourcePending||key===sourceAttempt)return;
        clearTimeout(sourceTimer);
        sourceTimer=setTimeout(()=>{if(matchedStudent()?.id===student.id&&month()===key.split('|')[1])loadSource(true);},320);
    }
    async function loadSource(automatic=false){
        const student=matchedStudent(),key=student?.id+'|'+month();
        if(automatic&&(!student||!['auto','select'].includes(currentTab)||key===sourceContext||key===sourcePending))return;
        clearTimeout(sourceTimer);sourceAttempt=key;sourcePending=key;
        const token=++fetchToken;el('loadSource').disabled=true;el('sourceStatus').textContent='지난달 수업을 불러오는 중입니다.';
        try{
            const snapshot=await fetchSnapshot(priorMonth());if(token!==fetchToken)return;
            sourceSnapshot=snapshot;sourceContext=matchedStudent().id+'|'+month();candidateResult=C.candidates(snapshot);candidateGroups=C.groupCandidates(candidateResult.rows);
            renderCandidates();
            el('sourceStatus').textContent=snapshot.lessons.length?`${snapshot.month} 수업 ${snapshot.lessons.length}건에서 조건 ${candidateGroups.length}개를 찾았습니다. 보충·결석·일회성 등 ${candidateResult.excluded.length}건은 제안에서 뺐습니다.`:'지난달 수업 기록이 없습니다. 수업 조건을 직접 추가할 수 있습니다.';
        }catch(error){if(token===fetchToken)el('sourceStatus').textContent=error.message+' 다시 불러오기를 누르거나 직접 입력해 주세요.';}
        finally{if(token===fetchToken){sourcePending='';el('loadSource').disabled=false;}}
    }
    function candidateRow(group){
        return rowList().find(row=>{
            try{return JSON.parse(row.dataset.candidateKeys||'[]').includes(group.id);}catch{return false;}
        });
    }
    function candidateSelection(card){
        return {
            days:[...card.querySelectorAll('[data-source-weekday][aria-pressed="true"]')].map(button=>Number(button.dataset.sourceWeekday)),
            dates:[...card.querySelectorAll('[data-source-date]:checked')].map(input=>Number(input.dataset.sourceDate))
        };
    }
    function updateCandidateSelection(){
        for(const card of el('sourceCandidates').querySelectorAll('[data-source-group]')){
            const selection=candidateSelection(card);
            const count=currentTab==='auto'?selection.days.reduce((sum,weekday)=>sum+Array.from({length:C.daysInMonth(month())},(_,i)=>i+1).filter(day=>C.weekday(month(),day)===weekday).length,0):selection.dates.length;
            card.querySelector('.source-selection-count').textContent=count?`이번 달 ${count}회 달력에 반영됨`:'이번 달 수업 없음 · 요일을 누르면 달력에 바로 반영';
            card.classList.toggle('source-candidate-active',count>0);
        }
    }
    function renderCandidates(){
        const host=el('sourceCandidates');host.hidden=!candidateGroups.length;
        if(!candidateGroups.length){host.replaceChildren();return;}
        const subjects=[...new Set(candidateGroups.map(group=>group.subject))];
        if(!subjects.includes(sourceSubject))sourceSubject=subjects[0];
        const selective=currentTab==='select',weekdayLabels=['일','월','화','수','목','금','토'];
        host.innerHTML=`<div class="source-candidate-heading"><strong>지난달 수업 ${candidateGroups.length}개</strong><span>수업마다 요일을 누르면 이번 달 달력에 바로 반영됩니다.</span></div><div id="sourceSubjectTabs" class="source-subject-tabs" role="tablist" aria-label="지난달 수업 과목"></div><div id="candidateRows" class="source-candidate-grid" role="tabpanel"></div><p class="source-candidate-note">반복 수업은 한 번에 가져올 수 있습니다. 시간표·학생별 변경 안내를 확인하고, 1회 수업은 필요한 경우에만 선택하세요.</p>`;
        subjects.forEach((subject,i)=>{
            const button=document.createElement('button');button.type='button';button.role='tab';button.id='sourceSubject-'+i;button.setAttribute('aria-controls','candidateRows');button.dataset.subject=subject;
            button.innerHTML=subjectIcon(subject)+esc(subject)+` <small>${candidateGroups.filter(group=>group.subject===subject).length}</small>`;
            button.onclick=()=>{sourceSubject=subject;filterSourceSubjects();};
            button.onkeydown=event=>{const buttons=[...el('sourceSubjectTabs').children],at=buttons.indexOf(button);const next=event.key==='ArrowRight'?(at+1)%buttons.length:event.key==='ArrowLeft'?(at+buttons.length-1)%buttons.length:-1;if(next>=0){event.preventDefault();buttons[next].click();buttons[next].focus();}};
            el('sourceSubjectTabs').append(button);
        });
        candidateGroups.forEach((group,i)=>{
            const card=document.createElement('section');card.className='source-candidate';card.dataset.sourceGroup=String(i);card.dataset.subject=group.subject;
            const suggested=new Set(group.weekdays.filter(w=>w.suggested).map(w=>w.day));
            const linked=candidateRow(group),activeDates=new Set(linked?[...(selectRowDates[linked.id.replace('srow-','')]||[])]:[]);
            const activeDays=new Set(linked?[...linked.querySelectorAll('.day-chk:checked')].map(input=>Number(input.value)):[]);
            const evidence=group.sourceDates.map(date=>date.slice(5).replace('-','/')).join(' · ');
            const warnings=group.reasons.filter(reason=>reason!=='다음 달 시간표·변경 안내 대조');
            card.innerHTML=`<div class="source-candidate-title"><strong>${subjectIcon(group.subject)}${esc(group.subject)} · ${esc(group.teacher||'강사 미기재')}</strong><b>${group.amount===null?'단가 확인 필요':esc(money(group.amount)+'/회')}</b></div><div class="source-candidate-meta">${esc(group.type)} · ${group.hours}시간 · 지난달 ${group.sourceDates.length}회</div><div class="source-candidate-actions">${suggested.size?`<button type="button" class="source-quick-add">지난달 반복 요일 사용</button>`:''}<details class="source-evidence"><summary>지난달 수업일 보기</summary><p>${esc(evidence)}${group.separateSession&&group.times.length?' · 기록 시각 '+esc(group.times.join(', ')):''}${warnings.length?' · '+esc(warnings.join(' / ')):''}</p></details></div><div class="source-weekdays" role="group" aria-label="${esc(group.subject)} ${esc(group.teacher)} 이번 달 요일">${weekdayLabels.map((day,index)=>`<button type="button" data-source-weekday="${index}" data-suggested="${suggested.has(index)}" aria-pressed="${selective?Array.from(activeDates).filter(date=>C.weekday(month(),date)===index).length===Array.from({length:C.daysInMonth(month())},(_,n)=>n+1).filter(date=>C.weekday(month(),date)===index).length&&activeDates.size>0:activeDays.has(index)}" aria-label="${esc(group.subject)} ${day}요일 ${selective?'날짜 선택':'수업'} ${group.weekdays.find(w=>w.day===index)?.count||0}회 기록"><span>${day}</span>${group.weekdays.some(w=>w.day===index)?`<small>${group.weekdays.find(w=>w.day===index).count}회</small>`:''}</button>`).join('')}</div>${selective?`<button type="button" class="source-date-toggle" aria-expanded="false">날짜별로 조정</button><div class="source-date-picker" hidden><div class="source-date-weekdays">${weekdayLabels.map(day=>`<span>${day}</span>`).join('')}</div><div class="source-date-grid">${Array.from({length:C.weekday(month(),1)},()=>'<span></span>').join('')}${Array.from({length:C.daysInMonth(month())},(_,n)=>{const day=n+1;return `<label><input type="checkbox" data-source-date="${day}" aria-label="${esc(group.subject)} ${day}일" ${activeDates.has(day)?'checked':''}><span>${day}</span></label>`;}).join('')}</div></div>`:''}<span class="source-selection-count" role="status"></span>`;
            for(const button of card.querySelectorAll('[data-source-weekday]'))button.onclick=()=>{
                const active=button.getAttribute('aria-pressed')!=='true';
                if(selective){
                    for(const input of card.querySelectorAll('[data-source-date]'))if(C.weekday(month(),Number(input.dataset.sourceDate))===Number(button.dataset.sourceWeekday))input.checked=active;
                    syncCandidateWeekdays(card);
                }else button.setAttribute('aria-pressed',String(active));
                syncCandidateToRow(card);
            };
            const quick=card.querySelector('.source-quick-add');
            if(quick)quick.onclick=()=>{
                if(selective){
                    for(const input of card.querySelectorAll('[data-source-date]'))input.checked=suggested.has(C.weekday(month(),Number(input.dataset.sourceDate)));
                    syncCandidateWeekdays(card);
                }else for(const button of card.querySelectorAll('[data-source-weekday]'))button.setAttribute('aria-pressed',String(suggested.has(Number(button.dataset.sourceWeekday))));
                syncCandidateToRow(card);
            };
            if(selective){
                syncCandidateWeekdays(card);
                const toggle=card.querySelector('.source-date-toggle');toggle.onclick=()=>{const open=toggle.getAttribute('aria-expanded')!=='true';toggle.setAttribute('aria-expanded',String(open));card.querySelector('.source-date-picker').hidden=!open;toggle.textContent=open?'날짜 선택 접기':'날짜별로 조정';};
                card.querySelector('.source-date-picker').onchange=()=>{syncCandidateWeekdays(card);syncCandidateToRow(card);};
            }
            el('candidateRows').append(card);
        });
        filterSourceSubjects();updateCandidateSelection();
    }
    function filterSourceSubjects(){
        for(const button of el('sourceSubjectTabs').children){const active=button.dataset.subject===sourceSubject;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;if(active)el('candidateRows').setAttribute('aria-labelledby',button.id);}
        for(const card of el('candidateRows').children)card.hidden=card.dataset.subject!==sourceSubject;
    }
    function syncCandidateWeekdays(card){
        for(const button of card.querySelectorAll('[data-source-weekday]')){
            const inputs=[...card.querySelectorAll('[data-source-date]')].filter(input=>C.weekday(month(),Number(input.dataset.sourceDate))===Number(button.dataset.sourceWeekday));
            button.setAttribute('aria-pressed',String(inputs.length>0&&inputs.every(input=>input.checked)));
            button.classList.toggle('partly-selected',inputs.some(input=>input.checked)&&!inputs.every(input=>input.checked));
        }
    }
    function syncCandidateToRow(card){
        if(sourceContext!==matchedStudent()?.id+'|'+month())return;
        const mode=currentTab,group=candidateGroups[Number(card.dataset.sourceGroup)];
        if(!group||!['auto','select'].includes(mode))return;
        const {days,dates}=candidateSelection(card),hasSelection=mode==='auto'?days.length:dates.length;
        let row=candidateRow(group);
        if(!row&&!hasSelection)return;
        saveUndo();
        applying=true;
        try{
            if(!hasSelection&&row&&!Object.keys(scheduleOf(row)).length){
                removeEl(row.id);
                row=null;
            }
            if(hasSelection&&!row){
                const before=new Set(rowList().map(item=>item.id));
                const name=`${group.subject}-${group.type}(${group.teacher})-${group.hours}h`;
                if(mode==='auto')addAutoRow(name);else addSelectRow(name);
                row=rowList().find(item=>!before.has(item.id));
                if(!row)throw Error('새 수업을 찾지 못했습니다.');
                row.querySelector('.sub-name').value=name;
                row.querySelector('.sub-rate').value=group.amount??'';
                row.querySelector('.sub-hours').value=group.hours;
                row.querySelector('.rate-mode').value='perClass';
                row.dataset.sourceIds=JSON.stringify(group.sourceIds);
                row.dataset.candidateKeys=JSON.stringify([group.id]);
                row.dataset.legacyAggregate='false';
            }
            if(row){
                if(mode==='auto')for(const input of row.querySelectorAll('.day-chk'))input.checked=days.includes(Number(input.value));
                else selectRowDates[row.id.replace('srow-','')]=new Set(dates);
            }
            const linked=rowList().filter(item=>item.dataset.sourceIds);
            options.source=linked.length?{studentId:sourceSnapshot.studentId,month:sourceSnapshot.month,fetchedAt:sourceSnapshot.fetchedAt,confirmedAt:new Date().toISOString(),sourceIds:[...new Set(linked.flatMap(item=>JSON.parse(item.dataset.sourceIds||'[]')))],targetMonth:month()}:null;
            options.previous={studentId:sourceSnapshot.studentId,month:sourceSnapshot.month,hours:C.hoursBySubject(C.normalizeSnapshot(sourceSnapshot).filter(item=>item.kind!=='absence'))};
        }finally{applying=false;}
        updateCandidateSelection();
        el('sourceStatus').textContent=hasSelection?`${group.subject} · ${group.teacher} 수업을 달력에 반영했습니다. 저장 전에 이번 달 시간표를 확인하세요.`:`${group.subject} · ${group.teacher} 반복 요일을 달력에서 제외했습니다. 별도 회차는 유지됩니다.`;
        updateDateContext();commitCalendar();
    }
    async function loadPrevious(){
        el('loadPreviousHours').disabled=true;el('previousStatus').textContent='전월 실제 시수 확인 중';
        try{const s=await fetchSnapshot(priorMonth());if(!s.lessons.length)throw Error('전월 기록이 없습니다. 0시간으로 간주하지 않습니다.');options.previous={studentId:s.studentId,month:s.month,hours:C.hoursBySubject(C.normalizeSnapshot(s).filter(r=>r.kind!=='absence'))};markTouched();el('previousStatus').textContent=`${s.month} 원본 ${s.lessons.length}건 확인`;refresh();}catch(error){el('previousStatus').textContent=error.message;}finally{el('loadPreviousHours').disabled=false;}
    }
    async function loadHistory(){
        const button=document.querySelector('.intranet-history');button.disabled=true;
        try{const s=await fetchSnapshot(month());if(currentTab!=='history')return;saveUndo();const statusMap={regular:'출석',late:'지각',cancel:'당일취소',absence:'결석예고',absenceMakeup:'결석보강',cancelMakeup:'보충',lateMakeup:'보충',free:'프리'};
            options.historySource={studentId:s.studentId,studentName:getCurrentStudentName(),month:s.month,origin:'intranet'};
            historyData=s.lessons.map(r=>normalizeHistoryRecord({sourceId:r.id,year:Number(s.month.slice(0,4)),month:Number(s.month.slice(5)),day:Number(r.date.slice(-2)),subject:r.className,teacher:r.teacher,attend:statusMap[r.kind]||r.kind,hours:(r.minutes||0)/60,amount:r.amount,originalAmount:r.amount,discountParts:r.discountParts,amountPending:r.amount===null,startTime:r.start,endTime:r.end,compactTimeRange:formatCompactTimeRange(r.start,r.end)}));updateHistoryView();markTouched();refresh();setServerRecordStatus(`${s.month} 인트라넷 기록 ${s.lessons.length}건을 읽었습니다. 원본은 변경되지 않습니다.`,'success');
        }catch(error){setServerRecordStatus(error.message,'error');}finally{button.disabled=false;}
    }
    const oldHistoryPaste=processHistoryPaste;processHistoryPaste=function(...args){const before=historyData,result=oldHistoryPaste(...args);if(historyData!==before){options.historySource={studentId:matchedStudent()?.id||'',studentName:getCurrentStudentName(),month:month(),origin:'paste'};queue();}return result;};
    function importTimetable(){
        const savedMode=currentTab;currentTab=lastMode;const rows=activeLessons();currentTab=savedMode;
        if(!rows.length){setServerRecordStatus('수강료 계산·진행·이력에서 날짜별 수업을 먼저 준비하세요.','warning');return;}
        if(options.placements.length&&!confirm('현재 시간표 배치를 계산 수업으로 교체할까요?'))return;
        saveUndo();options.placements=rows.map(r=>({...r,id:crypto.randomUUID(),sourceId:r.id,start:r.start||'',end:r.end||''}));options.timetableSource={mode:lastMode,studentId:matchedStudent()?.id||'',month:month(),studentName:getCurrentStudentName()};markTouched();refresh();
    }
    function migrateTimetable(){
        options.placements=ttData.flatMap((r,i)=>{const days=Array.from({length:C.daysInMonth(month())},(_,n)=>n+1).filter(d=>!excludedDates.has(d)&&(C.weekday(month(),d)===Number(r.day)||(r.manualDates||[]).includes(d)));return days.map(day=>({...C.info(r.subject),id:'legacy-tt:'+i+':'+day,day,hours:r.duration,amount:null,start:String(r.start).padStart(2,'0')+':00',end:String((Number(r.start)+Number(r.duration))%24).padStart(2,'0')+':00',status:'예정'}));});
        options.timetableSource={month:month(),studentName:getCurrentStudentName()};
    }
    const oldTtResult=renderTimetableResult;renderTimetableResult=function(...args){const value=oldTtResult(...args);if(!applying){migrateTimetable();queue();}return value;};
    function renderPlacements(){
        const host=el('timetableEditors');if(!host)return;host.replaceChildren();if(currentTab!=='timetable')return;
        const placements=activeLessons();for(const r of placements){const line=document.createElement('div');line.className='placement-row';line.innerHTML=`<strong>${subjectIcon(r.subject)}${esc(r.subject)} · ${esc(r.teacher||'강사')} · ${r.hours}h</strong><label>날짜<input type="number" min="1" max="${C.daysInMonth(month())}" value="${r.day}"></label><label>시작<input type="time" value="${esc(r.start)}"></label><button type="button">제외</button>`;
            const [day,start]=line.querySelectorAll('input');day.onchange=()=>{if(!Number.isInteger(Number(day.value))||Number(day.value)<1||Number(day.value)>C.daysInMonth(month())){day.value=r.day;return;}saveUndo();r.day=Number(day.value);markTouched();refresh();};start.onchange=()=>{saveUndo();r.start=start.value;const [h,m]=start.value.split(':').map(Number),end=(h*60+m+r.hours*60)%1440;r.end=Number.isFinite(end)?`${String(Math.floor(end/60)).padStart(2,'0')}:${String(end%60).padStart(2,'0')}`:'';markTouched();refresh();};line.querySelector('button').onclick=()=>{saveUndo();options.placements=options.placements.filter(x=>x!==r);markTouched();refresh();};host.append(line);
        }
        // Timetable output is intentionally independent of tuition totals.
        el('receiptSubTitle').textContent=`${el('targetMonth').value}월 수업 시간표`;
        const cal=el('receiptMiniCalGrid');cal.replaceChildren();for(let i=0;i<C.weekday(month(),1);i++)cal.insertAdjacentHTML('beforeend','<div class="receipt-cal-cell outside"></div>');
        for(let day=1;day<=C.daysInMonth(month());day++)cal.insertAdjacentHTML('beforeend',`<div class="receipt-cal-cell"><div class="rc-date">${day}</div>${placements.filter(r=>r.day===day).map(r=>`<div class="notice-event ${getSubjectColorClass(r.subject,false,false)}"><strong>${subjectIcon(r.subject)}${esc(r.subject)} · ${esc(r.teacher)}</strong><span class="notice-time">${esc(r.start&&r.end?r.start+'–'+r.end:r.hours+'시간 · 시각 미배치')}</span></div>`).join('')}</div>`);
    }
    let outputUrl='';
    function clearPreviousImage(){
        if(!outputUrl)return;
        URL.revokeObjectURL(outputUrl);
        outputUrl='';
        el('openNoticeImage').hidden=true;
        el('openNoticeImage').onclick=null;
        el('imageOutputStatus').textContent='';
    }
    async function outputImage(action,sourceTarget=null){
        if(outputPending)return;
        const financialIssue=!sourceTarget&&window.FeeFinancialAuto?.issue();if(financialIssue){setServerRecordStatus(financialIssue,'warning');return;}
        if(!sourceTarget&&currentTab==='history'&&historyMismatch()){el('imageOutputStatus').textContent='수업 이력의 학생·월이 다릅니다. 선택 학생의 기록을 다시 불러오세요.';return;}
        if(!sourceTarget&&currentTab==='progress'&&!progressReady()){setServerRecordStatus('최신 수업과 미확인 금액을 확인한 뒤 출력하세요.','warning');return;}
        const invalidCharge=!sourceTarget&&billingIssue();if(invalidCharge){el('imageOutputStatus').textContent=invalidCharge;return;}
        outputPending=true;el('imageOutputStatus').textContent='이미지를 만들고 있습니다.';
        const target=sourceTarget||el('captureArea');
        const frame=document.createElement('iframe');
        const context=JSON.stringify(collectCalculatorState()),outputEpoch=staffAuthEpoch;
        const record=!sourceTarget&&currentTab!=='timetable'?window.FeeNoticeRecords?.capture():null;
        const outputButtons=[...document.querySelectorAll('.output-actions button,[data-prior-export]')].map(button=>({button,disabled:button.disabled}));
        outputButtons.forEach(({button})=>button.disabled=true);
        try{
            await waitForFeeImageLibrary();
            await window.FeeTeacherProfiles?.ready();
            await document.fonts.ready;
            await Promise.all([...target.querySelectorAll('img')].map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.addEventListener('load',resolve,{once:true});img.addEventListener('error',resolve,{once:true});setTimeout(resolve,8000);}))); 
            const embeddedImages=[...target.querySelectorAll('img')].map(img=>{
                if(!img.naturalWidth&&(img.classList.contains('notice-school-emblem')||img.classList.contains('notice-teacher-avatar')))return null;
                if(!img.naturalWidth)throw Error('안내서 이미지를 불러오지 못했습니다. 잠시 후 다시 출력하세요.');
                const bitmap=document.createElement('canvas');bitmap.width=img.naturalWidth;bitmap.height=img.naturalHeight;
                bitmap.getContext('2d').drawImage(img,0,0);return bitmap.toDataURL('image/png');
            });
            // Lay out the paper before html2canvas snapshots computed styles.
            // Its foreign-object renderer preserves the source viewport's grid tracks.
            frame.setAttribute('aria-hidden','true');
            frame.tabIndex=-1;
            frame.style.cssText='position:fixed;left:-10000px;top:0;width:1440px;height:1000px;border:0;pointer-events:none';
            document.body.append(frame);
            const doc=frame.contentDocument;
            doc.documentElement.lang=document.documentElement.lang;
            doc.body.className=document.body.className;
            doc.body.classList.add('capture-mode');
            doc.body.dataset.mode=document.body.dataset.mode;
            const styles=[...document.querySelectorAll('style,link[rel=stylesheet]')];
            await Promise.all(styles.map(node=>{
                const copy=node.cloneNode(true);
                const loaded=copy.tagName==='LINK'?new Promise((resolve,reject)=>{
                    copy.onload=resolve;
                    copy.onerror=()=>reject(Error('안내서 스타일을 불러오지 못했습니다.'));
                }):Promise.resolve();
                doc.head.append(copy);
                return loaded;
            }));
            const area=doc.importNode(target,true);
            area.id='captureArea';
            area.style.cssText+=';width:1120px;min-width:1120px;max-width:1120px;position:absolute;left:0;top:0;margin:0;';
            doc.body.append(area);
            await Promise.all([...area.querySelectorAll('img')].map(async(img,i)=>{
                if(!embeddedImages[i]){img.remove();return;}
                img.removeAttribute('crossorigin');img.src=embeddedImages[i];await img.decode();
            }));
            area.getBoundingClientRect();
            await doc.fonts.ready;
            // Resolve the watermark after export layout, without transform or negative stacking.
            const watermark=area.querySelector('.watermark-img');
            if(watermark){
                const bounds=area.getBoundingClientRect(),calendarBounds=(area.querySelector('[data-receipt-part=receiptMiniCalGrid]')||doc.getElementById('receiptMiniCalGrid')).getBoundingClientRect();
                const grid=calendarBounds.width&&calendarBounds.height?calendarBounds:bounds;
                const width=Math.min(grid.width*.95,grid.height*.85),height=width*(watermark.naturalHeight/watermark.naturalWidth||1);
                for(const [key,value] of Object.entries({left:(grid.left-bounds.left+(grid.width-width)/2)+'px',top:(grid.top-bounds.top+(grid.height-height)/2)+'px',width:width+'px',height:height+'px',transform:'none','max-height':'none','z-index':'0'}))watermark.style.setProperty(key,value,'important');
            }
            const canvas=await html2canvas(area,{scale:2,scrollX:0,scrollY:0,foreignObjectRendering:true,useCORS:true,backgroundColor:'#fff',windowWidth:1440});
            const checkContext=()=>{if((!sourceTarget&&(billingIssue()||window.FeeFinancialAuto?.issue()))||outputEpoch!==staffAuthEpoch||context!==JSON.stringify(collectCalculatorState()))throw Error('이미지 생성 중 계산 내용 또는 로그인 상태가 바뀌었습니다. 다시 출력하세요.');};
            checkContext();
            const blob=await new Promise((resolve,reject)=>canvas.toBlob(v=>v?resolve(v):reject(Error('이미지 생성에 실패했습니다.')),'image/png'));
            checkContext();
            if(outputUrl)URL.revokeObjectURL(outputUrl);outputUrl=URL.createObjectURL(blob);const url=outputUrl;
            el('openNoticeImage').hidden=false;el('openNoticeImage').onclick=()=>window.open(url,'_blank');
            let copied=false;if(action==='copy'){try{if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw Error();await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);copied=true;}catch{el('imageOutputStatus').textContent='이미지 복사가 제한되어 파일 저장으로 전환합니다.';}}
            if(!copied){const a=document.createElement('a');a.href=url;a.download=`${getCurrentStudentName().replace(/[^\w가-힣-]/g,'_')||'학생'}_${sourceTarget?.dataset.month||month()}_${currentTab==='timetable'?'시간표':'수강료안내서'}.png`;a.click();}
            el('imageOutputStatus').textContent=copied?'이미지를 복사했습니다.':'파일 저장을 요청했습니다. 다운로드가 막히면 생성 이미지 열기를 사용하세요.';
            if(record)await FeeNoticeRecords.save(record);
        }catch(error){el('imageOutputStatus').textContent=error.message||'출력 실패 · 입력을 유지했습니다. 다시 시도하세요.';}
        finally{frame.remove();outputPending=false;outputButtons.forEach(({button,disabled})=>button.disabled=disabled);refresh();}
    }
    // Persist only draft extensions. School assets and student registry stay out of localStorage.
    const collectOriginal=collectCalculatorState;
    collectCalculatorState=function(){
        if(legacySnapshot)return JSON.parse(JSON.stringify(legacySnapshot));
        const data=collectOriginal();data.calendarWorkspace=JSON.parse(JSON.stringify(options));
        for(const [mode,id] of [['auto','autoList'],['select','selectList'],['manual','manualList']]){
            const nodes=[...el(id).querySelectorAll('.'+mode+'-row')];
            data[mode+'Rows'].forEach((r,i)=>{const row=nodes[i];r.rate=Number(row.querySelector('.sub-rate').value)||0;r.rateKnown=row.querySelector('.sub-rate').value!=='';r.schedule=scheduleOf(row);r.sourceIds=JSON.parse(row.dataset.sourceIds||'[]');r.legacyAggregate=row.dataset.legacyAggregate==='true';r.candidateKeys=JSON.parse(row.dataset.candidateKeys||'[]');});
        }return data;
    };
    const applyOriginal=applyCalculatorState;
    applyCalculatorState=function(data,...args){
        const m=`${data.targetYear}-${String(data.targetMonth).padStart(2,'0')}`;
        for(const key of ['autoRows','selectRows'])for(const row of data[key]||[])C.validateSchedule(row.schedule,m);
        const nextOptions={layout:'compact',showComparison:false,cancelAsAttendance:false,hideNoticeCalendar:false,hideBalanceExplanation:false,hideNoticeTeachers:false,hideNoticeTimes:false,hideNoticeDurations:false,previous:null,source:null,placements:[],timetableSource:null,...(data.calendarWorkspace||{})};
        C.validatePriorNotice(nextOptions.priorNotice);
        if(!Array.isArray(nextOptions.placements)||nextOptions.placements.some(r=>!r||!Number.isInteger(r.day)||r.day<1||r.day>31||!Number.isFinite(r.hours)||r.hours<0))throw Error('시간표 저장 형식을 확인해 주세요.');
        const oldOptions=options,oldLegacy=legacySnapshot;let restored=false;
        applying=true;legacySnapshot=null;options=JSON.parse(JSON.stringify(nextOptions));
        try{C.upgradePriorMakeups(options.priorNotice);const result=applyOriginal(data,...args);
        
        if(data.currentTab==='history'&&data.historyData?.length&&!options.historySource)options.historySource={studentId:data.studentId||'',studentName:data.studentName||'',month:m,origin:'saved'};
        if(data.currentTab==='timetable'&&!data.calendarWorkspace)migrateTimetable();
        if(data.currentTab==='ai'){legacySnapshot=JSON.parse(JSON.stringify(data));view='notice';}else{view='work';lastMode=data.currentTab||'auto';}
        clearPreviousImage();
        if(el('noticeRecordStatus'))el('noticeRecordStatus').textContent='';
        selectedExtraId=null;selectedLessonId='';selectedSubject='전체';detailDay=1;selectedDays.clear();selectedRow=0;undo=[];sourceSnapshot=null;candidateResult=null;candidateGroups=[];sourceContext='';sourceAttempt='';sourcePending='';fetchToken++;clearTimeout(sourceTimer);if(el('sourceCandidates'))el('sourceCandidates').hidden=true;
        restored=true;return result;}finally{if(!restored){options=oldOptions;legacySnapshot=oldLegacy;}applying=false;draftMonth=month();updateBatch();refresh();if(restored)window.markCalculatorSaved();}
    };
    const oldSwitch=switchTab;
    switchTab=function(tab){
        if(tab==='ai'&&!applying){setServerRecordStatus('AI예측 기능은 폐기되었습니다. 기존 저장본에서만 열람할 수 있습니다.','warning');return;}
        if(tab!=='timetable'&&tab!=='ai')lastMode=tab;
        if(calculationModes.includes(tab))lastCalculation=tab;
        if(!applying&&tab!=='ai')legacySnapshot=null;
        oldSwitch(tab);selectedDays.clear();selectedRow=0;updateBatch();if(['auto','select'].includes(tab)&&candidateGroups.length&&sourceContext===matchedStudent()?.id+'|'+month())renderCandidates();queue();
    };
    const oldUpdate=updateAll;updateAll=function(...args){oldUpdate(...args);if(!applying)queue();};
    for(const name of ['updateHistoryView','renderPaymentReceipt','renderProgress','renderFirstRegistrationView','renderGuideEstimate','updateTimetableView']){const original=window[name];if(typeof original==='function')window[name]=function(...args){const result=original(...args);queue();return result;};}
    const oldReset=resetAndUpdate;resetAndUpdate=function(...args){selectedDays.clear();options.synchro=null;options.source=null;options.previous=null;options.showComparison=false;options.placements=[];options.timetableSource=null;document.querySelectorAll('[data-schedule]').forEach(row=>{delete row.dataset.schedule;delete row.dataset.sourceIds;delete row.dataset.candidateKeys;row.dataset.legacyAggregate='false';});return oldReset(...args);};
    const oldClear=clearMonthlyState;clearMonthlyState=function(...args){draftMonth=null;selectedExtraId=null;legacySnapshot=null;options={layout:'compact',showComparison:false,cancelAsAttendance:false,hideNoticeCalendar:false,hideBalanceExplanation:false,hideNoticeTeachers:false,hideNoticeTimes:false,hideNoticeDurations:false,previous:null,source:null,placements:[],timetableSource:null};sourceSnapshot=null;candidateResult=null;candidateGroups=[];sourceContext='';sourceAttempt='';sourcePending='';clearTimeout(sourceTimer);fetchToken++;selectedDays.clear();undo=[];if(el('sourceCandidates'))el('sourceCandidates').hidden=true;document.querySelectorAll('[data-schedule]').forEach(row=>{delete row.dataset.schedule;delete row.dataset.sourceIds;delete row.dataset.candidateKeys;row.dataset.legacyAggregate='false';});return oldClear(...args);};
    const oldSave=saveServerRecord;saveServerRecord=function(...args){refresh();if(currentTab==='history'&&historyMismatch()){setServerRecordStatus('선택 학생의 수업 이력을 다시 불러온 뒤 저장하세요.','warning');return;}if(legacySnapshot){setServerRecordStatus('폐기된 AI예측 저장본은 열람만 가능합니다. 새 계산으로 시작하세요.','warning');return;}const issue=billingIssue();if(issue){setServerRecordStatus(issue,'warning');return;}return oldSave(...args);};
    const oldSaveUi=updateServerSaveModeUi;updateServerSaveModeUi=function(){
        oldSaveUi();
        const problem=billingIssue();
        if(legacySnapshot||(currentTab==='history'&&historyMismatch())||problem){
            document.querySelectorAll('[onclick^="saveServerRecord("]').forEach(b=>{b.disabled=true;if(problem)b.title=problem;});
        }
    };
    function synchroMismatch(){
        return options.synchro&&(options.synchro.studentId!==matchedStudent()?.id||options.synchro.month!==month());
    }
    // Convert a reviewed snapshot to date selections. No weekly recurrence is inferred.
    function importSynchro(source,rows){
        if(source.studentId!==matchedStudent()?.id||source.month!==month()||!rows.length)throw Error('학생·월과 선택 수업을 다시 확인해 주세요.');
        for(const row of rows)C.validateSchedule(row.schedule,month());
        el('selectList').replaceChildren();
        for(const id of Object.keys(selectRowDates))delete selectRowDates[id];
        activeSelectRowId=null;
        excludedDates.clear();selectCutoffExcludedDates.clear();
        currentLoadedRecordId='';
        options.synchro=source;options.source=null;
        selectedSubject='전체';detailDay=Math.min(...rows.flatMap(row=>row.dates));
        selectedLessonId='';selectedExtraId=null;
        el('synchroFundsStatus').textContent='';
        for(const item of rows){
            addSelectRow(item.name);
            const row=el('selectList').lastElementChild;
            row.querySelector('.sub-hours').value=item.hours;
            row.querySelector('.sub-rate').value=item.rate;
            row.querySelector('.rate-mode').value=item.rateMode;
            row.dataset.schedule=JSON.stringify(item.schedule);
            row.dataset.legacyAggregate='false';
            selectRowDates[row.id.slice(5)]=new Set(item.dates);
        }
        view='work';switchTab('select');
    }
    function synchroStatus(){
        if(currentTab!=='select'||!options.synchro)return null;
        if(synchroMismatch())return {state:'mismatch',message:'학생과 계산 월을 확인한 뒤 해당 학생의 시간표를 다시 불러오세요.'};
        const status=window.FeeFinancialAuto?.timetableStatus();
        if(!status||status.state==='idle')return {state:'idle',message:'잔액·수납을 다시 확인해 주세요.',retry:true};
        return {...status,retry:status.state==='error'};
    }
    function billingIssue(lessons){
        const funds=synchroStatus();
        return discountRateIssue()||lessonIssue(lessons)||(funds&&funds.state!=='ready'?funds.message:'');
    }
    function lessonIssue(lessons){
        if(['auto','select','history'].includes(currentTab)&&(lessons||activeLessons()).some(r=>r.amount===null))
            return '금액이 미확인인 수업이 있습니다. 단가와 수업 시간을 확인해 주세요. 무료 수업은 0원을 입력하세요.';
        if(currentTab==='first'){
            for(const row of collectFirstRegistrationRows()){
                if(!row.weekdays.length)return '첫 등록 수업의 요일을 선택해 주세요.';
                if(C.lessonAmount(row.rateKnown?row.rate:null,row.hours,row.rateMode)===null)return '첫 등록 수업의 단가와 시간을 확인해 주세요. 무료 수업은 0원을 입력하세요.';
            }
        }
        if(currentTab==='manual'){
            for(const row of el('manualList').querySelectorAll('.manual-row')){
                const count=Number(row.querySelector('.sub-count').value);
                if(count<0)return '수업 횟수는 0 이상으로 입력해 주세요.';
                if(count>0&&C.lessonAmount(row.querySelector('.sub-rate').value,row.querySelector('.sub-time').value,getRowRateMode(row,'perHour'))===null)
                    return '수업의 단가와 시간을 확인해 주세요. 무료 수업은 0원을 입력하세요.';
            }
        }
        return '';
    }
    function transferIssue(){
        return !['history','payment','timetable'].includes(currentTab)&&el('dispTotal').parentElement.dataset.balance==='due'&&
            el('messagePaymentType').value==='transferCustom'&&!el('customTransferAccount').value.trim()
            ?'입금 계좌 정보를 입력하면 안내 문자를 복사할 수 있습니다.':'';
    }
    function noticeMessageIssue(){
        const financialIssue=window.FeeFinancialAuto?.issue();if(financialIssue)return financialIssue;
        if(currentTab==='history'&&historyMismatch())return '선택 학생과 수업 이력의 학생·월이 다릅니다. 선택 학생의 기록을 다시 불러온 뒤 안내 문자를 생성하세요.';
        const invalidCharge=billingIssue();if(invalidCharge)return invalidCharge;
        if(currentTab==='progress'&&!progressReady())return '최신 수업과 미확인 금액·시간을 확인한 뒤 안내 문자를 생성하세요.';
        return '';
    }
    const oldInfoText=updateInfoText;updateInfoText=function(...args){const issue=noticeMessageIssue();if(issue){el('generatedTextArea').value=issue;return;}return oldInfoText(...args);};
    const oldHistoryText=updateHistoryInfoText;updateHistoryInfoText=function(...args){const issue=noticeMessageIssue();if(issue){el('generatedTextArea').value=issue;return;}return oldHistoryText(...args);};
    const oldCopyText=copyGeneratedText;copyGeneratedText=function(...args){const issue=noticeMessageIssue()||transferIssue();if(issue){el('generatedTextArea').value=issue;setServerRecordStatus(issue,'warning');return;}return oldCopyText(...args);};
    window.downloadImage=()=>outputImage('save');window.processAiPrediction=()=>setServerRecordStatus('AI예측 기능은 폐기되었습니다.','warning');
    const oldInit=initWorkspaceLayout;initWorkspaceLayout=function(){oldInit();setup();};
    const oldLoad=window.onload;window.onload=async function(...args){try{const value=await oldLoad.apply(this,args);setup();updateBatch();refresh();return value;}finally{if(el('productHeader'))document.documentElement.classList.remove('workspace-loading');else{document.documentElement.classList.remove('workspace-loading');document.body.replaceChildren(Object.assign(document.createElement('p'),{textContent:'화면을 준비하지 못했습니다. 새로고침해 주세요.'}));}}};
    const oldStudentMatch=syncStudentMatch;syncStudentMatch=function(...args){
        const result=oldStudentMatch(...args);
        scheduleSourceLookup();
        // A record link can load before the student registry is ready.
        if(!applying&&currentTab==='select'&&options.synchro)queue();
        return result;
    };
    const oldRecords=renderServerRecordList;renderServerRecordList=function(){oldRecords();decorateRecords();};
    const knownSchools=typeof SCHOOL_ICONS==='undefined'?{}:SCHOOL_ICONS;
    function schoolHtml(student){
        if(!student)return '';
        const url=student.schoolLogoUrl||student.schoolEmblemUrl||knownSchools[student.school];
        const grade=String(student.grade||'').trim();
        return `${url&&/^https:\/\//.test(url)?`<img class="notice-school-emblem" crossorigin="anonymous" src="${esc(url)}" alt="" aria-hidden="true" onerror="this.hidden=true">`:''}<p class="notice-school-meta">${esc([student.school,grade?(/학년/.test(grade)?grade:grade+'학년'):''].filter(Boolean).join(' · '))}</p>`;
    }
    function renderSchoolIdentity(){
        const host=document.querySelector('#captureArea .receipt-student');if(!host)return;
        let identity=host.querySelector('.notice-school-identity');if(!identity){identity=document.createElement('div');identity.className='notice-school-identity';host.append(identity);}
        const html=schoolHtml(matchedStudent());if(identity.dataset.html!==html){identity.innerHTML=html;identity.dataset.html=html;}
    }
    function decorateRecordIdentity(card,record){
        const byName=studentRegistry.filter(s=>String(s.name||'').trim()===String(record.studentName||'').trim());
        const student=record.payload?.studentId?studentRegistry.find(s=>s.id===record.payload.studentId):byName.length===1?byName[0]:null;
        const url=student?.schoolLogoUrl||student?.schoolEmblemUrl||knownSchools[student?.school];
        const identity=JSON.stringify([student?.school,url,byName.length>1]);
        if(card.dataset.schoolIdentity===identity)return;
        card.dataset.schoolIdentity=identity;
        card.querySelector('.school-label')?.remove();card.querySelector('.school-watermark')?.remove();
        const heading=card.querySelector('.record-folder-heading');
        if(student?.school||byName.length>1){
            const label=document.createElement('span');label.className='school-label';label.textContent=student?.school||'동명이인 · 저장본에서 학생 확인';heading?.append(label);
        }
        if(url&&/^https:\/\//.test(url)){
            const img=document.createElement('img');img.className='school-watermark';img.alt='';img.setAttribute('aria-hidden','true');img.onerror=()=>img.hidden=true;img.src=url;card.prepend(img);
        }
    }
    window.decorateRecordIdentity=decorateRecordIdentity;
    function decorateRecords(){
        const byId=new Map(serverRecordHistory.map(record=>[record.recordId,record]));
        document.querySelectorAll('#serverRecordList .record-item').forEach(card=>{
            const record=byId.get(card.dataset.recordId);if(record)decorateRecordIdentity(card,record);
        });
    }
    let headerAuth={state:'loading',actor:null};
    function syncHeaderAuth(){
        if(!el('headerStaffName'))return;
        const name=headerAuth.state==='ready'?headerAuth.actor?.name:'';
        el('headerStaffName').textContent=name||'';el('headerStaffName').hidden=!name;
        const status=el('staffAuthStatus'),routine=!['error','denied'].includes(headerAuth.state)&&/^(로그인 기능을 준비하고 있습니다\.|로그인하고 있습니다\.|직원 계정으로 로그인해 주세요\.|.+님으로 로그인했습니다\.|직원 권한을 확인하고 있습니다\.)$/.test(status.textContent.trim());
        status.hidden=!status.textContent.trim()||routine;
    }
    const oldAuthState=handleStaffAuthState;
    handleStaffAuthState=async function(state){headerAuth=state;const pending=oldAuthState(state);syncHeaderAuth();await pending;syncHeaderAuth();};
    const oldRecordStatus=setServerRecordStatus;
    setServerRecordStatus=function(message,tone='info'){oldRecordStatus(message,tone);el('serverRecordStatus').hidden=tone==='info'&&/직원 로그인|로그인 후|로그인해 주세요/.test(message);};

})();
