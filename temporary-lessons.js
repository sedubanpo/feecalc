// Historical lessons supply choices only. Additions belong to the current calculation.
(() => {
    const el=id=>document.getElementById(id), esc=escapeHtml, weekdays=['일','월','화','수','목','금','토'];
    let courses=[],context='',focusReturn=null,focusDay=1;
    const previousRequests=new WeakMap();
    let opening=0;
    const dialog=document.createElement('dialog');dialog.id='temporaryLessonDialog';dialog.setAttribute('aria-labelledby','temporaryTitle');
    dialog.innerHTML=`<form id="temporaryLessonForm" novalidate>
      <div class="temporary-heading"><div><h2 id="temporaryTitle">임시 수업 추가</h2><p id="temporaryContext"></p></div><button type="button" class="temporary-close" aria-label="임시 수업 창 닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div>
      <p class="temporary-intro">현재 계산에만 반영됩니다. 인트라넷에 등록되지는 않습니다.</p>
      <label hidden>수업 선택<select id="temporaryCourse"></select></label>
      <h3 class="fee-course-title">추가할 수업</h3><div id="temporaryCourseCards" class="fee-lesson-choices" role="group" aria-label="임시 수업 선택"></div>
      <p id="temporaryHistoryStatus" class="ui-help" role="status"></p>
      <div class="temporary-custom"><label class="temporary-field">과목·수업 유형<input id="temporaryName" maxlength="120" placeholder="예: 수학-개별정규"></label><label class="temporary-field">강사<input id="temporaryTeacher" maxlength="60" placeholder="강사 이름"></label></div>
      <div class="temporary-terms"><label class="temporary-field">시작 시각<input id="temporaryStart" type="time" value="16:00"></label><label class="temporary-field">수업 시간<input id="temporaryHours" type="number" min="0.25" max="24" step="0.25" value="2"><span>시간</span></label><label class="temporary-field">회당 수강료<input id="temporaryAmount" type="number" min="0" max="10000000000" step="any" placeholder="금액 입력"><span>원</span></label></div>
      <fieldset class="temporary-scope"><legend>언제 진행하나요?</legend><div class="temporary-scope-options"><label><input type="radio" name="temporaryScope" value="date" checked> 이 날짜만</label><label><input type="radio" name="temporaryScope" value="repeat"> 요일 반복</label></div></fieldset>
      <div class="temporary-range fee-date-pair"><div class="fee-date-field"><input id="temporaryFrom" type="date" data-calendar-label="수업 날짜"></div><div id="temporaryUntilField" class="fee-date-field" hidden><input id="temporaryUntil" type="date" data-calendar-label="종료일"></div></div>
      <div id="temporaryRepeat" hidden><div id="temporaryWeekdays" role="group" aria-label="임시 수업 반복 요일">${weekdays.map((d,i)=>`<button type="button" data-weekday="${i}" aria-label="${d}요일 임시 수업" aria-pressed="false">${d}</button>`).join('')}</div></div>
      <div class="temporary-preview"><strong id="temporaryPreview"></strong><p id="temporaryDates"></p><p id="temporarySkipped"></p></div><p id="temporaryError" role="alert" hidden></p>
      <div class="temporary-footer"><button type="button" id="temporaryCancel">취소</button><button type="submit" id="temporaryConfirm" class="primary">수업 추가</button></div>
    </form>`;
    document.body.append(dialog);
    const scope=()=>dialog.querySelector('[name="temporaryScope"]:checked').value;
    const identity=()=>matchedStudent()?.id+'|'+progressMonth();
    function close(){dialog.close();focusReturn?.isConnected&&focusReturn.focus();}
    dialog.querySelector('.temporary-close').onclick=close;el('temporaryCancel').onclick=close;
    dialog.addEventListener('cancel',()=>{queueMicrotask(()=>focusReturn?.isConnected&&focusReturn.focus());});
    function terms(){
        const custom=el('temporaryCourse').value==='custom',base=custom?{}:courses[Number(el('temporaryCourse').value)]||{};
        const className=custom?el('temporaryName').value.trim():base.className,teacher=custom?el('temporaryTeacher').value.trim():base.teacher;
        const start=el('temporaryStart').value,hours=Number(el('temporaryHours').value),minutes=Math.round(hours*60),amount=Number(el('temporaryAmount').value);
        if(!className||!teacher)throw Error('과목과 강사 이름을 입력해 주세요.');
        if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(start)||!Number.isFinite(hours)||hours<=0||hours>24||hours*60!==minutes)throw Error('시작 시각과 수업 시간을 확인해 주세요.');
        const endMinutes=Number(start.slice(0,2))*60+Number(start.slice(3))+minutes;
        if(endMinutes>=1440)throw Error('수업 종료 시각은 같은 날 자정 이전이어야 합니다.');
        if(el('temporaryAmount').value===''||!Number.isFinite(amount)||amount<0||amount>1e10)throw Error('회당 수강료를 입력해 주세요. 무료 수업은 0원으로 입력하세요.');
        return {className,teacher,start,end:String(Math.floor(endMinutes/60)).padStart(2,'0')+':'+String(endMinutes%60).padStart(2,'0'),minutes,amount,kind:'regular'};
    }
    function requestedDates(){
        const from=el('temporaryFrom').value,until=scope()==='date'?from:el('temporaryUntil').value;
        if(!ProgressCore.validDate(from)||!ProgressCore.validDate(until)||from.slice(0,7)!==progressMonth()||until.slice(0,7)!==progressMonth()||from>until)throw Error('날짜는 선택한 월 안에서 시작일 순서로 지정해 주세요.');
        const selected=[...el('temporaryWeekdays').querySelectorAll('[aria-pressed="true"]')].map(b=>Number(b.dataset.weekday));
        if(scope()==='repeat'&&!selected.length)throw Error('반복할 요일을 선택해 주세요.');
        const dates=[];for(let d=1;d<=ProgressCore.daysInMonth(progressMonth());d++){
            const date=progressMonth()+'-'+String(d).padStart(2,'0');
            if(date>=from&&date<=until&&(scope()==='date'||selected.includes(ProgressCore.dayOfWeek(date))))dates.push(date);
        }
        if(!dates.length)throw Error('선택한 기간에 해당 요일이 없습니다. 기간이나 요일을 바꿔 주세요.');
        return dates;
    }
    function plan(){
        if(currentTab!=='progress'||context!==identity()||!progressBound()||progressLoading)throw Error('학생·월의 수업을 먼저 불러온 뒤 추가해 주세요.');
        const row=terms(),requested=requestedDates(),existing=progressResult(),all=[...existing.actual,...existing.predicted];
        const dates=requested.filter(date=>!all.some(r=>ProgressCore.overlaps(r,{...row,date})));
        return {row,dates,skipped:requested.filter(date=>!dates.includes(date))};
    }
    function preview(){
        el('temporaryRepeat').hidden=scope()!=='repeat';
        el('temporaryUntilField').hidden=scope()!=='repeat';
        if(scope()!=='repeat')FeeSelectionUI.mountDate(el('temporaryUntil')).close();
        el('temporaryFrom').dataset.calendarLabel=scope()==='repeat'?'시작일':'수업 날짜';
        el('temporaryUntil').min=el('temporaryFrom').value||progressMonth()+'-01';
        FeeSelectionUI.mountDates(dialog);
        const from=el('temporaryFrom').value;
        el('temporaryContext').textContent=`${getCurrentStudentName()||'학생 선택'} · ${Number(from.slice(5,7))}월 ${Number(from.slice(8))}일${scope()==='repeat'?'부터 반복':` (${weekdays[ProgressCore.dayOfWeek(from)]})`}`;
        const custom=el('temporaryCourse').value==='custom';dialog.querySelector('.temporary-custom').hidden=!custom;
        el('temporaryError').hidden=true;el('temporarySkipped').textContent='';el('temporaryDates').textContent='';
        try{
            const {row,dates,skipped}=plan();
            el('temporaryPreview').textContent=`${dates.length}회 · ${Number((dates.length*row.minutes/60).toFixed(2))}시간 · +${(dates.length*row.amount).toLocaleString('ko-KR')}원`;
            el('temporaryDates').textContent=dates.length?`${dates.map(d=>Number(d.slice(8))+'일').join(' · ')} / ${row.start}–${row.end}`:'추가할 수업이 없습니다.';
            el('temporarySkipped').textContent=skipped.length?`같은 수업의 시간이 겹치는 ${skipped.map(d=>Number(d.slice(8))+'일').join(', ')}은 제외합니다.`:'';
            el('temporaryConfirm').disabled=!dates.length;el('temporaryConfirm').textContent=dates.length>1?`${dates.length}회 수업 추가`:'수업 추가';
        }catch(error){el('temporaryPreview').textContent='수업 조건을 선택해 주세요.';el('temporaryError').textContent=error.message;el('temporaryError').hidden=false;el('temporaryConfirm').disabled=true;}
    }
    function selectCourse(){
        const row=courses[Number(el('temporaryCourse').value)];
        if(row){el('temporaryStart').value=row.start||'16:00';el('temporaryHours').value=(row.minutes||row.forecastMinutes||120)/60;el('temporaryAmount').value=row.amount??row.forecastAmount??'';}
        else{el('temporaryAmount').value='';el('temporaryName').value='';el('temporaryTeacher').value='';}
        renderCourseCards();preview();
    }
    function renderCourseCards(){
        const select=el('temporaryCourse');
        FeeSelectionUI.renderCards(el('temporaryCourseCards'),[
            ...courses.map((row,index)=>({id:index,...FeeCalendarCore.info(row.className,row.teacher),time:row.start&&row.end?row.start+'–'+row.end:'',hours:row.minutes===null?null:row.minutes/60,amount:row.amount,source:(row.sourceMonth||row.date.slice(0,7)).replace('-','년 ')+'월 기준',selected:select.value===String(index),onSelect:()=>{select.value=String(index);selectCourse();}})),
            {id:'custom',subject:'새 수업 직접 입력',source:'과목·강사·시간·금액을 직접 지정합니다.',selected:select.value==='custom',onSelect:()=>{select.value='custom';selectCourse();}}
        ]);
    }
    el('temporaryCourse').onchange=selectCourse;
    el('temporaryFrom').addEventListener('change',()=>{if(el('temporaryFrom').value>el('temporaryUntil').value)el('temporaryUntil').value=el('temporaryFrom').value;});
    dialog.addEventListener('input',preview);dialog.addEventListener('change',preview);
    el('temporaryWeekdays').querySelectorAll('button').forEach(b=>b.onclick=()=>{b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));preview();});
    el('temporaryLessonForm').onsubmit=e=>{
        e.preventDefault();
        try{
            const {row,dates}=plan();if(!dates.length)return;
            const additions=dates.map(date=>({...row,date,id:'local:'+crypto.randomUUID()}));
            const next=ProgressCore.validateTemporary([...(progressState.temporary||[]),...additions],progressMonth());
            focusDay=Number(dates[0].slice(8));FeeCalendar.focusDay(focusDay);FeeCalendar.remember();progressState.temporary=next;progressStatus=`임시 수업 ${dates.length}회를 현재 계산에 추가했습니다.`;close();renderProgress();FeeCalendar.commit();queueMicrotask(()=>el('workCalendar').querySelector(`[data-day="${focusDay}"] .calendar-add-lesson`)?.focus());
        }catch(error){el('temporaryError').textContent=error.message;el('temporaryError').hidden=false;}
    };
    function courseGroup(label,rows,offset){
        if(!rows.length)return '';
        return '<optgroup label="'+esc(label)+'">'+rows.map((r,i)=>`<option value="${offset+i}">${esc(FeeCalendarCore.info(r.className,r.teacher).subject)} · ${esc(r.teacher)} · ${r.minutes/60}시간 · ${esc(r.start)} · ${esc(r.date.slice(5))} 기준 · ${r.amount===null?'금액 확인 필요':r.amount.toLocaleString('ko-KR')+'원'}</option>`).join('')+'</optgroup>';
    }
    async function appendPreviousCourses(snapshot,sequence){
        const status=el('temporaryHistoryStatus'), epoch=staffAuthEpoch;
        const active=()=>sequence===opening && dialog.open && context===identity() && epoch===staffAuthEpoch && progressState.snapshot===snapshot;
        try{
            status.textContent='지난달 수업을 불러오는 중입니다.';
            let previous=progressState.basis?.[0];
            if(!previous){
                let request=previousRequests.get(snapshot);
                if(!request || request.epoch!==epoch){
                    const promise=getSupabaseClient().rpc('feecalc_progress',{
                        p_student_id:snapshot.studentId,p_month:ProgressCore.previousMonth(snapshot.month)
                    }).then(({data,error})=>{
                        if(error)throw Error();
                        return ProgressCore.validateBasis([data],snapshot)[0];
                    });
                    request={epoch,promise};previousRequests.set(snapshot,request);
                    promise.catch(()=>{if(previousRequests.get(snapshot)===request)previousRequests.delete(snapshot);});
                }
                previous=await request.promise;
            }
            if(!active())return;
            const rows=ProgressCore.basisTemplates({snapshot:previous,cutoff:ProgressCore.monthEnd(previous.month)});
            el('temporaryCourse').lastElementChild.insertAdjacentHTML('beforebegin',courseGroup(previous.month+' 지난달 수업',rows,courses.length));
            courses.push(...rows);
            renderCourseCards();
            status.textContent=rows.length?'':'지난달에 선택할 수 있는 수업이 없습니다.';
        }catch{
            if(active())status.textContent='지난달 수업을 불러오지 못했습니다. 창을 다시 열어 재시도하세요.';
        }
    }
    function open(day){
        if(dialog.open)return;
        context=identity();focusDay=day;FeeCalendar.focusDay(day);focusReturn=el('workCalendar').querySelector(`[data-day="${day}"] .calendar-add-lesson`)||document.activeElement;
        const date=progressMonth()+'-'+String(day).padStart(2,'0');
        const distinct=new Map();
        const existing=progressResult();
        for(const row of progressBound()?[...ProgressCore.basisTemplates({...progressState,basis:[]}),...existing.actual,...existing.predicted]:[]){
            if(!['regular','late','absenceMakeup'].includes(row.kind)||!row.minutes)continue;
            distinct.set(JSON.stringify([ProgressCore.courseKey(row),row.minutes,row.amount,row.start,row.end]),row);
        }
        courses=[...distinct.values()].sort((a,b)=>a.className.localeCompare(b.className,'ko'));
        const select=el('temporaryCourse');
        select.innerHTML=courseGroup('이번 달 수업',courses,0)+'<option value="custom">새 수업 직접 입력</option>';
        el('temporaryHistoryStatus').textContent='';
        el('temporaryContext').textContent=`${getCurrentStudentName()||'학생 선택'} · ${Number(date.slice(5,7))}월 ${day}일 (${weekdays[ProgressCore.dayOfWeek(date)]})`;
        dialog.querySelector('[name="temporaryScope"][value="date"]').checked=true;
        for(const id of ['temporaryFrom','temporaryUntil']){el(id).min=progressMonth()+'-01';el(id).max=ProgressCore.monthEnd(progressMonth());}
        el('temporaryFrom').value=date;el('temporaryUntil').value=ProgressCore.monthEnd(progressMonth());
        el('temporaryWeekdays').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.weekday)===ProgressCore.dayOfWeek(date))));
        const selected=el('progressTemplate').value,index=courses.findIndex(r=>r.id===selected);if(index>=0)el('temporaryCourse').value=String(index);
        selectCourse();dialog.showModal();el('temporaryCourseCards').querySelector('[aria-pressed="true"]')?.focus();
        const sequence=++opening;
        if(progressBound())appendPreviousCourses(progressState.snapshot,sequence);
    }
    window.TemporaryLessons={open};
})();
