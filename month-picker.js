// Shared month selection. The existing calculator fields remain the source of truth.
(() => {
    const make=(tag,cls,text)=>{const node=document.createElement(tag);node.className=cls;if(text!==undefined)node.textContent=text;return node;};
    const valid=value=>/^20\d{2}-(0[1-9]|1[0-2])$/.test(value);
    const format=value=>valid(value)?`${value.slice(0,4)}년 ${Number(value.slice(5))}월`:'월 선택';
    const current=()=>{
        const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit'}).formatToParts(new Date());
        return parts.find(p=>p.type==='year').value+'-'+parts.find(p=>p.type==='month').value;
    };
    const shift=(value,delta)=>{const date=new Date(value+'-01T12:00:00Z');date.setUTCMonth(date.getUTCMonth()+delta);return date.toISOString().slice(0,7);};
    const calendarIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18"/></svg>';
    const chevron=direction=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="${direction<0?'m14 6-6 6 6 6':'m10 6 6 6-6 6'}"/></svg>`;
    const instances=new Set();let opened=null;
    function mount({host,label,read,write,hint='',context=()=>'',min='2000-01',max='2099-12'}){
        const id=host.id;
        const allowed=value=>valid(value)&&value>=min&&value<=max;
        const clamp=value=>{const month=valid(value)?value:current();return month<min?min:month>max?max:month;};
        host.classList.add('fee-month-picker');
        const title=make('span','fee-month-label',label);title.id=id+'Label';
        const bar=make('div','fee-month-bar'),trigger=make('button','fee-month-trigger');trigger.type='button';trigger.id=id+'Trigger';
        const caption=make('strong','');caption.id=id+'Value';
        trigger.innerHTML=calendarIcon;trigger.append(caption);
        const caret=make('span','fee-month-caret');caret.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>';trigger.append(caret);
        trigger.setAttribute('aria-labelledby',title.id+' '+caption.id);
        const arrow=(text,delta,cls)=>{const button=make('button',cls);button.type='button';button.setAttribute('aria-label',text);button.innerHTML=chevron(delta);return button;};
        const previous=arrow(label+' 이전 달',-1,'fee-month-step'),next=arrow(label+' 다음 달',1,'fee-month-step');
        bar.append(previous,trigger,next);
        const help=make('p','fee-month-hint');help.id=id+'Hint';help.hidden=!hint;
        if(hint)trigger.setAttribute('aria-describedby',help.id);
        const panel=make('section','fee-month-panel');panel.id=id+'Panel';panel.hidden=true;panel.setAttribute('aria-label',label+' 선택');
        trigger.setAttribute('aria-controls',panel.id);trigger.setAttribute('aria-expanded','false');
        const yearNav=make('div','fee-month-year-nav'),yearText=make('strong','');yearText.setAttribute('aria-live','polite');
        const prevYear=arrow(label+' 이전 연도',-1,'fee-month-year-step'),nextYear=arrow(label+' 다음 연도',1,'fee-month-year-step');
        yearNav.append(prevYear,yearText,nextYear);
        const grid=make('div','fee-month-grid');grid.setAttribute('role','group');
        const footer=make('div','fee-month-footer'),today=make('button','fee-month-today','이번 달'),dismiss=make('button','fee-month-dismiss','닫기');today.type=dismiss.type='button';footer.append(today,dismiss);
        panel.append(yearNav,grid,footer);host.append(title,bar,help,panel);
        let year=0,openContext='',openValue='';
        function close(focus=false){panel.hidden=true;trigger.setAttribute('aria-expanded','false');if(opened===api)opened=null;if(focus)trigger.focus({preventScroll:true});}
        function sync(){
            const value=read();caption.textContent=format(value);
            previous.disabled=!valid(value)||!allowed(shift(value,-1));next.disabled=!valid(value)||!allowed(shift(value,1));
            help.textContent=typeof hint==='function'?hint(value):hint;
            if(!panel.hidden&&(openValue!==value||openContext!==context()))close();
        }
        function select(value,focus=false){
            if(!allowed(value))return;
            if(!panel.hidden&&(openContext!==context()||openValue!==read())){close(focus);sync();return;}
            close(focus);
            // Reselecting the current month must preserve selected lesson dates and edits.
            if(read()!==value)write(value);
            sync();
        }
        function renderMonths(focusMonth){
            yearText.textContent=year+'년';prevYear.disabled=year<=Number(min.slice(0,4));nextYear.disabled=year>=Number(max.slice(0,4));
            const selected=read(),thisMonth=current();grid.setAttribute('aria-label',year+'년 월 선택');grid.replaceChildren();
            for(let month=1;month<=12;month++){
                const value=`${year}-${String(month).padStart(2,'0')}`,button=make('button','fee-month-choice');button.type='button';button.dataset.monthChoice=value;
                button.append(make('span','',month+'월'));
                if(value===selected)button.append(make('span','fee-month-check','✓'));
                button.querySelector('.fee-month-check')?.setAttribute('aria-hidden','true');
                if(value===thisMonth)button.setAttribute('aria-current','date');
                button.setAttribute('aria-label',format(value));button.setAttribute('aria-pressed',String(value===selected));button.tabIndex=-1;button.disabled=!allowed(value);
                button.onclick=()=>select(value,true);grid.append(button);
            }
            const buttons=[...grid.children],target=buttons.find(b=>!b.disabled&&b.dataset.monthChoice===(focusMonth||selected))||buttons.find(b=>!b.disabled&&b.dataset.monthChoice===thisMonth)||buttons.find(b=>!b.disabled);
            if(target){target.tabIndex=0;if(focusMonth)target.focus({preventScroll:true});}
            today.disabled=!allowed(thisMonth);today.onclick=()=>select(current(),true);
        }
        trigger.onclick=()=>{
            if(!panel.hidden){close();return;}opened?.close();sync();openContext=context();openValue=read();const initial=clamp(openValue);year=Number(initial.slice(0,4));
            opened=api;panel.hidden=false;trigger.setAttribute('aria-expanded','true');renderMonths(initial);
        };
        previous.onclick=()=>select(shift(read(),-1));next.onclick=()=>select(shift(read(),1));
        prevYear.onclick=()=>{year--;renderMonths();};nextYear.onclick=()=>{year++;renderMonths();};dismiss.onclick=()=>close(true);
        grid.addEventListener('keydown',event=>{
            const button=event.target.closest('[data-month-choice]');if(!button)return;
            const offsets={ArrowLeft:-1,ArrowRight:1,ArrowUp:-3,ArrowDown:3,PageUp:-12,PageDown:12};
            let value=event.key==='Home'?year+'-01':event.key==='End'?year+'-12':event.key in offsets?shift(button.dataset.monthChoice,offsets[event.key]):null;
            if(!value)return;event.preventDefault();value=clamp(value);year=Number(value.slice(0,4));renderMonths(value);
        });
        host.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden){event.preventDefault();event.stopPropagation();close(true);}});
        const api={host,sync,close,clamp};instances.add(api);sync();return api;
    }
    document.addEventListener('pointerdown',event=>{if(opened&&!opened.host.contains(event.target))opened.close();});
    document.addEventListener('focusin',event=>{if(opened&&!opened.host.contains(event.target))opened.close();});
    document.addEventListener('feecalc-auth-change',()=>{opened?.close();});
    const sync=()=>instances.forEach(picker=>picker.sync());
    window.FeeMonthPicker={mount,sync,format,shift};
    const year=document.getElementById('targetYear'),month=document.getElementById('targetMonth');
    mount({host:document.getElementById('calculationMonthPicker'),label:'계산 월',read:()=>`${year.value}-${String(month.value).padStart(2,'0')}`,
        context:()=>`${staffAuthEpoch}|${getCurrentStudentName()}|${currentTab}`,
        write:value=>{
            // Update the pair before notifying any calculation or source lookup listeners.
            year.value=Number(value.slice(0,4));month.value=Number(value.slice(5));
            month.dispatchEvent(new Event('change',{bubbles:true}));
        }});
    year.addEventListener('change',sync);month.addEventListener('change',sync);window.addEventListener('load',sync);
})();
