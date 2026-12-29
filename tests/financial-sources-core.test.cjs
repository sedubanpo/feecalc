const test=require('node:test'),assert=require('node:assert/strict'),C=require('../financial-sources-core.js');
const ctx={provider:'desk',studentId:'one',month:'2026-09',targetMonth:'2026-10'},row={id:'receipt',label:'9월 기수납액',amount:-200000,kind:'other',fingerprint:'a'.repeat(64)},data={studentId:'one',month:'2026-09',rows:[row]};
test('selection is explicit and preserves signed source provenance',()=>{const rows=C.review(data,ctx);assert.deepEqual(C.selected(rows,[]),[]);const selected=C.selected(rows,['receipt']);assert.equal(selected[0].amount,-200000);assert.equal(selected[0].source.targetMonth,'2026-10');assert.deepEqual(C.provenance(selected[0].source),selected[0].source);});
test('already imported and changed records cannot be added twice',()=>{const existing=C.selected(C.review(data,ctx),['receipt']);assert.match(C.review(data,ctx,existing)[0].reason,/이미 반영/);assert.match(C.review({...data,rows:[{...row,fingerprint:'b'.repeat(64)}]},ctx,existing)[0].reason,/원본 변경/);assert.deepEqual(C.selected(C.review(data,ctx,existing),['receipt']),[]);});
test('identity, duplicates, malformed money and unknown sources fail closed',()=>{for(const bad of [{...data,studentId:'two'},{...data,month:'2026-10'},{...data,rows:[row,row]}])assert.throws(()=>C.review(bad,ctx));for(const patch of [{amount:null},{amount:'200000'},{amount:NaN},{amount:0},{amount:1e11},{fingerprint:'bad'},{blocked:'원본 확인 필요'},{kind:'extra'}])assert.ok(C.review({...data,rows:[{...row,...patch}]},ctx)[0].reason);assert.equal(C.provenance({}),null);});

test('provisional subtotal is display-only and cannot supply provenance or become selected',()=>{
 const provisional={...row,amount:null,estimateAmount:-237500,blocked:'수업 4건 확인 필요'};
 const reviewed=C.review({...data,rows:[provisional]},ctx);assert.equal(reviewed[0].estimateAmount,-237500);assert.equal(reviewed[0].source,null);assert.deepEqual(C.selected(reviewed,['receipt']),[]);
 assert.equal(C.review({...data,rows:[{...provisional,estimateAmount:'0'}]},ctx)[0].estimateAmount,null);
});

test('fractional opening balance keeps exact amount through selection and provenance restore',()=>{
 for(const value of [1334062.5,-1334062.5]){
  const reviewed=C.review({...data,rows:[{...row,amount:value,kind:value<0?'carry':'extra'}]},{...ctx,provider:'intranet'});
  assert.equal(reviewed[0].reason,'');const selected=C.selected(reviewed,['receipt']);
  assert.equal(selected[0].amount,value);assert.equal(C.provenance(JSON.parse(JSON.stringify(selected[0].source))).originalAmount,value);
 }
 for(const value of [Infinity,-Infinity])assert.ok(C.review({...data,rows:[{...row,amount:value}]},ctx)[0].reason);
});

