// Presentation for the existing forecast state. No source lessons are mutated.
(function () {
    const el = id => document.getElementById(id);
    const make = (tag, cls, text) => { const n=document.createElement(tag); n.className=cls; if(text!==undefined)n.textContent=text; return n; };
    const icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-13 4h3m2 0h3"/></svg>';
    let editing='', rangeContext='';
    const dateLabel = date => date ? `${Number(date.slice(5,7))}월 ${Number(date.slice(8))}일 (${'일월화수목금토'[ProgressCore.dayOfWeek(date)]})` : '날짜 선택';
    const range = el('progressCutoff').closest('.progress-range');
    for(const id of ['progressCutoff','progressEnd'])el(id).parentElement.hidden=true;
    range.classList.add('planner-range');
    const buttons={};
    for(const [key,label] of [['start','시작일'],['end','종료일']]){
        const b=make('button','planner-date-trigger'); b.type='button'; b.id='planner-'+key;
        b.innerHTML=`${icon}<span><small>${label}</small><strong></strong></span>`;
        b.setAttribute('aria-controls','plannerRangeCalendar'); b.setAttribute('aria-expanded','false');
        b.onclick=()=>{editing=editing===key?'':key;renderRange(true);};
        buttons[key]=b;range.append(b);
    }
    const calendar=make('section','planner-range-calendar');calendar.id='plannerRangeCalendar';calendar.hidden=true;
    calendar.setAttribute('aria-label','예상 수업 기간 선택');range.after(calendar);
    const templateSelect=el('progressTemplate');templateSelect.parentElement.hidden=true;
    el('progressTemplateInfo').hidden=true;
    const cards=make('div','planner-templates'); cards.id='plannerTemplates';cards.setAttribute('role','group');cards.setAttribute('aria-label','추가할 기준 수업');
    const title=make('h4','planner-section-title','추가할 수업');templateSelect.parentElement.before(title,cards);
    const dateNote=el('progressTemplateInfo').nextElementSibling;dateNote.textContent='수업을 선택하고 아래 달력에서 날짜를 눌러 추가하세요.';
    const selection=make('p','planner-selection'); selection.id='plannerSelection';selection.setAttribute('role','status');el('progressDates').after(selection);

    function renderRange(focus=false){
        const context=progressContext;
        if(rangeContext!==context){rangeContext=context;editing='';}
        const bound=progressBound(),start=progressState.cutoff,end=progressState.endDate;
        for(const [key,b] of Object.entries(buttons)){
            b.querySelector('strong').textContent=dateLabel(key==='start'?start:end);
            b.setAttribute('aria-expanded',String(editing===key));b.disabled=!bound||progressLoading;
        }
        calendar.hidden=!bound||!editing;calendar.replaceChildren();if(calendar.hidden)return;
        const head=make('div','planner-calendar-head');
        head.append(make('strong','',progressMonth().replace('-','년 ')+'월'));
        const close=make('button','planner-close','닫기');close.type='button';close.onclick=()=>{const key=editing;editing='';renderRange();buttons[key].focus();};head.append(close);calendar.append(head);
        const tabs=make('div','planner-range-tabs');
        for(const [key,label] of [['start','시작일 선택'],['end','종료일 선택']]){
            const b=make('button','',label);b.type='button';b.setAttribute('aria-pressed',String(editing===key));b.onclick=()=>{editing=key;renderRange(true);};tabs.append(b);
        }
        calendar.append(tabs);
        const chosen=editing==='start'?start:end;
        calendar.append(FeeSelectionUI.calendar({month:progressMonth(),selected:chosen,from:start,until:end,min:editing==='end'?start:'',suffix:editing==='start'?'시작일':'종료일',disabled:progressLoading,onSelect:date=>{
                if(editing==='start'){editing='end';setProgressCutoff(date);renderRange(true);}
                else {editing='';setProgressEnd(date);buttons.end.focus();}
        }}));
        calendar.append(make('p','planner-calendar-hint',editing==='start'?'예상 수업을 시작할 날짜를 선택하세요.':'마지막 수업일까지 포함됩니다. 종료일을 선택하세요.'));
        const all=make('button','planner-month-action','이달 전체 선택');all.type='button';all.onclick=()=>{
            editing='';progressState.rangeExplicit=true;progressState.cutoff=progressMonth()+'-01';progressState.endDate=ProgressCore.monthEnd(progressMonth());renderProgress();buttons.start.focus();
        };calendar.append(all);
        if(focus)calendar.querySelector('.planner-day[tabindex="0"]')?.focus();
    }
    calendar.addEventListener('keydown',event=>{
        if(event.key==='Escape'){event.preventDefault();const key=editing;editing='';renderRange();buttons[key]?.focus();}
    });
    el('progressDates').addEventListener('keydown',FeeSelectionUI.calendarKeys);
    function render(){
        renderRange();if(!progressBound()){cards.replaceChildren();return;}
        const result=progressResult(),select=el('progressTemplate');
        FeeSelectionUI.renderCards(cards,result.templates.map(r=>({id:r.id,...FeeCalendarCore.info(r.className,r.teacher),time:`${r.start}–${r.end}`,hours:r.minutes===null?null:r.minutes/60,amount:r.amount,source:(r.sourceMonth||r.date.slice(0,7)).replace('-','년 ')+'월 기준',selected:r.id===select.value,disabled:progressLoading,onSelect:()=>{select.value=r.id;renderProgressDates();}})));
        if(!result.templates.length)cards.append(make('p','ui-help','기준 수업이 없습니다. 달력의 + 버튼으로 수업을 직접 추가하세요.'));
        const selected=result.templates.find(r=>r.id===select.value);
        const rows=selected?result.predicted.filter(r=>r.templateId===selected.id||r.id.startsWith(selected.id+'@')||selected.aliases?.some(id=>r.id.startsWith(id+'@'))):[];
        selection.textContent=selected?`${parseSubjectInfo(selected.className).mainName||selected.className} 선택 ${rows.length}회 · ${rows.some(r=>r.amount===null)?'금액 확인 필요':progressMoney(rows.reduce((sum,r)=>sum+r.amount,0))}`:'';
        for(const b of el('progressDates').querySelectorAll('button')){
            b.disabled=b.disabled||progressLoading;
            b.classList.toggle('is-selected',b.getAttribute('aria-pressed')==='true');
            b.title=b.disabled?'기간 밖이거나 입력 수업과 겹치는 날짜입니다.':b.getAttribute('aria-pressed')==='true'?'선택 취소':'선택한 수업 추가';
        }
    }
    window.FeePlanner={render};
})();
