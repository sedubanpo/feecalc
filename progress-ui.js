// 진행형 is a read-only projection of Intranet lessons plus local forecasts.
let progressState = {snapshot:null,mode:'auto',cutoff:'',endDate:'',excluded:[],manual:[],temporary:[],edits:[],removedActual:[]};
let progressRequest = 0, progressLoading = false, progressStatus = '';
let progressRefreshPending = false, progressVerified = false;
let progressContext = '';
const progressEl = id => document.getElementById(id);
const progressMoney = value => value === null ? '확인 필요' : value.toLocaleString('ko-KR') + '원';
const progressMonth = () => `${progressEl('targetYear').value}-${String(progressEl('targetMonth').value).padStart(2,'0')}`;
const progressToday = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function progressBound() { return !!progressState.snapshot && progressState.snapshot.studentId === matchedStudent()?.id && progressState.snapshot.month === progressMonth(); }
let progressResultCache=null;
function progressResult() {
    const state=progressBound()?progressState:null,today=progressToday(),key=JSON.stringify([today,state]);
    if(progressResultCache?.key!==key)progressResultCache={key,result:ProgressCore.calculate(state,today)};
    return progressResultCache.result;
}
function progressDraftReady() { if(!progressBound()||!progressVerified||progressLoading||!globalThis.FeeFinancialAuto?.ready())return false;const r=progressResult();return r.actual.length+r.predicted.length>0; }
function progressReady() { if(!progressBound()||!progressVerified||progressLoading||!globalThis.FeeFinancialAuto?.ready())return false;const r=progressResult();return r.actual.length+r.predicted.length>0&&r.pending===0; }

const progressButton = document.createElement('button');
progressButton.id = 'btn-progress'; progressButton.type = 'button'; progressButton.textContent = '진행형';
progressButton.onclick = () => switchTab('progress');
progressEl('btn-ai').before(progressButton);
const progressPanel = document.createElement('section');
progressPanel.id = 'tab-progress'; progressPanel.className = 'hidden progress-panel';
progressPanel.setAttribute('aria-label','진행형 계산');
progressPanel.innerHTML = `
 <h3>인트라넷 수업으로 계산</h3>
 <p class="ui-help">학생을 선택하면 계산 월의 수업과 이월·초과금, 데스크 수납을 자동으로 불러옵니다.</p>
 <button type="button" id="progressFetch" class="ui-button primary" onclick="loadProgressLessons()">인트라넷 수업 불러오기</button>
 <p id="progressStatus" role="status" class="ui-help"></p>
 <div id="progressControls" hidden>
  <button type="button" id="progressBasisFetch" class="ui-button" onclick="loadProgressLessons({preserveForecast:true,withBasis:true})">이번 달·지난달 기준 수업 불러오기</button>
  <p id="progressBasisStatus" class="ui-help"></p>
  <fieldset class="progress-method"><legend>수업 추가 방식</legend>
   <label><input type="radio" name="progressMode" value="auto" checked onchange="setProgressMode(this.value)"> 남은 요일 자동 계산</label>
   <label><input type="radio" name="progressMode" value="manual" onchange="setProgressMode(this.value)"> 날짜 직접 추가</label>
  </fieldset>
  <div class="progress-range">
   <label class="progress-field">예상 시작 기준일<input id="progressCutoff" type="date" onchange="setProgressCutoff(this.value)"></label>
   <label class="progress-field">예상 종료일<input id="progressEnd" type="date" onchange="setProgressEnd(this.value)"></label>
  </div>
  <p id="progressCoverage" class="ui-help"></p>
  <details class="progress-rules"><summary>예상 수업 계산 기준</summary><p class="ui-help">직접 지정한 기간은 시작일과 종료일을 모두 포함합니다. 자동 기준은 마지막 입력 수업일 다음 날입니다. 보강·보충은 자동 반복하지 않으며, 입력된 수업과 겹치는 예상 수업은 제외합니다. 기간 변경은 임시·이어받은 수업에도 적용됩니다. 실제 입력 수업과 인트라넷 원본은 변경하지 않습니다.</p></details>
  <p id="progressMakeupNotice" class="ui-help" hidden></p>
  <div id="progressManual" hidden>
   <label class="progress-field">추가할 기준 수업<select id="progressTemplate" aria-describedby="progressTemplateInfo"></select></label>
   <p id="progressTemplateInfo" class="ui-help"></p>
   <p class="ui-help">아래 날짜를 누르면 기준 수업이 추가됩니다. 다시 누르면 취소됩니다.</p>
   <div id="progressDates" class="progress-dates" aria-label="예상 수업 추가 날짜"></div>
  </div>
  <div id="progressSummary" class="progress-summary" aria-live="polite"></div>
  <div class="progress-actions"><h4>예상 수업</h4><button type="button" id="progressRestore" class="ui-button" onclick="restoreProgressForecast()">예상 제외 복구</button></div>
  <div id="progressPredicted"></div>
  <details><summary id="progressActualTitle">입력 수업 확인</summary><div id="progressActual"></div></details>
 </div>`;
