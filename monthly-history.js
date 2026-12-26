(function install(){
 if(!document.getElementById('productHeader')){const observer=new MutationObserver(()=>{if(document.getElementById('productHeader')){observer.disconnect();install();}});observer.observe(document.body,{childList:true});return;}
 const C=FeeMonthlyHistoryCore,$=id=>document.getElementById(id),esc=escapeHtml;
 const icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M5 3v4m14-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2m2 10 3 3 6-6"/></svg>';
 const host=document.createElement('section');host.id='monthlyHistory';host.hidden=true;host.setAttribute('aria-label','월별 수강료 히스토리');$('productHeader').after(host);
 host.innerHTML=`<div class="mh-toolbar"><div><h1>월별 수강료 히스토리</h1><p>학생별 수업료와 납부 내역을 비교하고, 학부모 안내를 준비하세요.</p></div><div class="mh-actions"><button type="button" id="mhParent">학부모용 보기</button><button type="button" id="mhImage">이미지 저장</button><button type="button" id="mhPdf">PDF 저장</button><button type="button" id="mhCopy">설명 복사</button><label class="mh-detail-toggle"><input type="checkbox" id="mhIncludeCalendar" checked> 달력 포함</label><label class="mh-detail-toggle"><input type="checkbox" id="mhIncludeDetails"> 상세 근거 포함</label></div></div><div class="mh-query"><div class="mh-finder">
    <label for="mhSearch">학생 찾기</label>
    <div class="mh-search-box">
     <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6"/></svg>
     <input id="mhSearch" role="combobox" type="text" placeholder="이름 또는 학교 검색" autocomplete="off" aria-autocomplete="list" aria-controls="mhSuggestions" aria-expanded="false">
     <span id="mhMatch"></span><button type="button" id="mhClear" aria-label="학생 선택 지우기" hidden>×</button>
    </div>
    <div id="mhSuggestions" role="listbox" aria-label="검색된 학생" hidden></div>
    <input id="mhStudent" type="hidden">
   </div><div class="mh-month-nav"><input type="hidden" id="mhMonth"><div id="historyMonthPicker"></div></div><button type="button" id="mhReload">새로고침</button></div><p id="mhStatus" role="status" aria-live="polite"></p><div id="mhBody"></div><section id="mhPreview" hidden aria-label="학부모 안내 미리보기"><div class="mh-preview-heading"><h2>학부모용 안내 미리보기</h2><button type="button" id="mhClosePreview">닫기</button></div><div class="mh-range-tools"><input type="hidden" id="mhRange"><fieldset class="mh-range-field"><legend>안내 기간</legend><div id="mhRangeCards" class="mh-range-cards"></div></fieldset><div class="mh-range-output"><div id="mhRangeSummary" class="mh-range-summary" role="status" aria-live="polite">${icon}<div><strong id="mhRangeSummaryTitle"></strong><span id="mhRangeSummaryHint"></span></div></div><label class="mh-preview-calendar"><input type="checkbox" id="mhPreviewCalendar"> 달력 포함</label><div class="mh-range-actions" aria-describedby="mhRangeSummaryTitle"><button type="button" id="mhRangeImage">이미지 저장</button><button type="button" id="mhRangePdf">PDF 저장</button><button type="button" id="mhRangeCopy">설명 복사</button></div></div><p id="mhRangeCopyStatus" role="status" aria-live="polite"></p></div><p>아래 문서만 출력됩니다. 실제 학생·월과 금액을 확인해 주세요.</p><div id="mhPages"></div></section>`;
 let active=false,data=null,selectedMonth='',selectedGroup='',selectedDay='',epoch=0,busy=false,outputBusy=false,identity='',registrySignature='',renderKey='';
 const cache=new Map(),pending=new Map();
 const context=()=>`${staffAuthEpoch}|${$('mhStudent').value}|${$('mhMonth').value}`;
 const monthPicker=FeeMonthPicker.mount({host:$('historyMonthPicker'),label:'조회 월',min:'2000-03',max:'2099-12',read:()=>$('mhMonth').value,context,
  hint:value=>value?`${FeeMonthPicker.format(C.shift(value,-2))} – ${FeeMonthPicker.format(value)} · 최근 3개월`:'선택한 달까지 최근 3개월을 조회합니다.',
  write:value=>{$('mhMonth').value=value;$('mhMonth').dispatchEvent(new Event('change',{bubbles:true}));}
 });
 let projections=[],edits={},revision=0,scope='',calendarPreference=false;
 const row=()=>projections.find(r=>r.month===selectedMonth);
 function setSnapshot(snapshot){
  const nextScope=JSON.stringify([context(),snapshot.fingerprint]);
  if(scope!==nextScope){edits={};revision++;}
  scope=nextScope;data=snapshot;
 }
 const buttons=()=>['mhParent','mhImage','mhPdf','mhCopy'].map($);
 const search=$('mhSearch'),studentId=$('mhStudent'),suggestions=$('mhSuggestions');
 let composing=false,matchTimer=null,highlight=-1,candidates=[],lastRegistry=null;
 const school=s=>[s.school||'학교 미등록',s.grade?String(s.grade).replace(/학년$/,'')+'학년':''].filter(Boolean).join(' · ');
 const prompt=()=>registryState==='error'?'학생 명부를 가져오지 못했습니다. 명부를 다시 불러와 주세요.':
  registryState!=='ready'?'학생 명부를 불러오고 있습니다.':'학생 이름을 입력하세요. 같은 이름이 여러 명이면 학교와 학년으로 구분할 수 있어요.';
 function dismiss(){
  clearTimeout(matchTimer);highlight=-1;candidates=[];
  suggestions.hidden=true;suggestions.replaceChildren();
  search.setAttribute('aria-expanded','false');search.removeAttribute('aria-activedescendant');
 }
 function reflectStudent(s){
  studentId.value=s?.id||'';
  $('mhMatch').textContent=s?school(s):'';
  $('mhClear').hidden=!search.value;
  if(s)search.setAttribute('aria-description',school(s));else search.removeAttribute('aria-description');
 }
 function choose(s){
  if(!active||composing||registryState!=='ready'||!studentRegistry.includes(s))return;
  dismiss();const same=studentId.value===s.id;
  search.value=s.name;reflectStudent(s);
  if(!same||!data&&!busy)load();
 }
 function showMatches(auto=false){
  dismiss();
  if(!active||registryState!=='ready'||studentId.value)return;
  const {matches,unique}=C.studentMatches(studentRegistry,search.value);
  candidates=matches.slice(0,30);
  if(auto&&!composing&&unique)matchTimer=setTimeout(()=>choose(unique),240);
  if(!matches.length||(!unique&&search.value.trim()))$('mhStatus').textContent=!matches.length?
    '일치하는 학생이 없습니다. 이름이나 학교를 확인해 주세요.':
    matches.length+'명 검색됨 · 학교와 학년을 확인해 선택하세요.';
  if(document.activeElement!==search||!matches.length)return;
  candidates.forEach((s,i)=>{
   const option=document.createElement('div');
   option.id='mhCandidate-'+i;option.setAttribute('role','option');option.setAttribute('aria-selected','false');
   option.innerHTML=`<strong>${esc(s.name)}</strong><span>${esc(school(s))}</span>`;
   option.onmousedown=e=>e.preventDefault();
   option.onclick=()=>{
    // A pointer choice can arrive before the Korean input method commits the last syllable.
    if(composing)search.blur();
    choose(s);
   };
   suggestions.append(option);
  });
  suggestions.hidden=false;search.setAttribute('aria-expanded','true');
 }
 function searchChanged(){
  if(studentId.value){invalidate();edits={};scope='';revision++;}
  reflectStudent(null);dismiss();$('mhStatus').textContent=prompt();
  if(search.value.trim())showMatches(true);
 }
 search.addEventListener('compositionstart',()=>{composing=true;dismiss();});
 search.addEventListener('compositionend',()=>{composing=false;searchChanged();});
 search.oninput=searchChanged;
 search.closest('.mh-search-box').onclick=e=>{
  if(!e.target.closest('input,button'))search.focus();
 };
 search.onfocus=()=>{if(studentId.value)search.select();else showMatches();};
 search.onclick=()=>{if(!studentId.value&&suggestions.hidden)showMatches(true);};
 search.onblur=()=>{
  const unique=!studentId.value&&C.studentMatches(studentRegistry,search.value).unique;
  dismiss();if(unique)choose(unique);
 };
 search.onkeydown=e=>{
  if(e.isComposing||composing||e.keyCode===229)return;
  if(e.key==='Escape'){dismiss();return;}
  if(e.key==='Enter'){
   e.preventDefault();
   const match=candidates[highlight]||C.studentMatches(studentRegistry,search.value).unique||
    (candidates.length===1?candidates[0]:null);
   if(match)choose(match);else if(!studentId.value)showMatches();
  }
  if(!['ArrowDown','ArrowUp'].includes(e.key)||studentId.value)return;
  e.preventDefault();
  if(suggestions.hidden)showMatches();
  if(!candidates.length)return;
  clearTimeout(matchTimer);
  highlight=e.key==='ArrowDown'?(highlight+1)%candidates.length:highlight<=0?candidates.length-1:highlight-1;
  [...suggestions.children].forEach((n,i)=>n.setAttribute('aria-selected',String(i===highlight)));
  const selected=suggestions.children[highlight];
  search.setAttribute('aria-activedescendant',selected.id);selected.scrollIntoView({block:'nearest'});
 };
 $('mhClear').onmousedown=e=>e.preventDefault();
 $('mhClear').onclick=()=>{search.value='';searchChanged();search.focus();};
 function sync(){
  if(!active)return;
  document.body.classList.add('monthly-history-active');
  document.querySelectorAll('#productHeader [data-purpose]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.purpose==='monthly-history')));
  if(lastRegistry===studentRegistry&&registrySignature===registryState)return;
  lastRegistry=studentRegistry;registrySignature=registryState;
  dismiss();
  const selected=studentRegistry.find(s=>s.id===studentId.value);
  if(studentId.value&&(!selected||selected.name!==search.value)){
   invalidate();search.value='';reflectStudent(null);
  }else if(selected)reflectStudent(selected);
  if(!studentId.value){
   $('mhStatus').textContent=prompt();
   if(search.value)showMatches(true);
  }
 }
 function invalidate(){$('mhIncludeDetails').disabled=false;epoch++;busy=false;$('mhReload').disabled=false;host.removeAttribute('aria-busy');data=null;projections=[];selectedGroup='';selectedDay='';$('mhBody').replaceChildren();$('mhPreview').hidden=true;$('mhPages').replaceChildren();buttons().forEach(b=>b.disabled=true);}
 async function open(){active=true;host.hidden=false;sync();if(!identity){const s=matchedStudent();if(s){search.value=s.name;reflectStudent(s);} $('mhMonth').value=monthPicker.clamp(`${$('targetYear').value}-${String($('targetMonth').value).padStart(2,'0')}`);identity='initialized';}await load();}
 function close(){dismiss();composing=false;monthPicker.close();active=false;host.hidden=true;epoch++;document.body.classList.remove('monthly-history-active');$('mhPreview').hidden=true;}
 async function load(force=false){
  monthPicker.sync();
  const id=$('mhStudent').value,m=$('mhMonth').value,key=context();invalidate();const token=epoch;
  if(!isServerConfigured()||!id){$('mhStatus').textContent=isServerConfigured()?prompt():'직원 로그인 후 학생을 선택해 주세요.';return;}
  if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(m)||m<'2000-03'){ $('mhStatus').textContent='조회할 월을 선택해 주세요.';return;}
  busy=true;$('mhReload').disabled=true;$('mhStatus').textContent='수업과 납부 내역을 연결하고 있어요…';host.setAttribute('aria-busy','true');
  try{
   const cached=cache.get(key);let result;
   if(!force&&cached&&Date.now()-cached.at<60000)result=cached.data;
   else{if(!pending.has(key))pending.set(key,getSupabaseClient().rpc('feecalc_monthly_history',{p_student_id:id,p_month:m}).finally(()=>pending.delete(key)));const response=await pending.get(key);if(response.error)throw Error(response.error.message);result=C.validate(response.data,id,m);if(token===epoch&&key===context()){cache.set(key,{at:Date.now(),data:result});while(cache.size>8)cache.delete(cache.keys().next().value);}}
   if(token!==epoch||key!==context()||!active)return;
   setSnapshot(result);selectedMonth=m;renderKey=key;render();
  }catch(e){if(token===epoch){$('mhStatus').textContent=[e.message||'조회하지 못했습니다.',FeeFinancialSources.recovery(e.message),'새로고침으로 다시 시도해 주세요.'].filter(Boolean).join(' ');}}
  finally{if(token===epoch){busy=false;$('mhReload').disabled=false;host.removeAttribute('aria-busy');}}
 }
 function amount(v){return `<span class="mh-${v>0?'positive':v<0?'negative':'neutral'}">${esc(C.signed(v))}</span>`;}
 function notes(r){return `${r.openingSource==='saved'?'<p>전월 금액은 인트라넷에 저장된 시작 잔액입니다. 이 화면만으로 이전 발생 사유를 확정하지 않습니다.</p>':''}${r.paidSource==='saved'?'<p>순수납액은 저장된 조정 금액입니다. 아래 개별 납부 내역의 합계와 다를 수 있습니다.</p>':''}${r.nextOpeningSource==='saved'?`<p>다음 달에는 별도로 저장된 시작 잔액 <strong>${C.signed(r.nextOpening)}</strong>이 적용됩니다. 위 잔액과의 차이 <strong>${C.signed(r.openingAdjustment)}</strong>는 별도 조정입니다.</p>`:''}<p>${r.provisional?'진행 중인 달의 잠정 안내예요. 이후 수업·수납에 따라 금액이 달라질 수 있습니다.':'현재 저장된 수업·수납 기준입니다. 과거에 전달한 안내서와 다를 수 있습니다.'}</p>`;}
 function printedLessons(lessons,groupRepeated){
  const entries=new Map();
  for(const lesson of lessons){
   const key=groupRepeated?JSON.stringify([lesson.className,lesson.teacher,lesson.minutes,lesson.start,lesson.end,lesson.kind,lesson.scheduled,lesson.amount]):lesson.id;
   const entry=entries.get(key);
   if(entry)entry.count++;
   else entries.set(key,{lesson,count:1});
  }
  return [...entries.values()].map(({lesson,count})=>{
   const name=C.subject(lesson),duration=lesson.minutes===null?'시간 확인':lesson.minutes+'분';
   return `<div class="mh-event mh-subject-${color(name)}"><strong>${esc(name)}${count>1?' · '+count+'회':''}</strong> <span>${duration} · ${esc(C.status(lesson))}</span></div>`;
  }).join('');
 }
 function calendar(r,compact=false,groupRepeated=false){
  const count=new Date(Number(r.month.slice(0,4)),Number(r.month.slice(5)),0).getDate(),offset=new Date(r.month+'-01T00:00:00').getDay();
  let html='<div class="mh-weekdays" aria-hidden="true">'+['일','월','화','수','목','금','토'].map(d=>`<span>${d}</span>`).join('')+'</div><div class="mh-calendar">'+'<div class="mh-outside"></div>'.repeat(offset);
  for(let day=1;day<=count;day++){const date=r.month+'-'+String(day).padStart(2,'0'),lessons=r.lessons.filter(l=>l.date===date);html+=`<div class="mh-day${selectedDay===date?' mh-day-selected':''}"><span class="mh-date">${day}</span>${compact?printedLessons(lessons,groupRepeated):lessons.map(l=>`<button type="button" class="mh-event mh-subject-${color(C.subject(l))}${selectedGroup&&C.subject(l)!==selectedGroup?' mh-dim':''}" data-lesson="${esc(l.id)}" aria-label="${esc(day+'일 '+C.subject(l)+' '+C.status(l)+' '+C.money(l.amount))}"><strong>${esc(C.subject(l))}</strong><span>${l.minutes===null?'시간 확인':l.minutes+'분'} · ${esc(C.status(l))}</span></button>`).join('')}</div>`;}
  return html+'<div class="mh-outside"></div>'.repeat((7-(offset+count)%7)%7)+'</div>';
 }
 const color=s=>/수학/.test(s)?'math':/국어/.test(s)?'korean':/영어/.test(s)?'english':/과학|물리|화학|생명/.test(s)?'science':'other';
 const tone=s=>/물리/.test(s)?'physics':/지리/.test(s)?'geography':/화학/.test(s)?'chemistry':color(s);
 function field(r,key,label,hint,placeholder){
  const id='mh-'+key,raw=edits[r.month]?.[key]||'',money=key!=='reason';
  return `<div class="mh-input"><label for="${id}">${label}</label>
   <div class="mh-entry"><input id="${id}" type="text" autocomplete="off" data-estimate="${key}"
    ${money?'inputmode="decimal" maxlength="22"':'maxlength="100"'} placeholder="${esc(placeholder)}"
    value="${esc(raw)}" aria-describedby="${id}-hint ${id}-error">${money?'<span>원</span>':''}</div>
   <small id="${id}-hint">${esc(hint)}</small><small id="${id}-error" class="mh-input-error" hidden></small></div>`;
 }
 function editor(r){
  const p=r.plan,s=r.source;
  const paid=p.hasPaid&&C.known(s.paid)?C.signed(s.paid).replace(/^\+/,''):'기록 없음';
  const hint=p.hasPaid?(s.paidSource==='saved'?'저장된 조정액 ':'수납 기록 ')+paid+' · 환불 반영':
    '수납 기록 없음 · 선납했다면 총액을 입력하세요.';
  const future=p.scheduledCount?'등록된 예정 '+p.scheduledCount+'건 · '+C.money(p.scheduledFee):'등록된 예정 수업 없음';
  const placeholder=v=>C.known(v)?C.money(v).slice(0,-1):'확인 필요';
  return `<section class="mh-editor" aria-labelledby="mhEditorTitle">
   <div class="mh-editor-heading"><h2 id="mhEditorTitle">${C.monthName(r.month)} 안내 금액 조정</h2><button id="mhReset" type="button">입력 초기화</button></div>
   <div class="mh-inputs">
    ${field(r,'quote','처음 안내한 금액','전월 정산 포함 · 비교용','선택 입력')}
    ${field(r,'payment','이미 낸 금액',hint,p.hasPaid?paid.replace('원',''):placeholder(s.paid))}
    ${field(r,'remaining','남은 수업료',future+' · 총액으로 입력',placeholder(p.scheduledFee))}
    ${field(r,'reason','변경 내용','학부모 안내에 그대로 표시됩니다.','예) 수학 1회 추가, 영어 1회 휴강')}
   </div>
   <p class="mh-draft-note">지난달 말 선납분을 포함하고 환불액은 빼세요. 입력한 금액은 이번 안내에만 적용됩니다.</p>
  </section>`;
 }
 function statusLine(r){
  const p=r.plan,items=[];
  if(C.basis(r))items.push(C.basis(r));
  if(r.nextOpeningSource==='saved'&&C.known(r.nextOpening))items.push(C.onwardExplanation(r));
  if(p.overrideSchedule)items.push('남은 수업료는 변경된 총액으로 계산했어요.');
  return items.map(text=>`<p>${esc(text)}</p>`).join('');
 }
 function statement(r,paper=false){
  const p=r.plan,n=C.explanation(r),tag=paper?'h3':'h2';
  const charge=r.closing>0?'positive':r.closing<0?'negative':'neutral';
  const comparison=C.known(p.quote)&&C.known(p.delta)?`<p class="mh-difference">정산 금액은 처음 안내한 <b>${C.money(p.quote)}</b>${p.delta===0?'과 같아요.':`보다 <strong class="mh-${p.delta>0?'positive':'negative'}">${C.money(p.delta)} ${p.delta>0?'늘었어요':'줄었어요'}.</strong>`}</p>`:'';
  const lines=C.planLines(r).map(([label,v],i)=>{
   if(p.unpaid&&i===3)return '';
   const total=i===3||i===5;
   const shown=i===3&&v>=0&&C.known(v)?C.money(v):amount(v);
   return `<div class="${total?'mh-sum':''}"><dt>${esc(label)}</dt><dd>${shown}</dd></div>`;
  });
  const heading=p.unpaid?`<span>${C.monthName(r.month)} ${r.provisional?'현재 ':''}납부할 금액</span> <strong>${C.money(r.closing)}</strong>`:esc(n.title);
  return `<div class="mh-conclusion"><${tag} class="mh-${charge}">${heading}</${tag}>
    <p>${esc(n.text)}</p>
    ${comparison}${p.reason?`<p class="mh-reason">${esc(p.reason)}</p>`:''}</div>
    <dl class="mh-breakdown">${lines.join('')}</dl><div class="mh-basis">${statusLine(r)}</div>`;
 }
 function flow(r){
  return projections.map(m=>{
   const v=m.closing,next=C.monthName(C.shift(m.month,1));
   const label=!m.plan.hasActivity&&!m.blockers.length?'내역 없음':v===null?'정산 근거 확인':m.plan.unpaid?(m.plan.changed?'미납 · 예상 금액':'미납 · 등록된 수업 기준'):m.nextOpeningSource==='saved'?'다음 달 별도 조정':v>0?`초과금 · ${next}에 추가`:v<0?`이월금 · ${next}에서 차감`:'정산 차액 없음';
   return `<button type="button" data-month="${m.month}" aria-pressed="${m.month===r.month}"><span>${C.monthName(m.month)}${m.month===r.month?' · 선택':''}${m.provisional&&!m.plan.unpaid?' · 예상':''}</span><strong>${v===null?'확인 필요':!m.plan.hasActivity?'—':amount(v)}</strong><small>${label}</small></button>`;
  }).join('');
 }
 function dense(r){
  const counts=new Map();
  return r.source.lessons.length>=30||r.source.lessons.some(({date})=>{
   const count=(counts.get(date)||0)+1;
   counts.set(date,count);return count>=6;
  });
 }
 const stats=r=>{
  const zero=r.lessons.filter(l=>l.amount===0).length;
  const duration=r.lessons.some(l=>!C.known(l.minutes))?'':C.duration(r.lessons.reduce((n,l)=>n+l.minutes,0));
  return [r.lessons.length+'건',duration,zero?'0원 내역 '+zero+'건 포함':'',r.plan.overrideSchedule?'진행분만 표시':r.plan.scheduledCount?'예정 '+r.plan.scheduledCount+'건':''].filter(Boolean).join(' · ');
 };
 function subjectSummary(r,paper=false,groups=C.groups(r),continued=false){
  if(!groups.length)return '';
  const ordered=[...groups].sort((a,b)=>b.amount-a.amount);
  const all=paper?C.groups(r):ordered;
  const max=Math.max(...all.map(g=>g.amount),1);
  const showZeros=all.some(g=>g.zero);
  const total=all.some(g=>g.pending)?null:r.plan.overrideSchedule?r.plan.done:r.charges;
  const head=(r.plan.overrideSchedule?'진행한 수업':'과목별 수업료')+(continued?' · 계속':'');
  return `<section class="mh-analysis${showZeros?' mh-with-zero':''}">
   <div class="mh-analysis-top"><h3>${head}</h3><span>${stats(r)}</span></div>
   <div class="mh-group-head"><span>과목</span><span>등록</span>${showZeros?'<span>0원</span>':''}<span>시간</span><span>수업료</span></div>
   ${ordered.map(g=>{
    const label=`<span class="mh-group-name"><i class="mh-dot" aria-hidden="true"></i>${esc(g.name)}</span>
     <span>${g.count}건</span>${showZeros?`<span class="mh-zero-count">${g.zero?g.zero+'건':'–'}</span>`:''}<span>${g.unknownTime?'—':C.duration(g.minutes)}</span>
     <span class="mh-group-fee"><i aria-hidden="true"><b style="width:${Math.max(0,100*g.amount/max).toFixed(2)}%"></b></i>${g.pending?'확인 필요':C.money(g.amount)}</span>`;
    const cls='mh-group-row mh-tone-'+tone(g.name);
    return paper?`<div class="${cls}">${label}</div>`:`<button type="button" class="${cls}" data-subject="${esc(g.name)}" aria-pressed="${selectedGroup===g.name}">${label}</button>`;
   }).join('')}
   ${!continued?`<div class="mh-subtotal"><span>${all.length>groups.length?'전체 '+all.length+'과목 · ':''}${r.plan.overrideSchedule?'진행 수업료':'수업료 합계'}</span><strong>${C.money(total)}</strong></div>`:''}
   ${!paper&&r.plan.overrideSchedule?`<p class="mh-future">남은 수업료 · 직접 입력 <b>${C.money(r.plan.future)}</b></p>`:''}
   ${!paper?'<p class="mh-hint">과목을 선택하면 해당 과목의 수업일만 볼 수 있어요.</p>':''}
  </section>`;
 }
 function compactCalendar(r){
  const days=new Map();
  for(const l of r.lessons){
   if(selectedGroup&&C.subject(l)!==selectedGroup)continue;
   if(!days.has(l.date))days.set(l.date,[]);
   days.get(l.date).push(l);
  }
  const count=new Date(Number(r.month.slice(0,4)),Number(r.month.slice(5)),0).getDate();
  const offset=new Date(r.month+'-01T00:00:00').getDay();
  const chosen=days.has(selectedDay)?selectedDay:[...days.keys()].sort().at(-1);
  const cells=Array.from({length:count},(_,i)=>{
   const day=i+1,date=r.month+'-'+String(day).padStart(2,'0'),lessons=days.get(date);
   if(!lessons)return `<span>${day}</span>`;
   const names=[...new Set(lessons.map(C.subject))];
   const dots=names.slice(0,5).map(n=>`<i class="mh-dot mh-tone-${tone(n)}"></i>`).join('');
   return `<button type="button" data-day="${date}" aria-pressed="${chosen===date}" aria-label="${day}일 ${esc(names.join(' '))} ${lessons.length}건">${day}<small aria-hidden="true">${dots}</small></button>`;
  });
  const list=days.get(chosen)||[],sum=list.every(l=>C.known(l.amount))?list.reduce((t,l)=>t+l.amount,0):null;
  return `<section class="mh-date-view"><div class="mh-analysis-top"><h3>${C.monthName(r.month)} 수업일</h3>
    <span>${esc(selectedGroup||'전체 과목')} · ${days.size}일</span></div>
   <div class="mh-mini">${['일','월','화','수','목','금','토'].map(d=>`<strong>${d}</strong>`).join('')}${'<span></span>'.repeat(offset)}${cells.join('')}</div>
   <div class="mh-daily" aria-live="polite">${chosen?`<div class="mh-subtotal"><span>${Number(chosen.slice(-2))}일 · ${list.length}건</span><strong>${C.money(sum)}</strong></div>`:''}
   ${list.map(l=>`<div><span><i class="mh-dot mh-tone-${tone(C.subject(l))}"></i>${esc(C.subject(l))} · ${esc(l.teacher||'강사 미기재')}</span>
     <b>${C.money(l.amount)}</b><small>${esc([l.start&&l.end?l.start+'–'+l.end:'',C.known(l.minutes)?C.duration(l.minutes):'',C.status(l),l.discountParts?.length?'할인 반영':''].filter(Boolean).join(' · '))}</small></div>`).join('')}</div>
  </section>`;
 }
 function detail(r){
  const overridden=r.plan.overrideSchedule;
  const full=`<section class="mh-calendar-section"><div class="mh-calendar-title"><h2>${C.monthName(r.month)} 수업 달력</h2><span>${overridden?'진행 내역만 표시':r.plan.scheduledCount?`전체 ${r.lessons.length}건 중 예정 ${r.plan.scheduledCount}건`:`등록 내역 ${r.lessons.length}건`}</span></div>${calendar(r)}<div id="mhLessonDetail" class="mh-lesson-detail" aria-live="polite">수업을 누르면 시간과 금액을 볼 수 있어요.</div></section>`;
  if(dense(r))return `<div class="mh-overview">${subjectSummary(r)}${compactCalendar(r)}</div>
   <details class="mh-full"><summary>수업 달력 전체 보기 · ${r.lessons.length}건</summary>${full}</details>`;
  return `${full}<aside class="mh-subject-panel"><h3>${overridden?'진행 수업료':'과목별 수업료'}</h3><p class="mh-hint">과목을 선택하면 달력에서 해당 수업을 확인할 수 있습니다.</p><div class="mh-subjects">${C.groups(r).map(g=>`<button type="button" data-subject="${esc(g.name)}" aria-pressed="${selectedGroup===g.name}"><span><strong>${esc(g.name)}</strong><small>${g.count}건 · ${g.unknownTime?'시간 미등록':C.duration(g.minutes)}</small></span><b>${g.pending?'확인 필요':C.money(g.amount)}</b></button>`).join('')||'<p>등록된 수업이 없습니다.</p>'}</div>
   ${overridden?`<p class="mh-future">남은 수업료 · 직접 입력 <b>${C.money(r.plan.future)}</b></p>`:''}</aside>`;
 }
 const unavailable=r=>!r||!r.plan.hasActivity||!!r.blockers.length||r.closing===null;
 function refreshEstimate(typing=false){
  const previous=row();
  if(typing)projections=C.projectMonths(data,edits);
  const r=row(),p=r.plan;
  buttons().forEach(b=>b.disabled=unavailable(r)||outputBusy);
  $('mhReset').disabled=!Object.values(edits[r.month]||{}).some(Boolean);
  $('mhBody').querySelectorAll('[data-estimate]').forEach(input=>{
   const message=p.errors[input.dataset.estimate]||'';
   input.setAttribute('aria-invalid',String(!!message));
   $(input.id+'-error').textContent=message;
   $(input.id+'-error').hidden=!message;
  });
  $('mhFlow').innerHTML=flow(r);
  $('mhStatement').innerHTML=statement(r);
  host.querySelectorAll('[data-month]').forEach(b=>b.onclick=()=>{selectedMonth=b.dataset.month;selectedGroup='';selectedDay='';hidePreview();render();});
  // Keep the selected lesson and calendar in place while the amount changes.
  if(typing&&previous.plan.overrideSchedule===p.overrideSchedule){
   const future=$('mhActivity').querySelector('.mh-future b');
   if(future)future.textContent=C.money(p.future);
   return;
  }
  if(typing){selectedGroup='';selectedDay='';}
  $('mhBody').querySelector('.mh-selected-context span').textContent=stats(r);
  const detailsOpen=$('mhActivity').querySelector('.mh-full')?.open;
  $('mhActivity').classList.toggle('mh-busy-month',dense(r));
  $('mhActivity').innerHTML=detail(r);
  if(detailsOpen&&$('mhActivity').querySelector('.mh-full'))$('mhActivity').querySelector('.mh-full').open=true;
  $('mhSource').innerHTML=`<h3>조회한 수납 기록</h3>${receiptsTable(r.source,true)}<p>원본 기준 · 시작 잔액 ${C.signed(r.source.opening)} · 수업료 ${C.money(r.source.charges)} · 납부·환불 반영 ${amount(C.known(r.source.paid)?-r.source.paid:null)} · 잔액 ${C.signed(r.source.closing)}</p>${notes(r.source)}`;
  host.querySelectorAll('[data-subject]').forEach((b,i)=>b.onclick=()=>{
   selectedGroup=selectedGroup===b.dataset.subject?'':b.dataset.subject;
   selectedDay='';refreshEstimate();
   $('mhActivity').querySelectorAll('[data-subject]')[i].focus({preventScroll:true});
  });
  host.querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{
   selectedDay=b.dataset.day;refreshEstimate();
   $('mhActivity').querySelector(`[data-day="${selectedDay}"]`).focus({preventScroll:true});
  });
  host.querySelectorAll('[data-lesson]').forEach(b=>b.onclick=()=>{const l=r.lessons.find(l=>l.id===b.dataset.lesson);selectedDay=l.date;$('mhLessonDetail').innerHTML=`<strong>${esc(l.date+' · '+l.className)}</strong><span>${esc(l.teacher||'강사 미기재')} · ${esc(l.start||'시각 미기재')}${l.end?'–'+esc(l.end):''} · ${esc(C.status(l))}</span><b>${C.money(l.amount)}</b>${l.discountParts?.length?'<span>할인이 반영된 수업료입니다.</span>':''}`;});
 }
 function hidePreview(){
  $('mhPreview').hidden=true;
  $('mhPages').replaceChildren();
  $('mhIncludeDetails').disabled=false;
  $('mhRange').value='';
 }
 function render(){
  projections=C.projectMonths(data,edits);
  const r=row();
  calendarPreference=false;$('mhIncludeCalendar').checked=!dense(r);
  $('mhStatus').textContent=`${data.studentName} · ${r.month} · 조회 기준 ${new Date(data.asOf).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}`;
  $('mhIncludeDetails').disabled=!!selectedRange();
  $('mhBody').innerHTML=`<nav class="mh-flow" id="mhFlow" aria-label="월별 정산 흐름"></nav>
   <p class="mh-selected-context"><strong>${esc(data.studentName)} · ${FeeMonthPicker.format(r.month)}</strong><span>${stats(r)}</span></p>
   <div class="mh-estimate"><section class="mh-story" id="mhStatement" aria-label="예상 정산 결과" aria-live="polite" aria-atomic="true"></section>${editor(r)}</div>
   <div id="mhActivity" class="mh-layout"></div>
   <details class="mh-ledger"><summary>원본 납부·환불과 정산 근거 보기</summary><div id="mhSource"></div></details>`;
  $('mhReset').onclick=()=>{delete edits[r.month];revision++;hidePreview();render();$('mh-quote').focus();};
  host.querySelectorAll('[data-estimate]').forEach(input=>{
   input.oninput=()=>{
    (edits[r.month]??={})[input.dataset.estimate]=input.value;
    revision++;hidePreview();refreshEstimate(true);
   };
   if(input.dataset.estimate!=='reason')input.onblur=()=>{
    const value=C.parseAmount(input.value);
    if(C.known(value)){
     input.value=C.money(value).slice(0,-1);
     (edits[r.month]??={})[input.dataset.estimate]=input.value;
    }
   };
  });
  refreshEstimate();
 }

 function receiptsTable(r,staff=false){
  const help=staff?[...new Set(r.receipts.map(p=>FeeFinancialSources.recovery(p.blocked)).filter(Boolean))]:[];
  return `${r.plan?.payment!=null?'<p>아래는 조회 당시 기록입니다. 이번 안내에는 직접 확인한 납부액 '+C.money(r.paid)+'을 적용했습니다.</p>':''}<table class="mh-table"><thead><tr><th>납부일</th><th>내용</th><th>정산 반영</th></tr></thead><tbody>${r.receipts.map(p=>`<tr><td>${esc(p.date||'날짜 확인')}${staff&&p.campus?'<br>'+esc(p.campus):''}</td><td>${esc(p.label)}${p.blocked?' · '+(staff?esc(p.blocked):'확인 필요'):''}</td><td>${amount(p.amount)}</td></tr>`).join('')||'<tr><td colspan="3">연결된 납부·환불 내역이 없습니다.</td></tr>'}</tbody></table><p class="mh-hint">납부는 잔액에서 차감(−), 환불은 더하기(+)로 표시합니다.</p>${help.map(t=>'<p class="mh-hint">'+esc(t)+'</p>').join('')}`;
 }
 function printHeader(r,subtitle){return `<header class="mh-paper-header"><img src="assets/brand/sedu-warm.svg" alt="에스에듀"><div><span>에스에듀 반포관</span><h2>${esc(data.studentName)} · ${/^\d{4}-\d{2}$/.test(r.month)?FeeMonthPicker.format(r.month):r.month}</h2><p>${subtitle}${r.provisional?' · 예상 금액':''}</p></div></header>`;}
 function selectedRange(){
  if($('mhPreview').hidden||!$('mhRange').value)return null;
  const [start,end]=$('mhRange').value.split('_');
  return projections.filter(r=>r.month>=start&&r.month<=end);
 }
 const periodName=count=>['','한 달','두 달','세 달'][count];
 const periodLabel=months=>{
  const first=months[0].month,last=months.at(-1).month;
  return FeeMonthPicker.format(first)+(first===last?'':' – '+(first.slice(0,4)===last.slice(0,4)?C.monthName(last):FeeMonthPicker.format(last)));
 };
 function syncRangeControls(){
  const available=!!row()&&active;
  for(const input of $('mhRangeCards').querySelectorAll('input')){
   input.checked=input.value===$('mhRange').value;
   input.disabled=outputBusy||input.dataset.blocked==='true'||!available;
  }
  for(const id of ['mhRangeImage','mhRangePdf','mhRangeCopy'])$(id).disabled=outputBusy||!available;
  $('mhRangeCards').setAttribute('aria-busy',String(outputBusy));
  $('mhPreviewCalendar').disabled=$('mhIncludeCalendar').disabled=outputBusy;
 }
 function rangeSummary(){
  const months=selectedRange()||[row()];
  $('mhRangeSummaryTitle').textContent=periodLabel(months);
  $('mhRangeSummaryHint').textContent=periodName(months.length)+' 안내'+(months.length>1&&$('mhIncludeCalendar').checked?' · 달력은 이미지에만 포함됩니다.':' · 이 기간으로 저장·복사합니다.');
  syncRangeControls();
 }
 function rangeOptions(){
  $('mhRange').value='';
  const choices=[[row()],...projections.slice(0,-1).map((_,i)=>projections.slice(i,i+2)),projections];
  $('mhRangeCards').replaceChildren(...choices.map((months,index)=>{
   const first=months[0].month,last=months.at(-1).month,value=index?first+'_'+last:'',blocked=months.filter(unavailable);
   const label=document.createElement('label');label.className='mh-range-card';
   const input=document.createElement('input');input.type='radio';input.name='history-notice-range';input.className='mh-range-input';input.value=value;input.checked=!index;input.dataset.blocked=String(!!blocked.length);
   const year=first.slice(0,4)===last.slice(0,4)?first.slice(0,4)+'년':first.slice(0,4)+'년 → '+last.slice(0,4)+'년';
   const title=C.monthName(first)+(first===last?'':' – '+C.monthName(last));
   label.innerHTML=`<span class="mh-range-card-top"><span>${periodName(months.length)}</span><span class="mh-range-check" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m4 10 4 4 8-8"/></svg></span></span><strong>${title}</strong><span class="mh-range-year">${year}</span>${blocked.length?`<small class="mh-range-unavailable">${blocked.map(r=>C.monthName(r.month)).join('·')} 금액 확인 필요</small>`:''}`;
   label.prepend(input);
   input.onchange=()=>{
    if(!input.checked||input.disabled||outputBusy||!data||renderKey!==context()||$('mhPreview').hidden)return;
    $('mhRange').value=value;
    const compare=months.length>1;
    if(compare)$('mhIncludeDetails').checked=false;
    if(!calendarPreference)$('mhIncludeCalendar').checked=!months.some(dense);
    $('mhIncludeDetails').disabled=compare;
    preview(false);
   };
   return label;
  }));
 }
 function carryDiagram(closingMonth,closing,opening,source,provisional=false){
  const next=C.monthName(C.shift(closingMonth,1));
  const label=opening===null?'확인 필요':opening<0?'이월금 차감':opening>0?'초과금 추가':'차액 없음';
  return `<div class="mh-transfer"><div><small>${C.monthName(closingMonth)} 말 잔액${provisional?' · 잠정':''}</small><b>${amount(closing)}</b></div>
   <span class="mh-transfer-arrow" aria-hidden="true">→</span>
   <div><small>${next} 시작 · ${source==='saved'?'별도 입력':closing!==opening?'잔액 확인':label}</small><b>${amount(opening)}</b></div></div>`;
 }
 function monthCalendar(r){
  const year=r.month.slice(0,4);
  return `<section class="mh-parent-calendar"><h3>${year}년 ${C.monthName(r.month)} 수업 달력</h3>${r.plan.overrideSchedule?'<p>남은 수업은 총액으로 반영해 달력에서 제외했습니다.</p>':''}${calendar(r,true,true)}</section>`;
 }
 function comparison(months,footer,includeCalendars){
  const start=months[0],last=months.at(-1);
  const basisNotes=months.filter(r=>r.plan.noReceipt||r.plan.recordedOnly).map(r=>`<p class="mh-change-note">${C.monthName(r.month)} · ${C.basis(r)}</p>`).join('');
  const links=months.slice(1).map((r,i)=>`<section>${carryDiagram(months[i].month,months[i].closing,r.opening,r.openingSource,months[i].provisional)}<p>${C.carryExplanation(months[i],r)}</p></section>`).join('');
  const line=(label,format)=>`<tr><th scope="row">${label}</th>${months.map(r=>`<td>${format(r)}</td>`).join('')}</tr>`;
  return `<article class="mh-paper mh-comparison${includeCalendars?' mh-scroll-paper':''}">${printHeader({month:start.month+' ~ '+last.month,provisional:months.some(r=>r.provisional)},months.length===3?'세 달 수강료 정산 안내':'두 달 수강료 정산 안내')}
   <table><thead><tr><th scope="col">정산 내역</th>${months.map(r=>`<th scope="col">${C.monthName(r.month)}${r.provisional?' · 잠정':''}</th>`).join('')}</tr></thead><tbody>
   ${months.some(r=>C.known(r.plan.quote))?line('처음 안내',r=>C.known(r.plan.quote)?C.money(r.plan.quote):'—'):''}
   ${line('진행 수업료',r=>amount(r.plan.done))}${line('남은 수업료',r=>amount(r.plan.future))}
   ${line('시작 잔액',r=>amount(r.opening))}${line('정산 금액',r=>amount(r.plan.total))}
   ${months.some(r=>C.known(r.plan.quote))?line('안내 대비',r=>C.known(r.plan.delta)?amount(r.plan.delta):'—'):''}
   ${line('납부·환불 반영',r=>amount(-r.paid))}${line('정산 차액',r=>amount(r.closing))}
   </tbody></table>${basisNotes}${months.map(r=>r.plan.reason||r.plan.changed?`<p class="mh-change-note">${C.monthName(r.month)} · ${r.plan.changed?'입력한 예상 내역 반영 ':''}${esc(r.plan.reason)}</p>`:'').join('')}${links}<p><strong>${C.onwardExplanation(last)}</strong></p>
   <p class="mh-formula">납부액은 빼고 환불액은 더해 계산해요.<br>${C.terms.credit}<br>${C.terms.due}</p>${includeCalendars?months.map(monthCalendar).join(''):''}${footer}</article>`;
 }
 function lessonRows(r){
  return r.lessons.map(l=>`<tr><td>${esc(l.date.slice(5))}</td><td>${esc(C.subject(l))} · ${esc(l.teacher)}<small>${esc(l.start||'')}${l.end?'–'+esc(l.end):''} · ${esc(C.status(l))}</small></td><td>${C.money(l.amount)}${l.discountParts?.length?'<small>할인 반영</small>':''}</td></tr>`);
 }
 function pages(paginate=false){const r=row(),footer=`<footer>수업·납부 내역 조회 · ${esc(new Date(data.asOf).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}))}</footer>`;
  const months=selectedRange();
  const withCalendar=$('mhIncludeCalendar').checked;
  if(months)return comparison(months,footer,!paginate&&withCalendar);
  const groups=C.groups(r).sort((a,b)=>b.amount-a.amount);
  const summary=`<div class="mh-paper-summary">${statement(r,true)}${subjectSummary(r,true,paginate?groups.slice(0,9):groups)}</div>`;
  if(!paginate){
   const details=$('mhIncludeDetails').checked?`<h3>수업료 상세 근거</h3><table class="mh-table"><thead><tr><th>날짜</th><th>수업</th><th>적용 수업료</th></tr></thead><tbody>${lessonRows(r).join('')}</tbody></table><h3>납부·환불 기록</h3>${receiptsTable(r)}`:'';
   return `<article class="mh-paper mh-scroll-paper">${printHeader(r,'수업·정산 안내')}${summary}${withCalendar?monthCalendar(r):''}${details}${footer}</article>`;
  }
  // Dense calendars are split at week boundaries, never shrink the text to fit.
  const cal=document.createElement('div');cal.innerHTML=calendar(r,true);const cells=[...cal.querySelector('.mh-calendar').children],weeks=[];for(let i=0;i<cells.length;i+=7)weeks.push(cells.slice(i,i+7));
  const chunks=[];let chunk=[],weight=0;for(const week of weeks){const total=Math.max(1,...week.map(c=>c.querySelectorAll('.mh-event').length));
   // Continue a dense week without dropping any lesson or reducing the font size.
   for(let start=0;start<total;start+=4){const slice=week.map(cell=>{const copy=cell.cloneNode(true);[...copy.querySelectorAll('.mh-event')].forEach((event,i)=>{if(i<start||i>=start+4)event.remove();});if(start&&copy.querySelector('.mh-date'))copy.querySelector('.mh-date').textContent+=' · 계속';return copy;});const w=Math.min(4,total-start);if(chunk.length&&(weight+w>8||start)){chunks.push(chunk);chunk=[];weight=0;}chunk.push(...slice);weight+=w;}
  }if(chunk.length)chunks.push(chunk);
  const result=(withCalendar?chunks:[]).map((cells,i)=>`<article class="mh-paper">${printHeader(r,(r.plan.overrideSchedule?'진행한 수업 달력':'수업 달력')+(i?' · 계속':''))} <div class="mh-weekdays">${['일','월','화','수','목','금','토'].map(d=>`<span>${d}</span>`).join('')}</div><div class="mh-calendar">${cells.map(c=>c.outerHTML).join('')}</div>${footer}</article>`);
  for(let i=9;i<groups.length;i+=16){
   result.splice((i-9)/16,0,`<article class="mh-paper">${printHeader(r,'과목별 수업료')}${subjectSummary(r,true,groups.slice(i,i+16),true)}${footer}</article>`);
  }
  result.unshift(`<article class="mh-paper">${printHeader(r,'수업·정산 안내')}${summary}${footer}</article>`);
  if(!$('mhIncludeDetails').checked)return result.map((html,i)=>html.replace('</footer>',` · ${i+1}/${result.length}</footer>`)).join('');
  const rows=lessonRows(r);
  for(let i=0;i<rows.length;i+=16)result.push(`<article class="mh-paper">${printHeader(r,'수업료 상세 근거')}<table class="mh-table"><thead><tr><th>날짜</th><th>수업</th><th>적용 수업료</th></tr></thead><tbody>${rows.slice(i,i+16).join('')}</tbody></table>${footer}</article>`);
  for(let i=0;i<r.receipts.length;i+=16)result.push(`<article class="mh-paper">${printHeader(r,'납부·환불 상세 근거')}${receiptsTable({...r,receipts:r.receipts.slice(i,i+16)})}${footer}</article>`);
  return result.map((html,i)=>html.replace('</footer>',` · ${i+1}/${result.length}</footer>`)).join('');
 }
 function preview(scroll=true){if(!row()||buttons()[0].disabled)return;$('mhPreviewCalendar').checked=$('mhIncludeCalendar').checked;$('mhRangeCopyStatus').textContent='';if($('mhPreview').hidden)rangeOptions();$('mhPreview').hidden=false;rangeSummary();$('mhPages').innerHTML=pages();if(scroll)$('mhPreview').scrollIntoView({behavior:'instant',block:'start'});}
 function outputStatus(message){$('mhStatus').textContent=message;if(!$('mhPreview').hidden)$('mhRangeCopyStatus').textContent=message;}
 async function exportPages(kind){
  if(outputBusy||!row()||buttons()[0].disabled)return;const editVersion=revision,token=epoch,key=renderKey,fingerprint=data.fingerprint,selected=selectedMonth,range=$('mhPreview').hidden?'':$('mhRange').value,details=$('mhIncludeDetails').checked,includeCalendar=$('mhIncludeCalendar').checked;
  outputBusy=true;syncRangeControls();buttons().forEach(b=>b.disabled=true);outputStatus('최신 자료를 확인하고 안내 문서를 만들고 있어요…');
  let exportHost;
  const guard=()=>{if(editVersion!==revision||token!==epoch||!active||key!==context()||selected!==selectedMonth||range!==($('mhPreview').hidden?'':$('mhRange').value)||details!==$('mhIncludeDetails').checked||includeCalendar!==$('mhIncludeCalendar').checked||!isServerConfigured())throw Error('입력 내용이나 학생·월, 로그인 상태가 바뀌었습니다. 다시 출력해 주세요.');};
  try{
   const response=await getSupabaseClient().rpc('feecalc_monthly_history',{p_student_id:data.studentId,p_month:data.month});guard();if(response.error)throw Error(response.error.message);C.validate(response.data,data.studentId,data.month);
   if(response.data.fingerprint!==fingerprint){
    // The validated verification response already contains the full latest history.
    // Keep the selected month, but discard previews built from the old source.
    setSnapshot(response.data);cache.set(key,{at:Date.now(),data});selectedGroup='';selectedDay='';
    $('mhPreview').hidden=true;$('mhPages').replaceChildren();render();
    throw Error('원본 내역이 변경되어 다시 불러왔습니다. 임시 입력은 초기화했습니다. 금액을 확인한 뒤 출력해 주세요.');
   }
   data=response.data;
   await waitForFeeImageLibrary();guard();
   exportHost=document.createElement('div');exportHost.className='mh-export';exportHost.innerHTML=pages(kind==='pdf');document.body.append(exportHost);await document.fonts.ready;
   const images=await Promise.all([...exportHost.querySelectorAll('img')].map(async img=>{await img.decode();const blob=await(await fetch(img.src)).blob();return await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.readAsDataURL(blob);});}));
   [...exportHost.querySelectorAll('img')].forEach((img,i)=>img.src=images[i]);
   const canvases=[];for(const paper of exportHost.children){guard();if(kind==='pdf'&&paper.scrollHeight/paper.offsetWidth>802/555)throw Error('한 페이지에 담기 어려운 긴 내역이 있습니다. 상세 근거 포함을 해제해 다시 저장하거나, 화면에서 월별 내역을 확인해 주세요.');canvases.push(await html2canvas(paper,{scale:1.5,useCORS:true,backgroundColor:'#fffefa',windowWidth:1200,scrollX:0,scrollY:0}));}guard();
   const name=`${data.studentName.replace(/[^\w가-힣-]/g,'_')}_${range||selected}_수강료히스토리`;
   if(kind==='pdf'){const pdf=await FeeHistoryPdf.create(canvases);guard();download(pdf,name+'.pdf');}else{
    const canvas=canvases[0];const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));guard();if(!blob)throw Error('이미지 생성에 실패했습니다.');download(blob,name+'.png');
   }
   outputStatus('안내 파일을 저장했습니다. 학부모님께 전달하기 전에 내용을 확인해 주세요.');
  }catch(e){if(token===epoch&&active)outputStatus(e.message||'출력에 실패했습니다. 다시 시도해 주세요.');}
  finally{exportHost?.remove();outputBusy=false;syncRangeControls();if(data&&active)buttons().forEach(b=>b.disabled=unavailable(row()));}
 }
 function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
 $('mhMonth').onchange=()=>load();$('mhReload').onclick=()=>load(true);
 $('mhRangeImage').onclick=()=>exportPages('image');
 $('mhRangePdf').onclick=()=>exportPages('pdf');
 for(const id of ['mhIncludeCalendar','mhPreviewCalendar'])$(id).onchange=()=>{
  calendarPreference=true;$('mhIncludeCalendar').checked=$(id).checked;
  if(!$('mhPreview').hidden)preview(false);
 };
 $('mhIncludeDetails').onchange=()=>{if(!$('mhPreview').hidden){preview(false);}};$('mhParent').onclick=()=>preview();$('mhClosePreview').onclick=()=>{$('mhIncludeDetails').disabled=false;$('mhPreview').hidden=true;$('mhParent').focus();};$('mhImage').onclick=()=>exportPages('image');$('mhPdf').onclick=()=>exportPages('pdf');
 async function copyExplanation(){
  if(!data||!row()||$('mhCopy').disabled)return;
  const months=selectedRange();
  const status=$('mhPreview').hidden?$('mhStatus'):$('mhRangeCopyStatus');
  const copiedContext=context(),copiedRange=$('mhRange').value,copiedMonth=selectedMonth;
  try{
   await navigator.clipboard.writeText(months?C.comparisonMessage(data,months):C.message(data,row()));
   if(copiedContext!==context()||copiedRange!==$('mhRange').value||copiedMonth!==selectedMonth)return;
   status.textContent=months?months.length+'개월 정산 설명을 복사했습니다.':'설명 문구를 복사했습니다.';
  }catch{status.textContent='클립보드 접근이 제한됐습니다. 학부모용 보기에서 내용을 확인해 주세요.';}
 }
 $('mhCopy').onclick=copyExplanation;
 $('mhRangeCopy').onclick=copyExplanation;
 document.addEventListener('feecalc-auth-change',()=>{invalidate();scope='';edits={};cache.clear();pending.clear();identity='';registrySignature='';dismiss();composing=false;search.value='';reflectStudent(null);$('mhStatus').textContent='로그인 상태가 바뀌었습니다. 학생을 다시 선택해 주세요.';});
 const nav=document.createElement('button');nav.type='button';nav.dataset.purpose='monthly-history';nav.innerHTML=icon+'월별 수강료 히스토리';nav.onclick=()=>FeeCalendar.navigate('monthly-history');$('productHeader').querySelector('[data-purpose="history"]').after(nav);
 window.FeeMonthlyHistory={open,close,sync,get active(){return active;}};buttons().forEach(b=>b.disabled=true);
})();
