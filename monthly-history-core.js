(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FeeMonthlyHistoryCore=api;})(typeof globalThis==='object'?globalThis:this,function(){
 const known=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e10;
 const money=v=>known(v)?Math.abs(v).toLocaleString('ko-KR',{maximumFractionDigits:2})+'원':'확인 필요';
 const signed=v=>known(v)?(v>0?'+':v<0?'−':'')+money(v):'확인 필요';
 const shift=(m,n)=>{const d=new Date(m+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7);};
 const subject=l=>String(l.className||'수업').split(/[-·(]/)[0].trim()||'수업';
 const statuses={regular:'정규',absence:'결석예고 · 0원',cancel:'당일취소',absenceMakeup:'결석보강',cancelMakeup:'당취보충',lateMakeup:'지각보충',free:'무료보충',makeup:'보강',supplement:'보충',study:'학습',late:'지각'};
 const status=l=>(statuses[l.kind]||l.kind||'수업')+(l.scheduled?' · 예정':'');
 function validate(data,id,month){
  if(data?.version!==1||data.studentId!==id||data.month!==month||!Array.isArray(data.months)||data.months.length!==3||!data.fingerprint||!data.asOf)throw Error('조회한 학생·월을 확인하지 못했습니다. 다시 조회해 주세요.');
  data.months.forEach((r,i)=>{
   if(r.month!==shift(month,i-2)||!Array.isArray(r.lessons)||r.lessons.length>1000||!Array.isArray(r.receipts)||!Array.isArray(r.blockers))throw Error('월별 내역 형식이 올바르지 않습니다.');
   for(const key of ['opening','charges','paid','closing','nextOpening','openingAdjustment'])if(r[key]!==null&&!known(r[key]))throw Error('정산 금액을 확인하지 못했습니다.');
   const ids=new Set();for(const l of r.lessons){if(!l.id||ids.has(l.id)||!/^\d{4}-\d{2}-\d{2}$/.test(l.date)||!l.date.startsWith(r.month+'-')||new Date(l.date+'T00:00:00Z').toISOString().slice(0,10)!==l.date||(l.amount!==null&&!known(l.amount)))throw Error('수업 날짜·금액·중복 여부를 확인해 주세요.');ids.add(l.id);}
   if(r.closing!==null&&(r.blockers.length||![r.opening,r.charges,r.paid].every(known)||Math.abs(r.opening+r.charges-r.paid-r.closing)>0.011))throw Error('정산 합계가 일치하지 않습니다.');
  });return data;
 }
 // All edits are local to a validated three-month snapshot. Rates are never
 // reconstructed from rounded per-hour prices, and manual totals replace a source.
 const round=v=>Math.round(v*100)/100;
 function parseAmount(raw){
  const text=String(raw??'').trim();
  if(!text)return null;
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text))return NaN;
  const value=Number(text.replaceAll(',',''));
  return known(value)?value:NaN;
 }
 function projectMonths(data,edits={}){
  const result=[];
  for(const source of data.months){
   const edit=edits[source.month]||{},previous=result.at(-1);
   const quote=parseAmount(edit.quote),payment=parseAmount(edit.payment),remaining=parseAmount(edit.remaining);
   const reason=String(edit.reason||'').trim(),errors={};
   for(const [field,value] of Object.entries({quote,payment,remaining})){
    if(Number.isNaN(value))errors[field]='0~100억 원 범위에서 소수 둘째 자리까지 입력하세요.';
   }
   const recorded=source.lessons.filter(l=>!l.scheduled),scheduled=source.lessons.filter(l=>l.scheduled);
   const sum=rows=>rows.every(l=>known(l.amount))?round(rows.reduce((n,l)=>n+l.amount,0)):null;
   const scheduledFee=sum(scheduled);
   const validCharges=known(source.charges)&&known(scheduledFee)&&source.lessons.every(l=>known(l.amount))&&
    Math.abs(sum(source.lessons)-source.charges)<=0.011;
   const done=validCharges?round(source.charges-scheduledFee):null;
   const saved=source.nextOpeningSource==='saved';
   const blockers=[...source.blockers];
   if(saved&&!known(source.nextOpening))blockers.push('다음 달에 따로 입력한 시작 잔액을 확인해 주세요.');
   if(!validCharges&&!blockers.length)blockers.push('수업별 금액과 수업료 합계를 확인해 주세요.');
   if(source.receipts.some(item=>item.blocked||!known(item.amount))&&!blockers.length)blockers.push('납부·환불 기록을 확인해 주세요.');
   // Carry an edited estimate forward only across a verified automatic link.
   const linked=previous&&source.openingSource==='automatic'&&known(previous.source.closing)&&
    previous.source.closing===source.opening&&previous.source.nextOpeningSource!=='saved';
   const inherit=linked&&previous.plan.affectsNext;
   const opening=inherit?previous.closing:source.opening;
   if(inherit&&!known(opening))blockers.push(monthName(previous.month)+'의 예상 정산을 먼저 확인해 주세요.');
   const hasPaid=source.paidSource==='saved'||source.receipts.length>0||source.paid!==0;
   const paid=payment===null?source.paid:payment;
   const hasActivity=!!(source.lessons.length||source.receipts.length||source.openingSource==='saved'||source.paidSource==='saved'||opening||payment!==null||remaining!==null||quote!==null);
   // Only a successful, reconciled zero is a zero. Missing source amounts,
   // blocked receipts and unpriced lessons still prevent output.
   const noReceipt=hasActivity&&!hasPaid&&payment===null&&known(source.paid);
   const recordedOnly=!!(hasActivity&&source.provisional&&!scheduled.length&&remaining===null);
   if(reason.length>100)errors.reason='변경 내용은 100자 이내로 입력하세요.';
   const future=errors.remaining?null:remaining===null?scheduledFee:remaining;
   const overrideSchedule=known(remaining)&&remaining!==scheduledFee;
   const charges=known(done)&&known(future)?round(done+future):null;
   const total=known(opening)&&known(charges)?round(opening+charges):null;
   const canCalculate=known(total)&&known(paid)&&known(round(total-paid))&&known(source.closing)&&!blockers.length;
   if(!canCalculate&&!blockers.length&&!Object.keys(errors).length)blockers.push('원본 정산 금액과 수업료 범위를 확인해 주세요.');
   const closing=canCalculate&&!Object.keys(errors).length?round(total-paid):null;
   const changed=payment!==null||remaining!==null||!!inherit;
   const plan={quote,payment,remaining,reason,done,scheduledFee,scheduledCount:scheduled.length,recordedCount:recorded.length,
    hasPaid,hasActivity,noReceipt,recordedOnly,unpaid:paid===0&&closing>0,errors,total,future,overrideSchedule,inherit:!!inherit,changed,affectsNext:!saved&&changed&&closing!==source.closing,
    delta:known(total)&&known(quote)?round(total-quote):null};
   result.push({...source,source,plan,opening,charges,paid,closing,blockers,provisional:source.provisional||changed,
    lessons:overrideSchedule?recorded:source.lessons,
    nextOpening:saved?source.nextOpening:closing,openingAdjustment:saved&&known(closing)?round(source.nextOpening-closing):null});
  }
  return result;
 }
 function explanation(r){
  const p=r.plan,month=monthName(r.month),next=monthName(shift(r.month,1));
  if(r.blockers.length)return {title:'정산 내역 확인 필요',text:r.blockers.join(' ')};
  if(!p.hasActivity)return {title:'등록된 수업·납부 내역이 없어요',text:'학생과 조회 월을 확인해 주세요.'};
  if(!known(r.closing))return {title:'예상 금액 확인 필요',text:Object.values(p.errors)[0]||'수업과 납부 내역을 확인해 주세요.'};
  const balance=r.closing,adjusted=r.nextOpeningSource==='saved';
  if(p.unpaid){
   const title=month+' '+(r.provisional?'현재 ':'')+'납부할 금액 '+money(balance);
   const fee=month+' 수업료 '+money(r.charges);
   const text=r.opening===0?fee+'을 기준으로 계산했어요.':
    fee+(r.opening>0?'에 ':'에서 ')+monthName(shift(r.month,-1))+(r.opening>0?' 초과금 ':' 이월금 ')+money(r.opening)+(r.opening>0?'을 더했어요.':'을 뺐어요.');
   return {title,text};
  }
  const title=balance===0?month+' 정산 차액 0원':
   adjusted?month+(balance<0?' 이월금 ':' 초과금 ')+money(balance):
   next+' 수강료'+(balance<0?'에서 ':'에 ')+money(balance)+(balance<0?' 차감':' 추가')+(r.provisional?' 예상':'');
  let text;
  if(r.paid<0)text='이번 달에는 납부액보다 환불액이 '+money(r.paid)+' 많아요. 이 차액을 정산에 반영했어요.';
  else if(p.total<0)text='지난달 이월금에서 이번 달 수업료를 빼고 '+money(p.total)+'이 남아요.'+(r.paid>0?' 이번 달에 낸 '+money(r.paid)+'도 함께 이월해요.':'');
  else if(balance===0)text='이번 달 정산 금액과 이미 낸 금액이 '+money(p.total)+'으로 같아요.';
  else if(balance<0)text='먼저 낸 '+money(r.paid)+'에서 이번 달 정산 금액 '+money(p.total)+'을 빼면 '+money(balance)+'이 남아요.';
  else text='이번 달 정산 금액은 '+money(p.total)+'으로, 이미 낸 '+money(r.paid)+'보다 '+money(balance)+' 많아요.';
  return {title,text};
 }
 function basis(r){
  const p=r.plan;
  if(!p||!p.hasActivity||!known(r.closing))return '';
  const parts=[];
  if(p.noReceipt)parts.push('수납 기록이 없어 납부액은 0원으로 계산했어요.');
  if(p.recordedOnly)parts.push('남은 수업 일정이 등록되면 금액이 달라질 수 있어요.');
  else if(r.provisional)parts.push('이후 수업이나 납부 내역에 따라 금액이 달라질 수 있어요.');
  return parts.join(' ');
 }
 function changeText(r){
  const {delta,quote,total}=r.plan;
  if(!known(delta))return '';
  if(total<0)return '처음 안내한 '+money(quote)+'보다 '+money(delta)+' 줄어 '+money(total)+'이 남아요.';
  const start='처음 안내한 '+money(quote)+'에서 ';
  return delta===0?'처음 안내한 '+money(quote)+'과 같아요.':start+money(delta)+(delta>0?' 늘어 ':' 줄어 ')+money(total)+'이 되었어요.';
 }
 function planLines(r){
  const p=r.plan,previous=monthName(shift(r.month,-1));
  return [
   ['진행 수업료',p.done],[p.recordedOnly?'예정 수업료 · 미등록':'남은 수업료',p.future],
   [previous+(r.opening<0?' 이월금':r.opening>0?' 초과금':' 정산 차액')+(p.inherit?' · 예상':r.openingSource==='saved'?' · 조정':''),r.opening],
   ['이번 달 정산 금액',p.total],
   [p.noReceipt?'납부액 · 수납 기록 없음':r.paid<0?'납부액 초과 환불':'이미 낸 금액'+(p.payment===null&&r.paidSource==='saved'?' · 조정':''),known(r.paid)&&!p.errors.payment?-r.paid:null],
   [p.unpaid?'납부할 금액':r.closing===null?'정산 차액':r.closing>0?'초과금':r.closing<0?'이월금':'정산 차액',r.closing]
  ];
 }
 function planMessage(r){
  const p=r.plan,n=explanation(r);
  return [n.title,n.text,changeText(r),p.reason,
   ...planLines(r).map(([label,v])=>label+' '+signed(v)),
   r.nextOpeningSource==='saved'?onwardExplanation(r):'',
   basis(r)
  ].filter(Boolean).join('\n');
 }
 function groups(row){
  const map=new Map();
  for(const l of row.lessons){
   const name=subject(l);
   if(!map.has(name))map.set(name,{name,count:0,minutes:0,amount:0,pending:false,ids:[],zero:0});
   const g=map.get(name);
   g.count++;g.unknownTime||=!known(l.minutes);g.minutes+=l.minutes||0;g.pending||=!known(l.amount);
   g.amount+=l.amount||0;g.ids.push(l.id);
   if(l.amount===0)g.zero++;
  }
  return [...map.values()];
 }
 function duration(minutes){
  const h=Math.floor(minutes/60),m=minutes%60;
  return [h?h+'시간':'',m||!h?m+'분':''].filter(Boolean).join(' ');
 }
 function studentMatches(registry,raw){
  const clean=value=>String(value||'').normalize('NFC').replace(/\s+/g,'').toLowerCase();
  const q=clean(raw),exact=[],prefix=[],other=[];
  if(!q)return {matches:registry,unique:null};
  for(const s of registry){
   const name=clean(s.name);
   if(name===q)exact.push(s);
   else if(name.startsWith(q))prefix.push(s);
   else if(name.includes(q)||clean(s.school).includes(q))other.push(s);
  }
  return {matches:[...exact,...prefix,...other],unique:exact.length===1?exact[0]:null};
 }
 const monthName=m=>Number(m.slice(5))+'월';
 const terms={credit:'이월금(−)은 미리 낸 금액이에요. 다음 달 수강료에서 빼요.',due:'초과금(+)은 납부액보다 더 발생한 수업료예요. 다음 달 수강료에 더해요.'};
 function narrative(row){
  if(row.blockers.length||row.closing===null)return {title:'내역을 확인하고 있어요',text:row.blockers.join(' ')||'이전 달 정산 근거를 확인해야 합니다.',tone:'pending'};
  if(!row.lessons.length&&!row.receipts.length&&row.openingSource!=='saved'&&row.paidSource!=='saved'&&!row.opening)return {title:'등록된 수업·납부 내역이 없어요',text:'조회 월을 바꾸거나 원본 기록을 확인해 주세요.',tone:'empty'};
  const previous=monthName(shift(row.month,-1)),current=monthName(row.month),next=monthName(shift(row.month,1));
  const n=row.closing;
  const adjusted=row.nextOpeningSource==='saved'&&row.openingAdjustment!==0;
  const title=adjusted?`${current} 정산 잔액은 ${signed(n)}이며 ${next} 시작 금액은 별도로 조정됐어요`:
   n===0?`${current} 정산 후 남은 금액은 0원이에요`:
   `${n<0?'이월금':'초과금'} · ${next} 수강료${n<0?'에서':'에'} ${money(n)} ${n<0?'차감':'추가'}${row.provisional?' 예상':''}`;
  const opening=row.openingSource==='saved'?`${current} 시작 잔액은 ${signed(row.opening)}으로 입력돼 있어요.`:
   row.opening===0?`${previous}에서 ${current}로 넘어온 잔액은 0원이에요.`:
   `${previous} ${row.opening<0?'이월금':'초과금'} ${money(row.opening)}을 ${current} 수강료${row.opening<0?'에서 뺐어요':'에 더했어요'}.`;
  const paid=row.paid<0?`납부보다 환불이 ${money(row.paid)} 많았어요.`:`환불을 뺀 납부액은 ${money(row.paid)}이에요.`;
  return {title,text:`${opening} ${current} 수업료는 ${money(row.charges)}이고, ${paid}`,tone:n>0?'positive':n<0?'negative':'balanced'};
 }
 function carryExplanation(first,second){
  const from=monthName(first.month),to=monthName(second.month);
  const saved=second.openingSource==='saved';
  const difference=second.opening-first.closing;
  return saved?
   `${to}에는 별도로 입력한 시작 잔액 ${signed(second.opening)}을 적용했어요. ${from} 말 잔액과의 차이는 ${signed(difference)}이에요.`:
   difference!==0?`${from} 말 잔액과 ${to} 시작 잔액이 ${money(difference)} 달라요. 정산 기록을 확인해 주세요.`:
   first.closing===0?`${from} 말 잔액이 0원이어서 ${to}은 0원으로 시작했어요.`:
   `${from} 말 ${first.closing<0?'이월금':'초과금'} ${money(first.closing)}이 ${to} 시작 잔액으로 넘어와 ${to} 수강료${first.closing<0?'에서 차감':'에 추가'}됐어요.`;
 }
 function onwardExplanation(last){
  const next=monthName(shift(last.month,1));
  if(last.nextOpeningSource==='saved'){
   const difference=last.openingAdjustment;
   return `${next}에는 별도로 입력한 시작 잔액 ${signed(last.nextOpening)}이 적용돼요.`+
    (known(difference)&&difference!==0?` 이번 달 정산 결과와의 차이는 ${signed(difference)}이에요.`:'');
  }
  if(last.closing===0)return `${next}로 넘어가는 잔액은 0원${last.provisional?'으로 예상돼요':'이에요'}.`;
  return last.plan?explanation(last).title:narrative(last).title;
 }
 function comparisonMessage(data,months){
  const last=months.at(-1);
  const summaries=months.map(r=>[
   r.month+' 정산'+(r.provisional?' (잠정)':''),
   '시작 잔액 '+signed(r.opening),'수업료 '+signed(r.charges),
   ...(r.plan?[changeText(r),r.plan.reason,'진행 수업료 '+money(r.plan.done)+' · 남은 수업료 '+money(r.plan.future),
    basis(r),r.plan.changed?'입력한 예상 내역을 반영했어요.':''].filter(Boolean):[]),
   '납부·환불 반영 '+signed(-r.paid),(r.plan?.unpaid?'납부할 금액 ':'월말 잔액 ')+signed(r.closing)
  ].join('\n'));
  return [data.studentName+' 학생 · '+months[0].month+' ~ '+last.month+' 수강료 정산 안내',
   ...summaries,...months.slice(1).map((r,i)=>carryExplanation(months[i],r)),onwardExplanation(last),terms.credit+'\n'+terms.due,
   '조회 기준 '+new Date(data.asOf).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})
  ].join('\n\n');
 }
 function message(data,row){
  if(row.plan)return [data.studentName+' 학생 · '+row.month+' 수강료 안내'+(row.provisional?' (예상)':''),planMessage(row),
   '조회 기준 '+new Date(data.asOf).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})].join('\n\n');
  const n=narrative(row);return `${data.studentName} 학생 · ${row.month} 수업·정산 안내\n${n.title}\n${n.text}\n\n${terms.credit}\n${terms.due}\n\n${groups(row).map(g=>`${g.name} ${g.count}건: ${g.pending?'확인 필요':money(g.amount)}`).join('\n')}\n\n전월 잔액 ${signed(row.opening)} + 수업료 ${money(row.charges)} − 순수납액 ${row.paid<0?'−':''}${money(row.paid)} = 잔액 ${signed(row.closing)}${row.openingSource==='saved'?'\n전월 잔액은 저장된 시작 잔액을 사용했습니다.':''}${row.paidSource==='saved'?'\n순수납액은 인트라넷에서 저장한 조정 금액을 사용했습니다.':''}${row.nextOpeningSource==='saved'?`\n다음 달에는 별도로 저장된 시작 잔액 ${signed(row.nextOpening)}이 적용됩니다. 위 정산 잔액과의 차이 ${signed(row.openingAdjustment)}는 별도 확인 대상입니다.`:''}\n${row.provisional?'진행 중인 달의 잠정 안내입니다. 이후 수업·수납에 따라 달라질 수 있습니다.':'현재 저장된 기록 기준이며 과거 안내서와 다를 수 있습니다.'}\n조회 기준: ${new Date(data.asOf).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}`;}
 return {duration,studentMatches,basis,parseAmount,projectMonths,explanation,changeText,planLines,onwardExplanation,carryExplanation,comparisonMessage,monthName,terms,known,money,signed,shift,subject,status,validate,groups,narrative,message};
});
