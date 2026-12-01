// Shared date and lesson choices. Inputs remain the calculator's source of truth.
(() => {
    const make=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=text;return n;};
    const icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18"/></svg>';
    const weekday=date=>new Date(date+'T12:00:00').getDay();
    const label=date=>date?`${date.slice(0,4)!==currentMonth().slice(0,4)?date.slice(0,4)+'년 ':''}${Number(date.slice(5,7))}월 ${Number(date.slice(8))}일 (${'일월화수목금토'[weekday(date)]})`:'날짜 선택';
    const currentMonth=()=>`${document.getElementById('targetYear').value}-${String(document.getElementById('targetMonth').value).padStart(2,'0')}`;
    const context=()=>`${getCurrentStudentName()}|${matchedStudent()?.id||''}|${currentMonth()}|${currentTab}`;
    const instances=new WeakMap();let opened=null,sequence=0;
    function calendarKeys(event){
        const button=event.target.closest('button[data-date]');if(!button)return;
        const host=button.closest('.planner-grid,#progressDates');if(!host)return;
        const buttons=[...host.querySelectorAll('button[data-date]')],at=buttons.indexOf(button);
        let next=event.key==='ArrowRight'?at+1:event.key==='ArrowLeft'?at-1:event.key==='ArrowDown'?at+7:event.key==='ArrowUp'?at-7:event.key==='Home'?buttons.findIndex(n=>!n.disabled):event.key==='End'?buttons.findLastIndex(n=>!n.disabled):null;
        if(next===null)return;event.preventDefault();next=Math.max(0,Math.min(buttons.length-1,next));
        const step=next>=at?1:-1;while(buttons[next]?.disabled)next+=step;
        if(buttons[next]){buttons.forEach(n=>n.tabIndex=-1);buttons[next].tabIndex=0;buttons[next].focus();}
    }
    function calendar({month,selected='',from='',until='',min='',max='',suffix='날짜',disabled=false,onSelect}){
        const grid=make('div','planner-grid fee-date-grid');grid.setAttribute('role','group');grid.setAttribute('aria-label',month+' '+suffix);
        for(const day of '일월화수목금토')grid.append(make('span','planner-weekday',day));
        for(let i=0;i<weekday(month+'-01');i++)grid.append(make('span',''));
        const count=new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate();
        for(let day=1;day<=count;day++){
            const date=month+'-'+String(day).padStart(2,'0'),button=make('button','planner-day',String(day));button.type='button';button.dataset.date=date;
            button.setAttribute('aria-label',`${date} ${suffix}`);button.setAttribute('aria-pressed',String(date===selected));
            button.classList.toggle('in-range',!!from&&date>=from&&date<=until);
            button.classList.toggle('range-edge',date===selected||date===from||date===until);
            button.disabled=disabled||!!min&&date<min||!!max&&date>max;button.tabIndex=-1;
            button.onclick=()=>onSelect(date);grid.append(button);
        }
        const focus=[...grid.querySelectorAll('button')].find(b=>b.dataset.date===selected&&!b.disabled)||grid.querySelector('button:not(:disabled)');if(focus)focus.tabIndex=0;
        grid.addEventListener('keydown',calendarKeys);return grid;
    }
    function mountDate(input){
        if(instances.has(input)){instances.get(input).sync();return instances.get(input);}
        input.hidden=true;
        const wrapper=input.parentElement,host=wrapper.closest('.fee-date-pair')||wrapper;
        const button=make('button','planner-date-trigger fee-date-trigger');button.type='button';button.id=input.id?input.id+'Trigger':'feeDateTrigger'+(++sequence);
        button.innerHTML=icon+'<span><small></small><strong></strong></span>';input.after(button);
        const panel=make('section','planner-range-calendar fee-date-panel');panel.id=button.id+'Calendar';panel.hidden=true;host.append(panel);
        button.setAttribute('aria-controls',panel.id);button.setAttribute('aria-expanded','false');
        let month='',openContext='';
        const close=(focus=false)=>{panel.hidden=true;button.setAttribute('aria-expanded','false');if(opened===api)opened=null;if(focus&&button.isConnected)button.focus();};
        const sync=()=>{
            button.querySelector('small').textContent=input.dataset.calendarLabel;
            button.querySelector('strong').textContent=label(input.value);
            button.disabled=input.disabled;
            if(!panel.hidden&&(openContext!==context()||input.disabled))close();
        };
        function render(focus=false){
            panel.replaceChildren();panel.setAttribute('aria-label',input.dataset.calendarLabel+' 선택');
            const head=make('div','planner-calendar-head'),nav=make('div','fee-month-navigation');
            for(const delta of [-1,1]){
                const date=new Date(Number(month.slice(0,4)),Number(month.slice(5))-1+delta,1),target=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;
                const arrow=make('button','fee-month-arrow');arrow.type='button';arrow.setAttribute('aria-label',delta<0?'달력 이전 달':'달력 다음 달');
                arrow.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="${delta<0?'m14 6-6 6 6 6':'m10 6 6 6-6 6'}"/></svg>`;
                arrow.disabled=target<(input.min||'2000-01-01').slice(0,7)||target>(input.max||'2099-12-31').slice(0,7);
                arrow.onclick=()=>{month=target;render(true);};
                if(delta===1){const title=make('strong','',month.replace('-','년 ')+'월');title.setAttribute('aria-live','polite');nav.append(title);}nav.append(arrow);
            }
            const dismiss=make('button','planner-close','닫기');dismiss.type='button';dismiss.onclick=()=>close(true);head.append(nav,dismiss);panel.append(head);
            panel.append(calendar({month,selected:input.value,min:input.min,max:input.max,suffix:input.dataset.calendarLabel,onSelect:date=>{
                if(openContext!==context()||input.disabled){close();return;}
                input.value=date;close(true);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));sync();
            }}));
            if(focus)panel.querySelector('[tabindex="0"]')?.focus();
        }
        const api={sync,close,button};instances.set(input,api);
        button.onclick=()=>{
            if(!panel.hidden){close();return;}opened?.close();openContext=context();month=(input.value||currentMonth()+'-01').slice(0,7);
            month=month<(input.min||'2000-01').slice(0,7)?input.min.slice(0,7):month>(input.max||'2099-12').slice(0,7)?input.max.slice(0,7):month;
            opened=api;panel.hidden=false;button.setAttribute('aria-expanded','true');render(true);
        };
        panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);}});
        input.closest('dialog')?.addEventListener('close',()=>close());input.addEventListener('change',sync);sync();return api;
    }
    function mountDates(root=document){root.querySelectorAll('input[data-calendar-label]').forEach(mountDate);}
    function syncCutoff(){
        const input=document.getElementById('selectCutoffDate'),day=document.getElementById('selectCutoffDay'),month=currentMonth();
        input.min=month+'-01';input.max=ProgressCore.monthEnd(month);
        input.value=month+'-'+String(Math.min(Number(input.max.slice(8)),Math.max(1,Number(day.value)||15))).padStart(2,'0');mountDate(input);
    }
    function lessonCard({id,subject,teacher='',type='',time='',hours,amount,unit='회당',source='',selected=false,disabled=false,onSelect}){
        const card=make('button','planner-template fee-lesson-card');card.type='button';card.dataset.choiceId=String(id);card.setAttribute('aria-pressed',String(selected));card.disabled=disabled;
        const top=make('span','planner-template-top');top.append(make('strong','',subject),make('span','planner-template-check',selected?'선택됨':'선택'));card.append(top);
        if(teacher||type)card.append(make('span','planner-template-teacher',[teacher,type].filter(Boolean).join(' · ')));
        const facts=make('span','planner-template-facts');
        if(time||hours!==undefined)facts.append(make('span','',time||(hours===null?'시간 확인 필요':hours+'시간')));
        if(amount!==undefined)facts.append(make('strong','',amount===null?'금액 확인 필요':Number(amount).toLocaleString('ko-KR')+'원'));
        if(facts.children.length)card.append(facts);
        const detail=[time&&hours!==undefined?(hours===null?'시간 확인 필요':hours+'시간'):'',source,amount!==undefined?unit+' 금액':''].filter(Boolean).join(' · ');
        if(detail)card.append(make('span','planner-template-source',detail));card.onclick=onSelect;return card;
    }
    function renderCards(host,choices){
        const focus=host.contains(document.activeElement)?document.activeElement.dataset.choiceId:null;
        host.replaceChildren(...choices.map(lessonCard));
        if(focus!==null)[...host.children].find(n=>n.dataset.choiceId===focus)?.focus({preventScroll:true});
    }
    window.FeeSelectionUI={calendar,calendarKeys,mountDate,mountDates,syncCutoff,lessonCard,renderCards};
})();
