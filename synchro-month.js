(()=>{
    const core=FeeSynchroCore,el=id=>document.getElementById('synchro'+id);
    const dialog=el('Dialog'),tag=el('Tag'),apply=el('Apply'),status=el('Status'),hint=el('Hint');
    const month=()=>document.getElementById('targetYear').value+'-'+document.getElementById('targetMonth').value.padStart(2,'0');
    const money=n=>n===null?'단가 확인':n.toLocaleString('ko-KR')+'원';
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
        el('Review').inert=loading;apply.disabled=loading;
    }
    function clear(){
        epoch++;model=null;el('Review').hidden=true;
        for(const name of ['Status','Prices','Lessons','Totals','Hint'])el(name).replaceChildren();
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
            setServerRecordStatus('월별 시간표를 불러오려면 학생 이름을 입력한 뒤 명부에서 등록 학생을 선택하세요.','warning');
            const input=document.getElementById('studentName');input.focus();input.select();
            input.setCustomValidity('등록 학생을 선택하고 계산 월을 확인한 뒤 월별 시간표를 눌러 주세요.');
            input.reportValidity();input.setCustomValidity('');
            return;
        }
        scope={key:context(),studentId:student.id,month:month()};
        el('Who').textContent=[student.name,student.school,scope.month.replace('-','년 ')+'월'].filter(Boolean).join(' · ');
        const source=FeeCalendar.synchro();
        dialog.showModal();
        query(source?.studentId===scope.studentId&&source.month===scope.month?source.tagId:'');
    }
    button.onclick=open;el('Reload').onclick=open;
    tag.onchange=()=>query(tag.value);
    el('Query').onclick=()=>query(tag.value);
    function errorMessage(e){
        return e instanceof TypeError||e.name==='TimeoutError'?'시간표 또는 정산 서버에 연결하지 못했습니다. 다시 시도해 주세요.':[e.message,FeeFinancialSources.recovery(e.message)].filter(Boolean).join(' ');
    }
    async function query(tagId){
        clear();busy(true);
        const request=epoch;
        status.textContent='월별 시간표를 조회하고 있습니다.';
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
            if(!model.lessons.length){status.textContent='이 학생과 월에 등록된 수업이 없습니다. 시간표 태그를 확인하세요.';return;}
            const count=model.lessons.length,days=new Set(model.lessons.map(r=>r.date)).size;
            const mins=model.lessons.reduce((sum,r)=>sum+model.groups[r.group].length,0);
            status.textContent=`${days}일 · 수업 ${count}건 · ${core.duration(mins)}`;
            render();el('Review').hidden=false;
            dialog.querySelector('.synchro-content').scrollTop=0;
        }catch(e){
            if(current(request))status.textContent=errorMessage(e);
        }finally{
            if(request===epoch){
                busy(false);apply.disabled=true;
                if(!current(request))dialog.close();
                else if(model?.lessons?.length)update();
            }
        }
    }
    function render(){
        for(const g of model.groups){
            const title=`${g.subject} · ${g.teacher} · ${g.type} · ${core.duration(g.length)}`;
            const line=node('div','synchro-price',''),head=node('div','synchro-condition','');
            head.append(node('strong','',title),node('span','synchro-amount',''));
            const unit=document.createElement('select');
            unit.setAttribute('aria-label',title+' 단가 기준');
            unit.append(new Option('회당','perClass'),new Option('시간당','perHour'));
            const input=document.createElement('input');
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
    function update(){
        const result=core.calculate(model);
        const counts=model.groups.map(()=>0);
        model.lessons.forEach((r,i)=>{
            if(r.selected)counts[r.group]++;
            el('Lessons').children[i].querySelector('.synchro-amount').textContent=r.selected?money(core.charge(model.groups[r.group])):'제외';
        });
        model.groups.forEach((g,i)=>{
            const charge=core.charge(g);
            el('Prices').children[i].querySelector('.synchro-amount').textContent=counts[i]?`${counts[i]}회 · ${money(charge===null?null:counts[i]*charge)}`:'제외';
        });
        el('Toggle').textContent=result.count?'전체 해제':'일반 수업 선택';
        el('Totals').replaceChildren(node('span','',`선택 ${result.days}일 · ${result.count}건 · ${core.duration(result.minutes)||'0분'}`),
            node('strong','',result.subtotal===null?'소계 확인 필요':'수업료 소계 '+money(result.subtotal)));
        hint.textContent=result.issue||'선택형 수업과 제외일을 교체합니다. 할인·이월·초과금·데스크 수납은 계산에 반영한 뒤 확인하세요.';
        apply.disabled=!!result.issue;
    }
    el('Toggle').onclick=()=>{
        const deselect=model.lessons.some(r=>r.selected);
        model.lessons.forEach((r,i)=>{
            r.selected=!deselect&&!r.review;
            el('Lessons').children[i].querySelector('input').checked=r.selected;
        });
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
        const source={studentId:scope.studentId,month:scope.month,tagId:model.tag.id,tagName:model.tag.name};
        busy(true);hint.textContent='시간표 변경 여부를 확인하고 있습니다.';
        try{
            const latest=await getSupabaseClient().synchroMonth(source);
            if(!current(request)){if(request===epoch)dialog.close();return;}
            core.read(latest,source);
            if(latest.chooseTag||model.revision!==JSON.stringify([latest.tag,latest.lessons])){
                busy(false);apply.disabled=true;
                hint.textContent='검토 중 원본 시간표가 변경되었습니다. 다시 조회한 뒤 수업을 확인하세요.';
                el('Query').focus();return;
            }
            hint.textContent='이월·초과금과 데스크 수납을 확인하고 있습니다.';
            const ok=await FeeFinancialAuto.applyReviewed(()=>current(request),()=>FeeCalendar.importSynchro(source,result.rows));
            if(!ok)throw Error('학생·월 또는 조회 상태가 바뀌었습니다. 시간표를 다시 조회하세요.');
            dialog.close();
            setServerRecordStatus(`${source.month} 월별 시간표에서 ${result.count}건을 반영했습니다. 선택형에서 예상 금액을 확인하세요.`,'success');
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
