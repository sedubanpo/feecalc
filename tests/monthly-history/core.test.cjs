const test=require('node:test'),assert=require('node:assert/strict'),C=require('../../monthly-history-core.js');
const row=(patch={})=>({month:'2026-09',opening:0,openingSource:'automatic',charges:440000,paid:400000,paidSource:'receipts',closing:40000,nextOpening:40000,nextOpeningSource:'automatic',openingAdjustment:null,blockers:[],provisional:false,receipts:[],lessons:[{id:'a',className:'수학-개별',date:'2026-09-01',amount:440000,minutes:90,kind:'regular'}],...patch});
const data=()=>({version:1,studentId:'one',studentName:'가상학생',month:'2026-10',asOf:'2026-10-21T08:00:00Z',fingerprint:'test',months:[row({month:'2026-08',lessons:[]}),row(),row({month:'2026-10',lessons:[]})]});
test('explains positive, negative and zero without claiming a reason absent evidence',()=>{assert.match(C.narrative(row()).title,/40,000원 추가/);assert.match(C.narrative(row({closing:-10000,charges:390000})).title,/10,000원 차감/);assert.match(C.narrative(row({closing:0,charges:400000})).title,/0원/);assert.doesNotMatch(C.message(data(),row()),/추가 수업|단가 변경/);});
test('refund, saved adjustments and current month wording preserve semantics',()=>{const r=row({opening:-10000,openingSource:'saved',paid:-10000,paidSource:'saved',charges:40000,closing:40000,nextOpening:0,nextOpeningSource:'saved',openingAdjustment:-40000,provisional:true});const s=C.message(data(),r);assert.match(s,/환불이 10,000원/);assert.match(s,/조정 금액/);assert.match(s,/별도로 저장된 시작 잔액 0원/);assert.match(s,/잠정 안내/);});
test('unknown, empty, zero fee and attendance labels stay distinguishable',()=>{assert.equal(C.narrative(row({closing:null,blockers:['단가 확인']})).tone,'pending');assert.equal(C.narrative(row({charges:0,paid:0,closing:0,lessons:[]})).tone,'empty');assert.equal(C.money(0),'0원');assert.equal(C.money(null),'확인 필요');assert.equal(C.status({kind:'cancel'}),'당일취소');assert.equal(C.status({kind:'absence'}),'결석예고 · 0원');});
test('context, totals, impossible dates, duplicate IDs and nonnumeric values fail closed',()=>{assert.ok(C.validate(data(),'one','2026-10'));assert.throws(()=>C.validate(data(),'two','2026-10'));for(const mutate of [d=>d.months[1].closing=3,d=>d.months[1].lessons[0].date='2026-09-31',d=>d.months[1].lessons.push({...d.months[1].lessons[0]}),d=>d.months[1].paid='400000']){const d=data();mutate(d);assert.throws(()=>C.validate(d,'one','2026-10'));}});
test('groups include all independent lessons and decimal amounts without rounding unit rates',()=>{const r=row({lessons:[{id:'a',className:'수학-개별',amount:31250.5,minutes:60},{id:'b',className:'수학-개별',amount:31250.25,minutes:60}]});assert.equal(C.groups(r)[0].amount,62500.75);assert.equal(C.groups(r)[0].count,2);assert.equal(C.money(62500.75),'62,500.75원');assert.equal(C.shift('2026-01',-1),'2025-12');});

test('future labels retain attendance and lesson kind',()=>{assert.equal(C.status({kind:'absence',scheduled:true}),'결석예고 · 0원 · 예정');assert.equal(C.status({kind:'makeup',scheduled:true}),'보강 · 예정');});

test('comparison explains credits, zero balances and a separately saved opening',()=>{
 const first=row({closing:-3125}),second=row({month:'2026-10',opening:-3125});
 assert.match(C.comparisonMessage(data(),[first,second]),/9월 말 이월금 3,125원이 10월 시작 잔액으로 넘어와 10월 수강료에서 차감/);
 assert.match(C.carryExplanation(first,{...second,openingSource:'saved',opening:0}),/별도로 입력한 시작 잔액 0원.*차이는 \+3,125원/);
 assert.match(C.carryExplanation({...first,closing:0},{...second,opening:0}),/10월은 0원으로 시작/);
});

