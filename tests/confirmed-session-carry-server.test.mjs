import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {fixture,payment} from './monthly-history/fixture.mjs';
const dir=process.env.FEE_HISTORY_SERVER_DIR;
if(!dir)throw Error('Set FEE_HISTORY_SERVER_DIR to verified deployment candidate');
const load=name=>import(pathToFileURL(path.join(dir,name)));
const {projectMonthlyLessons,estimatedCharge,continuousLessons}=await load('feecalcBilling.generated.js');
const {readFeeCalcOpening}=await load('feecalcFinancialSources.js');
const {feeScopeInput}=await load('feeScope.js');
const {hash}=await load('contracts.js');
const lesson=(id,patch={})=>({id,studentId:'one',date:'2026-11-13',className:'영어-개별-검증',teacher:'검증',kind:'regular',status:'출석',start:'17:00',end:'20:00',sourceMinutes:180,billMinutes:180,payMinutes:180,rate:null,rateUnit:'perHour',reviewed:false,warnings:[],note:'',reason:'',...patch});
function input({decision='group',cancelAmount=58333,attendedAmount=29167,targetPatch={},extras=[]}={}){
 const cancel=lesson('cancel',{date:'2026-11-06',end:'19:00',kind:'cancel',status:'당일취소',sourceMinutes:120,billMinutes:120,payMinutes:0});
 const attended=lesson('attended',{date:'2026-11-06',start:'19:00',sourceMinutes:60,billMinutes:60,payMinutes:60});
 const rows=[cancel,attended,...[13,20,27].map(day=>lesson('whole-'+day,{date:'2026-11-'+day,...day===13?{note:'지각, 17:21 도착',warnings:['특이사항 확인']}:{},...targetPatch})),...extras];
 const assignments=[[cancel,cancelAmount],[attended,attendedAmount]].map(([row,amount])=>({kind:'lesson',target:row.id,rateId:row.id,amount,rateUnit:'perClass',feeScope:{...feeScopeInput({scope:'occurrence',valueMode:'final',amount,rateUnit:'perClass'},row,'2026-11'),agreementId:row.id}}));
 const group=continuousLessons([cancel,attended]).find(s=>s.rows.length===2);
 return {rows,period:{revision:0,assignments,merges:[]},decisions:decision?{[group.key]:decision}:{}};
}
const project=i=>projectMonthlyLessons(i.rows,'one','2026-11',i.period,i.decisions,true);
const pending=i=>project(i).filter(l=>l.id.startsWith('whole')).map(estimatedCharge);
test('confirmed proportional split establishes the later full-session fee without multiplying rounded hourly rates',()=>{
 const i=input(),before=JSON.stringify(i),rows=project(i);
 assert.deepEqual(rows.map(estimatedCharge),[58333,29167,87500,87500,87500]);
 assert.equal(rows.reduce((sum,l)=>sum+estimatedCharge(l),0),350000);
 assert.equal(rows[2].feeProjection.sourceType,'confirmed-session-total');
 assert.equal(JSON.stringify(i),before);
});
test('missing or separate grouping and inconsistent split prices remain unresolved',()=>{
 for(const options of [{decision:''},{decision:'separate'},{attendedAmount:40000},{cancelAmount:0}])assert.deepEqual(pending(input(options)),[null,null,null],JSON.stringify(options));
});
test('confirmed group evidence cannot cross student, month, course, teacher, type, duration or date',()=>{
 for(const targetPatch of [{studentId:'other'},{date:'2026-12-13'},{date:'2026-11-01'},{teacher:'다른검증'},{className:'수학-개별-검증'},{className:'영어-1:1-검증'},{end:'19:00',billMinutes:120,sourceMinutes:120,payMinutes:120}])assert.ok(pending(input({targetPatch})).every(n=>n===null),JSON.stringify(targetPatch));
});
test('conflicting evidence, exceptional notes and unfinished edits do not become confirmed prices',()=>{
 const conflict=lesson('conflict',{date:'2026-11-10'}),i=input({extras:[conflict]});
 i.period.assignments.push({kind:'lesson',target:conflict.id,rateId:'conflict',amount:90000,rateUnit:'perClass',feeScope:feeScopeInput({scope:'occurrence',valueMode:'final',amount:90000,rateUnit:'perClass'},conflict,'2026-11')});
 assert.deepEqual(pending(i),[null,null,null]);
 for(const targetPatch of [{dailyDirty:true},{singleIndividual:true},{note:'금액 확인 필요'},{billMinutes:159},{sourceMinutes:159},{payMinutes:159}])assert.deepEqual(pending(input({targetPatch})),[null,null,null],JSON.stringify(targetPatch));
});
test('explicit price, zero-price and non-chargeable makeup keep precedence',()=>{
 assert.deepEqual(pending(input({targetPatch:{rate:70000,rateOverride:70000,rateUnit:'perClass'}})),[70000,70000,70000]);
 assert.deepEqual(pending(input({targetPatch:{rate:0,rateOverride:0,rateUnit:'perClass'}})),[0,0,0]);
 assert.deepEqual(pending(input({targetPatch:{kind:'cancelMakeup',billMinutes:0}})),[0,0,0]);
});
function openingFixture(options={}){
 const i=input(options),documents={['intranetStudentPeriods/'+hash('one|2026-11')]:{studentId:'one',month:'2026-11',lessons:i.rows},'intranetFeeBaselines/one':{assignments:i.period.assignments},'intranetLessonSessionDecisions/2026-11':{records:Object.entries(i.decisions).map(([key,decision])=>({key,decision}))}};
 const f=fixture({documents,periods:{'2026-11':{opening:{amount:-225000}}},payments:[payment('nov',{amount:-125000,sourceDueMonth:'26-11s'})]});
 const collection=f.db.collection.bind(f.db);
 f.db.collection=name=>{const q=collection(name);if(name==='intranetStudentFees')q.get=async()=>({size:1,docs:[{data:()=>({studentId:'one',month:'2026-11',...i.period})}]});return q;};
 return {documents,...f};
}
test('November tuition and receipts yield a confirmed zero December carry, with no source writes',async()=>{
 const f=openingFixture(),before=JSON.stringify(f.documents);
 const result=await readFeeCalcOpening(f.db,'staff','one','2026-12');
 assert.equal(result.rows[0].amount,0);assert.equal(result.unresolved,0);assert.equal(result.rows[0].blocked,'');
 assert.deepEqual(result.rows[0].pendingMonths,[]);assert.equal(JSON.stringify(f.documents),before);
 assert.ok(!f.reads.some(p=>p.startsWith('intranetBalanceSnapshots/')));
 assert.equal((await readFeeCalcOpening(f.db,'staff','one','2026-12')).rows[0].fingerprint,result.rows[0].fingerprint);
});
test('unconfirmed source group still blocks carry; fresh changes invalidate the fingerprint',async()=>{
 const valid=await readFeeCalcOpening(openingFixture().db,'staff','one','2026-12');
 const invalid=await readFeeCalcOpening(openingFixture({decision:'separate'}).db,'staff','one','2026-12');
 assert.equal(invalid.rows[0].amount,null);assert.equal(invalid.unresolved,3);assert.match(invalid.rows[0].blocked,/확인/);
 assert.notEqual(invalid.rows[0].fingerprint,valid.rows[0].fingerprint);
});
