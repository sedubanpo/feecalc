const {test}=require('node:test'),assert=require('node:assert/strict');
const {content,findEquivalent}=require('../notice-record-core.js'),core=require('../progress-core.js');
const clone=value=>JSON.parse(JSON.stringify(value));
const lesson={id:'one',date:'2026-12-02',className:'영어-개별-검증',teacher:'검증',start:'18:00',end:'21:00',minutes:180,amount:87500,kind:'regular'};
const payload={studentId:'qa',studentName:'검증학생',targetYear:2026,targetMonth:12,currentTab:'progress',discountRate:0,adjustment:0,adjustmentItems:[],progress:{snapshot:{studentId:'qa',month:'2026-12',fetchedAt:'old',lessons:[lesson]},cutoff:'2026-12-02',endDate:'2026-12-31',mode:'manual',manual:[],excluded:[],temporary:[],edits:[]}};
const key=(p,total='87,500원')=>content(p,total,core,'2026-12-02');
test('refresh timestamps, unused modes and notice display choices do not duplicate the same tuition',()=>{
 const next=clone(payload);next.progress.snapshot.fetchedAt='new';next.calendarWorkspace={layout:'vertical',hideNoticeTimes:true};next.autoRows=[{rate:999}];next.messagePaymentType='visit';
 assert.equal(key(payload),key(next));
});
test('same total with different lesson, discount, adjustment or student is a new record',()=>{
 for(const change of [p=>p.progress.snapshot.lessons[0].date='2026-12-03',p=>p.progress.snapshot.lessons[0].teacher='다른강사',p=>p.discountRate=10,p=>p.adjustmentItems=[{label:'이월',amount:-10000},{label:'초과',amount:10000}],p=>p.studentId='other']){
  const next=clone(payload);change(next);assert.notEqual(key(payload),key(next));
 }
});
test('a deliberate opening edit cannot be deduplicated against an old automatic amount',()=>{
 const prior=clone(payload);
 prior.adjustmentItems=[{label:'11월 초과금',kind:'extra',amount:25000,
  source:{provider:'intranet',id:'opening:2026-12',originalAmount:25000,fingerprint:'a'.repeat(64)}}];
 const edited=clone(prior);
 Object.assign(edited.adjustmentItems[0].source,{originalAmount:30000,editedAmount:25000,fingerprint:'b'.repeat(64)});
 assert.notEqual(key(prior),key(edited));
 const again=clone(edited);assert.equal(key(again),key(edited));
 again.adjustmentItems[0].source.fingerprint='c'.repeat(64);
 assert.notEqual(key(again),key(edited));
});
test('lesson ordering does not change equality, independent equal sessions remain counted',()=>{
 const a=clone(payload);a.progress.snapshot.lessons.push({...lesson,id:'two',date:'2026-12-03'});const b=clone(a);b.progress.snapshot.lessons.reverse();assert.equal(key(a),key(b));assert.notEqual(key(a),key(payload));
});
test('finds equivalent persisted data after reload, not just session cache',async()=>{
 let calls=[];const record={recordId:'saved',studentName:'검증학생',targetYear:2026,targetMonth:12,currentTab:'progress',totalText:'87,500원'};
 const found=await findEquivalent({payload,total:'87,500원',core,today:'2026-12-02',map:x=>x,check:()=>{},client:{rpc:async(name)=>{calls.push(name);return{data:name==='feecalc_search_records'?[record]:{payload}};}}});
 assert.equal(found.recordId,'saved');assert.deepEqual(calls,['feecalc_search_records','feecalc_get_record']);
});
test('search, detail and identity failures never mean no existing record',async()=>{
 const record={recordId:'saved',studentName:'검증학생',targetYear:2026,targetMonth:12,currentTab:'progress'};
 for(const fail of ['search','detail','missing','context'])await assert.rejects(findEquivalent({payload,total:'87,500원',core,today:'2026-12-02',map:x=>x,check:()=>{if(fail==='context')throw Error('changed');},client:{rpc:async(name)=>fail==='search'||fail==='detail'&&name==='feecalc_get_record'?{error:{message:'offline'}}:{data:name==='feecalc_search_records'?[record]:{}}}}));
});
test('different months, modes and identified same-name students are never equivalent',async()=>{
 for(const change of [r=>r.targetMonth=11,r=>r.currentTab='auto',r=>r.payload.studentId='other']){
  const record={recordId:'saved',studentName:payload.studentName,targetYear:2026,targetMonth:12,currentTab:'progress',totalText:'87,500원',payload:clone(payload)};change(record);
  assert.equal(await findEquivalent({payload,total:'87,500원',core,today:'2026-12-02',map:x=>x,check:()=>{},client:{rpc:async()=>({data:[record]})}}),null);
 }
});
test('only active calculator rows participate; rate and schedule changes stay meaningful',()=>{
 const a={...payload,currentTab:'auto',autoRows:[{name:'영어',hours:3,rate:87500,days:[1,5],schedule:{overrides:{}}}],excludedDates:[]};
 const b=clone(a);b.autoRows[0].days=[5,1];b.autoRows[0].sourceIds=['changed'];b.selectRows=[{rate:500}];assert.equal(key(a),key(b));
 b.autoRows[0].rate=80000;assert.notEqual(key(a),key(b));
});

test('export save serializes changed tuition, shares identical requests, and rejects stale retries',async()=>{
 const vm=require('node:vm'),fs=require('node:fs');let current={studentName:'검증',currentTab:'manual',targetYear:2026,targetMonth:12,manualRows:[{rate:100,count:1}]},epoch=1,writes=[],release;
 const nodes={dispTotal:{innerText:'100원'},noticeRecordStatus:{dataset:{},textContent:''},noticeRecordRetry:{hidden:true}};
 const context={window:{},document:{getElementById:id=>nodes[id]},navigator:{},ProgressCore:core,FeeNoticeRecordCore:{content},collectCalculatorState:()=>clone(current),progressToday:()=>'2026-12-02'};
 Object.defineProperty(context,'staffAuthEpoch',{get:()=>epoch});
 context.window.saveServerRecord=async(mode,options)=>{writes.push(options.snapshot);if(writes.length===1)await new Promise(r=>release=r);return{recordId:String(writes.length)};};
 Object.defineProperty(context,'saveServerRecord',{get:()=>context.window.saveServerRecord});
 vm.createContext(context);vm.runInContext(fs.readFileSync(require.resolve('../notice-records.js'),'utf8'),context);
 const api=context.window.FeeNoticeRecords,item=api.capture();const first=api.save(item),duplicate=api.save(item);
 await Promise.resolve();assert.equal(writes.length,1);current.manualRows[0].rate=200;nodes.dispTotal.innerText='200원';const changed=api.save(api.capture());release();await Promise.all([first,duplicate,changed]);assert.equal(writes.length,2);assert.equal(writes[1].manualRows[0].rate,200);
 await api.save(item);assert.equal(writes.length,2);assert.equal(nodes.noticeRecordRetry.hidden,true);assert.match(nodes.noticeRecordStatus.textContent,/바뀌/);
 const old=api.capture();epoch=2;await api.save(old);assert.equal(writes.length,2);
});
