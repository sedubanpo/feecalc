// Group lightweight list rows. Load details only for the selected version.
(function(root){
    const nameKey=record=>String(record.studentName||'').trim().normalize('NFC');
    function groupRecords(records){
        const groups=new Map();
        const sorted=records.map((record,index)=>({record,index})).sort((a,b)=>(Date.parse(b.record.savedAt)||0)-(Date.parse(a.record.savedAt)||0)||a.index-b.index);
        for(const {record} of sorted){
            // This groups display names, never student identities or payloads.
            const name=nameKey(record),key=name?'name:'+name:'record:'+record.recordId;
            if(!groups.has(key))groups.set(key,{key,name:name||'학생명 없음',records:[]});
            groups.get(key).records.push(record);
        }
        return [...groups.values()];
    }
    function sameStudentMonth(a,b){
        return nameKey(a)===nameKey(b)&&String(a.studentId||'')===String(b.studentId||'')&&
            Number(a.targetYear)===Number(b.targetYear)&&Number(a.targetMonth)===Number(b.targetMonth);
    }
    const sameTime=(a,b)=>a===b||Date.parse(a)===Date.parse(b);
    function validate(record,id,expected){
        const p=record.payload;
        if(!id||record.recordId!==id||!p||typeof p!=='object'||Array.isArray(p)||!Object.keys(p).length)
            throw Error('저장본을 찾지 못했습니다. 목록을 새로고침해 주세요.');
        if(expected&&(expected.recordId!==id||nameKey(record)!==nameKey(expected)||
            !sameTime(record.savedAt,expected.savedAt)||record.totalText!==expected.totalText||
            record.currentTab!==expected.currentTab||Number(record.targetYear)!==Number(expected.targetYear)||
            Number(record.targetMonth)!==Number(expected.targetMonth)||
            (expected.payload?.studentId&&expected.payload.studentId!==p.studentId)))
            throw Error('저장본이 변경되었습니다. 창을 닫고 목록을 새로고침해 주세요.');
        if((nameKey(p)&&nameKey(record)!==nameKey(p))||(p.targetYear&&+record.targetYear!==+p.targetYear)||
            (p.targetMonth&&+record.targetMonth!==+p.targetMonth)||(p.currentTab&&record.currentTab!==p.currentTab))
            throw Error('저장본의 학생, 계산 월 또는 계산 방식이 일치하지 않습니다.');
    }
    const monthText=r=>r.targetYear&&r.targetMonth?r.targetYear+'년 '+Number(r.targetMonth)+'월':'계산 월 미상';
    const join=parts=>parts.filter(Boolean).join(' · ');
    const amountText=value=>Number.isFinite(value)?(value>0?'+':value<0?'−':'')+Math.abs(value).toLocaleString('ko-KR')+'원':'확인 필요';
    // Only the stored snapshot contributes to this view. Never hydrate the live
    // calculator or use today's data to re-price a historical total.
    function details(record){
        const p=record.payload,mode=record.currentTab,month=record.targetYear+'-'+String(record.targetMonth).padStart(2,'0');
        const lines=[];
        const add=(label,note,amount)=>lines.push({label,note,amount});
        const dated=rows=>rows.sort((a,b)=>a.day-b.day||String(a.start||'').localeCompare(b.start||'')).forEach(r=>
            add(join([r.day+'일',r.subject,r.teacher]),join([r.start,r.type,Number.isFinite(r.hours)&&Number(r.hours.toFixed(2))+'시간',r.status]),r.amount));
        if(mode==='progress'&&p.progress?.snapshot){
            const snapshot=ProgressCore.validateSnapshot(p.progress.snapshot);
            if(snapshot.month!==month||(p.studentId&&snapshot.studentId!==p.studentId))throw Error('수업 내역의 학생 또는 월이 다릅니다.');
            const savedDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(record.savedAt));
            const result=ProgressCore.calculate({...p.progress,snapshot},savedDay);
            dated([...result.actual,...result.predicted].map(r=>({
                ...FeeCalendarCore.info(r.className,r.teacher),day:Number(r.date.slice(-2)),start:r.start,
                hours:r.minutes==null?null:r.minutes/60,amount:r.amount,
                status:r.temporary?'임시':r.predicted?'예상':progressKind(r.kind)
            })));
        }else if(mode==='auto'||mode==='select'){
            dated(FeeCalendarCore.expand(p[mode+'Rows']||[],mode,month,p.excludedDates||[]));
        }else if(mode==='manual'||mode==='first'){
            for(const r of p[mode+'Rows']||[])if(r.name||r.rate){
                const rate=r.rateKnown!==false&&Number.isFinite(r.rate)?r.rate.toLocaleString('ko-KR')+'원/'+(r.rateMode==='perHour'?'시간':'회'):'단가 확인 필요';
                add(r.name||'수업',join([r.startDate,(r.time??r.hours)!=null&&(r.time??r.hours)+'시간',r.count&&r.count+'회',rate]));
            }
        }else if(mode==='history'||mode==='ai'){
            dated((p[mode+'Data']||[]).filter(r=>!r.excludeFromHistory&&+r.year===+record.targetYear&&+r.month===+record.targetMonth)
                .map(r=>({...r,hours:Number(r.hours)||null,start:r.startTime,status:r.attend})));
        }else if(mode==='guide'){
            for(const r of p.guideRows||[]){
                add(r.name||'안내 금액','기본 금액',r.baseAmount);
                if(r.adjustment)add('조정',r.name,r.adjustment);
            }
        }else if(mode==='payment'){
            for(const r of p.paymentRows||[]){
                const type=/이월금|초과금/.test(r.name)&&r.type==='class'?'adjustment':r.type;
                const debit=type==='payment'||(type==='adjustment'&&/이월금/.test(r.name));
                const value=!Number.isFinite(r.amount)?null:debit?-Math.abs(r.amount):type==='adjustment'&&!/초과금/.test(r.name)?r.amount:Math.abs(r.amount);
                add(r.name||'수납 내역',type==='payment'?'기납부':type==='adjustment'?'조정':'수업',value);
                if(r.discount>0&&type==='class')add('할인',r.name,-Math.min(r.discount,Math.abs(r.amount)));
            }
        }else if(mode==='timetable'){
            if(p.calendarWorkspace?.placements?.length){
                for(const r of p.calendarWorkspace.placements)add(r.subject||'수업',join([r.day+'일',r.teacher,r.start,r.end]));
            }else for(const r of p.ttRows||[])add(r.subject||'수업',join([('일월화수목금토'[r.day]||'')+'요일',r.duration&&r.duration+'시간']));
        }
        const adjustments=p.adjustmentItems?.length?p.adjustmentItems:p.adjustment?[{label:'조정',amount:p.adjustment}]:[];
        if(mode!=='payment'&&mode!=='timetable')for(const r of adjustments)if(r.amount!==0)add(r.label||'조정','조정 내역',r.amount);
        if(p.discountRate>0)add('수강료 할인',p.discountRate+'%');
        if(p.siblingMode)for(const r of p.siblingRows||[])if(r.name)add(r.name,'형제/자매',r.amount);
        return lines;
    }
    let activeDialog=null;
    function reset(){activeDialog?.close();activeDialog=null;}
    root.document?.addEventListener('feecalc-auth-change',reset);
    function node(tag,className,text){
        const el=document.createElement(tag);el.className=className;
        if(text!==undefined)el.textContent=text;
        if(tag==='button')el.type='button';
        return el;
    }
    function preview(group,index,options){
        reset();
        const {records}=group,{labels,formatTime,onRead,onOpen,onDelete,studentById}=options;
        const dialog=node('dialog','record-preview');activeDialog=dialog;
        dialog.setAttribute('aria-labelledby','recordPreviewTitle');
        dialog.innerHTML=`
          <header><div><h2 id="recordPreviewTitle"></h2><p class="record-info"></p></div><button type="button" class="record-close" autofocus>닫기</button></header>
          <nav aria-label="저장 버전 이동"><button type="button" class="record-newer">‹ 더 최근 버전</button><span></span><button type="button" class="record-older">이전 버전 ›</button></nav>
          <div class="record-total" aria-live="polite" aria-atomic="true"><span>저장 당시 금액</span><strong></strong></div>
          <div class="record-detail" tabindex="0" aria-label="저장 당시 내역"></div>
          <p class="record-feedback" role="status"></p>
          <footer><button type="button" class="record-delete-btn">이 버전 삭제</button><button type="button" class="record-edit">계산에서 열기</button></footer>`;
        const get=selector=>dialog.querySelector(selector);
        const older=get('.record-older'),newer=get('.record-newer'),edit=get('.record-edit'),remove=get('.record-delete-btn');
        const info=get('.record-info'),feedback=get('.record-feedback'),body=get('.record-detail');
        let sequence=0,selected=null,busy=false;
        function update(){
            newer.disabled=busy||index===0;older.disabled=busy||index===records.length-1;
            edit.disabled=remove.disabled=busy||!selected;
            get('nav span').textContent=(index+1)+' / '+records.length;
        }
        async function show(i){
            const request=++sequence,record=records[i];index=i;selected=null;update();
            get('h2').textContent=group.name+' · '+monthText(record);
            const meta=join([labels[record.currentTab],formatTime(record.savedAt)+' 저장']);
            info.textContent=meta;
            const total=get('.record-total strong');total.textContent=record.totalText||'확인 필요';
            total.classList.toggle('deduction',/^[−-]/.test(record.totalText));
            // Keep navigation steady while a different version is in flight.
            body.style.minHeight=body.offsetHeight+'px';
            body.replaceChildren();body.scrollTop=0;body.setAttribute('aria-busy','true');
            feedback.textContent='저장한 내역을 불러오고 있습니다.';
            try{
                const saved=await onRead(record);
                if(!dialog.open||sequence!==request)return;
                if(!saved)throw Error('저장본을 열지 못했습니다. 로그인 상태를 확인해 주세요.');
                const student=saved.payload.studentId&&studentById(saved.payload.studentId);
                info.textContent=join([student?.school,student?.grade&&String(student.grade).replace(/(학년)?$/,'학년'),meta]);
                const lines=details(saved);
                for(const {label,note,amount} of lines){
                    const row=node('div','record-line'),title=node('div','');
                    title.append(node('strong','',label),node('small','',note));row.append(title);
                    if(amount!==undefined)row.append(node('b',amount>0?'charge':amount<0?'deduction':'',amountText(amount)));
                    body.append(row);
                }
                if(!lines.length)body.append(node('p','','저장된 세부 내역이 없습니다.'));
                feedback.textContent=record.currentTab==='progress'?'계산에서 열면 최신 수업과 잔액, 수납 내역을 다시 조회합니다.':'현재 작업은 계산에서 열 때만 바뀝니다.';
                selected=saved;
            }catch(error){
                if(!dialog.open||sequence!==request)return;
                feedback.textContent=error.message||'내역을 불러오지 못했습니다.';
                const retry=node('button','record-retry','다시 조회');retry.onclick=()=>show(i);body.replaceChildren(retry);
            }finally{if(sequence===request){body.style.removeProperty('min-height');body.setAttribute('aria-busy','false');update();}}
        }
        async function act(deleting,event){
            if(!selected||busy)return;
            if(!deleting&&root.hasUnsavedCalculatorChanges?.()&&!root.confirm('저장하지 않은 계산 내용이 있습니다. 이 버전으로 바꿀까요?'))return;
            const current=()=>dialog.open&&activeDialog===dialog;
            busy=true;update();
            try{
                const done=deleting?await onDelete(selected.recordId,event):await onOpen(selected,current);
                if(done&&current())dialog.close();
            }catch(error){feedback.textContent=error.message||'잠시 후 다시 시도해 주세요.';}
            finally{busy=false;update();}
        }
        edit.onclick=e=>act(false,e);remove.onclick=e=>act(true,e);
        newer.onclick=()=>show(index-1);older.onclick=()=>show(index+1);
        get('nav').hidden=records.length<2;
        get('.record-close').onclick=()=>dialog.close();
        dialog.onclose=()=>{if(activeDialog===dialog)activeDialog=null;dialog.remove();};
        document.body.append(dialog);dialog.showModal();show(index);
    }
    function render(options){
        const {list,records,loadedId,labels,formatTime,onSelect,searching}=options;
        list.replaceChildren();
        for(const group of groupRecords(records)){
            const card=node('section','record-item record-folder');
            const current=group.records.find(r=>r.recordId===loadedId),sample=current||group.records[0];
            card.classList.toggle('record-item-active',!!current);
            card.dataset.recordId=sample.recordId;card.dataset.mode=sample.currentTab||'auto';
            const heading=node('div','record-folder-heading');
            heading.append(node('strong','record-student',group.name),node('span','record-version-count',group.records.length+'개 버전'));
            card.append(heading);
            const buttons=group.records.map((record,i)=>{
                const button=node('button','record-open-btn'),time=formatTime(record.savedAt);
                const label=record.recordId===loadedId?'불러온 버전':i===0?'최신':labels[record.currentTab];
                button.setAttribute('aria-label',join([group.name,(i?'이전 '+i:'최신')+' 버전',monthText(record),labels[record.currentTab],record.totalText,time+' 저장본 보기']));
                button.setAttribute('aria-haspopup','dialog');
                if(record.recordId===loadedId)button.setAttribute('aria-current','true');
                button.append(node('span','record-month',monthText(record)),node('span','record-kind',label),
                    node('b','record-amount'+(/^[−-]/.test(record.totalText)?' deduction':''),record.totalText||'확인 필요'),node('time','record-saved-at',time+' 저장'));
                button.onclick=()=>preview(group,i,options);card.append(button);return button;
            });
            if(!searching&&buttons.length>3){
                const more=node('button','record-more');
                function toggle(expanded){
                    buttons.slice(3).forEach(b=>b.hidden=!expanded);
                    more.setAttribute('aria-expanded',String(expanded));more.textContent=expanded?'이전 버전 접기':'이전 '+(buttons.length-3)+'개 더 보기';
                }
                more.onclick=()=>toggle(more.getAttribute('aria-expanded')!=='true');
                toggle(!!current&&group.records.indexOf(current)>2);card.append(more);
            }
            list.append(card);onSelect?.(card,sample);
        }
    }
    const api={groupRecords,render,reset,validate,sameStudentMonth};
    if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.FeeRecordHistory=api;
})(typeof window==='undefined'?{}:window);