test('automatic refresh replaces source rows exactly once and preserves manual adjustments',()=>{
 const context={provider:'desk',studentId:'s',month:'2026-12',targetMonth:'2026-12'};
 const payment={id:'p',label:'12월 납부',amount:-100000,kind:'other',fingerprint:'a'.repeat(64)};
 const first=C.automaticRows({studentId:'s',month:'2026-12',rows:[payment]},context);
 const manual={label:'직접 조정',amount:2500,kind:'other'};
 let items=C.reconcile([manual],first);items=C.reconcile(items,first);assert.equal(items.length,2);
 const corrected=C.automaticRows({studentId:'s',month:'2026-12',rows:[{...payment,amount:-80000,fingerprint:'b'.repeat(64)},{...payment,id:'refund',amount:10000}]},context);
 items=C.reconcile(items,corrected);assert.equal(items.reduce((n,x)=>n+x.amount,0),-67500);assert.equal(items[0],manual);
 assert.deepEqual(C.reconcile(items,[]),[manual]);
 assert.deepEqual(C.forContext(items,{studentId:'s',month:'2027-01'}),[manual]);
 assert.deepEqual(C.forContext(items,{studentId:'other',month:'2026-12'}),[manual]);
});
test('automatic import never treats unresolved, provisional, or wrong-identity rows as zero',()=>{
 const context={provider:'intranet',studentId:'s',month:'2026-12',targetMonth:'2026-12'};
 const data={studentId:'s',month:'2026-12',rows:[{id:'opening',label:'11월 초과금',amount:93750,kind:'extra',fingerprint:'a'.repeat(64)}]};
 assert.equal(C.automaticRows(data,context)[0].amount,93750);
 assert.throws(()=>C.automaticRows({...data,unresolved:1},context));
 assert.throws(()=>C.automaticRows({...data,unresolved:3,rows:[{...data.rows[0],amount:null,estimateAmount:37500,blocked:'이전 달 수업 3건의 청구 기준을 확인하세요.'}]},context),/11월 초과금: 이전 달 수업 3건의 청구 기준/);
 assert.throws(()=>C.automaticRows({...data,studentId:'other'},context));
 assert.deepEqual(C.automaticRows({...data,rows:[{...data.rows[0],amount:0}]},context),[]);
 const original=C.automaticRows(data,context),edited=structuredClone(original);edited[0].amount=0;
 assert.notEqual(C.signature(original),C.signature(edited));
});

test('joint payments display the tender while importing only this student share once',()=>{
 const linked={...data,rows:[{...row,method:'현장카드',note:'[공동수납 #ab012345 1/4] 현장카드 5,070,000원 중 200,000원 · 내부 메모'}]};
 const imports=C.automaticRows(linked,ctx);
 assert.equal(imports[0].label,'9월 공동수납 · 현장카드 1/4');
 assert.equal(imports[0].amount,-200000);
 assert.equal(imports[0].source.id,row.id);
 assert.match(C.review(linked,ctx,imports)[0].reason,/이미 반영/);
 assert.equal(C.automaticRows(linked,{...ctx,provider:'intranet'})[0].label,row.label);
});

test('receipt campus stays with the source and never changes the notice or the amount',()=>{
 const input={...row,date:'2026-09-30',method:'결제링크',note:'내부 메모'};
 for(const campus of ['반포관','반포2관']){
  const d={...data,rows:[{...input,campus}]};
  const [review]=C.review(d,ctx);
  assert.equal(review.state,'available');
  const [item]=C.automaticRows(d,ctx);
  assert.equal(item.source.campus,campus);assert.equal(item.label,row.label);assert.equal(item.amount,-200000);
  assert.doesNotMatch(JSON.stringify(item),/내부 메모/);
  assert.equal(C.review(d,ctx,[item])[0].state,'applied');
  const other={...item,source:{...item.source,campus:campus==='반포관'?'반포2관':'반포관'}};
  assert.equal(C.review(d,ctx,[other])[0].state,'changed');
  assert.notEqual(C.signature([item]),C.signature([other]));
  assert.equal(C.review(d,ctx,[{...item,amount:-1}])[0].state,'changed');
  assert.equal(C.provenance(JSON.parse(JSON.stringify(item.source))).campus,campus);
 }
 const legacy=C.automaticRows(data,ctx)[0];assert.ok(!Object.hasOwn(legacy.source,'campus'));
 assert.equal(C.provenance({...legacy.source,provider:'intranet',campus:'반포2관'}).campus,undefined);
});
test('a blocked receipt is never selectable or rounded down to zero, even with a valid amount',()=>{
 for(const campus of ['',null,'반포관 외부','<span>관']){
  const d={...data,rows:[{...row,date:'2026-09-30',method:'결제링크',campus}]};
  const reviewed=C.review(d,ctx);assert.equal(reviewed[0].state,'blocked');
  assert.deepEqual(C.selected(reviewed,['receipt']),[]);
  assert.throws(()=>C.automaticRows(d,ctx),/수납 관 확인 필요.*2026-09-30.*결제링크/);
 }
 const blocked={...row,campus:'반포관',blocked:'수납 항목 확인 필요'};
 assert.throws(()=>C.automaticRows({...data,rows:[blocked]},ctx),/수납 항목/);
 assert.match(C.recovery('2026-12 수납 자료 확인 필요: 수납 관 확인 필요'),/데스크 포털/);
 assert.match(C.recovery('수납 연결을 확인하세요.'),/학생/);
 assert.equal(C.recovery('가상 오류'),'');
});

