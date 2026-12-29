(()=>{
    const core=FeeSynchroCore,el=id=>document.getElementById('synchro'+id);
    const dialog=el('Dialog'),tag=el('Tag'),apply=el('Apply'),status=el('Status'),hint=el('Hint');
    const month=()=>document.getElementById('targetYear').value+'-'+document.getElementById('targetMonth').value.padStart(2,'0');
    const money=n=>n===null?'단가 확인':n.toLocaleString('ko-KR')+'원';
    const amount=n=>(n>0?'+':'')+money(n);
    const context=()=>JSON.stringify([staffAuthEpoch,matchedStudent()?.id,month(),currentTab]);
    const button=document.getElementById('btn-synchro');
    let epoch=0,scope=null,model=null;
    function current(request){
        return request===epoch&&dialog.open&&scope?.key===context();
    }
    function node(tag,cls,value){
        const item=document.createElement(tag);item.className=cls;item.textContent=value;return item;
    }
    function busy(loading){
        dialog.setAttribute('aria-busy',String(loading));
        el('Query').disabled=loading;tag.disabled=loading||!tag.options.length;
        el('Review').inert=loading;el('FindRate').disabled=loading;apply.disabled=loading;
    }
    function clear(){
        epoch++;model=null;el('Review').hidden=true;
        for(const name of ['Status','Calendar','Exceptions','Prices','Lessons','Totals','Hint'])el(name).replaceChildren();
        apply.disabled=true;
    }
    function close(){
        clear();scope=null;tag.replaceChildren();el('Who').textContent='';
    }
    dialog.addEventListener('close',close);
    document.addEventListener('feecalc-auth-change',()=>{if(dialog.open)dialog.close();el('FundsStatus').textContent='';});
    el('Cancel').onclick=()=>dialog.close();
    function open(){
        const student=matchedStudent();
        if(!student){
            const input=document.getElementById('studentName');input.focus();input.select();
            input.setCustomValidity('등록 학생을 선택한 뒤 싱크로에스 시간표를 불러오세요.');
            input.reportValidity();input.setCustomValidity('');
            return;
        }
        scope={key:context(),studentId:student.id,month:month()};
        el('Who').textContent=[student.name,[student.school,student.grade].filter(Boolean).join(' '),FeeMonthPicker.format(scope.month)+' 선납'].filter(Boolean).join(' · ');
        apply.textContent=Number(scope.month.slice(5))+'월 선납 계산에 반영';
        const source=FeeCalendar.synchro();
        dialog.showModal();
        query(source?.studentId===scope.studentId&&source.month===scope.month?source.tagId:'');
    }
    button.onclick=open;el('Open').onclick=open;el('Reload').onclick=open;
    tag.onchange=()=>query(tag.value);
    el('Query').onclick=()=>query(tag.value);
    function errorMessage(e){
        return e instanceof TypeError||e.name==='TimeoutError'?'시간표 또는 정산 서버에 연결하지 못했습니다. 다시 시도해 주세요.':[e.message,FeeFinancialSources.recovery(e.message)].filter(Boolean).join(' ');
    }
    async function query(tagId){
        if(model?.tag)scope.preview=model;
        clear();busy(true);
        const request=epoch;
        status.textContent='학생 시간표를 조회하고 있습니다.';
        try{
            const args={studentId:scope.studentId,month:scope.month,tagId};
            const data=await getSupabaseClient().synchroMonth(args);
            if(!current(request))return;
            model=core.read(data,args);
            model.revision=JSON.stringify([data.tag,data.lessons]);
            tag.replaceChildren(...model.tags.map(t=>new Option(t.name,t.id)));
            if(!model.tag){
                tag.prepend(new Option('태그 선택',''));tag.value='';tag.options[0].disabled=true;
                status.textContent='이 달에 사용할 시간표 태그를 선택하세요.';return;
            }
            tag.value=model.tag.id;
            const previous=FeeCalendar.synchro();
            const sameDraft=previous?.studentId===scope.studentId&&previous.month===scope.month&&previous.tagId===model.tag.id;
            const preview=scope.preview?.tag.id===model.tag.id?scope.preview:null;
            // Refreshing a reviewed week must never silently broaden the bill to a month.
            if(preview?.revision===model.revision)model=preview;
            else if(preview?preview.mode==='week':sameDraft&&previous.mode==='week'){
                model.mode='week';
                const selected=preview?.selectedWeeks||new Set(Array.isArray(previous?.weeks)?previous.weeks:[]);
                for(const w of model.weeks)if(w.lessons.length&&selected.has(w.number))model.selectedWeeks.add(w.number);
            }
            const count=model.lessons.length,days=FeeCalendarCore.daysInMonth(scope.month)-model.emptyDays.length;
            status.textContent=count?`월 전체 ${days}일 · 수업 ${count}건 · ${core.duration(model.monthMinutes)} · 수업 없음 ${model.emptyDays.length}일`:
                '이 달에 등록된 수업이 없습니다. 계산 월과 시간표 태그를 확인하세요.';
            render();el('Review').hidden=false;
            dialog.querySelector('.synchro-content').scrollTop=0;
        }catch(e){
            if(current(request))status.textContent=errorMessage(e);
        }finally{
            if(request===epoch){
                busy(false);apply.disabled=true;
                if(!current(request))dialog.close();
                else if(model?.tag)update();
            }
        }
    }
    function renderCalendar(){
        const calendar=el('Calendar'),heading=node('div','synchro-week-head','');
        for(const label of ['주차','월','화','수','목','금','토','일','시간표'])heading.append(node('span','',label));
        calendar.append(heading);
        for(const w of model.weeks){
            const line=node('label','synchro-week-row',''),title=node('span','synchro-week-title','');
            const box=document.createElement('input');box.type='checkbox';box.value=w.number;
            box.checked=model.selectedWeeks.has(w.number);
            const summary=w.lessons.length?`${w.lessons.length}건 · ${core.duration(w.minutes)}`:'수업 없음';
            box.setAttribute('aria-label',`${w.number}주차 ${w.first}일부터 ${w.last}일까지 ${summary}`);
            box.onchange=()=>{
                if(box.checked)model.selectedWeeks.add(w.number);else model.selectedWeeks.delete(w.number);
                update();
            };
            title.append(box,node('b','',w.number+'주'));line.append(title);
            const monday=w.first-(FeeCalendarCore.weekday(scope.month,w.first)+6)%7;
            for(let day=monday;day<monday+7;day++){
                const cell=node('span','synchro-date','');
                if(day>=w.first&&day<=w.last){
                    const rows=w.lessons.filter(row=>Number(row.date.slice(-2))===day);
                    cell.textContent=day;
                    cell.classList.add(!rows.length?'no-class':rows.some(row=>row.review)?'review-date':'class-date');
                    const title=rows.map(row=>`${row.start}–${row.end} ${model.groups[row.group].subject} ${row.labels.join(' ')}`.trim()).join(', ');
                    cell.title=day+'일 · '+(title||'수업 없음');
                    cell.setAttribute('aria-label',cell.title);
                }
                line.append(cell);
            }
            line.append(node('span','synchro-week-count',summary));calendar.append(line);
        }
    }
    for(const mode of ['Month','Week']){
        el(mode).onclick=()=>{model.mode=mode.toLowerCase();update();};
    }
    function render(){
        renderCalendar();
        for(const g of model.groups){
            const title=`${g.subject} · ${g.teacher} · ${g.type} · ${core.duration(g.length)}`;
            const line=node('div','synchro-price',''),head=node('div','synchro-condition','');
            head.append(node('strong','',title),node('span','synchro-amount',''));
            const unit=document.createElement('select');
            unit.setAttribute('aria-label',title+' 단가 기준');
            unit.append(new Option('회당','perClass'),new Option('시간당','perHour'));
            unit.value=g.rateMode;
            const input=document.createElement('input');input.value=g.rate;
            input.inputMode='numeric';input.maxLength=11;input.autocomplete='off';input.placeholder='단가 입력';input.setAttribute('aria-label',title+' 단가(원)');
            const preset=document.createElement('select');
            preset.setAttribute('aria-label',title+' 등록 단가');
            const prices=rateLibrary.filter(item=>item.type===g.type);
            preset.append(new Option('등록 단가',''),...prices.map((item,j)=>new Option(`${item.unit==='perHour'?'시간당':'회당'} ${money(item.amount)}`,String(j))));
            preset.hidden=!prices.length;
            const refresh=()=>{
                const value=input.value.trim();
                g.rate=/^\d{1,3}(,\d{3})+$/.test(value)?value.replaceAll(',',''):value;
                g.rateMode=unit.value;update();
            };
            preset.onchange=()=>{
                if(!preset.value)return;
                const item=prices[Number(preset.value)];
                input.value=item.amount;unit.value=item.unit;refresh();
            };
            input.oninput=unit.onchange=()=>{preset.value='';refresh();};
            line.append(head,preset,unit,input,node('span','','원'));el('Prices').append(line);
        }
        for(const row of model.lessons){
            const group=model.groups[row.group],day=Number(row.date.slice(-2));
            const label=node('label',row.review?'synchro-lesson needs-review':'synchro-lesson','');
            const box=document.createElement('input');box.type='checkbox';box.checked=row.selected;
            box.onchange=()=>{row.selected=box.checked;update();};
            const detail=node('span','synchro-detail',`${group.subject} · ${group.teacher} · ${group.type}`);
            if(row.labels.length)detail.append(node('small','',row.labels.join(' · ')));
            label.append(box,node('strong','',`${day}일(${'일월화수목금토'[FeeCalendarCore.weekday(scope.month,day)]})`),
                node('span','synchro-time',row.start+'–'+row.end),detail,node('span','synchro-amount',''));
            el('Lessons').append(label);
        }
    }
    function missingPrice(){
        return el('Prices').querySelector('[data-missing] input');
    }
    el('FindRate').onclick=()=>{
        const input=missingPrice();
        input?.scrollIntoView({block:'center'});input?.focus({preventScroll:true});
    };
    function update(){
        const result=core.calculate(model),weekly=model.mode==='week';
        el('Month').setAttribute('aria-pressed',String(!weekly));
        el('Week').setAttribute('aria-pressed',String(weekly));
        el('PeriodHelp').textContent=weekly?'선납할 주를 모두 고르세요. 이월·수납은 계산 월 전체를 기준으로 반영합니다.':
            '수업일만 선납액에 포함합니다. 회색 날짜에는 수업이 없습니다.';
        const calendar=el('Calendar');
        calendar.dataset.mode=model.mode;
        for(const w of model.weeks){
            const line=calendar.children[w.number];
            const box=line.querySelector('input');
            box.hidden=!weekly;box.disabled=!weekly||!w.lessons.length;
            line.classList.toggle('included',weekly&&model.selectedWeeks.has(w.number));
        }
        const counts=model.groups.map(()=>0),visible=new Set();
        let review=0;
        model.lessons.forEach((r,i)=>{
            const line=el('Lessons').children[i];
            line.hidden=!core.inPeriod(model,r);
            const box=line.querySelector('input');
            box.checked=!line.hidden&&r.selected;
            if(line.hidden)return;
            visible.add(r.group);
            if(r.review)review++;
            if(r.selected)counts[r.group]++;
            line.querySelector('.synchro-amount').textContent=r.selected?amount(core.charge(model.groups[r.group])):'제외';
        });
        el('Details').hidden=!visible.size;
        el('Exceptions').textContent=review?`결석·수업 불가·시간 충돌 표시가 있는 ${review}건은 기본 선택에서 뺐습니다. 날짜별 수업에서 확인하세요.`:'';
        el('Exceptions').hidden=!review;
        model.groups.forEach((g,i)=>{
            const line=el('Prices').children[i],charge=core.charge(g);
            line.hidden=!visible.has(i);
            line.toggleAttribute('data-missing',counts[i]>0&&charge===null);
            line.querySelector('.synchro-amount').textContent=counts[i]?`${counts[i]}회 · ${amount(charge===null?null:counts[i]*charge)}`:'제외';
        });
        el('Toggle').textContent=result.count?'전체 해제':'일반 수업 선택';
        el('Toggle').disabled=!result.count&&model.lessons.every(r=>!core.inPeriod(model,r)||r.review);
        const needPrice=!!missingPrice();
        el('FindRate').hidden=!needPrice;
        el('Totals').replaceChildren(node('span','',`선택 ${result.days}일 · ${result.count}건 · ${core.duration(result.minutes)||'0분'}`),
            node('strong','',!result.count||needPrice?'':result.subtotal===null?'수업 확인 필요':'수업료 소계 '+money(result.subtotal)));
        hint.textContent=!model.lessons.length?'수업이 없어 기존 계산을 유지합니다.':
            result.issue||'선택형 수업과 제외일을 교체하고 할인·이월·초과금·기수납액을 반영합니다.';
        apply.disabled=!!result.issue;
    }
    el('Toggle').onclick=()=>{
        const rows=model.lessons.filter(r=>core.inPeriod(model,r));
        const deselect=rows.some(r=>r.selected);
        for(const r of rows)r.selected=!deselect&&!r.review;
        update();
    };
    apply.onclick=async()=>{
        const request=epoch;
        if(!current(request)){dialog.close();return;}
        const result=core.calculate(model);
        if(result.issue)return;
        const existing=[...document.querySelectorAll('#selectList .select-row')].some(row=>
            row.querySelector('.sub-name').value||row.querySelector('.sub-rate').value||row.querySelector('.sub-hours').value||
            selectRowDates[row.id.slice(5)]?.size||row.dataset.schedule&&row.dataset.schedule!=='{}');
        if((existing||excludedDates.size)&&!confirm('기존 선택형 수업과 공통 제외일을 교체할까요? 저장된 기록과 싱크로에스 원본은 그대로 유지됩니다.'))return;
        const source={studentId:scope.studentId,month:scope.month,tagId:model.tag.id,tagName:model.tag.name,
            mode:model.mode,weeks:result.weeks,emptyDays:model.emptyDays};
        busy(true);hint.textContent='시간표 변경 여부를 확인하고 있습니다.';
        try{
            const latest=await getSupabaseClient().synchroMonth({studentId:source.studentId,month:source.month,tagId:source.tagId});
            if(!current(request)){if(request===epoch)dialog.close();return;}
            core.read(latest,source);
            if(latest.chooseTag||model.revision!==JSON.stringify([latest.tag,latest.lessons])){
                busy(false);apply.disabled=true;el('Review').inert=true;el('FindRate').hidden=true;
                hint.textContent='검토 중 원본 시간표가 변경되었습니다. 다시 조회한 뒤 수업을 확인하세요.';
                el('Query').focus();return;
            }
            hint.textContent='이월·초과금과 데스크 수납을 확인하고 있습니다.';
            const ok=await FeeFinancialAuto.applyReviewed(()=>current(request),()=>FeeCalendar.importSynchro(source,result.rows));
            if(!ok)throw Error('학생·월 또는 조회 상태가 바뀌었습니다. 시간표를 다시 조회하세요.');
            dialog.close();
            setServerRecordStatus(`${FeeMonthPicker.format(source.month)} ${core.periodLabel(source)}에서 ${result.count}건을 반영했습니다. 선택형에서 선납액을 확인하세요.`,'success');
            el('Reload').focus({preventScroll:true});
        }catch(e){
            if(current(request)){busy(false);hint.textContent=errorMessage(e);}
            else if(request===epoch)dialog.close();
        }
    };
    el('Funds').onclick=async()=>{
        const source=FeeCalendar.synchro(),key=context();
        if(source?.studentId!==matchedStudent()?.id||source.month!==month())return;
        el('Funds').disabled=true;el('FundsStatus').textContent='잔액·수납 조회 중…';
        try{
            const ok=await FeeFinancialAuto.applyReviewed(()=>key===context()&&source===FeeCalendar.synchro(),()=>{});
            if(key===context())el('FundsStatus').textContent=ok?'잔액·수납을 확인했습니다.':'다시 확인해 주세요.';
        }catch(e){if(key===context())el('FundsStatus').textContent=errorMessage(e);}
        finally{el('Funds').disabled=false;}
    };
})();
