// Run with FEE_HISTORY_SERVER_DIR set to the verified function source.
// The public site (optional TEST_URL) supplies static assets only. Every financial
// read runs the actual calculator handler against a private, read-only fixture.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const root=path.resolve(__dirname,'..'),proof=process.env.EVIDENCE_ROOT;
const url=process.env.TEST_URL||'http://localhost:48001/';
(async()=>{
 const {receipt,record,load}=await import('./receipt-campus-fixture.mjs');
 const {createFeeCalculatorHandler}=await load('feecalc.js');
 let source;
 const calls=[],failures=[];
 function setSource(payments,fee){
  const {db}=record(payments,fee);
  source=createFeeCalculatorHandler({db,auth:{verifyIdToken:async()=>({uid:'staff'})},
   getServiceKey:()=>assert.fail('no service key'),fetchImpl:()=>assert.fail('no external calls')});
 }
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 const context=await browser.newContext({locale:'ko-KR',timezoneId:'Asia/Seoul',viewport:{width:1440,height:960},serviceWorkers:'block'});
 const page=await context.newPage();
 page.setDefaultTimeout(7000);page.on('pageerror',e=>failures.push(e.message));
 page.on('dialog',d=>d.dismiss());
 await page.clock.setFixedTime(new Date('2026-12-26T01:00:00Z'));
 await page.exposeFunction('financialFixture',async(rpc,params={},options={})=>{
  calls.push({rpc,params,options});
  if(/save|insert|update|write|delete|publish/.test(rpc))failures.push(rpc);
  if(rpc==='feecalc_get_app_settings')return {data:{}};
  if(!['feecalc_students','feecalc_progress','feecalc_desk_payments','feecalc_intranet_opening','feecalc_monthly_history'].includes(rpc))return {data:[]};
  const res={set(){return this;},status(n){this.code=n;return this;},json(body){this.body=body;return this;}};
  await source({method:'POST',path:'/',headers:{authorization:'Bearer synthetic','content-type':'application/json'},body:{rpc,params}},res);
  return res.body;
 });
 await context.route('**/*',r=>{
  const req=r.request(),u=new URL(req.url());
  if(req.method()!=='GET'){failures.push('unexpected network write');return r.abort();}
  if(u.origin!==new URL(url).origin)return /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//.test(u.href)?r.continue():r.abort();
  if(u.pathname.endsWith('/auth-client.mjs'))return r.fulfill({contentType:'text/javascript',body:`export async function initializeAuth(onState){
   const gateway={rpc:window.financialFixture};
   queueMicrotask(()=>onState({state:'ready',actor:{uid:'qa',name:'검증'},user:{uid:'qa'},gateway}));return {gateway};
  }`});
  if(process.env.TEST_URL)return r.continue();
  const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
  if(!file.startsWith(root+'/')||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.fulfill({status:404,body:''});
  return r.fulfill({path:file});
 });
 const q=selector=>page.locator(selector);
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 const shot=async(selector,name)=>{
  const size=await q(selector).evaluate(el=>[el.scrollWidth-el.clientWidth,el.getBoundingClientRect().right-innerWidth]);
  assert.ok(size.every(n=>n<=1),name+' overflow: '+size);
  if(proof){fs.mkdirSync(proof,{recursive:true});await q(selector).screenshot({path:path.join(proof,name+'.png'),animations:'disabled'});}
 };
 const start=async(mode='progress',month=12)=>{
  await page.evaluate(([mode,month])=>{
   resetCalculatorForNewStart();
   applyCalculatorState({studentId:'one',studentName:'검증학생',targetYear:month===1?2027:2026,targetMonth:month,currentTab:mode});
  },[mode,month]);
 };
 const sync=async()=>page.evaluate(()=>loadProgressLessons({preserveForecast:true}));
 const ready=()=>page.waitForFunction(()=>progressReady()&&!progressLoading);
 const items=()=>page.evaluate(()=>collectAdjustmentItems(true));
 const review=async(name='데스크 수납 가져오기')=>{await click(name);await q('.financial-source-row').first().waitFor();};
 const dialog='#financialSourceDialog',summary='#financialAutoSummary',preview='#financialSourcePreview';
 const area='#adjustmentArea',apply='#financialSourceApply';
 const setWidth=width=>page.setViewportSize({width,height:width<600?844:960});
 try{
  setSource([receipt('반포2관')],875000);
  await page.goto(url,{waitUntil:'networkidle',timeout:40000});await page.waitForFunction(()=>registryState==='ready');
  await start();
  for(const campus of ['반포관','반포2관']){
   for(const [fee,balance,state] of [[875000,-62500,'credit'],[937500,0,'even'],[1000000,62500,'due']]){
    setSource([receipt(campus)],fee);
    if(!calls.some(c=>c.rpc==='feecalc_progress'))await click('인트라넷 수업 불러오기');else await sync();
    await ready();
    if(await page.evaluate(()=>progressState.mode==='auto')){
     // December 18 has one more Friday. Verify the forecast, then check actuals only.
     assert.equal(await page.evaluate(()=>progressResult().predictedAmount),875000);
     assert.match(await q('#dispTotal').textContent(),/812,500/);
     assert.match(await q('#workSummary').innerText(),/진행 1건 · 예상 1건/);
     await page.getByText('날짜 직접 추가',{exact:true}).first().click();
    }
    const linked=await items();assert.equal(linked.length,1);assert.equal(linked[0].source.campus,campus);
    assert.equal(linked[0].amount,-937500);
    const total=await q('#dispTotal').evaluate(el=>({text:el.textContent,state:el.parentElement.dataset.balance}));
    assert.equal(total.state,state);
    assert.equal(Number(total.text.replace(/[^\d.-]/g,'')),balance);
    assert.match(await q(summary).innerText(),new RegExp(campus));
    assert.doesNotMatch(await q('#generatedTextArea').inputValue(),/수납 관 확인|반포2관|fingerprint/);
    console.log('PASS',campus,fee,state,balance);
   }
  }
  await shot(area,'auto');
  assert.equal(await q('#adjustmentList .adjustment-item:visible').count(),0);
  assert.match(await q(summary).innerText(),/결제링크/);
  await review('데스크 수납 내역 확인');
  assert.match(await q(dialog).innerText(),/반포2관/);
  assert.match(await q(dialog).innerText(),/반영 완료 1건/);
  assert.ok(await q(apply).isHidden());assert.ok(await q(preview).isHidden());
  await shot(dialog,'applied');
  await page.keyboard.press('Escape');
  await q(dialog).waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'데스크 수납 내역 확인');
  await review('데스크 수납 내역 확인');
  setSource([],1000000);
  await q('#financialSourceReload').click();
  await q('#financialSourceRetry').waitFor();
  assert.ok(await q(apply).isHidden());assert.equal(await page.evaluate(()=>progressReady()),false);
  assert.equal(await q('#dispTotal').evaluate(el=>el.parentElement.dataset.balance),'pending');
  await q('#financialSourceRetry').click();await ready();assert.equal((await items()).length,0);
  setSource([receipt('반포2관')],1000000);await sync();await ready();
  const draft=await items();
  setSource([receipt('미등록관')],875000);await sync();
  assert.deepEqual(await items(),draft);
  assert.match(await q(summary).innerText(),/수납 관 확인 필요/);
  assert.match(await q(summary).innerText(),/데스크 포털/);
  assert.equal(await page.evaluate(()=>progressReady()),false);
  assert.equal(await q('#dispTotal').evaluate(el=>el.parentElement.dataset.balance),'pending');
  assert.ok(await q('[onclick="saveServerRecord(\'insert\')"]').isDisabled());
  assert.equal(await q('[data-manual-import]:visible').count(),0);
  await shot(area,'blocked-auto');
  await review('2026-12 수납 내역 확인');
  assert.doesNotMatch(await q(dialog).innerText(),/가져올 항목을 선택|선택 가능|조정 합계/);
  assert.match(await q(dialog).innerText(),/수납 관 확인 필요/);
  assert.ok(await q('.financial-source-row input').isDisabled());
  assert.ok(await q(apply).isHidden());assert.ok(await q(preview).isHidden());
  await shot(dialog,'blocked-review');
  for(const w of [320,390]){await setWidth(w);await shot(dialog,'blocked-'+w);}
  setSource([receipt('반포2관')],875000);
  await q('#financialSourceRetry').click();await ready();
  assert.equal((await items()).length,1);assert.equal((await items())[0].source.campus,'반포2관');
  await shot(area,'retry-mobile');
  await setWidth(1440);
  console.log('PASS blocked campus, no partial application or zero preview, safe retry');
  await start('progress',1);setSource([receipt('미등록관')],875000);await sync();
  assert.match(await q(summary).innerText(),/2026-12 수납 자료 확인 필요/);
  await review('2026-12 수납 내역 확인');
  assert.equal(await q('#financialSourceMonth').inputValue(),'2026-12');
  assert.match(await q(dialog).innerText(),/참고용/);
  assert.ok(await q(apply).isHidden());await shot(dialog,'previous-month');
  setSource([receipt('반포관')],875000);
  await q('#financialSourceRetry').click();await page.waitForFunction(()=>FeeFinancialAuto.ready()&&!progressLoading);
  assert.equal((await items())[0].amount,-62500);assert.equal((await items())[0].kind,'carry');
  // A valid previous month's payment is for reference. It is neither unpaid
  // nor an extra discount on top of the January opening.
  await click('데스크 수납 내역 확인');
  await page.waitForFunction(()=>document.querySelector('#financialSourceStatus').textContent.includes('연결된 수납 내역이 없습니다'));
  await q('#financialSourceMonth').fill('2026-12');
  await q('#financialSourceReload').click();await q('.financial-source-row').first().waitFor();
  assert.match(await q('#financialSourceStatus').innerText(),/1건 조회 · 참고용/);
  assert.match(await q(dialog).innerText(),/반포관/);
  assert.doesNotMatch(await q(dialog).innerText(),/미반영|선택 가능|확인 필요|반영 완료/);
  assert.ok(await q(apply).isHidden());assert.equal(await q('#financialSourceRetry').count(),0);
  assert.equal(await q('.financial-source-row input:enabled').count(),0);
  assert.equal(await q('#financialSourceHint').getAttribute('data-tone'),'info');
  await shot(dialog,'reference');
  await q('#financialSourceCancel').click();
  assert.deepEqual((await items()).map(i=>i.amount),[-62500]);
  assert.equal(await page.evaluate(()=>FeeFinancialAuto.ready()),true);
  console.log('PASS prior payment is reference only and does not change the January carry');
  // A newly blocked month must also invalidate an already displayed January opening.
  await review('이월·초과금 내역 확인');
  setSource([receipt('미등록관')],875000);
  await q('#financialSourceReload').click();await q('#financialSourceRetry').waitFor();
  assert.match(await q(dialog).innerText(),/2026-12 수납 자료 확인 필요/);
  assert.equal(await page.evaluate(()=>FeeFinancialAuto.ready()),false);
  assert.ok(await q(apply).isHidden());
  assert.equal(await q('#dispTotal').evaluate(el=>el.parentElement.dataset.balance),'pending');
  assert.equal((await items())[0].amount,-62500);
  setSource([receipt('반포2관')],1000000);
  await q('#financialSourceRetry').click();await page.waitForFunction(()=>FeeFinancialAuto.ready()&&!progressLoading);
  assert.equal((await items())[0].amount,62500);assert.equal((await items())[0].kind,'extra');
  console.log('PASS source month diagnostic and next-month carry without double charge');
  await start('auto');
  const payments=[receipt('반포2관'),receipt('반포관',{id:'refund',amount:37500,importEventType:'환불',importCancelledAt:'2026-12-24 12:01:00'})];
  setSource(payments);await review();
  assert.equal(await q('.financial-source-row input:checked').count(),0);
  assert.equal(await q('.financial-source-row input:enabled').count(),2);
  assert.match(await q(dialog).innerText(),/−937,500원/);
  assert.match(await q(dialog).innerText(),/\+37,500원/);
  assert.ok(await q(apply).isDisabled());
  const pay=q('.financial-source-row').filter({hasText:'반포2관'}).locator('input');
  await pay.focus();await pay.press('Space');
  assert.match(await q(preview).innerText(),/−937,500원/);
  await q('.financial-source-row').filter({hasText:'반포관'}).click();
  assert.match(await q(preview).innerText(),/−900,000원/);
  await shot(dialog,'manual');
  for(const w of [390,320]){await setWidth(w);await shot(dialog,'manual-'+w);}
  await setWidth(1440);
  setSource([receipt('반포관'),payments[1]]);
  await q(apply).click();
  await q('#financialSourceDialog .draft-error').waitFor();
  assert.match(await q(dialog).innerText(),/변경/);
  assert.ok(await q(apply).isDisabled());assert.deepEqual(await items(),[]);
  await q('#financialSourceReload').click();
  await q('.financial-source-row').first().waitFor();
  assert.equal(await q('.financial-source-row input:checked').count(),0);
  await q('.financial-source-row input').first().check();
  await q(apply).click();await q(dialog).waitFor({state:'detached'});
  assert.equal((await items()).length,1);
  await review();
  assert.equal(await q('.financial-source-row input:disabled').count(),1);
  await q('#financialSourceMonth').fill('2026-11');
  assert.equal(await q('.financial-source-row').count(),0);assert.ok(await q(apply).isDisabled());
  await q('#financialSourceReload').click();
  await page.waitForFunction(()=>document.querySelector('#financialSourceStatus').textContent.includes('연결된 수납 내역이 없습니다'));
  assert.ok(await q(preview).isHidden());
  await q('#financialSourceCancel').click();
  console.log('PASS manual keyboard selection, signed refund, changed campus blocks stale import, unchecked reload and duplicate prevention');
  // Manual cross-month imports remain available, but show the destination
  // at the point of confirmation. Merely reviewing must leave the draft alone.
  await start('auto',1);
  await click('데스크 수납 가져오기');
  await page.waitForFunction(()=>document.querySelector('#financialSourceStatus').textContent.includes('연결된 수납 내역이 없습니다'));
  await q('#financialSourceMonth').fill('2026-12');
  await q('#financialSourceReload').click();
  await q('.financial-source-row input').first().check();
  assert.match(await q(apply).innerText(),/2027-01에 1건 반영/);
  assert.match(await q('#financialSourceHint').innerText(),/선택한 2026-12 내역을 2027-01에 반영/);
  await setWidth(320);await shot(dialog,'cross-month');
  await q('#financialSourceCancel').click();
  assert.deepEqual(await items(),[]);
  console.log('PASS manual cross-month selection shows its target and can be cancelled');
  assert.ok(calls.filter(c=>c.rpc==='feecalc_desk_payments').every(c=>c.options.fresh));
  assert.deepEqual(failures,[]);
  console.log('PASS isolated verified gateway; no writes');
 }catch(e){
  if(proof){fs.mkdirSync(proof,{recursive:true});await page.screenshot({path:path.join(proof,'problem.png')});}
  console.log('Last reads',calls.slice(-6).map(c=>c.rpc));
  console.log('Page errors',failures);
  throw e;
 }finally{await browser.close();}
})();
