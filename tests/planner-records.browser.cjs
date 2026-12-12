const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=process.env.EVIDENCE_ROOT||'/tmp/fee-planner-artifacts';fs.mkdirSync(out,{recursive:true});
(async()=>{
 const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+(req.url==='/'?'/index.html':req.url.split('?')[0]));if(!file.startsWith(root+'/'))return res.writeHead(403).end();try{res.setHeader('Content-Type',file.endsWith('.svg')?'image/svg+xml':file.endsWith('.png')?'image/png':file.endsWith('.css')?'text/css':/\.(m?js)$/.test(file)?'text/javascript':'text/html');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}}).listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));
 const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 const context=await browser.newContext({viewport:{width:1440,height:1000},locale:'ko-KR',permissions:['clipboard-read','clipboard-write']});
 const page=await context.newPage(),errors=[],results=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await context.route('**/*.cloudfunctions.net/**',r=>r.abort());await context.route('**/*.supabase.co/**',r=>r.abort());await context.route('**/firestore.googleapis.com/**',r=>r.abort());
 await context.route('**/auth-client.mjs*',r=>r.fulfill({contentType:'text/javascript',body:`export async function initializeAuth(onState){
 window.qaRecords=JSON.parse(localStorage.getItem('qa-records')||'[]');window.qaWrites=0;
 const gateway={rpc:async(rpc,p)=>{
 if(['feecalc_desk_payments','feecalc_intranet_opening'].includes(rpc))return{data:{studentId:p.p_student_id,month:p.p_month,rows:[]}};
 if(rpc==='feecalc_students')return{data:[{id:'qa',name:'검증학생',school:'검증중',grade:'3'}]};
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
 if(rpc==='feecalc_get_app_settings')return{data:{}};
 return{data:[]};}};window.qaGateway=gateway;queueMicrotask(()=>onState({state:'ready',actor:{uid:'qa',name:'검증 직원'},user:{uid:'qa'},gateway}));return{gateway};}` }));
 const check=async(name,fn)=>{await fn();results.push({name,result:'pass'});console.log('PASS',name);};
 const setup=async()=>{
 await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:'networkidle'});await page.waitForFunction(()=>registryState==='ready');
 await page.evaluate(()=>{applyCalculatorState({studentName:'검증학생',studentId:'qa',targetYear:2026,targetMonth:12,currentTab:'progress'});FeeCalendar.navigate('progress');});
 await page.locator('#progressFetch').click();await page.waitForFunction(()=>progressVerified&&!progressLoading);
 };
 const textCopy=()=>page.locator('[onclick="copyGeneratedText()"]').click();
 const saved=()=>page.waitForFunction(()=>!serverSavePending&&/저장했습니다|중복 기록/.test(document.getElementById('noticeRecordStatus').textContent));
 try{
 await setup();
 await check('custom range calendar, keyboard and template cards retain correct amounts',async()=>{
 assert.equal(await page.locator('#progressCutoff').isVisible(),false);assert.equal(await page.locator('#progressTemplate').isVisible(),false);
 assert.equal(await page.locator('.planner-template').count(),2);
 await page.locator('#planner-start').click();await page.getByRole('button',{name:'2026-12-03 시작일',exact:true}).click();
 assert.equal(await page.locator('#progressCutoff').inputValue(),'2026-12-03');
 assert.equal(await page.getByRole('button',{name:'2026-12-02 종료일',exact:true}).isDisabled(),true);
 await page.getByRole('button',{name:'2026-12-20 종료일',exact:true}).click();
 assert.equal(await page.locator('#plannerRangeCalendar').isVisible(),false);assert.equal(await page.locator('#progressEnd').inputValue(),'2026-12-20');
 await page.locator('#planner-start').click();await page.keyboard.press('ArrowRight');assert.equal(await page.evaluate(()=>document.activeElement.dataset.date),'2026-12-04');await page.keyboard.press('Escape');assert.equal(await page.locator('#planner-start').evaluate(n=>n===document.activeElement),true);
 await page.locator('.planner-template').filter({hasText:'영어'}).click();
 await page.getByRole('button',{name:'2026-12-07 예상 수업',exact:true}).click();
 assert.equal(await page.evaluate(()=>progressResult().predictedAmount),87500);assert.match(await page.locator('#plannerSelection').innerText(),/1회.*87,500/);
 assert.equal(await page.getByRole('button',{name:'2026-12-01 예상 수업',exact:true}).isDisabled(),true);
 await page.locator('#planner-end').click();
 await page.locator('#plannerRangeCalendar').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,'desktop-range.png')});
 await page.keyboard.press('Escape');
 await page.locator('#plannerTemplates').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,'desktop-lessons.png')});
 await page.setViewportSize({width:390,height:844});await page.locator('#plannerTemplates').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,'mobile-lessons.png')});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.locator('#planner-start').click();await page.locator('#plannerRangeCalendar').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,'mobile-range.png')});await page.keyboard.press('Escape');
 await page.setViewportSize({width:1440,height:1000});
 });
 await check('copy text saves once; rapid repeated clicks and display changes do not duplicate',async()=>{
 await page.evaluate(()=>FeeCalendar.navigate('notice'));await textCopy();await saved();assert.equal(await page.evaluate(()=>qaRecords.length),1);
 await page.evaluate(()=>Promise.all([copyGeneratedText(),copyGeneratedText()]));assert.equal(await page.evaluate(()=>qaRecords.length),1);
 await page.locator('#hideNoticeTimes').check();await textCopy();await saved();assert.equal(await page.evaluate(()=>qaRecords.length),1);
 assert.match(await page.locator('#noticeRecordStatus').innerText(),/중복/);await page.screenshot({path:path.join(out,'notice-record.png')});
 });
 await check('reload checks server content; same total with another date creates a new version',async()=>{
 await page.evaluate(()=>localStorage.setItem('qa-draft',JSON.stringify(collectCalculatorState())));await page.reload({waitUntil:'networkidle'});await page.waitForFunction(()=>registryState==='ready');
 await page.evaluate(()=>{applyCalculatorState(JSON.parse(localStorage.getItem('qa-draft')));FeeCalendar.navigate('notice');});await page.waitForFunction(()=>progressVerified&&!progressLoading);
 await textCopy();await saved();assert.equal(await page.evaluate(()=>qaRecords.length),1);
 await page.evaluate(()=>{FeeCalendar.navigate('progress');progressState.manual[0].date='2026-12-08';renderProgress();FeeCalendar.navigate('notice');});await textCopy();await saved();assert.equal(await page.evaluate(()=>qaRecords.length),2);
 });
 await check('real PNG download and clipboard use the same deduplicated record',async()=>{
 const download=page.waitForEvent('download');await page.locator('#saveNoticeImage').click();await (await download).saveAs(path.join(out,'notice.png'));await saved();assert.ok(fs.statSync(path.join(out,'notice.png')).size>10000);assert.equal(await page.evaluate(()=>qaRecords.length),2);
 await page.locator('#copyNoticeImage').click();await page.waitForFunction(()=>/복사했습니다/.test(document.getElementById('imageOutputStatus').textContent));await saved();assert.equal(await page.evaluate(()=>qaRecords.length),2);
 });
 await check('failed save is visible and retry saves the exact tuition once',async()=>{
 await page.evaluate(()=>{qaSaveFailure=true;progressState.manual[0].date='2026-12-09';renderProgress();FeeCalendar.refresh();});await textCopy();await page.waitForFunction(()=>document.getElementById('noticeRecordStatus').dataset.tone==='error');assert.equal(await page.evaluate(()=>qaRecords.length),2);
 assert.equal(await page.locator('#noticeRecordRetry').isVisible(),true);await page.evaluate(()=>qaSaveFailure=false);await page.locator('#noticeRecordRetry').click();await saved();assert.equal(await page.evaluate(()=>qaRecords.length),3);
 });
 await check('failed existing-record lookup blocks an unsafe duplicate and stale context does not save',async()=>{
 await page.evaluate(()=>qaSearchFailure=true);await textCopy();await page.waitForFunction(()=>document.getElementById('noticeRecordStatus').dataset.tone==='error');assert.equal(await page.evaluate(()=>qaRecords.length),3);
 await page.evaluate(()=>{qaSearchFailure=false;window.qaOld=FeeNoticeRecords.capture();progressState.manual[0].date='2026-12-10';renderProgress();FeeCalendar.refresh();});const result=await page.evaluate(()=>FeeNoticeRecords.save(qaOld));assert.match(result.error,/바뀌/);assert.equal(await page.evaluate(()=>qaRecords.length),3);
 });
 assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({results,errors},null,2));
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
