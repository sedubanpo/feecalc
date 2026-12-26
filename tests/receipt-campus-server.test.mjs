import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {campusRule} from '../server/receipt-campus-rule.mjs';
import {payment} from './monthly-history/fixture.mjs';
import {receipt,record,load} from './receipt-campus-fixture.mjs';
const {deskPayment}=await load('contracts.js');
const {readFeeCalcOpening,readFeeCalcPayments}=await load('feecalcFinancialSources.js');
const {readFeeCalcMonthlyHistory}=await load('feecalcMonthlyHistory.js');
const {createFeeCalculatorHandler}=await load('feecalc.js');
const opening=f=>readFeeCalcOpening(f.db,'staff','one','2027-01');
const current=f=>readFeeCalcPayments(f.db,'one','2026-12');
const history=f=>readFeeCalcMonthlyHistory(f.db,'staff','one','2026-12');
test('calculator and opening repair use the same reviewed receipt campus rule',()=>{
 assert.ok(deskPayment.toString().includes(campusRule),'Check deskPayment and the opening repair before deploying');
 for(const code of ['반포','반포2','세곡','압구정','대치']){
  for(const name of [code,code+'관',' '+code+'관 ']){
   const p=deskPayment('verified',receipt(name));
   assert.equal(p.campus,code+'관');assert.equal(p.blocked,null);
  }
 }
});
if(process.env.INTRANET_SERVER_DIR)test('compare the full receipt validator with the intranet release without writing files',()=>{
 execFileSync(process.execPath,[fileURLToPath(new URL('../server/apply-receipt-campus.mjs',import.meta.url)),
  process.env.FEE_HISTORY_SERVER_DIR,process.env.INTRANET_SERVER_DIR,'--check']);
});
test('Banpo 2 December link import is signed once, including the month-end carry path',async()=>{
 const f=record([receipt('반포2관')]),r=await current(f);
 assert.equal(r.rows.length,1);assert.equal(r.unresolved,0);
 assert.equal(r.rows[0].blocked,'');assert.equal(r.rows[0].amount,-937500);
 assert.equal(r.rows[0].campus,'반포2관');assert.equal((await opening(f)).rows[0].amount,37500);
});
for(const campus of ['반포관','반포2관'])test(campus+' preserves credits, zero and surcharges across calendar years',async()=>{
 for(const [cost,amount,kind] of [[875000,-62500,'carry'],[937500,0,'other'],[1000000,62500,'extra']]){
  const f=record([receipt(campus)],cost);
  const next=await opening(f);
  assert.equal(next.unresolved,0);assert.equal(next.rows[0].amount,amount);assert.equal(next.rows[0].kind,kind);
  const m=(await history(f)).months.at(-1);
  assert.deepEqual(m.blockers,[]);assert.equal(m.closing,amount);assert.equal(m.nextOpening,amount);
  assert.equal(m.paid,937500);assert.equal(m.receipts[0].campus,campus);
  assert.ok(!f.reads.some(p=>p.startsWith('intranetBalanceSnapshots/')));
 }
});
test('payments, linked refund and a settlement delta from different campuses are counted once',async()=>{
 const refund=receipt('반포2관',{id:'refund',amount:37500,importEventType:'환불',importCancelledAt:'2026-12-24 15:02:10'});
 const correction=payment('delta',{business:'반포2',sourceDueMonth:'26-12',source:'desk_portal_adjustment',entryKind:'adjustment',countsAsPayment:false,itemName:'수강료 정정',paymentType:'수강료 정정',approvalNo:'PORTAL-ADJ',amount:-5000});
 const f=record([receipt('반포2'),payment('cash',{business:'반포관',amount:-125000,sourceDueMonth:'26-12'}),refund,correction]);
 const rows=(await current(f)).rows;
 assert.equal(rows.length,4);assert.equal(rows.find(r=>r.id==='refund').amount,37500);
 assert.equal(rows.reduce((n,r)=>n+r.amount,0),-1030000);
 assert.equal((await opening(f)).rows[0].amount,-55000);
 assert.equal((await history(f)).months.at(-1).paid,1030000);
});
test('a change of collecting campus alone invalidates the receipt, carry and history fingerprints',async()=>{
 const a=record([receipt('반포')]),b=record([receipt('반포2관')]),c=record([receipt(' 반포2 ')]);
 for(const read of [current,opening,history]){
  const signature=async f=>{const data=await read(f);return data.fingerprint||data.rows[0].fingerprint;};
  assert.notEqual(await signature(a),await signature(b));assert.equal(await signature(b),await signature(c));
 }
});
test('invalid campus, student, missing link fields and zero still block automatic calculation',async()=>{
 for(const business of ['반포3관','반포관2','반포2관관','반포 2관','반포2관 외부','',null]){
  const f=record([receipt(business)]);
  assert.match((await current(f)).rows[0].blocked,/수납 관/);
  await assert.rejects(opening(f),e=>e.status===409&&/수납 관/.test(e.message));
  await assert.rejects(history(f),e=>e.status===409&&/수납 관/.test(e.message));
 }
 for(const patch of [{amount:0},{paidAt:'bad'},{importOriginalPaidAt:''},{importEventType:'환불'}]){
  assert.ok(deskPayment('x',receipt('반포2관',patch)).blocked);
 }
 const wrong=record([receipt('반포2관',{studentId:'other'})]);
 assert.ok((await current(wrong)).unresolved);await assert.rejects(opening(wrong),/수납 연결/);
 const saved=record([receipt('반포2관')],1000000,{'2027-01':{opening:{amount:-777.5}}});
 assert.equal((await opening(saved)).rows[0].amount,-777.5);
});
test('authenticated calculator returns both campuses without disclosing unrelated payment records',async()=>{
 const f=record([receipt('반포2관'),payment('cash',{sourceDueMonth:'26-12s',business:'반포'}),receipt('미등록',{id:'unused',studentName:'타학생',studentId:'different'})]);
 const handler=createFeeCalculatorHandler({db:f.db,auth:{verifyIdToken:async()=>({uid:'staff'})},getServiceKey:()=>assert.fail('unneeded secret'),fetchImpl:()=>assert.fail('unexpected forwarding')});
 for(const [rpc,month] of [['feecalc_desk_payments','2026-12'],['feecalc_intranet_opening','2027-01'],['feecalc_monthly_history','2026-12']]){
  const res={set(){return this;},status(n){this.code=n;return this;},json(body){this.body=body;return this;}};
  await handler({method:'POST',path:'/',headers:{authorization:'Bearer synthetic','content-type':'application/json'},body:{rpc,params:{p_student_id:'one',p_month:month}}},res);
  assert.equal(res.code,200);assert.doesNotMatch(JSON.stringify(res.body),/unused|타학생/);
  if(rpc==='feecalc_desk_payments')assert.deepEqual(res.body.data.rows.map(r=>r.campus).sort(),['반포2관','반포관'].sort());
  if(rpc==='feecalc_intranet_opening')assert.equal(res.body.data.rows[0].amount,-162500);
 }
});
