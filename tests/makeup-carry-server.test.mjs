import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {fixture,payment} from './monthly-history/fixture.mjs';
const dir=process.env.FEE_HISTORY_SERVER_DIR;
if(!dir)throw Error('Set FEE_HISTORY_SERVER_DIR to verified deployment candidate');
const load=name=>import(pathToFileURL(path.join(dir,name)));
const {projectMonthlyLessons,estimatedCharge}=await load('feecalcBilling.generated.js');
const {readFeeCalcOpening}=await load('feecalcFinancialSources.js');
const {hash}=await load('contracts.js');
const lesson=(id,patch={})=>({id,studentId:'one',date:'2026-11-28',className:'수학-개별-검증',teacher:'검증',kind:'absenceMakeup',start:'10:00',end:'12:00',sourceMinutes:120,billMinutes:120,payMinutes:120,rate:null,rateUnit:'perHour',reviewed:false,warnings:['출결 보강: 청구 기준 확인'],note:'11/30 결석예고에 대한 보강',reason:'',...patch});
const rate=(patch={})=>({kind:'class',target:'수학-개별-검증',rateId:'course',amount:28125,rateUnit:'perHour',sourceMonth:'2026-08',updatedAt:'',updatedBy:'검증',...patch});
const prices=(rows,assignments=[],merges=[])=>projectMonthlyLessons(rows,'one','2026-11',{revision:0,assignments,merges},{},true).map(estimatedCharge);
function openingFixture({assignments=[rate()],makeupPatch={},opening=87500}={}){
 const regular=[2,5,9,12,16,19,23,26].map(day=>lesson('math-'+day,{date:`2026-11-${String(day).padStart(2,'0')}`,kind:'regular',start:'18:00',end:'22:00',sourceMinutes:240,billMinutes:240,payMinutes:240,warnings:[],note:''}));
 const science=[3,10,17,24,27].map(day=>lesson('science-'+day,{date:`2026-11-${String(day).padStart(2,'0')}`,className:'과학-개별-다른검증',teacher:'다른검증',kind:'regular',start:'19:00',end:'22:00',sourceMinutes:180,billMinutes:180,payMinutes:180,rate:87500,rateUnit:'perClass',reviewed:true,warnings:[],note:''}));
 const rows=[...regular,...science,lesson('makeup',makeupPatch),lesson('adjacent',{kind:'regular',start:'12:00',end:'14:00',rate:62500,rateOverride:62500,rateUnit:'perClass',reviewed:true,warnings:[],note:''}),lesson('absence',{date:'2026-11-19',kind:'absence',billMinutes:0,payMinutes:0}),lesson('cancel-makeup',{date:'2026-11-01',kind:'cancelMakeup',billMinutes:0})];
 const documents={['intranetStudentPeriods/'+hash('one|2026-11')]:{studentId:'one',month:'2026-11',lessons:rows},'intranetFeeBaselines/one':{assignments}};
 return {documents,...fixture({documents,periods:{'2026-11':{opening:{amount:opening}}},payments:[payment('nov',{amount:-1450000,sourceDueMonth:'26-11s'})]})};
}
test('registered hourly rate prices a two-hour makeup without borrowing the adjacent session price',()=>{
 const rows=[lesson('makeup'),lesson('adjacent',{kind:'regular',start:'12:00',end:'14:00',rate:62500,rateOverride:62500,rateUnit:'perClass',reviewed:true,warnings:[],note:''})];
 assert.deepEqual(prices(rows,[rate()]),[56250,62500]);
});
test('November 17 lessons produce the full 93,750 surplus for December using read-only sources',async()=>{
 const f=openingFixture(),before=JSON.stringify(f.documents);
 const result=await readFeeCalcOpening(f.db,'staff','one','2026-12');
 assert.equal(result.rows[0].amount,93750);
 assert.equal(result.rows[0].kind,'extra');assert.equal(result.rows[0].label,'11월 초과금');
 assert.equal(result.rows[0].blocked,'');assert.equal(result.unresolved,0);assert.deepEqual(result.rows[0].pendingMonths,[]);
 assert.equal(JSON.stringify(f.documents),before);
 assert.ok(!f.reads.some(p=>p.startsWith('intranetBalanceSnapshots/')));
 const again=await readFeeCalcOpening(f.db,'staff','one','2026-12');
 assert.equal(again.rows[0].fingerprint,result.rows[0].fingerprint);
 const changed=await readFeeCalcOpening(openingFixture({makeupPatch:{rate:50000,rateOverride:50000,rateUnit:'perClass'}}).db,'staff','one','2026-12');
 assert.equal(changed.rows[0].amount,87500);assert.notEqual(changed.rows[0].fingerprint,result.rows[0].fingerprint);
});
test('missing or conflicting makeup evidence still blocks the entire carry import',async()=>{
 for(const assignments of [[],[rate(),rate({rateId:'conflict',amount:30000})]]){
  const r=await readFeeCalcOpening(openingFixture({assignments}).db,'staff','one','2026-12');
  assert.equal(r.rows[0].amount,null);assert.ok(r.unresolved>0);assert.match(r.rows[0].blocked,/확인/);
 }
});
test('explicit amount and free makeup retain precedence over the course rate',()=>{
 assert.deepEqual(prices([lesson('override',{rate:45000,rateOverride:45000,rateUnit:'perClass'})],[rate()]),[45000]);
 assert.deepEqual(prices([lesson('zero',{rate:0,rateOverride:0})],[rate()]),[0]);
 for(const kind of ['cancelMakeup','lateMakeup','free'])assert.deepEqual(prices([lesson(kind,{kind,billMinutes:0,warnings:[]})],[rate()]),[0]);
});
test('unconfirmed edits, exceptional fees, and inconsistent duration cannot infer a makeup rate',()=>{
 for(const patch of [{dailyDirty:true},{savedFeePending:true},{singleIndividual:true},{note:'무료 보강'},{note:'금액 확인'},{billMinutes:60},{sourceMinutes:60},{feeAllocation:{}}]){
  assert.deepEqual(prices([lesson('makeup',patch)],[rate()]),[null],JSON.stringify(patch));
 }
 assert.deepEqual(prices([lesson('one'),lesson('overlap',{start:'11:00',end:'13:00'})],[rate()]),[null,null]);
});
test('same-month regular evidence must match student, teacher, course, type, and duration',()=>{
 const regular=lesson('regular',{date:'2026-11-10',kind:'regular',rate:56250,rateUnit:'perClass',reviewed:true,warnings:[],note:''});
 assert.equal(prices([lesson('makeup'),regular])[0],56250);
 for(const patch of [{studentId:'other'},{date:'2026-10-10'},{teacher:'다른검증'},{className:'영어-개별-검증'},{className:'수학-1:1-검증'},{end:'11:00',billMinutes:60,sourceMinutes:60},{rate:0}]){
  assert.equal(prices([lesson('makeup'),{...regular,...patch}])[0],null,JSON.stringify(patch));
 }
 assert.equal(prices([lesson('makeup'),regular,{...regular,id:'conflict',date:'2026-11-11',rate:60000}])[0],null);
});
test('prior confirmed rate requires the same course and duration and no conflict',()=>{
 const prior={id:'prior',sourceType:'prior-confirmed-rate',identityVersion:2,course:'수학-개별-검증',teacher:'검증',type:'개별',actualMinutes:120,amount:56250,rateUnit:'perClass',lessonIds:[]};
 assert.equal(prices([lesson('makeup')],[],[prior])[0],56250);
 for(const patch of [{course:'영어-개별-검증'},{actualMinutes:240},{conflict:true}])assert.equal(prices([lesson('makeup')],[],[{...prior,...patch}])[0],null);
});