function estimateFixture(patch={}){
 return row({month:'2026-12',opening:50000,charges:500000,paid:450000,closing:100000,provisional:true,
  lessons:[{id:'done',amount:350000},{id:'future',scheduled:true,amount:150000}],...patch});
}
function estimate(edit={},patch={}){
 return C.projectMonths({months:[estimateFixture(patch)]},{'2026-12':edit})[0];
}
test('initial request, new cost and cash received stay independent, including prior-month prepayment',()=>{
 const source=estimateFixture({receipts:[{date:'2026-11-27',amount:-450000}]}),original=structuredClone(source);
 const r=C.projectMonths({months:[source]},{'2026-12':{quote:'500,000',payment:'600,000',remaining:'175,000',reason:'수학 시간 변경'}})[0];
 assert.deepEqual(source,original);
 assert.deepEqual([r.plan.done,r.plan.future,r.charges,r.plan.total,r.plan.delta,r.closing],[350000,175000,525000,575000,75000,-25000]);
 assert.match(C.explanation(r).title,/1월 수강료에서 25,000원 차감 예상/);
 assert.match(C.message(data(),r),/500,000원.*75,000원.*575,000원/);
 assert.match(C.message(data(),r),/수학 시간 변경/);
 assert.equal(r.lessons.length,1);
 assert.equal(estimate({quote:'500000'}).closing,100000);
 assert.equal(estimate({quote:'0',payment:'550000'}).closing,0);
 assert.equal(estimate({remaining:'0'}).closing,-50000);
 assert.equal(estimate({remaining:'150000'}).closing,100000);
 assert.equal(estimate({remaining:'150000'}).lessons.length,2);
 assert.equal(estimate({remaining:'0'}).lessons.length,1);
 assert.equal(estimate({payment:'0'}).closing,550000);
});
test('unpaid and unscheduled months show the current amount when records are valid',()=>{
 const unlinked={paid:0,closing:550000,receipts:[]};
 assert.equal(estimate({},unlinked).closing,550000);
 assert.equal(estimate({payment:'0'},unlinked).closing,550000);
 assert.equal(estimate({},{...unlinked,paidSource:'saved'}).closing,550000);
 const noPlans={lessons:[{amount:500000}]};
 const missing=estimate({quote:'400000'},noPlans);
 assert.equal(missing.closing,100000);
 assert.equal(missing.plan.total,550000);
 assert.equal(missing.plan.delta,150000);
 assert.equal(missing.plan.future,0);
 assert.match(C.basis(missing),/남은 수업/);
 const december=estimate({},{...unlinked,opening:781250.5,lessons:[{amount:5945625}],charges:5945625,closing:6726875.5});
 assert.equal(december.closing,6726875.5);
 assert.match(C.explanation(december).title,/12월 현재 납부할 금액 6,726,875.5원/);
 const message=C.message(data(),december);
 assert.match(message,/수납 기록이 없어/);assert.match(message,/11월 초과금 781,250.5원/);
 assert.doesNotMatch(message,/확인 필요|1월 수강료에/);
 assert.equal(estimate({},{...unlinked,provisional:false}).closing,550000);
 assert.equal(estimate({remaining:'0'},noPlans).closing,100000);
 assert.equal(estimate({payment:'1000'},{...noPlans,paid:null,closing:null}).closing,null);
 assert.equal(estimate({remaining:'0',payment:'1'},{blockers:['단가 확인 필요'],closing:null}).closing,null);
 assert.equal(estimate({payment:'1'},{receipts:[{blocked:'미확인',amount:null}]}).closing,null);
 assert.equal(estimate({remaining:'10000'},{lessons:[{amount:null}]}).closing,null);
});
test('manual projections keep cents, reject invalid amounts, account for net refunds and avoid double deductions',()=>{
 assert.equal(estimate({payment:'500,000.25',remaining:'0.5'}).closing,-99999.75);
 for(const field of ['quote','payment','remaining'])for(const invalid of ['1,0','-1','0.001','1e9','NaN','9999999999999','100원','3 4']){
  const r=estimate({[field]:invalid});assert.equal(r.closing,null);assert.ok(r.plan.errors[field]);
 }
 const refunded=estimate({},{paid:-1000,closing:551000});
 assert.equal(refunded.closing,551000);
 assert.match(C.explanation(refunded).text,/환불액이 1,000원/);
 const leftover=estimate({quote:'50000',payment:'0'},{opening:-575000,closing:-525000});
 assert.equal(leftover.closing,-75000);
 assert.match(C.explanation(leftover).text,/이월금.*75,000원이 남아요/);
 assert.match(C.changeText(leftover),/125,000원 줄어 75,000원이 남아요/);
 assert.equal(estimate({quote:'600000'},{opening:-100000,closing:-50000}).plan.delta,-200000);
});
test('estimates flow only over linked automatic openings and never overwrite saved starts',()=>{
 const jan=estimateFixture({month:'2027-01',opening:100000,closing:150000});
 const project=(first,second)=>C.projectMonths({months:[first,second]},{'2026-12':{payment:'600000'}});
 const [dec,next]=project(estimateFixture(),jan);
 assert.equal(dec.closing,-50000);assert.equal(next.opening,-50000);assert.equal(next.closing,0);
 const [adjusted,saved]=project(estimateFixture({nextOpeningSource:'saved',nextOpening:80000}),{...jan,opening:80000,openingSource:'saved'});
 assert.equal(saved.opening,80000);assert.equal(adjusted.openingAdjustment,130000);
 assert.doesNotMatch(C.explanation(adjusted).title,/1월 수강료에서/);
 assert.match(C.onwardExplanation(adjusted),/시작 잔액 \+80,000원.*차이는 \+130,000원/);
 assert.equal(estimate({},{nextOpeningSource:'saved',nextOpening:null}).closing,null);
 assert.equal(project(estimateFixture(),{...jan,opening:5000})[1].opening,5000);
});

test('student matching only auto-selects a unique full name and keeps school and name variants searchable',()=>{
 const list=[{id:'a',name:'하나',school:'새봄고'},{id:'b',name:'하나',school:'겨울고'},{id:'c',name:'하나b',school:'겨울고'}];
 assert.equal(C.studentMatches(list,'하나').unique,null);
 assert.equal(C.studentMatches(list,'하나 B').unique.id,'c');
 assert.equal(C.studentMatches(list,'새봄').unique,null);
 assert.deepEqual(C.studentMatches(list,'겨울').matches.map(s=>s.id),['b','c']);
 assert.equal(C.studentMatches(list,'하').matches.length,3);
 assert.equal(C.duration(2700),'45시간');assert.equal(C.duration(120+45),'2시간 45분');
});