progressEl('tab-auto').before(progressPanel);
progressEl('progressTemplate').onchange = renderProgressDates;

// Only one lookup per matched student and month. Never restart a failed read
// from a render, or let a delayed search replace a later manual refresh.
let progressTimer=null, automaticLookup=null;
function cancelProgressLookup(){
    clearTimeout(progressTimer);progressTimer=null;
    if(automaticLookup){
        automaticLookup.abort();automaticLookup=null;
        progressRequest++;progressLoading=false;progressStatus='';
    }
}
function scheduleProgressLookup(){
    if(progressLoading||progressVerified||progressRefreshPending||progressStatus||progressTimer||
        !matchedStudent()||!isServerConfigured()||!ProgressCore.validMonth(progressMonth()))return;
    const request=progressRequest,context=progressContext;
    progressTimer=setTimeout(async()=>{
        progressTimer=null;
        if(request!==progressRequest||context!==progressContext||currentTab!=='progress'||
            !matchedStudent()||!isServerConfigured()||progressLoading||progressVerified)return;
        const controller=new AbortController();automaticLookup=controller;
        try{await loadProgressLessons({preserveForecast:true,signal:controller.signal});}
        finally{if(automaticLookup===controller)automaticLookup=null;}
    },300);
}

async function loadProgressLessons(options={}) {
    // Settle student/month invalidation before assigning this request's token.
    renderProgress();
    const student = matchedStudent(), month = progressMonth();
    if (!student || !isServerConfigured()) { progressStatus='직원 로그인 후 등록 학생을 선택해 주세요.'; renderProgress(); return; }
    if (!ProgressCore.validMonth(month)) { progressStatus='조회할 연도와 월을 확인해 주세요.'; renderProgress(); return; }
    if (progressLoading) return;
    if (!options.preserveForecast && progressBound() && (progressState.planned?.length || progressState.manual.length || progressState.excluded.length || progressState.temporary?.length || progressState.edits?.length || progressState.removedActual?.length) && !confirm('수업을 다시 불러오면 이어받은 예정 수업, 수정·제외한 내역과 임시 수업이 초기화됩니다. 계속할까요?')) return;
    const previous=progressBound()?progressState:null;
    const request=++progressRequest, epoch=staffAuthEpoch;
    let financialToken;
    progressLoading=true; progressVerified=false; progressStatus='인트라넷 수업을 불러오고 있습니다.'; renderProgress();
    try {
        if(!globalThis.FeeFinancialAuto)throw Error('잔액·수납 기능을 준비하지 못했습니다. 새로고침해 주세요.');
        financialToken=FeeFinancialAuto.begin(options.signal);
        let withBasis=options.withBasis || !!previous?.basis?.length;
        const requests=[getSupabaseClient().rpc('feecalc_progress',{p_student_id:student.id,p_month:month})];
        if(withBasis)requests.push(getSupabaseClient().rpc('feecalc_progress',{p_student_id:student.id,p_month:ProgressCore.previousMonth(month)}));
        const responses=await Promise.all(requests);
        const {data,error}=responses[0];
        if (request!==progressRequest || epoch!==staffAuthEpoch || matchedStudent()?.id!==student.id || progressMonth()!==month) return;
        if (error) throw Error(error.message || '수업 조회에 실패했습니다.');
        const snapshot=ProgressCore.preserveSessionDraft(ProgressCore.validateSnapshot(data),options.preserveForecast?previous:null);
        if (snapshot.studentId!==student.id || snapshot.month!==month) throw Error('학생·월 정보가 맞지 않습니다. 다시 조회해 주세요.');
        // An empty target month still needs usable lesson templates. Keep the
        // previous month's attendance separate from this month's actuals.
        if(!snapshot.lessons.length && !withBasis){
            progressStatus=`${month}에 입력 수업이 없어 ${ProgressCore.previousMonth(month)} 수업을 조회하고 있습니다.`;
            renderProgress();
            responses.push(await getSupabaseClient().rpc('feecalc_progress',{p_student_id:student.id,p_month:ProgressCore.previousMonth(month)}));
            if(request!==progressRequest || epoch!==staffAuthEpoch || matchedStudent()?.id!==student.id || progressMonth()!==month)return;
            withBasis=true;
        }
        if(withBasis && responses[1].error)throw Error(responses[1].error.message || '지난달 기준 수업 조회에 실패했습니다.');
        const basis=withBasis?ProgressCore.validateBasis([responses[1].data],snapshot).map(s=>ProgressCore.preserveSessionDraft(s,options.preserveForecast?previous:null)):[];
        const latest=ProgressCore.defaultCutoff(snapshot,progressToday());
        const cutoff=options.preserveForecast && (previous?.rangeExplicit===true || previous?.cutoff>latest) ? previous.cutoff : latest;
        const savedEnd=previous?.endDate || ProgressCore.monthEnd(snapshot.month);
        const emptyMonth=!snapshot.lessons.length;
        const keepDraft=options.preserveForecast && previous && (previous.planned?.length || previous.manual?.length || previous.temporary?.length || previous.edits?.length || previous.excluded?.length || previous.rangeExplicit);
        progressState={snapshot,basis,rangeExplicit:options.preserveForecast&&previous?.rangeExplicit===true || emptyMonth&&!keepDraft,planned:options.preserveForecast?(previous?.planned||[]):[],mode:emptyMonth&&!keepDraft?'manual':previous?.mode||'auto',cutoff,endDate:savedEnd<cutoff?cutoff:savedEnd,excluded:options.preserveForecast?(previous?.excluded || []):[],manual:options.preserveForecast?(previous?.manual || []):[],temporary:options.preserveForecast?(previous?.temporary || []):[],edits:options.preserveForecast?(previous?.edits || []):[],removedActual:options.preserveForecast?(previous?.removedActual || []):[]};
        progressStatus='수업 조회 완료 · 이월·초과금과 데스크 수납을 반영하고 있습니다.';renderProgress();
        if(!await FeeFinancialAuto.sync(financialToken))return;
        if(request!==progressRequest || epoch!==staffAuthEpoch || matchedStudent()?.id!==student.id || progressMonth()!==month)return;
        progressVerified=true;
        progressStatus=snapshot.lessons.length ? `최신 수업 ${snapshot.lessons.length}건을 확인했습니다. 마지막 수업일 ${snapshot.lessons.map(r=>r.date).sort().at(-1)}.` : progressState.planned?.length?'선택한 월에 입력 수업이 없습니다. 이어받은 예정 수업은 달력에서 이동·수정할 수 있습니다.':basis[0]?.lessons.length?`${month} 입력 수업 없음 · ${basis[0].month} 기준 수업 ${basis[0].lessons.length}건을 불러왔습니다.`:`${month}과 ${ProgressCore.previousMonth(month)} 모두 입력 수업이 없습니다. 달력의 + 버튼으로 임시 수업을 추가하세요.`;
    } catch(error) {
        globalThis.FeeFinancialAuto?.fail(financialToken,error);
        if (request===progressRequest && epoch===staffAuthEpoch) {
            const help=globalThis.FeeFinancialSources?.recovery(error.message);
            progressStatus=[error.message,help,'수업·잔액·수납을 다시 불러오세요.'].filter(Boolean).join(' ');
        }
    } finally { if(request===progressRequest){progressLoading=false;renderProgress();} }
}
function setProgressMode(mode) { progressState.mode=mode==='manual'?'manual':'auto'; renderProgress(); }
function setProgressCutoff(value) {
    if (!ProgressCore.validDate(value) || value.slice(0,7)!==progressMonth()) { progressStatus='기준일은 선택한 월 안에서 지정해 주세요.'; renderProgress(); return; }
    progressState.rangeExplicit=true;progressState.cutoff=value;if(progressState.endDate<value)progressState.endDate=value;renderProgress();
}
function setProgressEnd(value) {
    if(!ProgressCore.validDate(value) || value.slice(0,7)!==progressMonth() || value<progressState.cutoff){progressStatus='종료일은 같은 달의 기준일 이후로 선택해 주세요.';renderProgress();return;}
    progressState.rangeExplicit=true;progressState.endDate=value;renderProgress();
}
function toggleProgressDate(date) {
    const templateId=progressEl('progressTemplate').value;
    const choice=progressResult().templates.find(r=>r.id===templateId);
    const index=progressState.manual.findIndex(r=>(r.templateId===templateId||choice?.aliases?.includes(r.templateId)) && r.date===date);
    if(index>=0) progressState.manual.splice(index,1); else {
        const result=progressResult(),template=result.templates.find(r=>r.id===templateId);
        if(template && result.predicted.some(r=>r.date===date && r.start<template.end && template.start<r.end && ProgressCore.courseKey(r)===ProgressCore.courseKey(template))){progressStatus='시간이 겹치는 같은 과목의 예상 수업이 이미 있습니다. 기존 예상분을 제외한 뒤 추가하세요.';renderProgress();return;}
        progressState.manual.push({templateId,date});
    }
    renderProgress();
}
function removeProgressPrediction(id) {
    if ((progressState.temporary || []).some(r=>r.id===id)) progressState.temporary=progressState.temporary.filter(r=>r.id!==id);
    else if(progressState.mode==='auto'||progressState.planned?.some(r=>r.id===id)) progressState.excluded=[...new Set([...progressState.excluded,id])];
    else progressState.manual=progressState.manual.filter(r=>r.templateId+'@'+r.date!==id);
    renderProgress();
}
function restoreProgressForecast() { progressState.excluded=[]; renderProgress(); }
function renderProgressDates() {
    const focusedDate=document.activeElement?.closest?.('#progressDates button')?.getAttribute('aria-label');
    const host=progressEl('progressDates'); host.replaceChildren();
    if(!progressBound()) return;
    host.setAttribute('aria-label',progressMonth()+' 예상 수업 추가 날짜');
    const heading=document.createElement('strong');heading.className='progress-calendar-title';heading.textContent=progressMonth().replace('-','년 ')+'월';host.append(heading);
    for(const day of ['일','월','화','수','목','금','토']){const label=document.createElement('span');label.className='progress-weekday';label.textContent=day;host.append(label);}
    const blank=()=>{const cell=document.createElement('span');cell.className='progress-calendar-blank';cell.setAttribute('aria-hidden','true');host.append(cell);};
    for(let i=0;i<ProgressCore.dayOfWeek(progressMonth()+'-01');i++)blank();
    const template=progressResult().templates.find(r=>r.id===progressEl('progressTemplate').value);
    progressEl('progressTemplateInfo').textContent=template?`${template.sourceMonth||template.date.slice(0,7)} 기준 · ${template.start}–${template.end} · 회당 ${progressMoney(template.amount)}`:'';
    for(let day=1;day<=ProgressCore.daysInMonth(progressMonth());day++) {
        const date=progressMonth()+'-'+String(day).padStart(2,'0'), button=document.createElement('button');
        const occupied=template && progressState.snapshot.lessons.some(r=>ProgressCore.blocksForecast(r,template,date));
        const selected=!!template && progressState.manual.some(r=>r.date===date&&(r.templateId===template.id||template.aliases?.includes(r.templateId)));
        button.type='button';button.className='ui-button';button.textContent=String(day);button.dataset.weekday=ProgressCore.dayOfWeek(date);button.dataset.date=date;
        button.setAttribute('aria-label',`${date} 예상 수업${occupied?' · 입력 수업 있음':''}`);button.setAttribute('aria-pressed',String(selected));
        button.disabled=!template || (date<progressState.cutoff || (date===progressState.cutoff && progressState.rangeExplicit!==true)) || date>progressState.endDate || !!occupied;
        button.onclick=()=>toggleProgressDate(date);host.append(button);
    }
    for(let i=0;i<(7-(ProgressCore.dayOfWeek(progressMonth()+'-01')+ProgressCore.daysInMonth(progressMonth()))%7)%7;i++)blank();
    window.FeePlanner?.render();
    if(focusedDate)[...host.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===focusedDate)?.focus();
}
function progressLessonList(host,rows,editable) {
    host.replaceChildren();
    if(!rows.length){const p=document.createElement('p');p.className='ui-help';p.textContent=editable?(progressResult().automaticForecastEnded&&progressState.mode==='auto'?'지난달은 자동 예상 수업을 추가하지 않습니다. 입력된 실제 수업으로 정산합니다.':'예상 수업이 없습니다. 계산 방식과 기준일을 확인하거나 날짜를 추가하세요.'):'입력 수업이 없습니다.';host.append(p);return;}
    const fragment=document.createDocumentFragment();
    rows.forEach(row=>{
        const line=document.createElement('div');line.className='progress-lesson';
        const text=document.createElement('div'),title=document.createElement('strong'),detail=document.createElement('span');
        title.textContent=`${row.date.slice(5)} · ${row.className} · ${row.teacher}`;
        detail.textContent=`${row.start}–${row.end} · ${row.minutes===null?'시간 확인 필요':row.minutes/60+'시간'} · ${progressMoney(row.amount)}${row.temporary?' · 임시':!editable?' · '+progressKind(row.kind):' · 예상'}`;
        text.append(title,detail);const discountText=FeeDiscount.describe(row);if(discountText){const note=document.createElement('span');note.className='source-discount-note';note.textContent=discountText;text.append(note);}line.append(text);
        if(editable){const button=document.createElement('button');button.type='button';button.className='ui-button';button.textContent='제외';button.setAttribute('aria-label',`${row.date} ${row.className} ${row.temporary?'임시 수업 삭제':'예상 제외'}`);button.onclick=()=>{if(row.temporary)window.FeeCalendar?.remember();removeProgressPrediction(row.id);if(row.temporary)window.FeeCalendar?.commit();};line.append(button);}
        fragment.append(line);
    });host.append(fragment);
}
function progressKind(kind){return ({regular:'출석',late:'지각',cancel:'당일취소',absence:'결석예고',absenceMakeup:'결석보강',cancelMakeup:'당취보충',lateMakeup:'지각보충',free:'무료보충'})[kind] || '확인 필요';}
function renderProgress() {
    if(currentTab!=='progress' || !progressEl('progressStatus')) return;
    const context=JSON.stringify([staffAuthEpoch,matchedStudent()?.id,progressMonth()]);
    if(progressContext!==context){
        cancelProgressLookup();progressContext=context;progressRequest++;progressLoading=false;progressVerified=false;progressStatus='';
    }
    const bound=progressBound(), result=progressResult();
    if(bound && progressRefreshPending && !progressLoading && isServerConfigured()){
        progressRefreshPending=false;
        const snapshot=progressState.snapshot;
        queueMicrotask(()=>{if(progressState.snapshot!==snapshot)return;if(currentTab==='progress' && progressBound())loadProgressLessons({preserveForecast:true});else progressRefreshPending=true;});
    }else{
        if(!bound)progressRefreshPending=false;
        scheduleProgressLookup();
    }
    progressEl('progressFetch').disabled=progressLoading || !matchedStudent() || !isServerConfigured();
    progressEl('progressFetch').setAttribute('aria-busy',String(progressLoading));
    progressEl('progressControls').hidden=!bound;
    progressEl('progressStatus').textContent=progressStatus || (progressTimer?'수업 조회를 준비하고 있습니다.':bound?'저장본의 최신 수업을 확인하고 있습니다.':'등록 학생과 계산 월을 선택하세요.');
    progressEl('progressFetch').textContent=progressLoading?'수업·잔액·수납 조회 중…':bound||progressStatus?'인트라넷 수업 다시 불러오기':'인트라넷 수업 불러오기';
    if(bound){
        const cutoff=progressEl('progressCutoff');cutoff.value=progressState.cutoff;cutoff.min=progressMonth()+'-01';cutoff.max=progressMonth()+'-'+ProgressCore.daysInMonth(progressMonth());
        const end=progressEl('progressEnd');end.value=progressState.endDate || ProgressCore.monthEnd(progressMonth());end.min=progressState.cutoff;end.max=ProgressCore.monthEnd(progressMonth());
        progressEl('progressCoverage').textContent=`조회본 마지막 수업일 ${result.actual.map(r=>r.date).sort().at(-1)||'없음'} · ${result.actual.length}건${progressVerified&&globalThis.FeeFinancialAuto?.ready()?' · 최신 조회 완료':' · 최신 확인 필요'}${result.automaticForecastEnded?' · 지난달 자동 예상 제외 (직접 추가·임시 수업은 유지)':''}`;
        document.querySelectorAll('input[name="progressMode"]').forEach(el=>{el.checked=el.value===progressState.mode;});
        progressEl('progressBasisFetch').disabled=progressLoading;
        progressEl('progressBasisStatus').textContent=progressState.basis?.length?`${progressState.basis[0].month} 기준 · ${progressState.mode==='manual'?'선택한 날짜의 수업을':'반복 요일 수업을'} ${progressMonth()} 예상 금액에 반영합니다.`:'기준 수업은 조회한 이번 달 기록입니다. 월 초에는 지난달 수업도 불러올 수 있습니다.';
        progressEl('progressManual').hidden=progressState.mode!=='manual';progressEl('progressRestore').hidden=progressState.mode!=='auto';
        progressEl('progressRestore').disabled=!progressState.excluded.length;
        const makeupNotice=progressEl('progressMakeupNotice');
        makeupNotice.hidden=progressState.mode==='manual'||!result.excludedMakeupCount;
        makeupNotice.textContent=`보강·보충 ${result.excludedMakeupCount||0}건은 정규 요일의 반복 기준에서 제외했습니다. 입력된 수업 내역과 금액은 유지합니다.`;
        const select=progressEl('progressTemplate'),previous=select.value;select.replaceChildren();
        result.templates.forEach(r=>{const option=document.createElement('option');option.value=r.id;option.textContent=`${r.className} · ${r.teacher} · ${r.minutes===null?'시간 확인 필요':r.minutes/60+'시간'} · ${r.sourceMonth||r.date.slice(0,7)} 기준 · ${r.start} · ${progressMoney(r.amount)}`;select.append(option);});
        const retained=result.templates.find(r=>r.id===previous||r.aliases?.includes(previous));if(retained)select.value=retained.id;
        if(!result.templates.length){const option=document.createElement('option');option.textContent='반복할 출석 수업이 없습니다.';select.append(option);}
        renderProgressDates();
        progressEl('progressSummary').textContent=`입력 ${result.actual.length}회 · ${(result.actual.reduce((s,r)=>s+(r.minutes||0),0)/60).toLocaleString()}시간 · ${progressMoney(result.actualAmount)} / 예상 ${result.predicted.length}회 · ${progressMoney(result.predictedAmount)}${result.predicted.some(r=>r.temporary)?' (임시 '+result.predicted.filter(r=>r.temporary).length+'회 포함)':''}${result.pending?` · ${result.pending}건 금액·시간 확인 필요 (미확인 금액은 합계 미포함)` : ''}`;
        progressEl('progressActualTitle').textContent=`입력 수업 ${result.actual.length}건 확인 · ${String(progressState.snapshot.fetchedAt||'').slice(0,10)} 조회본`;
        progressLessonList(progressEl('progressPredicted'),result.predicted,true);progressLessonList(progressEl('progressActual'),result.actual,false);
    } else {
        for(const id of ['progressActual','progressPredicted','progressSummary','progressTemplate','progressDates'])progressEl(id).replaceChildren();
    }
    window.FeePlanner?.render();
    renderProgressReceipt(result,bound);
    updateServerSaveModeUi();
}
function groupProgressReceipt(rows) {
    const subjects=new Map();
    for(const row of rows){
        const info=parseSubjectInfo(row.className),subject=info.mainName || '기타',teacher=(row.teacher || info.teacher || '강사 미지정').replace(/T$/i,'');
        if(!subjects.has(subject))subjects.set(subject,new Map());
        const teachers=subjects.get(subject);
        if(!teachers.has(teacher))teachers.set(teacher,{teacher,total:0,pending:false,variants:new Map()});
        // Modern class names omit the teacher's T suffix; do not mistake that
        // last name segment for the teaching format or split equivalent rows.
        const format=String(row.className||'').split('-')[1]?.split('(')[0]?.trim();
        const group=teachers.get(teacher),type=format || '수업',kind=row.kind||'regular';
        const key=JSON.stringify([type,row.minutes,row.amount,kind]);
        if(!group.variants.has(key))group.variants.set(key,{type,minutes:row.minutes,amount:row.amount,kind,count:0,predicted:0,dates:[]});
        const variant=group.variants.get(key);variant.count++;variant.predicted+=row.predicted?1:0;variant.dates.push(Number(row.date.slice(8)));
        group.total+=row.amount || 0;group.pending ||= row.amount===null;
    }
    return [...subjects].sort(([a],[b])=>a.localeCompare(b,'ko')).map(([subject,teachers])=>({subject,teachers:[...teachers.values()].sort((a,b)=>a.teacher.localeCompare(b.teacher,'ko'))}));
}
function renderProgressReceipt(result,bound) {
    restoreDefaultPriceSummaryArea();
    const settlement=result.automaticForecastEnded && !result.predicted.length;
    progressEl('receiptSubTitle').textContent=settlement?'수강료 정산 안내서':'수강료 예상 안내서';
    progressEl('receiptContext').textContent=bound?(result.automaticForecastEnded?'지난달 입력 수업 기준 · 자동 예상 수업 제외'+(result.predicted.length?' · 직접 추가·임시 수업 포함':''):`${progressState.cutoff} 기준 · ${progressState.endDate || ProgressCore.monthEnd(progressMonth())}까지 예상`):'';
    progressEl('receiptContext').hidden=!bound;
    progressEl('dispTotal').parentElement.classList.add('progress-total');
    progressEl('dispName').textContent=getCurrentStudentName()||'학생명';progressEl('dispDate').textContent=`${progressEl('targetYear').value}년 ${progressEl('targetMonth').value}월분`;
    const tbody=progressEl('receiptBody');tbody.replaceChildren();
    const groups=groupProgressReceipt([...result.actual,...result.predicted]);
    for(const subject of groups){
        const heading=document.createElement('tr'),cell=document.createElement('th');cell.colSpan=2;cell.scope='rowgroup';cell.textContent=subject.subject;heading.className='progress-subject-heading';heading.append(cell);tbody.append(heading);
        for(const group of subject.teachers){
            const tr=document.createElement('tr'),name=document.createElement('td'),amount=document.createElement('td'),strong=document.createElement('strong'),details=document.createElement('div');
            strong.textContent=group.teacher+'T';details.className='progress-variants';
            for(const variant of group.variants.values()){
                const detail=document.createElement('span');
                if(variant.kind==='absence') {detail.className='progress-absence-detail';detail.textContent=`${variant.type} · ${variant.dates.join(', ')}일 결석예고 · 0원`;}
                else detail.textContent=`${variant.type} ${variant.minutes===null?'시간 확인':variant.minutes/60+'h'} × ${variant.count}회${variant.predicted?' · 예상 '+variant.predicted:''}${variant.kind!=='regular'?' · '+progressKind(variant.kind):''}${variant.amount===null?' · 금액 확인':''}`;
                detail.title=`회당 ${progressMoney(variant.amount)}`;
                details.append(detail);
            }
            name.append(strong,details);amount.textContent=progressMoney(group.pending?null:group.total);tr.append(name,amount);tbody.append(tr);
        }
    }
    if(!groups.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=2;td.textContent=bound?'입력된 수업이 없습니다.':'인트라넷 수업을 불러오면 예상 내역이 표시됩니다.';tr.append(td);tbody.append(tr);}
    tbody.classList.add('progress-receipt');
    const subtotal=result.actualAmount+result.predictedAmount,discount=getPercentDiscountInfo(subtotal);
    progressEl('dispSubtotal').textContent=progressMoney(subtotal);updateDiscountSummaryRow(discount);renderAdjustmentSummary();
    const total=FeeNoticeTotals.adjustedTotal(discount,Number(progressEl('adjustment').value)||0);
    const pendingText=!bound?'조회 필요':!progressVerified||!globalThis.FeeFinancialAuto?.ready()?'최신 확인 필요':result.pending?'확인 필요':'';
    renderNoticeTotal(pendingText?null:total,settlement?'잔여 수강료':'예상 납부액',pendingText);
    progressEl('captureArea').classList.add('progress-document');
    renderCommonReceiptCalendar([...result.actual,...result.predicted].sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start)).map(row=>({day:Number(row.date.slice(8)),name:parseSubjectInfo(row.className).mainName,rawName:row.className,durationHours:(row.minutes||0)/60,isPredicted:row.predicted,isAbsent:row.kind==='absence'})));
    let legend=progressEl('progressCalendarLegend');
    if(!legend){legend=document.createElement('p');legend.id='progressCalendarLegend';progressEl('receiptMiniCalGrid').after(legend);}
    legend.textContent=`진행 수업 ${progressMoney(result.actualAmount)} · 예상 ${progressMoney(result.predictedAmount)} | 점선: 예상·임시 · 회색: 결석예고(0원)`;
    legend.hidden=false;
    progressEl('generatedTextArea').value=discountRateIssue()||(!bound?'인트라넷 수업을 먼저 불러와 주세요.':!progressVerified||!globalThis.FeeFinancialAuto?.ready()?'최신 수업·이월·초과금·데스크 수납을 확인해야 합니다. 수업 불러오기로 다시 조회해 주세요.':result.pending?'금액·시간이 미확인인 수업이 있습니다. 인트라넷에서 확인한 뒤 다시 불러와 주세요.':buildProgressMessage(result,total,discount));
}
function buildProgressMessage(result,total,discount) {
    const adjustments=collectAdjustmentItems();
    const settlement=result.automaticForecastEnded && !result.predicted.length;
    return ['안녕하세요. 에스에듀 반포관입니다.','',
        `${getCurrentStudentName()} 학생 ${progressEl('targetMonth').value}월 수강료 ${settlement?'정산':'예상'} 내역입니다.`,
        `입력된 수업 ${result.actual.length}회: ${progressMoney(result.actualAmount)}`,
        `추가 예상 수업 ${result.predicted.length}회: ${progressMoney(result.predictedAmount)}${result.predicted.some(r=>r.temporary)?' (임시 '+result.predicted.filter(r=>r.temporary).length+'회 포함)':''}`,
        ...(FeeDiscount.summary([...result.actual,...result.predicted])?[FeeDiscount.summary([...result.actual,...result.predicted])]:[]),
        ...(discount.amount>0?[`추가 할인: −${progressMoney(discount.amount)}${discount.rate?' ('+discount.rate+'%)':''}`]:[]),
        ...buildAdjustmentMessageLines(adjustments),
        ...(adjustments.length>1?[`조정 합계: ${progressMoney(getAdjustmentTotal(adjustments))}`]:[]),
        FeeNoticeTotals.message(total,settlement?'잔여 수강료':'월 예상 납부액'),'',
        ...(result.automaticForecastEnded?['지난달 입력 수업으로 계산하며 자동 예상 수업은 추가하지 않습니다.',...(result.predicted.length?['직접 추가·임시 수업은 계산기 초안의 별도 예상분으로 포함했습니다.']:[])]:[
            `예상 종료일: ${progressState.endDate || '월말'} (실제 입력 수업은 모두 포함)`,
            `${progressState.cutoff} 기준 ${progressState.mode==='manual'?'입력 수업에 선택한 날짜의 수업을 추가했으며':'최근 요일별 입력 수업을 바탕으로 작성했으며'}, 예상 수업은 실제 일정에 따라 달라질 수 있습니다.`]),
        ...(progressEl('messageTemplateType').value==='first'?[buildFirstRegistrationGuideText(),'']:[]),...(total>0?[buildPaymentGuideText()]:[]),'감사합니다.'].join('\n');
}
const progressOriginalSwitch=switchTab;
switchTab=function(tab){
    if(tab!=='progress')cancelProgressLookup();
    progressEl('captureArea').classList.toggle('progress-document',tab==='progress');
    if(progressEl('progressCalendarLegend'))progressEl('progressCalendarLegend').hidden=tab!=='progress';
    progressOriginalSwitch(tab);
    progressEl('calendarGrid').parentElement.classList.toggle('hidden',tab==='progress');
    progressEl('receiptBody').classList.toggle('progress-receipt',tab==='progress');
    document.querySelectorAll('.progress-total').forEach(el=>el.classList.toggle('progress-total',tab==='progress'));
    if(tab==='progress'){
        progressEl('smartPasteSection').classList.add('hidden');progressEl('voucherGuideBox').classList.add('hidden');toggleMessageControlVisibility();
        progressEl('tabHelpBubble').textContent='진행형: 인트라넷 입력 수업 + 남은 요일 자동 계산 또는 날짜 직접 추가';renderProgress();
    }
    updateServerSaveModeUi();
};
const progressOriginalCollect=collectCalculatorState;
collectCalculatorState=function(){const value=progressOriginalCollect();value.progress=progressBound()?JSON.parse(JSON.stringify(progressState)):null;return value;};
const progressOriginalApply=applyCalculatorState;
applyCalculatorState=function(data,...args){
    let restored={snapshot:null,mode:'auto',cutoff:'',endDate:'',excluded:[],manual:[],temporary:[],edits:[],removedActual:[]};
    if(data?.progress?.snapshot){
        const snapshot=ProgressCore.validateSnapshot(data.progress.snapshot);
        if(snapshot.studentId!==data.studentId || snapshot.month!==`${data.targetYear}-${String(data.targetMonth).padStart(2,'0')}`)throw Error('진행형 저장본의 학생·월이 일치하지 않습니다.');
        if(!ProgressCore.validDate(data.progress.cutoff)||data.progress.cutoff.slice(0,7)!==snapshot.month)throw Error('진행형 기준일을 확인해 주세요.');
        const endDate=data.progress.endDate || ProgressCore.monthEnd(snapshot.month);
        if(!ProgressCore.validDate(endDate)||endDate.slice(0,7)!==snapshot.month||endDate<data.progress.cutoff)throw Error('진행형 예상 종료일을 확인해 주세요.');
        restored={snapshot,rangeExplicit:data.progress.rangeExplicit===true,planned:ProgressCore.validatePlanned(data.progress.planned,snapshot.month),basis:ProgressCore.validateBasis(data.progress.basis,snapshot),mode:data.progress.mode==='manual'?'manual':'auto',cutoff:data.progress.cutoff,endDate,excluded:Array.isArray(data.progress.excluded)?data.progress.excluded.filter(v=>typeof v==='string').slice(0,5000):[],manual:Array.isArray(data.progress.manual)?data.progress.manual.filter(v=>v&&typeof v.templateId==='string'&&ProgressCore.validDate(v.date)).slice(0,5000):[],temporary:ProgressCore.validateTemporary(data.progress.temporary,snapshot.month),edits:ProgressCore.validateEdits(data.progress.edits),removedActual:Array.isArray(data.progress.removedActual)?data.progress.removedActual.filter(id=>snapshot.lessons.some(r=>r.id===id)):[]};
    }
    progressRequest++;progressLoading=false;progressContext='';progressState=restored;progressVerified=false;progressRefreshPending=!!restored.snapshot;progressStatus='';
    const result=progressOriginalApply(data,...args);renderProgress();return result;
};
const progressOriginalClear=clearMonthlyState;
clearMonthlyState=function(...args){cancelProgressLookup();progressState={snapshot:null,mode:'auto',cutoff:'',endDate:'',excluded:[],manual:[],temporary:[],edits:[],removedActual:[]};progressRequest++;progressLoading=false;progressVerified=false;progressRefreshPending=false;progressStatus='';return progressOriginalClear(...args);};
const progressOriginalMatch=syncStudentMatch;
syncStudentMatch=function(...args){
    const result=progressOriginalMatch(...args);
    if(currentTab!=='progress'&&!progressBound()){progressContext='';progressVerified=false;}
    renderProgress();return result;
};
progressEl('studentName').addEventListener('compositionstart',()=>{if(currentTab==='progress')renderProgress();});
const progressOriginalAuth=handleStaffAuthState;
handleStaffAuthState=async function(event){progressRequest++;progressLoading=false;if(!event.user || (previousStaffUid && event.user.uid!==previousStaffUid)){progressState={snapshot:null,mode:'auto',cutoff:'',endDate:'',excluded:[],manual:[],temporary:[],edits:[],removedActual:[]};progressVerified=false;progressRefreshPending=false;}return progressOriginalAuth(event);};
const progressOriginalSaveUi=updateServerSaveModeUi;
updateServerSaveModeUi=function(){progressOriginalSaveUi();if(currentTab==='progress'&&!progressDraftReady())document.querySelectorAll('[onclick^="saveServerRecord("]').forEach(b=>{b.disabled=true;b.title='최신 수업을 조회한 뒤 초안을 저장하세요.';});};
for(const name of ['saveServerRecord','downloadImage','copyGeneratedText']){
    const original=window[name];window[name]=function(...args){if(currentTab==='progress'&&!(name==='saveServerRecord'?progressDraftReady():progressReady())){progressStatus='수업을 조회하고 미확인 금액·시간을 해결한 뒤 저장하거나 복사해 주세요.';renderProgress();return;}return original(...args);};
}
