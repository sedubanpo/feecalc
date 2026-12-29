(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FeeFinancialSources=api;})(typeof globalThis==='object'?globalThis:this,function(){
 const month=v=>typeof v==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(v);
 const amount=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e10;
 // Only the server resolves business → campus. Older saved rows may lack the display field.
 const campusName=value=>typeof value==='string'&&/^[가-힣0-9]{1,15}관$/.test(value)?value:'';
 function recovery(message){
  if(/수납\s*관\s*확인/.test(message))return '데스크 포털에서 해당 납부일의 수납 관을 확인하세요. 관이 맞으면 관리자에게 관 등록 여부를 문의하세요.';
  if(/학생 연결|수납 연결/.test(message))return '인트라넷에서 수납 내역이 이 학생과 연결되어 있는지 확인하세요.';
  if(/청구 기준|단가·청구/.test(message))return '인트라넷에서 해당 월의 수업 단가와 청구 기준을 확인하세요.';
  if(/납부일|납부금액|수납 귀속월|수납 항목|결제링크 결제/.test(message))return '데스크 포털에서 납부일, 귀속월, 결제·환불 내역을 확인하세요.';
  return '';
 }
 function provenance(s){
  if(!s||!['desk','intranet'].includes(s.provider)||typeof s.id!=='string'||!s.id||s.id.length>200||typeof s.studentId!=='string'||!s.studentId||s.studentId.length>200||!month(s.month)||!month(s.targetMonth)||typeof s.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(s.fingerprint)||!amount(s.originalAmount))return null;
  const campus=s.provider==='desk'?campusName(s.campus):'';
  const edited=s.provider==='intranet'&&s.month===s.targetMonth&&amount(s.editedAmount)&&s.editedAmount!==s.originalAmount;
  return {provider:s.provider,id:s.id,studentId:s.studentId,month:s.month,targetMonth:s.targetMonth,fingerprint:s.fingerprint,originalAmount:s.originalAmount,...(campus?{campus}:{}),...(edited?{editedAmount:s.editedAmount}:{})};
 }
 const balanceKind=value=>value<0?'carry':value>0?'extra':'other';
 // An edit replaces this one opening in the draft. Never infer an edit from
 // a difference in an older saved row or transfer it to a revised source.
 function matchesEdit(source,item){
  const saved=provenance(item?.source);
  return source?.provider==='intranet'&&saved?.editedAmount!==undefined&&
   ['provider','id','studentId','month','targetMonth','fingerprint','originalAmount'].every(key=>source[key]===saved[key])&&
   item.amount===saved.editedAmount&&item.kind===balanceKind(item.amount);
 }
 function openingItem(opening,value){
  const source=provenance(opening?.source);
  if(!source||source.provider!=='intranet'||source.month!==source.targetMonth||source.originalAmount!==opening.amount||!amount(value))throw Error('이월·초과금 원본과 입력 금액을 확인해 주세요.');
  if(value===opening.amount)return value===0?null:opening;
  const kind=balanceKind(value),previous=Number(source.month.slice(5))-1||12;
  const label=kind===opening.kind&&value!==0?opening.label:`${previous}월 ${value<0?'이월금':value>0?'초과금':'잔액'}`;
  return {label,amount:value,kind,source:{...source,editedAmount:value}};
 }
 function review(data,context,existing=[]){
  if(!data||data.studentId!==context.studentId||data.month!==context.month||!Array.isArray(data.rows)||data.rows.length>5000)throw Error('조회한 학생·월이 일치하지 않습니다. 다시 조회해 주세요.');
  const seen=new Set();
  return data.rows.map(row=>{
   if(!row||typeof row.id!=='string'||!row.id||row.id.length>200||seen.has(row.id))throw Error('원본 기록을 확인하지 못했습니다. 다시 조회해 주세요.');seen.add(row.id);
   const campus=context.provider==='desk'?campusName(row.campus):'';
   const source=provenance({provider:context.provider,campus,id:row.id,studentId:context.studentId,month:context.month,targetMonth:context.targetMonth,fingerprint:row.fingerprint,originalAmount:row.amount});
   const prior=existing.find(item=>item.source?.provider===context.provider&&item.source.id===row.id&&item.source.studentId===context.studentId);
   let reason=String(row.blocked||''),state='blocked',appliedAmount;
   if(!reason){
    if(context.provider==='desk'&&Object.hasOwn(row,'campus')&&!campus)reason='수납 관 확인 필요';
    else if(!source)reason='금액·출처 확인 필요';
    else if(!['carry','extra','other'].includes(row.kind)||row.kind==='carry'&&row.amount>0||row.kind==='extra'&&row.amount<0)reason='금액 부호 확인 필요';
    else if(prior){
     const sourceChanged=prior.source.fingerprint!==row.fingerprint||!!prior.source.campus&&prior.source.campus!==campus;
     if(matchesEdit(source,prior))appliedAmount=prior.amount;
     const same=appliedAmount!==undefined||(!sourceChanged&&prior.amount===row.amount&&prior.kind===row.kind);
     state=same?'applied':'changed';
     reason=same?'이미 반영한 항목':sourceChanged?'이미 반영 · 원본 변경됨':'이미 반영 · 조정 금액이나 유형이 달라졌습니다.';
    }else if(row.amount===0){state='zero';reason='반영할 금액 없음';}
    else state='available';
   }
   // Show the linked tender without copying its approval number or internal memo into a notice.
   const joint=context.provider==='desk'&&String(row.note||'').match(/^\[공동수납 #[a-f0-9]{8} (\d+\/\d+)\]/);
   const label=joint ? Number(context.month.slice(5))+'월 공동수납 · '+String(row.method||'결제').slice(0,20)+' '+joint[1] : String(row.label||'조정').slice(0,200);
   return {id:row.id,label,amount:row.amount,estimateAmount:amount(row.estimateAmount)?row.estimateAmount:null,kind:row.kind,date:String(row.date||'').slice(0,20),method:String(row.method||'').slice(0,100),note:String(row.note||'').slice(0,400),source,campus,reason,state,appliedAmount};
  });
 }
 function selected(rows,ids){return rows.filter(r=>ids.includes(r.id)&&!r.reason).map(r=>({label:r.label,amount:r.amount,kind:r.kind,source:r.source}));}
 function automaticSnapshot(data,context){
  const rows=review(data,context);
  const blocked=rows.find(r=>r.state==='blocked');
  if(blocked){
   const detail=[blocked.date,blocked.campus,blocked.method].filter(Boolean).join(' · ');
   throw Error(`${blocked.label}: ${blocked.reason}${detail?' ('+detail+')':''}`);
  }
  if(data.unresolved)throw Error(`${data.unresolved}건의 금액·학생 연결을 확인해야 합니다.`);
  const items=selected(rows,rows.map(r=>r.id));
  // Keep a verified zero balance available for editing without adding a
  // zero adjustment to a normal calculation. Missing sources stay absent.
  let opening=null;
  if(context.provider==='intranet'&&context.month===context.targetMonth&&rows.length===1){
   const {label,amount,kind,source}=rows[0];
   opening={label,amount,kind,source};
  }
  return {items,opening,signature:signature(opening?[opening]:items)};
 }
 function automaticRows(data,context){
  return automaticSnapshot(data,context).items;
 }
 function forContext(items,context){
  return items.filter(item=>!item.source || item.source.studentId===context.studentId&&item.source.targetMonth===context.month);
 }
 function reconcile(items,imports){
  // A complete fresh lookup replaces both providers, including deleted/zeroed
  // rows. Never append to a previous snapshot or infer a carry from its total.
  return [...items.filter(item=>!item.source),...imports];
 }
 function signature(items){
  return JSON.stringify(items.filter(item=>item.source).map(item=>[item.source.provider,item.source.id,item.source.studentId,item.source.month,item.source.targetMonth,item.source.fingerprint,item.source.campus||'',item.source.originalAmount,item.source.editedAmount,item.amount,item.kind]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
 }
 return {provenance,review,selected,recovery,automaticRows,automaticSnapshot,matchesEdit,openingItem,forContext,reconcile,signature};
});