test('only an explicit edit to the same verified opening can survive refresh',()=>{
 const context={provider:'intranet',studentId:'one',month:'2027-01',targetMonth:'2027-01'};
 const original={id:'opening:2027-01',amount:-398125,kind:'carry',label:'12월 이월금',fingerprint:'a'.repeat(64)};
 const data={studentId:'one',month:context.month,rows:[original]};
 const {opening,signature}=C.automaticSnapshot(data,context);
 assert.equal(signature,C.signature([opening]));
 for(const [value,kind,label] of [[-370000,'carry','12월 이월금'],[0,'other','12월 잔액'],[7000.5,'extra','12월 초과금']]){
  const item=C.openingItem(opening,value);
  assert.deepEqual([item.kind,item.label,item.amount],[kind,label,value]);
  assert.equal(item.source.originalAmount,original.amount);
  assert.equal(C.provenance(JSON.parse(JSON.stringify(item.source))).editedAmount,value);
  assert.equal(C.matchesEdit(opening.source,item),true);
  assert.notEqual(signature,C.signature([item]));
  assert.equal(C.review(data,context,[item])[0].appliedAmount,value);
  assert.equal(C.review(data,context,[item])[0].state,'applied');
  assert.deepEqual(C.automaticSnapshot(data,context).opening,opening);
  for(const patch of [{studentId:'other'},{id:'new'},{month:'2027-02'},{targetMonth:'2026-12'},
    {fingerprint:'b'.repeat(64)},{originalAmount:0},{provider:'desk'},{editedAmount:null},{editedAmount:value+1}]){
   assert.equal(C.matchesEdit(opening.source,{...item,source:{...item.source,...patch}}),false);
  }
  assert.equal(C.matchesEdit(opening.source,{...item,source:opening.source}),false);
  assert.equal(C.matchesEdit(opening.source,{...item,kind:'unknown'}),false);
 }
 assert.deepEqual(C.openingItem(opening,-398125),opening);
 assert.equal(opening.source.editedAmount,undefined);
 for(const value of [null,NaN,Infinity,'',1e11])assert.throws(()=>C.openingItem(opening,value));
 const desk={...opening,source:{...opening.source,provider:'desk',editedAmount:200}};
 assert.equal(C.provenance(desk.source).editedAmount,undefined);
 assert.throws(()=>C.openingItem(desk,1));
 assert.equal(C.automaticSnapshot({...data,rows:[]},context).opening,null);
 assert.equal(C.automaticSnapshot(data,{...context,provider:'desk'}).opening,null);
 assert.throws(()=>C.automaticSnapshot({...data,unresolved:1},context));
 const zero=C.automaticSnapshot({...data,rows:[{...original,amount:0,kind:'other',label:'12월 잔액'}]},context);
 assert.deepEqual(zero.items,[]);
 assert.equal(C.openingItem(zero.opening,0),null);
 assert.equal(C.openingItem(zero.opening,-5000).label,'12월 이월금');
 assert.notEqual(zero.signature,C.signature([]));
});
