(()=>{
 const C=FeeFinancialSources,el=id=>document.getElementById(id);
 const month=()=>`${el('targetYear').value}-${String(el('targetMonth').value).padStart(2,'0')}`;
 const context=()=>`${staffAuthEpoch}|${matchedStudent()?.id}|${month()}|${currentTab}`;
 const money=n=>`${n>0?'+':n<0?'−':''}${Math.abs(n).toLocaleString('ko-KR')}원`;
 const buttons=document.createElement('div');buttons.className='financial-import-actions';
 const heading=el('adjustmentArea').firstElementChild,add=heading.querySelector('button');heading.classList.add('financial-area-heading');buttons.append(add);
 for(const [provider,label] of [['desk','데스크 수납 가져오기'],['intranet','인트라넷 잔액 가져오기']]){const b=document.createElement('button');b.type='button';b.className='ui-button';b.textContent=label;b.dataset.manualImport=provider;b.onclick=()=>open(provider,b);buttons.append(b);}heading.append(buttons);
 const help=heading.querySelector('p'),manualHelp=help.textContent;
 let active=null,autoGeneration=0,autoState=null;
 const automatic=new Map(),summary=document.createElement('div');summary.id='financialAutoSummary';summary.setAttribute('role','status');el('adjustmentArea').append(summary);
 const autoKey=()=>`${staffAuthEpoch}|${matchedStudent()?.id}|${month()}`;
 let observedKey=autoKey();
 function clearAutomatic(){autoGeneration++;autoState=null;automatic.clear();help.textContent=manualHelp;summary.replaceChildren();delete summary.dataset.state;}
 function observe(){
  const key=autoKey();if(observedKey===key)return;
  observedKey=key;clearAutomatic();active?.close();
  const items=collectAdjustmentItems(true),kept=C.forContext(items,{studentId:matchedStudent()?.id,month:month()});
  if(kept.length!==items.length){setAdjustmentItems(kept);updateAll();}
 }
 function valid(token){return token&&token.generation===autoGeneration&&token.key===autoKey();}
 function button(text,onClick,primary=false){
  const b=document.createElement('button');b.type='button';b.className='ui-button'+(primary?' primary':'');
  b.textContent=text;b.onclick=onClick;return b;
 }
 function paragraph(text){const p=document.createElement('p');p.textContent=text;return p;}
 const retryText='수업·잔액·수납 다시 불러오기';
 const retry=()=>loadProgressLessons({preserveForecast:true});
 function begin(signal,progress=true){
  observe();active?.close();
  // A search can be abandoned by choosing another calculation method. Keep
  // the prior verified/failed state until both reads succeed for this search.
  const previous=signal&&{state:autoState,rows:[...automatic],nodes:[...summary.childNodes],help:help.textContent};
  clearAutomatic();
  help.textContent='이월금·초과금은 이번 계산에서만 수정할 수 있습니다. 데스크 수납은 내역에서 확인하세요.';
  const token={generation:autoGeneration,key:autoKey(),studentId:matchedStudent()?.id,month:month(),progress};
  autoState={...token,status:'loading'};summary.dataset.state='loading';summary.textContent='이월·초과금과 데스크 수납을 함께 확인합니다.';
  signal?.addEventListener('abort',()=>{
   if(!valid(token)||autoState?.status!=='loading')return;
   clearAutomatic();
   // A superseded request cannot resume. Returning to the timetable
   // starts a fresh pair of reads instead of restoring an orphaned spinner.
   if(previous.state&&previous.state.status!=='loading'){
    autoState={...previous.state,generation:autoGeneration};
    for(const [provider,row] of previous.rows)automatic.set(provider,row);
    summary.dataset.state=previous.state.status;
    summary.replaceChildren(...previous.nodes);help.textContent=previous.help;
   }
  },{once:true});
  return token;
 }
 // Automatic drafts need the two sources together. Offer inspection here,
 // keeping the manual import controls exclusively for unlinked calculations.
 function recoveryActions(reasons,allowRetry=true){
  const actions=document.createElement('div'),months=new Set();
  for(const reason of reasons){
   if(/수납 관|수납 자료|수납 연결|데스크 수납/.test(reason)){
    months.add(reason.match(/(20\d{2}-(?:0[1-9]|1[0-2])) 수납 (?:자료|연결)/)?.[1]||month());
   }
  }
  if(!months.size)months.add(month());
  for(const m of months){
   const inspect=button(`${m} 수납 내역 확인`,()=>open('desk',inspect,m));
   actions.append(inspect);
  }
  const opening=button('인트라넷 잔액 검토',()=>open('intranet',opening));
  actions.append(opening);
  if(allowRetry)actions.append(button(retryText,retry,true));
  return actions;
 }
 function fail(token,error){
  if(!valid(token)||autoState?.status!=='loading')return;
  const reasons=error.reasons||[error.message||'자료를 불러올 수 없습니다.'];
  autoState.status='error';autoState.message=reasons.join(' · ');summary.dataset.state='error';
  const title=document.createElement('strong');title.textContent='자동 반영 미완료';
  const hints=new Set();
  summary.replaceChildren(title);
  for(const reason of reasons){
   summary.append(paragraph(reason));
   const help=C.recovery(reason);if(help)hints.add(help);
  }
  for(const hint of hints)summary.append(paragraph(hint));
  summary.append(paragraph('최신 잔액과 수납을 함께 확인한 뒤 저장하거나 복사할 수 있습니다.'));
  summary.append(recoveryActions(reasons,token.progress));
 }
 // A timetable preview must not invalidate the current draft on failure or cancellation.
 async function applyReviewed(isCurrent, applyLessons){
  observe();
  const snapshot={generation:autoGeneration,key:autoKey(),studentId:matchedStudent()?.id,month:month()};
  if(!snapshot.studentId||!isCurrent()||autoState?.status==='loading')throw Error('학생과 계산 월을 확인하고 기존 조회가 끝나면 다시 시도해 주세요.');
  return sync(snapshot,{isCurrent,applyLessons});
 }
 async function sync(token,review){
  if(!valid(token))return false;
  const target=review?document.createDocumentFragment():summary;
  target.replaceChildren();
  const responses=await Promise.allSettled(['intranet','desk'].map(async provider=>{
   const label=provider==='desk'?'데스크 수납':'이월·초과금',line=document.createElement('div');line.textContent=`${label} 조회 중…`;target.append(line);
   try{
    const {data,error}=await getSupabaseClient().rpc(provider==='desk'?'feecalc_desk_payments':'feecalc_intranet_opening',{p_student_id:token.studentId,p_month:token.month},{fresh:true});
    if(!valid(token))return null;
    if(error)throw Error(error.message||'조회 실패');
    const snapshot=C.automaticSnapshot(data,{provider,studentId:token.studentId,month:token.month,targetMonth:token.month});
    return {provider,data,line,label,key:token.key,...snapshot};
   }catch(error){throw Error(`${label} · ${error.message}`);}
  }));
  if(!valid(token))return false;
  const reasons=responses.filter(r=>r.status==='rejected').map(r=>r.reason.message);
  if(reasons.length){
   const error=Object.assign(Error(reasons.join(' · ')),{reasons});
   if(!review)fail(token,error);
   throw error;
  }
  const results=responses.map(r=>r.value),previous=collectAdjustmentItems(true);
  const balance=results.find(r=>r.provider==='intranet');
  const edits=previous.filter(item=>item.source?.provider==='intranet'&&item.source.editedAmount!==undefined);
  if(edits.length===1&&C.matchesEdit(balance.opening?.source,edits[0])){
   balance.items=[C.openingItem(balance.opening,edits[0].amount)];
  }else if(edits.length){
   balance.replaced=true;
  }
  const imports=results.flatMap(r=>r.items),signature=C.signature(imports);
  // Commit both sources together. A failed half must never look like a complete total.
  if(review){
   if(!review.isCurrent())return false;
   token=begin(undefined,false);
   summary.replaceChildren(target);
  }
  // A fresh check of a restored timetable must not create a new undo step
  // that immediately rechecks and restores the same figures again.
  const recheck=!review&&!token.progress;
  if(review||(token.progress&&signature!==C.signature(previous)))FeeCalendar.remember();
  review?.applyLessons();
  let change='';
  if(recheck){
   const linkedTotal=rows=>rows.reduce((sum,item)=>sum+(item.source?item.amount:0),0);
   const before=linkedTotal(previous),after=linkedTotal(imports);
   if(before!==after)change=`잔액·수납 합계가 바뀌었습니다. 이전 ${money(before)} → 현재 ${money(after)}`+
    (previous.some(item=>!item.source&&item.amount)?' · 직접 입력한 조정은 유지했습니다.':'');
   // Keep manual fields (including an in-progress edit) in place.
   if(signature!==C.signature(previous))replaceLinked(imports);
  }else setAdjustmentItems(C.reconcile(previous,imports));
  autoState={...token,status:'ready',signature,change};
  summary.dataset.state='ready';
  for(const result of results){
   automatic.set(result.provider,result);
   renderLine(result);
  }
  FeeCalendar.commit();return true;
 }
 function replaceLinked(imports){
  for(const row of [...el('adjustmentList').children])if(row._financialSource)row.remove();
  for(const item of imports)addAdjustmentItem(item.label,item.amount,{kind:item.kind,source:item.source,silent:true});
  syncLegacyAdjustmentInput();
 }
 function renderLine(result){
  const {provider,data,items,line,label,opening}=result;
  const amount=items.reduce((sum,r)=>sum+r.amount,0);
  const description=document.createElement('span'),value=document.createElement('strong');
  const campuses=[...new Set(items.map(item=>item.source.campus).filter(Boolean))];
  const title=document.createElement('b'),detail=document.createElement('small');
  const single=data.rows.length===1?data.rows[0]:null;
  const edited=opening&&amount!==opening.amount;
  title.textContent=edited?items[0].label:single?.label||`${Number(data.month.slice(5))}월 ${label}`;
  const status=edited?`직접 수정 · 원본 ${money(opening.amount)}`:items.length?`${items.length}건 자동 반영`:single?'반영할 금액 없음':'등록 내역 없음';
  detail.textContent=[...campuses,single?.date,single?.method,status].filter(Boolean).join(' · ');
  if(result.replaced)detail.textContent+=' · 원본이 바뀌어 이전 수정액을 해제했습니다.';
  description.append(title,detail);
  value.textContent=money(amount);value.className=amount<0?'negative':amount>0?'positive':'neutral';
  const inspect=button('내역 확인',()=>open(provider,inspect,data.month,true));
  inspect.setAttribute('aria-label',label+' 내역 확인');
  const actions=document.createElement('div');actions.className='financial-line-actions';
  if(opening)actions.append(button('금액 수정',()=>editOpening(result,amount)));
  actions.append(inspect);
  line.replaceChildren(description,value,actions);
 }
 function editOpening(result,current){
  if(!ready()||automatic.get('intranet')!==result)return;
  active?.close();
  const {opening,line}=result,key=context(),dialog=document.createElement('dialog');
  dialog.id='openingEditDialog';dialog.className='draft-dialog';
  dialog.setAttribute('aria-labelledby','openingEditTitle');
  dialog.setAttribute('aria-describedby','openingEditContext openingEditHelp');
  dialog.innerHTML=`
   <form novalidate>
    <div class="temporary-heading">
     <div><h2 id="openingEditTitle">이월·초과금 수정</h2><p id="openingEditContext"></p></div>
     <button type="button" class="temporary-close ui-button" aria-label="닫기">×</button>
    </div>
    <p id="openingEditHelp">이 계산과 저장본에만 적용됩니다. 인트라넷 원본은 그대로 유지됩니다.</p>
    <div class="opening-fields">
     <label>유형<span>${adjustmentIcon('carry')}<select id="openingKind">
      <option value="carry">이월금 (−)</option><option value="extra">초과금 (+)</option>
     </select></span></label>
     <label>금액 (원)<input id="openingAmount" type="text" inputmode="decimal" required autocomplete="off" aria-describedby="openingError"></label>
    </div>
    <p id="openingError" class="draft-error" role="alert"></p>
    <div class="financial-preview" aria-live="polite">
     <div><span>자동으로 불러온 금액</span><strong id="openingOriginal"></strong></div>
     <div><span>적용할 금액</span><strong id="openingPreview"></strong></div>
    </div>
    <div class="temporary-footer">
     <button type="button" class="ui-button" id="openingReset">원래대로</button>
     <button type="button" class="ui-button" id="openingCancel">취소</button>
     <button type="submit" class="ui-button primary">적용</button>
    </div>
   </form>`;
  document.body.append(dialog);active=dialog;
  const field=el('openingAmount'),kind=el('openingKind'),error=el('openingError'),reset=el('openingReset');
  const submit=dialog.querySelector('[type="submit"]');
  el('openingEditContext').textContent=`${matchedStudent().name} · ${month()} 계산`;
  function display(target,value){
   target.textContent=value===null?'—':money(value);
   target.className=value<0?'financial-negative':value>0?'financial-positive':'';
  }
  function preview(){
   const raw=field.value.trim();
   const amount=/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw)?Number(raw.replaceAll(',','')):NaN;
   const value=amount<=1e10?(kind.value==='carry'?-amount:amount):null;
   display(el('openingPreview'),value);
   error.textContent=value===null?'유형을 선택하고 금액은 부호 없이 0원부터 100억 원까지 입력하세요.':'';
   field.setAttribute('aria-invalid',String(value===null));
   submit.disabled=value===null||value===current;
   reset.disabled=value===opening.amount;
   return value;
  }
  function fill(value){
   field.value=String(Math.abs(value));
   kind.value=value>0||value===0&&opening.amount>0?'extra':'carry';
   updateKind();
  }
  function updateKind(){
   kind.previousElementSibling.outerHTML=adjustmentIcon(kind.value);preview();
  }
  display(el('openingOriginal'),opening.amount);fill(current);
  field.oninput=preview;kind.onchange=updateKind;
  reset.onclick=()=>{fill(opening.amount);field.focus();field.select();};
  el('openingCancel').onclick=dialog.querySelector('.temporary-close').onclick=()=>dialog.close();
  dialog.querySelector('form').onsubmit=event=>{
   event.preventDefault();
   const value=preview();
   if(value===null||value===current)return;
   if(!dialog.open||context()!==key||!ready()||automatic.get('intranet')!==result){
    error.textContent='학생이나 연동 내역이 바뀌었습니다. 닫고 다시 확인하세요.';return;
   }
   const item=C.openingItem(opening,value);
   FeeCalendar.remember();
   result.items=item?[item]:[];result.replaced=false;
   const imports=[...result.items,...automatic.get('desk').items];
   replaceLinked(imports);
   // Validate the applied draft separately from the unmodified server snapshot.
   autoState.signature=C.signature(imports);autoState.change='';
   renderLine(result);dialog.close();FeeCalendar.commit();
  };
  dialog.addEventListener('close',()=>{
   dialog.remove();
   if(active===dialog){active=null;line.querySelector('button')?.focus({preventScroll:true});}
  },{once:true});
  dialog.showModal();field.focus();field.select();
 }
 function issue(){
  if(!autoState||autoState.key!==autoKey())return '';
  if(autoState.status==='loading')return '이월·초과금과 데스크 수납을 조회하고 있습니다. 완료 후 저장·복사해 주세요.';
  if(autoState.status!=='ready')return /수납 관/.test(autoState.message)?'수납 관 확인 필요 · 수납 내역을 확인한 뒤 다시 불러오세요.':'잔액과 수납을 다시 불러온 뒤 저장·복사해 주세요.';
  if(autoState.signature!==C.signature(collectAdjustmentItems(true)))return '연동된 잔액·수납 항목이 변경되었습니다. 수업을 다시 불러와 최신 금액을 반영해 주세요.';
  return '';
 }
 function ready(){return autoState?.status==='ready'&&autoState.key===autoKey()&&!issue();}
 function timetableStatus(){
  if(autoState?.key!==autoKey())return {state:'idle',message:''};
  if(ready())return {state:'ready',message:autoState.change||''};
  if(autoState.status==='loading')return {state:'loading',message:'인트라넷 잔액과 데스크 수납을 확인하고 있습니다.'};
  return {state:'error',message:autoState.message||issue()};
 }
 // Only a committed schedule can start this read. Preview and timetable
 // re-import still verify both sources before replacing the current draft.
 async function ensureTimetable(retry=false){
  const source=FeeCalendar.synchro(),student=matchedStudent();
  if(currentTab!=='select'||!student||!isServerConfigured()||source?.studentId!==student.id||source.month!==month())return;
  if(autoState?.key===autoKey()&&(!retry||autoState.status==='loading'||ready()))return;
  const token=begin(undefined,false);
  if(retry)FeeCalendar.refresh();
  try{await sync(token);}
  catch(error){
   if(!valid(token))return;
   fail(token,error);
   FeeCalendar.refresh();
  }
 }
 globalThis.FeeFinancialAuto={begin,sync,fail,issue,applyReviewed,ready,ensureTimetable,timetableStatus};
 document.addEventListener('feecalc-auth-change',()=>{clearAutomatic();observe();});
 document.addEventListener('feecalc-adjustments-reset',clearAutomatic);
 for(const type of ['input','change'])document.addEventListener(type,e=>{if(['studentName','targetYear','targetMonth'].includes(e.target.id))observe();});
 // Programmatic transitions (restore, next month, registry match) do not all
 // dispatch input events. Observe their completed identity as well.
 for(const name of ['syncStudentMatch','resetAndUpdate','advanceTargetMonth','setTargetToCurrentMonth']){
  const original=globalThis[name];if(typeof original!=='function')continue;
  globalThis[name]=function(...args){observe();const result=original(...args);observe();return result;};
 }
 const originalClear=globalThis.clearMonthlyState;
 if(originalClear)globalThis.clearMonthlyState=function(...args){clearAutomatic();active?.close();setAdjustmentItems(collectAdjustmentItems(true).filter(item=>!item.source));return originalClear(...args);};
 const originalApply=globalThis.applyCalculatorState;
 if(originalApply)globalThis.applyCalculatorState=function(...args){clearAutomatic();active?.close();const result=originalApply(...args);observe();return result;};
 const originalSave=globalThis.saveServerRecord;
 if(originalSave)globalThis.saveServerRecord=function(...args){const message=issue();if(message){setServerRecordStatus(message,'warning');return {error:message};}return originalSave(...args);};
 const originalSaveUi=globalThis.updateServerSaveModeUi;
 if(originalSaveUi)globalThis.updateServerSaveModeUi=function(...args){const result=originalSaveUi(...args),message=issue();if(message)document.querySelectorAll('[onclick^="saveServerRecord("]').forEach(b=>{b.disabled=true;b.title=message;});return result;};
 document.addEventListener('feecalc-auth-change',()=>active?.close());
 document.addEventListener('feecalc-adjustments-reset',()=>active?.close());
 for(const type of ['input','change'])document.addEventListener(type,e=>{if(['studentName','targetYear','targetMonth'].includes(e.target.id))active?.close();});
 function open(provider,trigger,initialMonth=month(),useSnapshot=false){
  active?.close();
  const student=matchedStudent(),targetMonth=month(),key=context(),desk=provider==='desk';
  const dialog=document.createElement('dialog');
  dialog.className='draft-dialog financial-dialog';dialog.id='financialSourceDialog';
  dialog.setAttribute('aria-labelledby','financialSourceTitle');
  dialog.setAttribute('aria-describedby','financialSourceContext financialSourceHelp');
  dialog.innerHTML=`
   <div class="temporary-heading">
    <div><h2 id="financialSourceTitle">${desk?'기수납액 검토':'이월·초과금 검토'}</h2>
     <p id="financialSourceContext"></p></div>
    <button type="button" class="temporary-close ui-button" aria-label="닫기">×</button>
   </div>
   <p class="financial-help" id="financialSourceHelp">${desk?
    '납부액은 수강료에서 빼고 환불액은 더합니다. 수납 정정은 표시된 부호대로 반영됩니다.':
    '저장된 시작 잔액이 없으면 이전 달 청구액에서 순수납액을 빼서 자동 이월합니다.'}</p>
   <form class="financial-query" novalidate>
    <label>${desk?'수강료 귀속월':'잔액을 반영할 월'}<input type="month" id="financialSourceMonth" min="2000-01" max="2099-12" required></label>
    <button type="submit" class="ui-button" id="financialSourceReload">다시 조회</button>
   </form>
   <p id="financialSourceStatus" role="status"></p>
   <div id="financialSourceRows" class="financial-source-rows" role="group" aria-labelledby="financialSourceStatus"></div>
   <div id="financialSourceHint" hidden></div>
   <div class="financial-preview" id="financialSourcePreview" aria-live="polite" hidden></div>
   <p class="draft-error" role="alert" hidden></p>
   <div class="temporary-footer">
    <button type="button" class="ui-button" id="financialSourceCancel">닫기</button>
    <button type="button" class="ui-button primary" id="financialSourceApply" hidden disabled>선택 항목 반영</button>
   </div>`;
  document.body.append(dialog);active=dialog;
  const field=dialog.querySelector('#financialSourceMonth'),reload=dialog.querySelector('#financialSourceReload');
  const list=dialog.querySelector('#financialSourceRows'),hint=dialog.querySelector('#financialSourceHint');
  const status=dialog.querySelector('#financialSourceStatus'),totals=dialog.querySelector('#financialSourcePreview');
  const cancel=dialog.querySelector('#financialSourceCancel'),apply=dialog.querySelector('#financialSourceApply');
  dialog.querySelector('#financialSourceContext').textContent=`${student?.name||'학생 미선택'} · ${targetMonth} 계산 기준`;
  field.value=initialMonth;
  let generation=0,rows=[],pending=false,queryMonth='',unresolved=0;
  const ids=new Set();
  const session=autoGeneration;
  const valid=()=>dialog.open&&session===autoGeneration&&key===context()&&!!matchedStudent()&&isServerConfigured();
  const linked=()=>autoState?.key===autoKey();
  const referenceOnly=()=>linked()&&queryMonth!==targetMonth;
  const error=message=>{
   const e=dialog.querySelector('.draft-error');
   e.textContent=[message,C.recovery(message)].filter(Boolean).join(' ');e.hidden=!message;
  };
  const rpc=desk?'feecalc_desk_payments':'feecalc_intranet_opening';
  const request=m=>getSupabaseClient().rpc(rpc,{p_student_id:student.id,p_month:m},{fresh:true});
  const options=m=>({provider,studentId:student.id,month:m,targetMonth});
  // A fresh review can discover a changed, removed or newly blocked receipt.
  // Keep the draft but invalidate the paired totals until both sources refresh.
  function checkRefresh(m,data,problem=''){
   if(!linked()||autoState.status!=='ready'||m!==targetMonth)return;
   const before=automatic.get(provider);
   let reason=problem;
   if(!reason){
    try{
     if(before?.signature!==C.automaticSnapshot(data,options(m)).signature)reason='원본 내역이 바뀌었습니다.';
    }catch(e){reason=e.message;}
   }
   if(!reason)return;
   autoState.status='stale';autoState.message=reason;automatic.clear();
   summary.dataset.state='error';
   const title=document.createElement('strong');title.textContent='연동 금액을 다시 확인해 주세요';
   summary.replaceChildren(title,paragraph(reason),paragraph('최신 잔액과 수납을 다시 반영할 때까지 저장과 복사가 중단됩니다.'));
   if(!autoState.progress)summary.append(paragraph('학생 시간표에서 잔액·수납 다시 확인을 누르세요.'));
   summary.append(recoveryActions([reason],autoState.progress));
   updateAll();
  }
  function clearRows(){
   rows=[];ids.clear();queryMonth='';unresolved=0;dialog.querySelector('#financialSourceRetry')?.remove();
   list.replaceChildren();hint.replaceChildren();hint.hidden=true;
  }
  function preview(){
   reload.disabled=field.disabled=pending;
   list.setAttribute('aria-busy',String(pending));
   const manual=!linked()&&valid()&&field.value===queryMonth;
   const selected=manual?C.selected(rows,[...ids]):[];
   for(const input of list.querySelectorAll('input'))input.disabled=pending||!manual||input.closest('label').dataset.state!=='available';
   const available=manual&&rows.some(r=>!r.reason);
   totals.replaceChildren();totals.hidden=!selected.length;
   if(selected.length){
    const delta=selected.reduce((sum,r)=>sum+r.amount,0),existing=getAdjustmentTotal();
    for(const [label,value] of [['현재 조정 합계',existing],[`선택 ${selected.length}건`,delta],['반영 후 조정 합계',existing+delta]]){
     const div=document.createElement('div'),span=document.createElement('span'),strong=document.createElement('strong');
     span.textContent=label;strong.textContent=money(value);
     strong.className=value<0?'financial-negative':value>0?'financial-positive':'';
     div.append(span,strong);totals.append(div);
    }
   }
   cancel.textContent=available?'취소':'닫기';
   apply.hidden=!available;apply.disabled=pending||!selected.length;
   const destination=queryMonth===targetMonth?'':targetMonth+'에 ';
   apply.textContent=pending?'원본 확인 중…':selected.length?`${destination}${selected.length}건 반영`:'선택 항목 반영';
  }
  function describe(){
   const counts=state=>rows.filter(r=>r.state===state).length;
   const available=counts('available'),applied=counts('applied'),changed=counts('changed'),blocked=counts('blocked'),zero=counts('zero');
   const paired=linked(),otherMonth=queryMonth!==targetMonth;
   const captions=[`${rows.length}건 조회`];
   if(referenceOnly())captions.push('참고용');
   else if(available)captions.push(`${paired?'미반영':'선택 가능'} ${available}건`);
   if(applied)captions.push(`${paired&&issue()?'이전 반영분':'반영 완료'} ${applied}건`);
   if(changed)captions.push(`변경 ${changed}건`);
   if(blocked)captions.push(`확인 필요 ${blocked}건`);
   if(zero)captions.push(`금액 없음 ${zero}건`);
   status.textContent=rows.length?captions.join(' · '):`${queryMonth}에 ${desk?'연결된 수납 내역':'조회된 시작 잔액'}이 없습니다.`;
   const hints=new Set();
   if(otherMonth)hints.add(paired?`${queryMonth} 내역은 참고용입니다. ${targetMonth} 계산에 직접 더하지 않습니다.`:
    `계산 월과 조회 월이 다릅니다. 선택한 ${queryMonth} 내역을 ${targetMonth}에 반영합니다.`);
   if(unresolved)hints.add(desk?`학생 연결을 확인해야 하는 ${unresolved}건은 목록에서 제외했습니다. ${C.recovery('학생 연결')}`:`이전 달 수업 ${unresolved}건의 청구 기준을 확인하세요.`);
   for(const row of rows)if(row.state==='blocked')hints.add(C.recovery(row.reason)||'원본에서 금액과 등록 내용을 확인한 뒤 다시 조회하세요.');
   if(changed&&!paired)hints.add('기존 조정 내역과 원본을 대조하세요. 다시 가져오려면 기존 항목을 삭제한 뒤 조회하세요.');
   const needsRetry=paired&&(issue()||!otherMonth&&(changed||blocked||available));
   if(paired){
    if(autoState.status==='stale')hints.add('최신 내역을 확인할 때까지 기존 합계는 보류됩니다.');
    if(autoState.status==='loading')hints.add('잔액과 수납을 함께 조회하고 있습니다. 완료 후 내역을 다시 확인하세요.');
    else if(needsRetry)hints.add(autoState.progress===false?'학생 시간표에서 잔액·수납 다시 확인을 누르세요.':
     `${targetMonth} 계산에 반영하려면 잔액과 수납을 함께 다시 불러오세요.`);
   }
   hint.replaceChildren(...[...hints].map(paragraph));hint.hidden=!hints.size;
   hint.dataset.tone=blocked||unresolved||changed||(!paired&&otherMonth)?'warning':'info';
   if(needsRetry&&autoState.status!=='loading')offerRetry();
  }
  function offerRetry(){
   if(currentTab==='progress'&&autoState.progress!==false){
    const b=button(retryText,()=>{if(!valid())return;dialog.close();retry();},true);
    b.id='financialSourceRetry';apply.before(b);
   }
  }
  function render(){
   const fragment=document.createDocumentFragment(),paired=linked(),pendingReview=paired&&issue();
   for(const row of rows){
    const label=document.createElement('label'),input=document.createElement('input');
    label.className='financial-source-row';label.dataset.state=row.state;
    const selectable=!paired&&!row.reason;
    label.dataset.selectable=String(selectable);
    const value=document.createElement('strong'),details=document.createElement('div');
    const title=document.createElement('strong'),meta=document.createElement('span'),note=document.createElement('small');
    title.textContent=row.label;
    if(row.campus){
     const campus=document.createElement('span');campus.className='financial-campus';campus.textContent=row.campus;
     title.append(campus);
    }
    meta.textContent=[row.date,row.method].filter(Boolean).join(' · ');
    const applied=row.appliedAmount===undefined?'반영 완료':`직접 수정 · 이번 계산에 ${money(row.appliedAmount)} 반영`;
    const reason=row.state==='applied'?(pendingReview?'이전 반영분 · 재조회 필요':applied):row.reason;
    const detail=paired&&desk?(referenceOnly()?'':'미반영'):row.note;
    note.textContent=reason||detail;
    if(row.estimateAmount!==null&&row.amount===null)note.textContent+=' 미확인 청구를 제외한 잠정 합계입니다.';
    value.textContent=typeof row.amount==='number'&&Number.isFinite(row.amount)?money(row.amount):row.estimateAmount!==null?money(row.estimateAmount)+' (잠정)':'금액 미확인';
    value.className=row.amount<0?'financial-negative':row.amount>0?'financial-positive':'';
    input.type='checkbox';input.disabled=!selectable;
    input.setAttribute('aria-label',[row.label,row.campus,meta.textContent,value.textContent,reason||(referenceOnly()?'참고용':paired?'미반영':'선택')].filter(Boolean).join(' '));
    input.onchange=()=>{input.checked?ids.add(row.id):ids.delete(row.id);preview();};
    details.append(title,meta,note);label.append(input,details,value);fragment.append(label);
   }
   list.replaceChildren(fragment);list.scrollTop=0;describe();
  }
  async function load(snapshot=false){
   if(pending)return;
   const token=++generation,m=field.value;
   clearRows();preview();error('');status.textContent='';
   if(!valid()){error('직원 로그인 후 등록 학생을 선택해 주세요.');return;}
   if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(m)){error('조회할 월을 선택해 주세요.');field.focus();return;}
   pending=true;preview();status.textContent='원본 기록을 조회하고 있습니다.';
   try{
    const cached=snapshot&&automatic.get(provider);
    const response=cached?.key===autoKey()&&m===targetMonth?{data:cached.data}:await request(m);
    if(token!==generation||!valid())return;
    if(response.error)throw Error(response.error.message||'조회에 실패했습니다.');
    const {data}=response;
    // A different month in a linked draft is a reference. Its receipts may
    // already have been settled there, independently of this month's draft.
    const compareWith=linked()&&m!==targetMonth?[]:collectAdjustmentItems(true);
    rows=C.review(data,options(m),compareWith);
    queryMonth=m;unresolved=data.unresolved;if(!cached)checkRefresh(m,data);render();
   }catch(e){
    if(token===generation&&valid()){
     checkRefresh(m,null,e.message||'조회 실패');
     status.textContent='조회하지 못했습니다. 기존 입력은 유지됩니다.';error(e.message);
     if(linked()&&autoState.status!=='loading'&&issue())offerRetry();
    }
   }finally{if(token===generation&&dialog.open){pending=false;preview();}}
  }
  dialog.querySelector('form').onsubmit=event=>{event.preventDefault();load();};
  field.oninput=field.onchange=()=>{
   if(pending)return;
   generation++;clearRows();error('');preview();
   status.textContent='월을 변경했습니다. 다시 조회를 눌러 주세요.';
  };
  apply.onclick=async()=>{
   if(!valid()||linked()){error('학생·월 또는 로그인 상태가 바뀌었습니다. 닫고 다시 조회해 주세요.');return;}
   const selected=C.selected(rows,[...ids]),m=queryMonth;
   if(!selected.length||pending||field.value!==m)return;
   pending=true;const token=++generation;preview();error('');
   try{
    const {data,error:e}=await request(m);
    if(token!==generation||!valid()||linked()||field.value!==m)throw Error('학생·월 또는 로그인 상태가 바뀌어 반영을 취소했습니다.');
    if(e)throw Error(e.message||'원본 조회에 실패했습니다.');
    const latest=C.review(data,options(m),collectAdjustmentItems(true));
    if(selected.some(s=>!latest.some(r=>r.id===s.source.id&&!r.reason&&r.source.fingerprint===s.source.fingerprint&&r.amount===s.amount&&r.kind===s.kind&&r.source.campus===s.source.campus))){
     throw Error('선택한 원본 기록이 변경되었거나 이미 반영되었습니다. 다시 조회하고 검토해 주세요.');
    }
    FeeCalendar.remember();
    selected.forEach(item=>addAdjustmentItem(item.label,item.amount,{kind:item.kind,source:item.source,silent:true}));
    syncLegacyAdjustmentInput();FeeCalendar.commit();dialog.close();
   }catch(e){
    if(dialog.open){
     clearRows();status.textContent='반영하지 않았습니다. 원본을 다시 조회해 주세요.';error(e.message);
    }
   }finally{if(dialog.open){pending=false;preview();reload.focus();}}
  };
  dialog.querySelector('[aria-label="닫기"]').onclick=cancel.onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
   generation++;dialog.remove();
   if(active===dialog){active=null;const focusTarget=trigger.isConnected?trigger:summary.querySelector('button');focusTarget?.focus({preventScroll:true});}
  },{once:true});
  dialog.showModal();load(useSnapshot);
 }
})();
