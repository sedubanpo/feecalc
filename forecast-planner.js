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
        const grid=make('div','planner-grid');calendar.append(grid);
        for(const d of '일월화수목금토')grid.append(make('span','planner-weekday',d));
        for(let i=0;i<ProgressCore.dayOfWeek(progressMonth()+'-01');i++)grid.append(make('span',''));
        const chosen=editing==='start'?start:end;
        for(let day=1;day<=ProgressCore.daysInMonth(progressMonth());day++){
            const date=progressMonth()+'-'+String(day).padStart(2,'0'),b=make('button','planner-day',String(day));b.type='button';b.dataset.date=date;
            b.classList.toggle('in-range',date>=start&&date<=end);b.classList.toggle('range-edge',date===start||date===end);
            b.setAttribute('aria-label',`${date} ${editing==='start'?'시작일':'종료일'}`);b.setAttribute('aria-pressed',String(date===chosen));
            b.disabled=progressLoading||(editing==='end'&&date<start);b.tabIndex=date===chosen?0:-1;
            b.onclick=()=>{
                if(editing==='start'){editing='end';setProgressCutoff(date);renderRange(true);}
                else {editing='';setProgressEnd(date);buttons.end.focus();}
            };
            grid.append(b);
        }
        calendar.append(make('p','planner-calendar-hint',editing==='start'?'예상 수업을 시작할 날짜를 선택하세요.':'마지막 수업일까지 포함됩니다. 종료일을 선택하세요.'));
        const all=make('button','planner-month-action','이달 전체 선택');all.type='button';all.onclick=()=>{
            editing='';progressState.rangeExplicit=true;progressState.cutoff=progressMonth()+'-01';progressState.endDate=ProgressCore.monthEnd(progressMonth());renderProgress();buttons.start.focus();
        };calendar.append(all);
        if(focus)calendar.querySelector('.planner-day[tabindex="0"]')?.focus();
    }
    function calendarKeys(event){
        const b=event.target.closest('button');if(!b)return;
        const host=b.closest('.planner-grid,#progressDates');if(!host)return;
        const all=[...host.querySelectorAll('button')],at=all.indexOf(b);
        let next=event.key==='ArrowRight'?at+1:event.key==='ArrowLeft'?at-1:event.key==='ArrowDown'?at+7:event.key==='ArrowUp'?at-7:event.key==='Home'?0:event.key==='End'?all.length-1:null;
        if(next===null)return;event.preventDefault();next=Math.max(0,Math.min(all.length-1,next));
        const step=next>=at?1:-1;while(all[next]?.disabled)next+=step;
        if(all[next]){all.forEach(x=>x.tabIndex=-1);all[next].tabIndex=0;all[next].focus();}
    }
    calendar.addEventListener('keydown',event=>{
        if(event.key==='Escape'){event.preventDefault();const key=editing;editing='';renderRange();buttons[key]?.focus();}else calendarKeys(event);
    });
    el('progressDates').addEventListener('keydown',calendarKeys);
    function render(){
        renderRange();cards.replaceChildren();if(!progressBound())return;
        const result=progressResult(),select=el('progressTemplate'),focusId=document.activeElement?.dataset.templateId;
        for(const r of result.templates){
            const info=parseSubjectInfo(r.className),b=make('button','planner-template');b.type='button';b.dataset.templateId=r.id;
            const chosen=r.id===select.value;b.setAttribute('aria-pressed',String(chosen));b.disabled=progressLoading;
            const top=make('span','planner-template-top'),name=make('strong','',info.mainName||r.className);
            top.append(name,make('span','planner-template-check',chosen?'선택됨':'선택'));
            b.append(top,make('span','planner-template-teacher',`${r.teacher||'강사 미지정'} · ${r.className.split('-')[1]?.split('(')[0]||'수업'}`));
            const facts=make('span','planner-template-facts');facts.append(make('span','',`${r.start}–${r.end}`),make('strong','',progressMoney(r.amount)));
            b.append(facts,make('span','planner-template-source',`${r.minutes===null?'시간 확인 필요':r.minutes/60+'시간'} · ${(r.sourceMonth||r.date.slice(0,7)).replace('-','년 ')}월 기준 · 회당 금액`));
            b.onclick=()=>{select.value=r.id;renderProgressDates();};cards.append(b);
        }
        if(!result.templates.length)cards.append(make('p','ui-help','기준 수업이 없습니다. 달력의 + 버튼으로 수업을 직접 추가하세요.'));
        if(focusId)[...cards.children].find(b=>b.dataset.templateId===focusId)?.focus();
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
