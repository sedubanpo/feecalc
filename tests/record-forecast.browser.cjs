// Isolated browser + mocked authentication/RPC. External app services are blocked.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=process.env.QA_OUTPUT||'/tmp/feecalc-record-forecast';
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((req,res)=>{
  const file=path.resolve(root,'.'+(req.url.split('?')[0]==='/'?'/index.html':req.url.split('?')[0]));
  if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
  try{res.setHeader('Content-Type',file.endsWith('.svg')?'image/svg+xml':file.endsWith('.png')?'image/png':file.endsWith('.css')?'text/css':/\.(m?js)$/.test(file)?'text/javascript':'text/html');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
 }).listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 const context=await browser.newContext({viewport:{width:1440,height:1000},locale:'ko-KR'}),page=await context.newPage(),errors=[],blocked=[];
 await context.addInitScript(()=>{const D=Date;window.Date=class extends D{constructor(...args){super(...(args.length?args:['2026-10-09T03:00:00Z']));}static now(){return new D('2026-10-09T03:00:00Z').getTime();}};});
 const allowed=['127.0.0.1','sedubanpo.github.io','cdn.tailwindcss.com','html2canvas.hertzen.com','fonts.googleapis.com','fonts.gstatic.com'];
 await context.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(allowed.includes(url.hostname))return route.continue();
  blocked.push(url.hostname);return route.abort();
 });
 await context.route('**/auth-client.mjs*',r=>r.fulfill({contentType:'text/javascript',body:`export async function initializeAuth(onState){
  window.qaCalls=[];const gateway={rpc:async(name,params)=>{qaCalls.push({name,params});
  if(['feecalc_desk_payments','feecalc_intranet_opening'].includes(name))return{data:{studentId:params.p_student_id,month:params.p_month,rows:[]}};
 if(name==='feecalc_students')return{data:[{id:'one',name:'검증학생',school:'가학교'},{id:'two',name:'동명학생',school:'나학교'},{id:'three',name:'동명학생',school:'다학교'}]};
  if(name==='feecalc_get_record'){
   if(window.failPreview)return{error:{message:'저장본 조회 실패'}};
   if(window.waitPreview===params.p_record_id)await new Promise(r=>window.releasePreview=r);
   return{data:[structuredClone(window.qaRecords.find(r=>r.recordId===params.p_record_id))]};
  }
  if(name==='feecalc_progress'){
   if(window.failProgress)return{error:{message:'수업 조회 실패'}};
   if(window.waitStudent===params.p_student_id)await new Promise(r=>window.releaseProgress=r);
   return{data:window.qaSnapshot||{studentId:params.p_student_id,month:params.p_month,lessons:[
     {id:'regular',date:params.p_month+'-01',className:'국어-개별-가상',teacher:'가상',kind:'regular',start:'16:00',end:'18:00',minutes:120,amount:60000}]}};
  }
  if(name==='feecalc_get_app_settings')return{data:{rateLibrary:[]}};
  return{data:[]};}};
  queueMicrotask(()=>onState({state:'ready',actor:{uid:'qa',name:'검증 직원'},user:{uid:'qa'},gateway}));return{gateway};}` }));
 let accept=true;page.on('popup',()=>errors.push('Unexpected popup'));
 page.setDefaultTimeout(7500);
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>accept?d.accept():d.dismiss());
 try{
  await page.goto(process.env.TEST_URL||'http://127.0.0.1:'+server.address().port+'/',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>registryState==='ready'&&typeof FeeCalendar!=='undefined');
  await page.evaluate(()=>{
   const row=(recordId,studentName,savedAt,totalText,studentId)=>{
    const progress=studentId?{snapshot:{studentId,month:'2026-10',lessons:[{id:recordId,date:'2026-10-02',className:'수학-개별-가상',teacher:'가상',kind:'regular',start:'16:00',end:'18:00',minutes:120,amount:parseInt(totalText.replaceAll(',',''))}]},mode:'manual',cutoff:'2026-10-09',endDate:'2026-10-31'}:null;
    const payload={studentId,studentName,targetYear:2026,targetMonth:10,currentTab:'progress',progress};
    return {recordId,studentName,savedAt,totalText,payload,targetYear:2026,targetMonth:10,currentTab:'progress'};
   };
   window.qaRecords=[row('v1','검증학생','2026-10-09T05:00:00Z','360,000원','one'),row('v2','검증학생','2026-10-08T05:00:00Z','300,000원','one'),row('v3','검증학생','2026-10-07T05:00:00Z','280,000원','one'),row('v4','검증학생','2026-10-03T05:00:00Z','200,000원','one'),row('v5','검증학생','2026-10-02T05:00:00Z','150,000원','one'),row('dup-a','동명학생','2026-10-06','100,000원','two'),row('dup-b','동명학생','2026-10-05','200,000원','three'),row('dup-c','동명학생','2026-10-04','90,000원')];
   serverRecordHistory=qaRecords.map(({payload,...rest})=>rest);renderServerRecordList();
  });
  assert.equal(await page.locator('.record-folder').count(),2);
  const first=page.locator('.record-folder').first(),versions=first.locator('.record-open-btn:visible');
  const modal=page.locator('.record-preview[open]'),open=modal.locator('.record-edit');
  const ready=()=>modal.locator('.record-edit:enabled').waitFor();
  const progressReads=()=>page.evaluate(()=>qaCalls.filter(c=>c.name==='feecalc_progress').map(c=>c.params));
  assert.equal(await versions.count(),3);await first.locator('.record-more').click();assert.equal(await versions.count(),5);
  await page.locator('#studentName').fill('작성중');await page.click('[data-purpose="notice"]');
  const draft=()=>page.evaluate(()=>JSON.stringify(collectCalculatorState()));
  const before=await draft();
  await versions.nth(1).press('Enter');await ready();
  assert.equal(await modal.locator('.record-total strong').innerText(),'300,000원');
  assert.match(await modal.locator('.record-detail').innerText(),/수학[\s\S]*300,000원/);
  await page.screenshot({path:path.join(out,'preview.png')});
  await page.evaluate(()=>window.waitPreview='v3');await modal.locator('.record-older').click();
  await page.waitForFunction(()=>!!window.releasePreview);await modal.locator('.record-older').click();await ready();
  await page.evaluate(()=>{waitPreview=null;releasePreview();});
  assert.match(await modal.locator('.record-detail').innerText(),/200,000원/);
  await page.keyboard.press('Escape');await modal.waitFor({state:'hidden'});
  assert.equal(await draft(),before);assert.equal(await page.evaluate(()=>currentLoadedRecordId),'');
  assert.equal(context.pages().length,1);assert.deepEqual(await progressReads(),[]);
  await page.evaluate(()=>window.failPreview=true);await versions.nth(1).click();await modal.locator('.record-retry').waitFor();
  assert.equal(await open.isDisabled(),true);assert.equal(await modal.locator('.record-line').count(),0);
  await page.evaluate(()=>window.failPreview=false);await modal.locator('.record-retry').click();await ready();
  accept=false;await open.click();assert.equal(await modal.isVisible(),true);assert.equal(await draft(),before);
  accept=true;await open.click();await modal.waitFor({state:'hidden'});
  await page.waitForFunction(()=>progressVerified&&!progressLoading);
  assert.equal(await page.evaluate(()=>currentLoadedRecordId),'v2');assert.equal((await progressReads()).length,1);
  assert.equal(await page.evaluate(()=>progressResult().actualAmount),60000);
  assert.equal(await first.locator('[aria-current=true] .record-amount').innerText(),'300,000원');
  const duplicate=page.locator('.record-folder').nth(1);
  assert.match(await duplicate.locator('.school-label').innerText(),/동명이인/);
  await duplicate.locator('.record-open-btn').nth(1).click();await ready();assert.match(await modal.locator('.record-info').innerText(),/다학교/);
  await modal.locator('.record-newer').click();await ready();assert.match(await modal.locator('.record-info').innerText(),/나학교/);
  await modal.locator('.record-close').click();
  await versions.nth(2).click();await ready();await modal.locator('.record-delete-btn').click();
  assert.equal(await page.evaluate(()=>qaCalls.filter(c=>c.name==='feecalc_delete_record').at(-1).params.p_record_id),'v3');
  assert.equal(await page.evaluate(()=>serverRecordHistory.some(r=>r.recordId==='v2')),true);
  assert.equal(await page.evaluate(()=>qaCalls.some(c=>/save_record|update_record/.test(c.name))),false);
  console.log('PASS versions, read-only preview, draft protection, errors, stale reads, opened snapshot, duplicate identities, delete target');
  // The calculation workspace now contains all three settlement actions.
  const name=page.locator('#studentName');
  assert.deepEqual(await page.locator('#settlementModes button:visible').allTextContents(),['진행형','납부/차액','학생 시간표']);
  assert.equal(await page.locator('#productHeader [data-purpose="progress"]').count(),0);
  await page.click('[data-purpose="history"]');await page.click('[data-purpose="calculate"]');
  assert.equal(await page.evaluate(()=>currentTab),'progress');
  await name.fill('');
  await name.evaluate(e=>{
   e.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
   e.value='검증학생';e.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
  });
  assert.equal(await page.evaluate(()=>studentNameComposing),true);
  await page.waitForTimeout(450);assert.equal((await progressReads()).length,1);
  await name.evaluate(e=>{e.value='동명학생';e.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));});
  await page.waitForTimeout(450);assert.equal((await progressReads()).length,1);
  await page.evaluate(()=>window.waitStudent='two');
  await page.locator('#studentMatches button').first().click();
  await page.waitForFunction(()=>!!window.releaseProgress);
  await name.fill('검증학');await name.fill('검증학생');
  await page.waitForFunction(()=>progressVerified&&!progressLoading&&progressState.snapshot.studentId==='one');
  await page.evaluate(()=>{waitStudent=null;releaseProgress();renderProgress();renderProgress();});
  await page.waitForTimeout(420);
  assert.deepEqual((await progressReads()).map(p=>p.p_student_id),['one','two','one']);
  assert.equal(await page.evaluate(()=>progressState.snapshot.studentId),'one');
  assert.match(await page.locator('#progressSummary').innerText(),/60,000원/);
  assert.equal(await page.locator('#workCalendar [data-day="1"] .calendar-event').count(),1);
  await page.evaluate(()=>window.failProgress=true);
  await page.locator('#calculationMonthPicker').getByRole('button',{name:'계산 월 다음 달',exact:true}).click();
  await page.waitForFunction(()=>progressStatus.includes('수업 조회 실패'));
  await page.waitForTimeout(450);assert.equal((await progressReads()).length,4);
  assert.equal(await page.locator('#progressControls').isVisible(),false);
  await page.evaluate(()=>window.failProgress=false);await page.locator('#progressFetch').click();
  await page.waitForFunction(()=>progressVerified&&!progressLoading&&progressState.snapshot.month==='2026-11');
  assert.equal((await progressReads()).length,5);
  assert.equal(await page.locator('#serverUpdateButton').isDisabled(),true);
  await page.evaluate(()=>{window.releaseProgress=null;window.waitStudent='one';});
  await page.locator('#calculationMonthPicker').getByRole('button',{name:'계산 월 다음 달',exact:true}).click();
  await page.waitForFunction(()=>!!window.releaseProgress);await page.click('#btn-payment');
  await page.evaluate(()=>{waitStudent=null;releaseProgress();});
  assert.equal(await page.evaluate(()=>FeeFinancialAuto.issue()),'');
  assert.equal(await page.evaluate(()=>progressState.snapshot?.month==='2026-12'),false);
  await page.click('#btn-progress');await page.waitForFunction(()=>progressVerified&&progressState.snapshot.month==='2026-12');
  assert.equal((await progressReads()).length,7);
  console.log('PASS unified menu, Korean composition, namesakes, stale student, month change, retry, cancellation, re-entry');
  // Source search narrows folders; restored results retain each surviving version.
  await page.evaluate(()=>{serverRecordHistory=qaRecords.filter(r=>r.studentName==='동명학생');renderServerRecordList();});
  assert.equal(await page.locator('.record-folder').count(),1);
  await page.evaluate(()=>{serverRecordHistory=qaRecords;renderServerRecordList();});
  assert.equal(await page.locator('.record-folder').count(),2);
  await page.evaluate(()=>{
   const row=(id,date,extra={})=>({id,date,className:'수학-개별-검증강사',teacher:'검증강사',kind:'regular',start:'16:00',end:'18:00',minutes:120,amount:60000,...extra});
   qaSnapshot={studentId:'one',month:'2026-10',fetchedAt:'2026-10-09T03:00:00Z',lessons:[row('mon','2026-10-05'),row('wed','2026-10-07'),row('fri','2026-10-09'),row('makeup','2026-10-06',{kind:'absenceMakeup',start:'13:00',end:'15:00',amount:45000})]};
   applyCalculatorState({currentTab:'progress',studentId:'one',studentName:'검증학생',targetYear:2026,targetMonth:10,progress:{snapshot:qaSnapshot,mode:'auto',cutoff:'2026-10-09',endDate:'2026-10-16'}});FeeCalendar.navigate('progress');
  });
  await page.waitForFunction(()=>progressVerified&&!progressLoading);
  assert.deepEqual(await page.evaluate(()=>progressResult().predicted.map(r=>r.date)),['2026-10-12','2026-10-14','2026-10-16']);
  assert.equal(await page.evaluate(()=>progressResult().actualAmount),225000);
  assert.match(await page.locator('#progressMakeupNotice').innerText(),/보강·보충 1건/);
  await page.evaluate(()=>{document.getElementById('recordsDock').scrollTop=0;window.scrollTo(0,0);});
  await page.screenshot({path:path.join(out,'desktop.png'),fullPage:false});
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:path.join(out,'mobile.png'),fullPage:false});
  assert.equal(await page.locator('.record-folder').first().evaluate(e=>e.scrollWidth<=e.clientWidth),true);
  await versions.nth(1).click();await ready();await modal.screenshot({path:path.join(out,'mobile-dialog.png')});
  assert.ok(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth));await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.evaluate(()=>{window.waitPreview='v2';window.releasePreview=null;});
  await versions.nth(1).click();await page.waitForFunction(()=>!!window.releasePreview);
  await page.evaluate(()=>{document.dispatchEvent(new Event('feecalc-auth-change'));releasePreview();});
  assert.equal(await page.locator('.record-preview[open]').count(),0);
  assert.equal((await page.evaluate(()=>currentLoadedRecordId)),'v2');
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({status:'pass',checks:['folders + version metadata','open/delete exact version','same-session preview protects the draft','automatic intranet read and retries','unified settlement modes','keyboard and loaded selection','same-name identity labels','search/rerender','makeup forecast + actual amount','desktop/mobile layout'],pageErrors:errors,blockedHosts:[...new Set(blocked)]},null,2));
  console.log('PASS isolated browser checks; screenshots: '+out);
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
