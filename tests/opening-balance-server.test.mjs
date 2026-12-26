import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {fixture,payment} from './monthly-history/fixture.mjs';
const dir=process.env.FEE_HISTORY_SERVER_DIR;
if(!dir)throw Error('Set FEE_HISTORY_SERVER_DIR to verified deployment candidate');
const load=name=>import(pathToFileURL(path.join(dir,name)));
const {deskPayment,hash}=await load('contracts.js');
const {readFeeCalcOpening,readFeeCalcPayments}=await load('feecalcFinancialSources.js');
const {createFeeCalculatorHandler}=await load('feecalc.js');
const receipts=()=>[payment('banpo',{business:'반포',amount:-87500,sourceDueMonth:'26-11s'}),payment('segok',{business:'세곡',amount:-262500,sourceDueMonth:'26-11s'})];
const documents={['intranetStudentPeriods/'+hash('one|2026-11')]:{studentId:'one',lessons:[{id:'lesson',studentId:'one',date:'2026-11-10',className:'과학-개별-검증',teacher:'검증',kind:'regular',start:'17:00',end:'20:00',sourceMinutes:180,billMinutes:180,payMinutes:180,rate:350000,rateUnit:'perClass',reviewed:true,warnings:[],note:''}]}};
const make=payments=>fixture({payments,documents,periods:{'2026-11':{opening:{amount:0}}}});
test('all known campuses follow intranet receipt validation, while unknown stays blocked',()=>{
 for(const name of ['반포','반포2','세곡','압구정','대치'])for(const business of [name,name+'관',' '+name+'관 ']){
  const row=deskPayment('receipt',payment('receipt',{business}));assert.equal(row.blocked,null);assert.equal(row.campus,name+'관');
 }
 for(const business of ['', '미입력', '외부관'])assert.equal(deskPayment('receipt',payment('receipt',{business})).blocked,'수납 관 확인 필요');
});
test('mixed-campus November receipts yield December opening, not a server error or omitted receipt',async()=>{
 const f=make(receipts()),r=await readFeeCalcOpening(f.db,'staff','one','2026-12');
 assert.equal(r.rows[0].amount,0);assert.equal(r.unresolved,0);
 assert.ok(!f.reads.some(p=>p.startsWith('intranetBalanceSnapshots/')));
 const paid=await readFeeCalcPayments(f.db,'one','2026-11');assert.equal(paid.rows.length,2);assert.equal(paid.rows.reduce((n,r)=>n+r.amount,0),-350000);assert.ok(paid.rows.every(r=>!r.blocked));
 const again=await readFeeCalcOpening(f.db,'staff','one','2026-12');assert.equal(again.rows[0].fingerprint,r.rows[0].fingerprint);
 const changed=receipts();changed[1].amount=-250000;
 const edited=await readFeeCalcOpening(make(changed).db,'staff','one','2026-12');assert.equal(edited.rows[0].amount,12500);assert.notEqual(edited.rows[0].fingerprint,r.rows[0].fingerprint);
});
test('known-campus refund signs and saved opening priority remain intact',async()=>{
 const rows=receipts();rows.push(payment('refund',{business:'압구정관',amount:50000,sourceDueMonth:'26-11s'}));
 assert.equal((await readFeeCalcOpening(make(rows).db,'staff','one','2026-12')).rows[0].amount,50000);
 const f=fixture({payments:rows,periods:{'2026-12':{opening:{amount:-10000}}}});
 assert.equal((await readFeeCalcOpening(f.db,'staff','one','2026-12')).rows[0].amount,-10000);
});
test('invalid receipt fields return actionable 409 through HTTP, never an importable zero',async()=>{
 for(const [patch,reason] of [[{business:''},'수납 관'],[{paidAt:'bad'},'납부일'],[{amount:0},'납부금액']]){
  const rows=receipts();Object.assign(rows[1],patch);const f=make(rows);
  const handler=createFeeCalculatorHandler({db:f.db,auth:{verifyIdToken:async()=>({uid:'staff'})},getServiceKey:()=>{throw Error('No secret access');},fetchImpl:()=>{throw Error('No forwarding');}});
  const res={set(){return this;},status(n){this.code=n;return this;},json(body){this.body=body;return this;}};
  await handler({method:'POST',path:'/',headers:{authorization:'Bearer synthetic','content-type':'application/json'},body:{rpc:'feecalc_intranet_opening',params:{p_student_id:'one',p_month:'2026-12'}}},res);
  assert.equal(res.code,409);assert.equal(res.body.data,null);assert.match(res.body.error.message,new RegExp('2026-11.*'+reason));
 }
});
test('student identity conflicts remain blocked',async()=>{
 const rows=receipts();rows[1].studentId='unknown';
 await assert.rejects(readFeeCalcOpening(make(rows).db,'staff','one','2026-12'),e=>e.status===409&&/수납 연결/.test(e.message));
});
