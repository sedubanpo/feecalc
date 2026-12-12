const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=process.env.EVIDENCE_ROOT||'/tmp/fee-month-picker-artifacts';fs.mkdirSync(out,{recursive:true});
(async()=>{
 const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+(req.url==='/'?'/index.html':req.url.split('?')[0]));if(!file.startsWith(root+'/'))return res.writeHead(403).end();try{res.setHeader('Content-Type',file.endsWith('.svg')?'image/svg+xml':file.endsWith('.png')?'image/png':file.endsWith('.css')?'text/css':/\.(m?js)$/.test(file)?'text/javascript':'text/html');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}}).listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));
 const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 const context=await browser.newContext({viewport:{width:1440,height:1000},locale:'ko-KR',timezoneId:'America/Los_Angeles',permissions:['clipboard-read','clipboard-write']});
 const page=await context.newPage(),errors=[],results=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await context.route('**/*.cloudfunctions.net/**',r=>r.abort());await context.route('**/*.supabase.co/**',r=>r.abort());await context.route('**/firestore.googleapis.com/**',r=>r.abort());
 await context.route('**/auth-client.mjs*',r=>r.fulfill({contentType:'text/javascript',body:`export async function initializeAuth(onState){
 window.qaRecords=JSON.parse(localStorage.getItem('qa-records')||'[]');window.qaWrites=0;window.qaHistoryRequests=[];window.qaProgressRequests=[];
 const gateway={rpc:async(rpc,p)=>{
 if(['feecalc_desk_payments','feecalc_intranet_opening'].includes(rpc))return{data:{studentId:p.p_student_id,month:p.p_month,rows:[]}};
 if(rpc==='feecalc_students')return{data:[{id:'qa',name:'검증학생',school:'검증중',grade:'3'}]};
 if(rpc==='feecalc_progress')window.qaProgressRequests.push(p.p_month);
 if(rpc==='feecalc_progress')return{data:{studentId:'qa',month:p.p_month,fetchedAt:new Date().toISOString(),lessons:p.p_month==='2026-11'?[
 {id:'eng',date:'2026-11-30',className:'영어-개별-검증강사',teacher:'검증강사',start:'18:00',end:'21:00',minutes:180,amount:87500,kind:'regular'},
 {id:'math',date:'2026-11-28',className:'수학-1:1-긴이름검증강사',teacher:'긴이름검증강사',start:'15:30',end:'17:30',minutes:120,amount:150000,kind:'regular'}]:[]}};
 if(rpc==='feecalc_search_records'||rpc==='feecalc_list_records'){if(window.qaSearchFailure)return{error:{message:'offline'}};return{data:window.qaRecords};}
 if(rpc==='feecalc_get_record')return{data:window.qaRecords.find(x=>x.record_id===p.p_record_id)};
 if(rpc==='feecalc_save_record'){
 if(window.qaSaveFailure)return{error:{message:'검증용 저장 실패'}};
 if(window.qaDelay)await new Promise(r=>window.qaRelease=r);
 window.qaWrites++;const row={record_id:crypto.randomUUID(),saved_at:new Date().toISOString(),student_name:p.p_student_name,target_year:p.p_target_year,target_month:p.p_target_month,current_tab:p.p_current_tab,total_text:p.p_total_text,payload:structuredClone(p.p_payload)};
 window.qaRecords.unshift(row);localStorage.setItem('qa-records',JSON.stringify(window.qaRecords));return{data:row};}
 if(rpc==='feecalc_monthly_history'){
 window.qaHistoryRequests.push(p.p_month);
 if(window.qaHoldHistory===p.p_month)await new Promise(r=>window.qaHistoryRelease=r);
 const shift=(m,n)=>{const d=new Date(m+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7);};
 return{data:{version:1,studentId:p.p_student_id,studentName:'검증학생',month:p.p_month,asOf:'2026-12-02T04:00:00Z',fingerprint:'fixture-'+p.p_month,
 months:[-2,-1,0].map((offset,i)=>{const month=shift(p.p_month,offset);return{month,opening:-87500*i,openingSource:'automatic',charges:612500,paid:700000,paidSource:'receipts',closing:-87500*(i+1),nextOpening:-87500*(i+1),nextOpeningSource:'automatic',openingAdjustment:null,blockers:[],provisional:false,receipts:[],lessons:[{id:month+'-lesson',className:'영어-개별-검증강사',teacher:'검증강사',date:month+'-09',start:'18:00',end:'21:00',amount:612500,minutes:180,kind:'regular'}]};})}};
 }
 if(rpc==='feecalc_get_app_settings')return{data:{}};
 return{data:[]};}};window.qaGateway=gateway;queueMicrotask(()=>onState({state:'ready',actor:{uid:'qa',name:'검증 직원'},user:{uid:'qa'},gateway}));return{gateway};}` }));

 const check=async(name,fn)=>{await fn();results.push({name,result:'pass'});console.log('PASS',name);};
 const apply=state=>page.evaluate(s=>{applyCalculatorState({version:8,studentName:'검증학생',studentId:'qa',targetYear:2026,targetMonth:12,...s});FeeCalendar.refresh();},state);
 const progress=async(month=12)=>{await apply({currentTab:'progress',targetMonth:month});await page.locator('#progressFetch').click();await page.waitForFunction(()=>progressVerified&&!progressLoading);};
 const capture=async(name,locator)=>{await locator.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,name+'.png')});};
 try{
 await page.clock.setFixedTime(new Date('2026-11-30T15:30:00Z'));
 await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:'networkidle'});await page.waitForFunction(()=>registryState==='ready');

 const basic=page.locator('#calculationMonthPicker'),history=page.locator('#historyMonthPicker');
 const choose=async(host,value)=>{await host.locator('.fee-month-trigger').click();await host.locator(`[data-month-choice="${value}"]`).click();};
 const waitHistory=async(value)=>page.waitForFunction(m=>document.getElementById('mhStatus').textContent.includes('· '+m+' ·')&&!document.getElementById('monthlyHistory').hasAttribute('aria-busy'),value);
 const monthRows=()=>page.locator('#mhBody .mh-flow [data-month]').evaluateAll(nodes=>nodes.map(n=>n.dataset.month));
 const selectedRows=[{name:'영어-개별정규-검증강사-3h',hours:3,rate:87500,rateMode:'perClass',days:[1],dates:[7,14]}];
 await check('same-month selection preserves dates, while year rollover updates both fields in one event',async()=>{
  await apply({currentTab:'select',selectRows:selectedRows});
  assert.equal(await page.locator('#targetYear').isVisible(),false);assert.equal(await page.locator('#targetMonth').isVisible(),false);
  const before=await page.evaluate(()=>JSON.stringify(FeeCalendar.activeLessons()));
  await page.evaluate(()=>{window.qaChanges=[];document.getElementById('targetMonth').addEventListener('change',()=>qaChanges.push([document.getElementById('targetYear').value,document.getElementById('targetMonth').value]));});
  await choose(basic,'2026-12');assert.equal(await page.evaluate(()=>JSON.stringify(FeeCalendar.activeLessons())),before);assert.deepEqual(await page.evaluate(()=>qaChanges),[]);
  await basic.getByRole('button',{name:'계산 월 다음 달',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('workTitle').textContent.includes('1월'));
  assert.deepEqual(await page.evaluate(()=>qaChanges),[['2027','1']]);assert.equal(await page.evaluate(()=>currentTab),'select');assert.equal(await page.evaluate(()=>FeeCalendar.activeLessons().length),0);
  assert.equal(await basic.locator('strong').first().innerText(),'2027년 1월');
  await basic.getByRole('button',{name:'계산 월 이전 달',exact:true}).click();assert.equal(await basic.locator('strong').first().innerText(),'2026년 12월');
 });
 await check('all calculation modes refresh their month and saved restores synchronize the trigger',async()=>{
  for(const mode of ['auto','select','manual','first','guide','payment','progress','timetable']){
   await apply({currentTab:mode,autoRows:selectedRows,selectRows:selectedRows});
   await choose(basic,'2026-11');
   assert.equal(await page.evaluate(()=>currentTab),mode);assert.equal(await page.locator('#targetMonth').inputValue(),'11');assert.equal(await basic.locator('strong').first().innerText(),'2026년 11월');
  }
  await apply({targetYear:2028,targetMonth:2,currentTab:'auto',autoRows:selectedRows});
  assert.equal(await basic.locator('strong').first().innerText(),'2028년 2월');
  assert.equal(await page.evaluate(()=>FeeCalendar.activeLessons().length),4);
  await choose(basic,'2028-03');await page.waitForFunction(()=>FeeCalendar.activeLessons().length===4);
  assert.equal(await page.evaluate(()=>FeeCalendar.activeLessons().reduce((sum,r)=>sum+r.amount,0)),350000);
 });
 await check('keyboard navigation spans years, Escape returns focus, and this month uses Korea time',async()=>{
  await basic.locator('.fee-month-trigger').click();await page.keyboard.press('Home');assert.equal(await page.evaluate(()=>document.activeElement.dataset.monthChoice),'2028-01');
  await page.keyboard.press('ArrowLeft');assert.equal(await page.evaluate(()=>document.activeElement.dataset.monthChoice),'2027-12');
  await page.keyboard.press('PageDown');assert.equal(await page.evaluate(()=>document.activeElement.dataset.monthChoice),'2028-12');
  await page.keyboard.press('Escape');assert.equal(await basic.locator('.fee-month-panel').isVisible(),false);assert.equal(await basic.locator('.fee-month-trigger').evaluate(n=>n===document.activeElement),true);
  await basic.locator('.fee-month-trigger').click();await basic.getByRole('button',{name:'이번 달',exact:true}).click();assert.equal(await basic.locator('strong').first().innerText(),'2026년 12월');
  await basic.locator('.fee-month-trigger').click();await page.locator('#discountRate').click();assert.equal(await basic.locator('.fee-month-panel').isVisible(),false);
 });
 await check('supported month limits disable navigation and prevent January history from underflowing',async()=>{
  await apply({currentTab:'auto',targetYear:2000,targetMonth:1});
  assert.equal(await basic.getByRole('button',{name:'계산 월 이전 달',exact:true}).isDisabled(),true);
  await basic.locator('.fee-month-trigger').click();assert.equal(await basic.getByRole('button',{name:'계산 월 이전 연도',exact:true}).isDisabled(),true);await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'월별 수강료 히스토리',exact:true}).click();await waitHistory('2000-03');
  assert.equal(await history.locator('strong').first().innerText(),'2000년 3월');assert.equal(await history.getByRole('button',{name:'조회 월 이전 달',exact:true}).isDisabled(),true);
  await history.locator('.fee-month-trigger').click();assert.equal(await history.locator('[data-month-choice="2000-01"]').isDisabled(),true);assert.equal(await history.locator('[data-month-choice="2000-02"]').isDisabled(),true);
  await page.keyboard.press('Home');assert.equal(await page.evaluate(()=>document.activeElement.dataset.monthChoice),'2000-03');await page.keyboard.press('Escape');
  await page.evaluate(()=>FeeCalendar.navigate('calculate'));await apply({currentTab:'auto',targetYear:2099,targetMonth:12});
  assert.equal(await basic.getByRole('button',{name:'계산 월 다음 달',exact:true}).isDisabled(),true);
  await basic.locator('.fee-month-trigger').click();assert.equal(await basic.getByRole('button',{name:'계산 월 다음 연도',exact:true}).isDisabled(),true);await page.keyboard.press('Escape');
 });
 await check('progress month changes cannot reuse the old snapshot or request an intermediate year-month',async()=>{
  await progress(11);assert.equal(await page.evaluate(()=>progressResult().actual.length),2);
  await page.evaluate(()=>qaProgressRequests=[]);
  await basic.getByRole('button',{name:'계산 월 다음 달',exact:true}).click();
  await page.waitForFunction(()=>!progressBound());assert.equal(await page.locator('#progressControls').isVisible(),false);
  await page.locator('#progressFetch').click();await page.waitForFunction(()=>progressVerified&&!progressLoading);
  assert.equal(await page.evaluate(()=>progressState.snapshot.month),'2026-12');assert.equal(await page.evaluate(()=>progressResult().actual.length),0);
  assert.ok((await page.evaluate(()=>qaProgressRequests)).every(m=>['2026-11','2026-12'].includes(m)));
  await basic.getByRole('button',{name:'계산 월 다음 달',exact:true}).click();await page.locator('#progressFetch').click();await page.waitForFunction(()=>progressVerified&&!progressLoading);
  assert.equal(await page.evaluate(()=>progressState.snapshot.month),'2027-01');assert.ok((await page.evaluate(()=>qaProgressRequests)).every(m=>['2026-11','2026-12','2027-01'].includes(m)));
 });
 await check('next-month calculation and saved state restore keep the visible month in sync',async()=>{
  await apply({currentTab:'auto',autoRows:selectedRows});await page.getByRole('button',{name:'다음달 계산',exact:true}).click();await page.locator('#nextMonthConfirm').click();
  await page.waitForFunction(()=>document.getElementById('calculationMonthPickerValue').textContent==='2027년 1월');
  const saved=await page.evaluate(()=>collectCalculatorState());await apply({currentTab:'auto',targetYear:2028,targetMonth:2});await apply(saved);
  assert.equal(await basic.locator('strong').first().innerText(),'2027년 1월');
 });
 await check('history queries three months; choosing a flow month cannot change the query picker; outputs follow new query',async()=>{
  await page.evaluate(()=>{FeeCalendar.navigate('monthly-history');document.getElementById('mhMonth').value='2026-11';document.getElementById('mhMonth').dispatchEvent(new Event('change',{bubbles:true}));});await waitHistory('2026-11');
  assert.equal(await page.locator('#mhMonth').isVisible(),false);assert.match(await history.locator('.fee-month-hint').innerText(),/2026년 9월.*2026년 11월/);assert.deepEqual(await monthRows(),['2026-09','2026-10','2026-11']);
  await page.locator('#mhBody [data-month="2026-10"]').click();assert.equal(await history.locator('strong').first().innerText(),'2026년 11월');
  await page.locator('#mhParent').click();assert.equal(await page.locator('#mhPreview').isVisible(),true);
  await history.getByRole('button',{name:'조회 월 다음 달',exact:true}).click();assert.equal(await page.locator('#mhPreview').isVisible(),false);await waitHistory('2026-12');assert.deepEqual(await monthRows(),['2026-10','2026-11','2026-12']);
  const count=await page.evaluate(()=>qaHistoryRequests.length);await choose(history,'2026-12');assert.equal(await page.evaluate(()=>qaHistoryRequests.length),count);
  await page.locator('#mhParent').click();await page.locator('.mh-range-card:has(input[value="2026-10_2026-12"])').click();
  await page.locator('#mhRangeCopy').click();assert.match(await page.evaluate(()=>navigator.clipboard.readText()),/2026-10 ~ 2026-12/);
  assert.equal(await page.locator('#mhPages .mh-paper').count(),1);assert.deepEqual(await page.locator('#mhPages .mh-parent-calendar h3').allTextContents(),['2026년 10월 수업 달력','2026년 11월 수업 달력','2026년 12월 수업 달력']);
 });
 await check('rapid history month changes reject older responses and close stale pickers',async()=>{
  await page.evaluate(()=>qaHoldHistory='2027-01');await history.getByRole('button',{name:'조회 월 다음 달',exact:true}).click();await page.waitForFunction(()=>typeof qaHistoryRelease==='function');
  await history.getByRole('button',{name:'조회 월 다음 달',exact:true}).click();await waitHistory('2027-02');await page.evaluate(()=>qaHistoryRelease());
  await page.waitForFunction(()=>!document.getElementById('monthlyHistory').hasAttribute('aria-busy'));assert.deepEqual(await monthRows(),['2026-12','2027-01','2027-02']);assert.equal(await history.locator('strong').first().innerText(),'2027년 2월');
  await history.locator('.fee-month-trigger').click();await page.evaluate(()=>FeeCalendar.navigate('calculate'));assert.equal(await history.locator('.fee-month-panel').isVisible(),false);
 });
 await check('desktop and mobile month controls fit, retain 44px targets, and keep teal selection',async()=>{
  await apply({currentTab:'auto',targetYear:2026,targetMonth:12,autoRows:selectedRows});
  for(const width of [1440,390,320]){
   await page.setViewportSize({width,height:width===1440?1000:844});
   await basic.locator('.fee-month-trigger').click();await capture('basic-'+width,basic.locator('.fee-month-panel'));
   for(const host of [basic]){
    assert.ok(await host.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    const targets=await host.locator('button:visible').evaluateAll(nodes=>nodes.map(n=>({w:n.getBoundingClientRect().width,h:n.getBoundingClientRect().height})));assert.ok(targets.every(n=>n.w>=44&&n.h>=44));
    assert.equal(await host.locator('[aria-pressed=true]').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(36, 85, 104)');
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.keyboard.press('Escape');
   await page.evaluate(()=>FeeCalendar.navigate('monthly-history'));await waitHistory('2027-02');await history.locator('.fee-month-trigger').click();await capture('history-'+width,history.locator('.fee-month-panel'));
   assert.ok(await history.evaluate(n=>n.scrollWidth<=n.clientWidth+1));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.ok((await history.locator('button:visible').evaluateAll(nodes=>nodes.map(n=>({w:n.getBoundingClientRect().width,h:n.getBoundingClientRect().height})))).every(n=>n.w>=44&&n.h>=44));
   await page.keyboard.press('Escape');await page.evaluate(()=>FeeCalendar.navigate('calculate'));
  }
 });
 assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>qaWrites),0);
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({results,errors,productionWrites:0},null,2));
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
