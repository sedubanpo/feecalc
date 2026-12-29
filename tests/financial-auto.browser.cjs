const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
(async()=>{
 const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+(req.url==='/'?'/index.html':req.url.split('?')[0]));if(!file.startsWith(root+'/'))return res.writeHead(403).end();try{res.setHeader('Content-Type',file.endsWith('.svg')?'image/svg+xml':file.endsWith('.png')?'image/png':file.endsWith('.css')?'text/css':file.endsWith('.js')||file.endsWith('.mjs')?'text/javascript':'text/html');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}}).listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));
 const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 const context=await browser.newContext({viewport:{width:1440,height:1000},locale:'ko-KR'}),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await context.addInitScript(()=>{const NativeDate=Date;window.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:['2026-12-04T03:00:00Z']));}static now(){return new NativeDate('2026-12-04T03:00:00Z').getTime();}};});
 await context.route('**/*.cloudfunctions.net/**',r=>r.abort());await context.route('**/*.supabase.co/**',r=>r.abort());
 await context.route('**/auth-client.mjs*',r=>r.fulfill({contentType:'text/javascript',body:`export async function initializeAuth(onState){
 window.testCalls=[];window.testWrites=[];window.testRelease=[];window.testFinancial={};
 const gateway={rpc:async(rpc,p={},options={})=>{
 testCalls.push({rpc,p,options});
 if(rpc==='feecalc_students')return{data:[{id:'one',name:'검증학생',school:'검증중',grade:'2'},{id:'two',name:'다른학생',school:'검증고',grade:'1'}]};
 if(rpc==='feecalc_progress')return{data:{studentId:p.p_student_id,month:p.p_month,lessons:[{id:'lesson-'+p.p_month,date:p.p_month+'-01',className:'수학-개별-검증',teacher:'검증',start:'18:00',end:'21:00',minutes:180,amount:100000,kind:'regular'}]}};
 if(['feecalc_desk_payments','feecalc_intranet_opening'].includes(rpc)){
 const response=structuredClone(testFinancial[p.p_month]?.[rpc]||{studentId:p.p_student_id,month:p.p_month,rows:[]});
 if(window.testHold)await new Promise(resolve=>testRelease.push(resolve));
 return window.testError===rpc?{error:{message:'가상 조회 실패'}}:{data:response};}
 if(rpc==='feecalc_get_app_settings')return{data:{}};
 if(rpc==='feecalc_save_record'||rpc==='feecalc_update_record'){testWrites.push(p);return{data:{record_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',saved_at:new Date().toISOString()}};}
 return{data:[]};}};
 queueMicrotask(()=>onState({state:'ready',actor:{uid:'qa',name:'검증'},user:{uid:'qa'},gateway}));return{gateway};}` }));
 const check=async(name,fn)=>{await fn();console.log('PASS',name);};
 const ready=()=>page.waitForFunction(()=>progressReady()&&!progressLoading);
 const items=()=>page.evaluate(()=>collectAdjustmentItems(true));
 const load=()=>page.evaluate(()=>loadProgressLessons({preserveForecast:true}));
 const setMonth=month=>page.evaluate(month=>{const [y,m]=month.split('-');document.getElementById('targetYear').value=y;document.getElementById('targetMonth').value=Number(m);document.getElementById('targetMonth').dispatchEvent(new Event('change',{bubbles:true}));},month);
 const release=()=>page.evaluate(()=>{testHold=false;testRelease.splice(0).forEach(resolve=>resolve());});
 try{
 await page.goto(process.env.TEST_URL||'http://127.0.0.1:'+server.address().port+'/',{waitUntil:'networkidle'});await page.waitForFunction(()=>registryState==='ready');
 await page.evaluate(()=>{
  const source=(month,rows)=>({studentId:'one',month,rows});const row=(id,label,amount,kind='other')=>({id,label,amount,kind,fingerprint:'a'.repeat(64)});
  testFinancial['2026-12']={feecalc_intranet_opening:source('2026-12',[row('opening','11월 초과금',93750,'extra')]),feecalc_desk_payments:source('2026-12',[row('payment','12월 납부',-50000),row('refund','12월 환불',5000)])};
  testFinancial['2027-01']={feecalc_intranet_opening:source('2027-01',[row('opening-jan','12월 이월금',-10000,'carry')]),feecalc_desk_payments:source('2027-01',[row('payment-jan','1월 납부',-20000)])};
  applyCalculatorState({studentId:'one',studentName:'검증학생',targetYear:2026,targetMonth:12,currentTab:'progress',adjustmentItems:[{label:'직접 조정',amount:2500,kind:'other'}]});
 });
 await check('lesson button awaits and applies opening, payment, refund once',async()=>{
  await page.getByRole('button',{name:'인트라넷 수업 불러오기',exact:true}).click();await ready();
  const rows=await items();assert.equal(rows.length,4);assert.equal(rows.reduce((sum,r)=>sum+r.amount,0),51250);
  assert.match(await page.locator('#financialAutoSummary').innerText(),/11월|2026-12/);
  const info=await page.evaluate(()=>({total:document.getElementById('dispTotal').innerText,base:progressResult().actualAmount+progressResult().predictedAmount,text:document.getElementById('generatedTextArea').value,calls:testCalls.filter(x=>/feecalc_(desk_payments|intranet_opening)/.test(x.rpc))}));
  assert.equal(Number(info.total.replace(/[^\d.-]/g,'')),info.base+51250);assert.match(info.text,/11월 초과금.*93,750/);assert.ok(info.calls.every(x=>x.options.fresh===true&&x.p.p_month==='2026-12'));
  await load();await ready();assert.equal((await items()).length,4);assert.equal(await page.evaluate(()=>testWrites.length),0);
 });
 const edit=page.getByRole('button',{name:'금액 수정',exact:true});
 const applyEdit=page.locator('#openingEditDialog [type="submit"]');
 await check('edit the verified opening alone, keep receipts and manual rows intact, and recheck the raw source',async()=>{
  const before=await items();
  assert.equal(await edit.count(),1);
  await edit.click();
  assert.equal(await page.inputValue('#openingKind'),'extra');
  assert.equal(await page.inputValue('#openingAmount'),'93750');
  for(const invalid of ['','-1','1,2','1e5','10000000001']){
   await page.fill('#openingAmount',invalid);assert.ok(await applyEdit.isDisabled());
  }
  await page.fill('#openingAmount','10,000.5');
  assert.equal(await page.innerText('#openingPreview'),'+10,000.5원');
  await page.click('#openingCancel');
  assert.deepEqual(await items(),before);
  await edit.click();await page.selectOption('#openingKind','carry');
  await page.fill('#openingAmount','10,000.5');await applyEdit.click();await ready();
  const rows=await items(),opening=rows.find(r=>r.source?.provider==='intranet');
  const others=list=>list.filter(r=>r.source?.provider!=='intranet');
  assert.deepEqual(others(rows),others(before));assert.equal(rows.length,4);
  assert.equal(opening.source.originalAmount,93750);assert.equal(opening.source.editedAmount,-10000.5);
  assert.equal(opening.kind,'carry');assert.equal(opening.amount,-10000.5);
  assert.equal(await page.evaluate(()=>getAdjustmentTotal()),-52500.5);
  assert.match(await page.inputValue('#generatedTextArea'),/11월 이월금.*10,000.5/);
  assert.doesNotMatch(await page.inputValue('#generatedTextArea'),/93,750|직접 수정/);
  await page.getByRole('button',{name:'이월·초과금 내역 확인'}).click();
  assert.match(await page.innerText('#financialSourceRows'),/직접 수정.*−10,000.5원/);
  assert.match(await page.innerText('#financialSourceRows'),/\+93,750원/);
  await page.click('#financialSourceReload');
  await page.waitForFunction(()=>!document.getElementById('financialSourceReload').disabled);
  assert.equal(await page.isVisible('#financialSourceRetry'),false);
  await page.click('#financialSourceCancel');await ready();
  await load();await ready();assert.deepEqual(await items(),rows);
  await edit.click();await page.click('#openingReset');await applyEdit.click();
  assert.deepEqual(await items(),before);
  await edit.click();await page.fill('#openingAmount','30000');await applyEdit.click();
  assert.match(await page.inputValue('#generatedTextArea'),/11월 초과금.*30,000/);
  await page.evaluate(()=>testFinancial['2026-12'].feecalc_intranet_opening.rows[0].fingerprint='d'.repeat(64));
  await load();await ready();
  assert.match(await page.innerText('#financialAutoSummary'),/원본이 바뀌어 이전 수정액을 해제/);
  assert.equal(await page.evaluate(()=>getAdjustmentTotal()),51250);
 });
 await check('changed and deleted receipts replace previous imports; zero opening removes it',async()=>{
  await page.evaluate(()=>{testFinancial['2026-12'].feecalc_desk_payments.rows=[{id:'payment',label:'12월 납부 정정',amount:-30000,kind:'other',fingerprint:'b'.repeat(64)}];testFinancial['2026-12'].feecalc_intranet_opening.rows[0].amount=0;});
  await load();await ready();const rows=await items();assert.equal(rows.length,2);assert.equal(rows.reduce((n,r)=>n+r.amount,0),-27500);
 });
 await check('a verified zero can be adjusted and reset without inventing a second adjustment',async()=>{
  const previous=await items();
  await edit.click();await page.fill('#openingAmount','300');await applyEdit.click();
  assert.equal(await page.evaluate(()=>getAdjustmentTotal()),-27800);
  await load();await ready();assert.equal((await items()).length,3);
  await edit.click();await page.click('#openingReset');await applyEdit.click();
  assert.deepEqual(await items(),previous);
 });
 await check('failure is atomic and blocks saving, including after mode switch; retry recovers',async()=>{
  await page.evaluate(()=>{testFinancial['2026-12'].feecalc_desk_payments.rows[0].amount=-40000;testError='feecalc_intranet_opening';});
  await load();assert.equal((await items()).find(r=>r.source)?.amount,-30000);assert.equal(await page.evaluate(()=>progressReady()),false);
  assert.match(await page.locator('#financialAutoSummary').innerText(),/자동 반영 미완료/);assert.equal(await edit.count(),0);
  await page.evaluate(async()=>{await saveServerRecord('insert');switchTab('auto');await saveServerRecord('insert');});assert.equal(await page.evaluate(()=>testWrites.length),0);
  await page.evaluate(()=>{switchTab('progress');testError='';});await page.getByRole('button',{name:'수업·잔액·수납 다시 불러오기',exact:true}).click();await ready();assert.equal((await items()).find(r=>r.source)?.amount,-40000);
 });
 await check('unresolved opening cannot be treated as zero or publish a provisional total',async()=>{
  await page.evaluate(()=>{testFinancial['2026-12'].feecalc_intranet_opening.unresolved=3;testFinancial['2026-12'].feecalc_intranet_opening.rows[0]={id:'opening',label:'11월 초과금',amount:null,estimateAmount:37500,blocked:'3건 청구 확인 필요',kind:'extra',fingerprint:'a'.repeat(64)};});
  await load();assert.equal(await page.evaluate(()=>progressReady()),false);assert.match(await page.locator('#financialAutoSummary').innerText(),/청구 확인 필요/);
  await page.evaluate(()=>{testFinancial['2026-12'].feecalc_intranet_opening.unresolved=0;Object.assign(testFinancial['2026-12'].feecalc_intranet_opening.rows[0],{amount:93750,estimateAmount:null,blocked:''});});await load();await ready();
 });
 await check('linked amount edits require refresh before save',async()=>{
  await page.evaluate(()=>{const rows=collectAdjustmentItems(true);rows.find(r=>r.source).amount=1;setAdjustmentItems(rows);handleAdjustmentInput();});
  assert.equal(await page.evaluate(()=>progressReady()),false);await page.evaluate(()=>saveServerRecord('insert'));assert.equal(await page.evaluate(()=>testWrites.length),0);
  await load();await ready();
 });
 await check('restored saved draft revalidates both sources, without duplicating rows',async()=>{
  await page.evaluate(()=>{window.saved=collectCalculatorState();testHold=true;applyCalculatorState(saved);});await page.waitForFunction(()=>testRelease.length===2);
  assert.equal(await page.evaluate(()=>progressReady()),false);await release();await ready();assert.equal((await items()).filter(r=>r.source).length,2);
 });
 await check('December to January clears linked rows even when manual adjustments are kept',async()=>{
  await edit.click();await page.fill('#openingAmount','12500');await applyEdit.click();
  await edit.click();
  await page.evaluate(()=>{progressState.mode='auto';renderProgress();testHold=true;prepareNextMonthCalculation({clearAdjustments:false});});
  assert.equal(await page.isVisible('#openingEditDialog'),false);
  await page.waitForFunction(()=>testRelease.length===2);assert.equal(await page.evaluate(()=>progressMonth()),'2027-01');assert.deepEqual((await items()).map(r=>r.label),['직접 조정']);assert.equal(await page.evaluate(()=>progressReady()),false);
  await release();await ready();const rows=await items();assert.equal(rows.reduce((n,r)=>n+r.amount,0),-27500);assert.ok(rows.filter(r=>r.source).every(r=>r.source.month==='2027-01'&&r.source.targetMonth==='2027-01'));
 });
 await check('direct month change removes previous linked amounts immediately',async()=>{
  await page.getByRole('button',{name:'계산 월 다음 달',exact:true}).click();assert.equal(await page.evaluate(()=>progressMonth()),'2027-02');assert.deepEqual((await items()).map(r=>r.label),['직접 조정']);assert.equal(await page.evaluate(()=>progressReady()),false);await load();await ready();
 });
 await check('late response after switching away and back cannot restore stale imports',async()=>{
  await page.evaluate(()=>{testHold=true;void loadProgressLessons({preserveForecast:true});});await page.waitForFunction(()=>testRelease.length===2);
  await setMonth('2027-03');await setMonth('2027-02');await release();await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>progressReady()),false);assert.equal((await items()).filter(r=>r.source).length,0);
  await load();await ready();
 });
 await check('student changes invalidate outstanding financial requests',async()=>{
  await page.evaluate(()=>{testHold=true;void loadProgressLessons({preserveForecast:true});});await page.waitForFunction(()=>testRelease.length===2);
  await page.evaluate(()=>applyCalculatorState({studentId:'two',studentName:'다른학생',targetYear:2027,targetMonth:2,currentTab:'progress'}));await release();await page.waitForTimeout(100);assert.equal((await items()).filter(r=>r.source).length,0);assert.equal(await page.evaluate(()=>progressReady()),false);await load();await ready();
 });
 await check('reset and same-student reopen reject late results; logout invalidates ready status',async()=>{
  await page.evaluate(()=>{testHold=true;void loadProgressLessons({preserveForecast:true});});await page.waitForFunction(()=>testRelease.length===2);
  await page.evaluate(()=>{resetCalculatorForNewStart();applyCalculatorState({studentId:'two',studentName:'다른학생',targetYear:2027,targetMonth:2,currentTab:'progress'});});await release();await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>progressReady()),false);await load();await ready();
  await page.evaluate(()=>{staffAuthEpoch++;document.dispatchEvent(new Event('feecalc-auth-change'));});assert.equal(await page.evaluate(()=>progressReady()),false);
 });
 assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>testWrites.length),0);console.log('All automatic financial integration checks passed; no source or record writes.');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
