// Draft-only calendar editing and explicit next-month planning. No service writes.
(() => {
    const el=id=>document.getElementById(id),esc=escapeHtml,days=['일','월','화','수','목','금','토'];
    const month=()=>`${el('targetYear').value}-${String(el('targetMonth').value).padStart(2,'0')}`;
    const context=()=>`${matchedStudent()?.id||getCurrentStudentName()}|${month()}|${currentTab}`;
    const money=n=>Number(n).toLocaleString('ko-KR')+'원';
    const closeIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
    const edit=document.createElement('dialog');edit.id='calendarLessonDialog';edit.className='draft-dialog';edit.setAttribute('aria-labelledby','lessonEditTitle');
    edit.innerHTML=`<form id="lessonEditForm" novalidate><div class="temporary-heading"><div><h2 id="lessonEditTitle">수업 수정</h2><p id="lessonEditContext"></p></div><button type="button" class="temporary-close" aria-label="수업 수정 창 닫기">${closeIcon}</button></div>
      <p class="temporary-intro" id="lessonEditIntro"></p><div class="lesson-edit-course"><strong id="lessonEditCourse"></strong><span id="lessonEditTeacher"></span></div>
      <div id="lessonEditDateField" class="fee-date-field"><input id="lessonEditDate" type="date" data-calendar-label="수업 날짜"></div>
      <label class="temporary-field">수업 상태<select id="lessonEditKind"><option value="regular">출석</option><option value="late">지각</option><option value="cancel">당일취소</option><option value="absence">결석예고 (0원)</option><option value="cancelMakeup">당취보충 (금액 입력)</option><option value="absenceMakeup">결석보강</option><option value="lateMakeup">지각보충</option><option value="free">무료보충</option></select></label><div class="lesson-edit-fields"><label class="temporary-field">수업 시간<input id="lessonEditHours" type="number" min="0" max="24" step="0.25"><span>시간</span></label><label class="temporary-field"><span id="lessonRateLabel" class="field-title">회당 단가</span><input id="lessonEditRate" type="number" min="0" max="10000000000" step="any"><span>원</span></label><label class="temporary-field">시작 시각<input id="lessonEditStart" type="time"></label><label class="temporary-field">종료 시각<input id="lessonEditEnd" type="time"></label></div>
      <div class="temporary-preview"><strong id="lessonEditPreview"></strong><p>선택한 날짜의 이 회차만 변경합니다. 실행 취소로 복구할 수 있습니다.</p></div><p id="lessonEditError" class="draft-error" role="alert"></p>
      <div class="temporary-footer"><button type="button" id="lessonRepeat">이후 같은 요일 반복</button><button type="button" id="lessonEditDelete" class="danger">수업 삭제</button><button type="button" id="lessonEditCancel">취소</button><button type="submit" id="lessonEditSave" class="primary">수정 적용</button></div></form>`;
    document.body.append(edit);
    let editing=null,editContext='',editDay=1;
    function openEdit(id){
        const r=FeeCalendar.activeLessons().find(r=>r.id===id);if(!r)return;
        editing=r;editContext=context();editDay=r.day;el('lessonRepeat').hidden=currentTab!=='progress';
        el('lessonEditDateField').hidden=currentTab!=='progress';
        const date=el('lessonEditDate');date.min=month()+'-01';date.max=ProgressCore.monthEnd(month());date.value=month()+'-'+String(r.day).padStart(2,'0');FeeSelectionUI.mountDate(date).close();FeeSelectionUI.mountDates(edit);
        el('lessonEditContext').textContent=`${getCurrentStudentName()} · ${month()}-${String(r.day).padStart(2,'0')} (${days[FeeCalendarCore.weekday(month(),r.day)]})`;
        el('lessonEditIntro').textContent=currentTab==='progress'?'현재 계산에서만 수정·삭제합니다. 인트라넷 원본은 유지됩니다.':'과목의 반복 조건은 유지하고, 선택한 회차만 수정·삭제합니다.';
        el('lessonEditCourse').textContent=r.subject+' · '+r.type;el('lessonEditTeacher').textContent=r.teacher||'강사 미기재';
        el('lessonRateLabel').textContent=currentTab==='progress'?'이 회차 금액':r.rateMode==='perHour'?'시간당 단가':'회당 단가';
        el('lessonEditKind').value=r.kind||'regular';
        delete el('lessonEditRate').dataset.billableRate;
        el('lessonEditHours').value=r.hours;el('lessonEditRate').value=currentTab==='progress'?r.amount??'':r.rate??'';
        el('lessonEditStart').value=r.start||'';el('lessonEditEnd').value=r.end||'';previewEdit();
        edit.showModal();el('lessonEditHours').focus();
    }
    function zeroCharge(kind){
        return ['absence','free'].includes(kind)||(currentTab==='progress'&&kind==='cancelMakeup');
    }
    function terms(){
        if(editContext!==context()||!FeeCalendar.activeLessons().some(r=>r.id===editing?.id))throw Error('학생·월 또는 수업이 변경되었습니다. 창을 닫고 다시 선택하세요.');
        const kind=el('lessonEditKind').value,hours=Number(el('lessonEditHours').value),rate=zeroCharge(kind)?0:Number(el('lessonEditRate').value),start=el('lessonEditStart').value,end=el('lessonEditEnd').value;
        if(el('lessonEditHours').value===''||!Number.isFinite(hours)||hours<0||hours>24||(!['출석','결석예고','당일취소','보충','프리'].some(s=>editing.status.startsWith(s))&&hours===0)||!Number.isInteger(hours*60))throw Error('수업 시간을 확인해 주세요.');
        if((!zeroCharge(kind)&&el('lessonEditRate').value==='')||!Number.isFinite(rate)||rate<0||rate>1e10)throw Error('단가를 입력해 주세요. 무료 수업은 0원을 입력하세요.');
        if((start||end)&&(!start||!end||end<=start))throw Error('종료 시각은 시작 시각 이후로 선택하세요.');
        if(currentTab==='progress'&&(!ProgressCore.validDate(el('lessonEditDate').value)||el('lessonEditDate').value.slice(0,7)!==month()))throw Error('선택한 월 안에서 수업 날짜를 선택해 주세요.');
        return {hours,rate,start,end,kind,...(currentTab==='progress'?{date:el('lessonEditDate').value}:{})};
    }
    function previewEdit(){
        const kind=el('lessonEditKind').value;
        const input=el('lessonEditRate');
        input.disabled=zeroCharge(kind);
        // Switching status inside this dialog must not lose the entered price.
        if(input.disabled){
            input.dataset.billableRate ??= input.value;
            input.value='0';
        }else if(input.dataset.billableRate!==undefined){
            input.value=input.dataset.billableRate;
            delete input.dataset.billableRate;
        }
        try{
            const t=terms();
            const amount=currentTab==='progress'?t.rate:FeeCalendarCore.lessonAmount(t.rate,t.hours,editing.rateMode,t.kind);
            if(amount===null)throw Error('시간당 수업은 수업 시간을 입력해 주세요.');
            const note=currentTab==='progress'&&kind==='cancelMakeup'?' · 당일취소 보충은 추가 청구하지 않습니다.':'';
            el('lessonEditPreview').textContent='변경 후 '+money(amount)+note;
            el('lessonEditError').textContent='';
            el('lessonEditSave').disabled=false;
        }catch(e){
            el('lessonEditError').textContent=e.message;
            el('lessonEditPreview').textContent='시간·금액 확인';
            el('lessonEditSave').disabled=true;
        }
    }
    edit.addEventListener('input',previewEdit);edit.addEventListener('change',previewEdit);
    el('lessonEditForm').onsubmit=e=>{e.preventDefault();try{const next=terms();FeeCalendar.changeLesson(editing.id,next);editDay=next.date?Number(next.date.slice(8)):editDay;FeeCalendar.focusDay(editDay);edit.close();}catch(e){el('lessonEditError').textContent=e.message;}};
    el('lessonRepeat').onclick=()=>{if(editContext!==context())return;ProgressActions.run(()=>ProgressActions.repeat(editing.id));};
    el('lessonEditDelete').onclick=()=>{try{if(editContext!==context())throw Error('학생·월이 변경되었습니다. 다시 선택하세요.');FeeCalendar.changeLesson(editing.id,null);edit.close();}catch(e){el('lessonEditError').textContent=e.message;}};
    for(const button of edit.querySelectorAll('.temporary-close,#lessonEditCancel'))button.onclick=()=>edit.close();
    edit.addEventListener('close',()=>document.querySelector(`#workCalendar [data-day="${editDay}"] .calendar-event,#workCalendar [data-day="${editDay}"] .calendar-day-head button`)?.focus());
    window.CalendarLessonEditor={open:openEdit};

    // Replace the old settings-style overlay with the shared draft dialog.
    el('nextMonthModal').remove();
    const next=document.createElement('dialog');next.id='nextMonthModal';next.className='draft-dialog';next.setAttribute('aria-labelledby','nextMonthTitle');
    next.innerHTML=`<div class="temporary-heading"><div><h2 id="nextMonthTitle">다음 달 계산</h2><p id="nextMonthContext"></p></div><button type="button" class="temporary-close" aria-label="다음 달 계산 창 닫기">${closeIcon}</button></div>
      <p class="temporary-intro" id="nextMonthIntro"></p><section id="nextMonthPatterns" hidden><div class="next-pattern-heading"><strong>이어받을 반복 수업</strong><span>진행형으로 계산</span></div><div id="nextMonthRows"></div><div class="temporary-preview"><strong id="nextMonthTotal"></strong><p id="nextMonthSkipped"></p></div></section>
      <div class="next-month-options"><label id="nextSelectedOption"><input id="nextMonthClearSelectedDates" type="checkbox" checked><span><strong>선택형 날짜 비우기</strong><small>반명과 단가는 유지합니다.</small></span></label><label id="nextManualOption"><input id="nextMonthClearManualCounts" type="checkbox" checked><span><strong>변동형 횟수 비우기</strong><small>시간과 단가는 유지합니다.</small></span></label><label><input id="nextMonthClearAdjustments" type="checkbox" checked><span><strong>직접 입력한 조정과 메모 비우기</strong><small>연동된 잔액·수납은 항상 비우고 새 달 기준으로 다시 조회합니다.</small></span></label><label><input id="nextMonthKeepSiblingRows" type="checkbox" checked><span><strong>형제/자매 안내 유지</strong><small>함께 안내할 학생과 금액을 유지합니다.</small></span></label></div>
      <p id="nextMonthError" class="draft-error" role="alert"></p><div class="temporary-footer"><button type="button" id="nextMonthCancel">취소</button><button type="button" id="nextMonthConfirm" class="primary">다음 달로 전환</button></div>`;
    document.body.append(next);
    let nextContext='',plan=null;
    const selectedGroups=()=>plan?.groups.filter((_,i)=>el('nextMonthRows').querySelector(`[data-group="${i}"]`)?.checked)||[];
    function nextMonthSource(){const result=progressResult();return {...progressState.snapshot,lessons:[...result.actual,...result.predicted]};}
    function previewNext(){const groups=selectedGroups();el('nextMonthTotal').textContent=`${groups.reduce((n,g)=>n+g.count,0)}회 · 수강료 소계 ${money(groups.reduce((n,g)=>n+g.total,0))}`;el('nextMonthConfirm').disabled=currentTab==='progress'&&!groups.length;}
    window.openNextMonthWizard=function(){
        nextContext=context();const d=new Date(Number(el('targetYear').value),Number(el('targetMonth').value),1);const target=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
        const progress=currentTab==='progress';plan=null;el('nextMonthError').textContent='';
        el('nextMonthContext').textContent=`${getCurrentStudentName()||'학생 선택'} · ${month()} → ${target}`;el('nextMonthPatterns').hidden=!progress;el('nextSelectedOption').hidden=progress;el('nextManualOption').hidden=progress;
        el('nextMonthIntro').textContent=progress?'실제 반복 수업과 현재 계산에 포함된 예상 수업의 요일·시간·단가로 다음 달 초안을 만듭니다. 다음 달 시간표와 변경 사항을 확인해 주세요.':'반 구성과 단가는 유지하고, 새 달에 사용할 날짜와 조정 내역을 정리합니다.';
        const imported=!!FeeCalendar.synchro();
        el('nextMonthClearSelectedDates').disabled=imported;
        if(imported)el('nextMonthClearSelectedDates').checked=true;
        if(imported&&!progress)el('nextMonthIntro').textContent='반 구성과 단가는 유지합니다. 싱크로에스에서 가져온 날짜는 비우므로 새 달의 월별 시간표를 다시 불러오세요.';
        el('nextMonthRows').replaceChildren();el('nextMonthConfirm').disabled=false;
        if(progress){
            if(!progressBound()||!progressVerified||progressLoading){el('nextMonthError').textContent='선택한 학생·월의 최신 인트라넷 수업을 먼저 불러오세요.';el('nextMonthConfirm').disabled=true;}
            else{
                const snapshot=nextMonthSource();plan=FeeCalendarCore.nextMonthPlan(snapshot,target);
                el('nextMonthRows').innerHTML=plan.groups.map((g,i)=>`<label class="next-pattern"><input type="checkbox" data-group="${i}" checked><span><strong>${esc(g.subject)} · ${esc(g.teacher)}</strong><small>${esc(g.type)} · ${g.hours}시간 · ${g.days.map(d=>days[d]).join('·')}요일</small><small>${g.forecastBased?'예상 수업 기준 · 일정 확인 필요':'실제 수업 3주 이상 반복'} · ${money(g.amount)}/회</small></span><b>${g.count}회<small>+${money(g.total)}</small></b></label>`).join('');
                el('nextMonthSkipped').textContent=`반영하지 않은 기록 ${plan.skipped}건 · 보충·일회성·임시·실제 반복 부족·시수/단가 미확인 수업은 달력에서 확인 후 추가하세요.`;
                if(!plan.groups.length)el('nextMonthError').textContent='이어받을 예상 수업이나 3주 이상 반복된 실제 수업이 없습니다. 현재 계산은 유지됩니다.';
                previewNext();
            }
        }
        next.showModal();el('nextMonthCancel').focus();
    };
    window.closeNextMonthWizard=()=>next.close();
    const originalPrepare=prepareNextMonthCalculation;
    prepareNextMonthCalculation=function(options={}){
        if(FeeCalendar.synchro())options={...options,clearSelectedDates:true};
        if(currentTab!=='progress')return originalPrepare(options);
        if(serverSavePending)return originalPrepare(options);
        if(!progressBound()||!progressVerified||progressLoading){setServerRecordStatus('최신 인트라넷 수업을 먼저 불러오세요.','warning');return;}
        const d=new Date(Number(el('targetYear').value),Number(el('targetMonth').value),1),targetMonth=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
        const source=nextMonthSource(),available=FeeCalendarCore.nextMonthPlan(source,targetMonth).groups;
        const groups=options.progressGroups?available.filter(g=>options.progressGroups.includes(g.id)):available;
        if(!groups.length){setServerRecordStatus('이어받을 예상·반복 수업이 없어 현재 계산을 유지합니다.','warning');return;}
        const clock=v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v||'');
        if(groups.some(g=>g.dates.some(day=>{const t=g.schedule?.overrides?.[day];return !t||!clock(t.start)||!clock(t.end)||t.end<=t.start;}))){setServerRecordStatus('이어받을 수업의 시작·종료 시간을 먼저 확인하세요. 현재 계산을 유지합니다.','warning');return;}
        originalPrepare(options);FeeCalendar.seedNextMonth(groups,source);setServerRecordStatus(`${targetMonth} 진행형 초안을 만들었습니다. ${groups.length}개 수업의 일정과 금액을 확인하세요.`,'success');
    };
    window.applyNextMonthWizard=function(){
        if(nextContext!==context()){el('nextMonthError').textContent='학생·월이 변경되었습니다. 창을 닫고 다시 시작하세요.';return;}
        if(serverSavePending){el('nextMonthError').textContent='저장이 끝난 후 다시 시도해 주세요.';return;}
        const options={clearSelectedDates:el('nextMonthClearSelectedDates').checked,clearManualCounts:el('nextMonthClearManualCounts').checked,clearAdjustments:el('nextMonthClearAdjustments').checked,keepSiblingRows:el('nextMonthKeepSiblingRows').checked};
        if(currentTab==='progress'){if(!selectedGroups().length)return;options.progressGroups=selectedGroups().map(g=>g.id);}
        prepareNextMonthCalculation(options);next.close();
    };
    next.querySelector('.temporary-close').onclick=closeNextMonthWizard;el('nextMonthCancel').onclick=closeNextMonthWizard;el('nextMonthConfirm').onclick=applyNextMonthWizard;el('nextMonthRows').onchange=previewNext;
})();
