const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=process.env.EVIDENCE_ROOT||'/tmp/fee-selection-artifacts';fs.mkdirSync(out,{recursive:true});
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
 const apply=state=>page.evaluate(s=>{applyCalculatorState({version:8,studentName:'검증학생',studentId:'qa',targetYear:2026,targetMonth:12,...s});FeeCalendar.refresh();},state);
 const progress=async(month=12)=>{await apply({currentTab:'progress',targetMonth:month});await page.locator('#progressFetch').click();await page.waitForFunction(()=>progressVerified&&!progressLoading);};
 const dateButton=(date,suffix)=>page.getByRole('button',{name:date+' '+suffix,exact:true});
 const capture=async(name,locator)=>{await locator.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,name+'.png')});};
 try{
 await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:'networkidle'});await page.waitForFunction(()=>registryState==='ready');
 await check('first registration uses shared calendar with leap day, year rollover, keyboard and saved date',async()=>{
 await apply({targetYear:2028,targetMonth:2,currentTab:'first',firstRows:[{name:'영어-개별정규-검증강사-3h',weekdays:[1,5],hours:3,rate:87500,rateMode:'perClass',startDate:'2028-02-01'}]});
 const field=page.locator('#firstRegList .fee-date-field').first();assert.equal(await field.locator('input').isVisible(),false);
 await field.locator('.fee-date-trigger').click();await dateButton('2028-02-29','등원 시작일').click();assert.equal(await field.locator('input').inputValue(),'2028-02-29');
 assert.equal(await page.evaluate(()=>getFirstRegistrationBillingCount(collectFirstRegistrationRows()[0])),8);
 await field.locator('.fee-date-trigger').click();await page.keyboard.press('Home');assert.equal(await page.evaluate(()=>document.activeElement.dataset.date),'2028-02-01');await page.keyboard.press('Escape');
 assert.equal(await field.locator('.fee-date-trigger').evaluate(n=>n===document.activeElement),true);
 await field.locator('.fee-date-trigger').click();await field.getByRole('button',{name:'달력 이전 달'}).click();await field.getByRole('button',{name:'달력 이전 달'}).click();await dateButton('2027-12-31','등원 시작일').click();
 const state=await page.evaluate(()=>collectCalculatorState());await apply(state);assert.equal(await page.locator('.first-start-date').first().inputValue(),'2027-12-31');
 await page.locator('#firstRegList .fee-date-trigger').first().click();await capture('desktop-first',page.locator('#firstRegList'));await page.setViewportSize({width:390,height:844});await capture('mobile-first',page.locator('#firstRegList .fee-date-panel'));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.keyboard.press('Escape');await page.setViewportSize({width:1440,height:1000});
 });
 await check('fixed and selected modes use matching course cards without changing independent rates',async()=>{
 for(const mode of ['auto','select']){
 const rows=[{name:'영어-개별정규(검증강사)-3h',hours:3,rate:87500,rateMode:'perClass',days:[1],dates:[7]},{name:'수학-1:1(긴이름검증강사)-2h',hours:2,rate:75000,rateMode:'perHour',days:[2],dates:[8]}];
 await apply({currentTab:mode,[mode+'Rows']:rows});
 assert.equal(await page.locator('#calendarTemplate').isVisible(),false);
 const math=page.locator('#calendarTemplateCards button').filter({hasText:'수학'});await math.click();assert.equal(await math.getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#calendarHours').inputValue(),'2');assert.equal(await page.locator('#calendarRate').inputValue(),'75000');assert.match(await math.innerText(),/시간당 금액/);
 await page.getByRole('checkbox',{name:'3일 날짜 선택',exact:true}).check();await page.locator('#applyCalendar').click();
 assert.equal(await page.evaluate(()=>FeeCalendar.activeLessons().find(r=>r.subject==='수학'&&r.day===3).amount),150000);
 assert.equal(await page.evaluate(()=>FeeCalendar.activeLessons().find(r=>r.subject==='영어').amount),87500);
 if(mode==='select'){
 await page.locator('#selectCutoffDateTrigger').click();await dateButton('2026-12-07','계산 종료일').click();assert.equal(await page.locator('#selectCutoffDay').inputValue(),'7');
 await page.getByRole('button',{name:'선택일까지 계산',exact:true}).click();assert.ok(await page.evaluate(()=>FeeCalendar.activeLessons().every(r=>r.day<=7)));await page.getByRole('button',{name:'전체 제외 해제',exact:true}).click();
 await page.locator('#selectCutoffDateTrigger').click();await capture('desktop-cutoff',page.locator('#selectCutoffDateTriggerCalendar'));await page.setViewportSize({width:390,height:844});await capture('mobile-cutoff',page.locator('#selectCutoffDateTriggerCalendar'));await page.keyboard.press('Escape');await page.setViewportSize({width:1440,height:1000});
 }
 }
 await capture('desktop-choices',page.locator('#calendarBatch'));await page.setViewportSize({width:390,height:844});await capture('mobile-choices',page.locator('#calendarBatch'));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.setViewportSize({width:1440,height:1000});
 });
 await check('temporary single lesson chooses a prior course card and a date inside the dialog',async()=>{
 await progress();await page.getByRole('button',{name:'1일 임시 수업 추가',exact:true}).click();
 await page.waitForFunction(()=>document.querySelectorAll('#temporaryCourseCards button').length>=3);
 assert.equal(await page.locator('#temporaryCourse').isVisible(),false);
 await page.locator('#temporaryCourseCards button').filter({hasText:'영어'}).first().click();assert.equal(await page.locator('#temporaryAmount').inputValue(),'87500');assert.equal(await page.locator('#temporaryHours').inputValue(),'3');
 await page.locator('#temporaryFromTrigger').click();assert.equal(await page.locator('#temporaryFromTriggerCalendar').getByRole('button',{name:'달력 이전 달'}).isDisabled(),true);
 await page.keyboard.press('ArrowRight');assert.equal(await page.evaluate(()=>document.activeElement.dataset.date),'2026-12-02');await page.keyboard.press('Escape');assert.equal(await page.locator('#temporaryLessonDialog').isVisible(),true);
 await page.locator('#temporaryFromTrigger').click();await dateButton('2026-12-07','수업 날짜').click();assert.match(await page.locator('#temporaryPreview').innerText(),/1회.*87,500/);assert.match(await page.locator('#temporaryContext').innerText(),/12월 7일/);
 await page.locator('#temporaryFromTrigger').click();await capture('desktop-temporary',page.locator('#temporaryFromTriggerCalendar'));
 await page.setViewportSize({width:390,height:844});await capture('mobile-temporary',page.locator('#temporaryFromTriggerCalendar'));assert.ok(await page.locator('#temporaryLessonDialog').evaluate(n=>n.scrollWidth<=n.clientWidth+1));await page.keyboard.press('Escape');await page.setViewportSize({width:1440,height:1000});
 await page.locator('#temporaryConfirm').click();assert.equal(await page.evaluate(()=>progressState.temporary[0].date),'2026-12-07');assert.equal(await page.evaluate(()=>progressResult().predictedAmount),87500);
 });
 await check('repeat range is inclusive, restricts earlier end days, and keeps correct totals',async()=>{
 await page.getByRole('button',{name:'8일 임시 수업 추가',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('#temporaryCourseCards button').length>=3);
 await page.locator('#temporaryCourseCards button').filter({hasText:'영어'}).first().click();await page.getByRole('radio',{name:'요일 반복',exact:true}).check();
 await page.locator('#temporaryUntilTrigger').click();assert.equal(await dateButton('2026-12-07','종료일').isDisabled(),true);await page.keyboard.press('Home');assert.equal(await page.evaluate(()=>document.activeElement.dataset.date),'2026-12-08');await dateButton('2026-12-22','종료일').click();
 assert.match(await page.locator('#temporaryPreview').innerText(),/3회.*262,500/);await page.locator('#temporaryConfirm').click();
 assert.deepEqual(await page.evaluate(()=>progressState.temporary.map(r=>r.date)),['2026-12-07','2026-12-08','2026-12-15','2026-12-22']);
 });
 await check('editing date and amount commits once; conflicts reject; undo and draft restore work',async()=>{
 const id=await page.evaluate(()=>progressState.temporary.find(r=>r.date==='2026-12-08').id);
 await page.evaluate(id=>CalendarLessonEditor.open(id),id);await page.locator('#lessonEditDateTrigger').click();await dateButton('2026-12-09','수업 날짜').click();await page.locator('#lessonEditRate').fill('90000');
 await page.locator('#lessonEditSave').click();assert.equal(await page.evaluate(id=>progressState.temporary.find(r=>r.id===id).date,id),'2026-12-09');assert.equal(await page.evaluate(()=>progressResult().predictedAmount),352500);
 await page.locator('#undoCalendar').click();assert.equal(await page.evaluate(id=>progressState.temporary.find(r=>r.id===id).date,id),'2026-12-08');assert.equal(await page.evaluate(()=>progressResult().predictedAmount),350000);
 await page.evaluate(id=>CalendarLessonEditor.open(id),id);await page.locator('#lessonEditDateTrigger').click();await dateButton('2026-12-22','수업 날짜').click();await page.locator('#lessonEditSave').click();assert.match(await page.locator('#lessonEditError').innerText(),/겹칩니다/);assert.equal(await page.evaluate(id=>progressState.temporary.find(r=>r.id===id).date,id),'2026-12-08');
 await page.locator('#lessonEditDateTrigger').click();await dateButton('2026-12-09','수업 날짜').click();await page.locator('#lessonEditSave').click();
 const state=await page.evaluate(()=>collectCalculatorState());await apply(state);await page.waitForFunction(()=>progressVerified&&!progressLoading);assert.equal(await page.evaluate(id=>progressState.temporary.find(r=>r.id===id).date,id),'2026-12-09');
 await page.evaluate(id=>CalendarLessonEditor.open(id),id);await page.locator('#lessonEditDateTrigger').click();await capture('desktop-edit',page.locator('#calendarLessonDialog'));await page.setViewportSize({width:390,height:844});await capture('mobile-edit',page.locator('#lessonEditDateTriggerCalendar'));assert.ok(await page.locator('#calendarLessonDialog').evaluate(n=>n.scrollWidth<=n.clientWidth+1));await page.keyboard.press('Escape');await page.locator('#lessonEditCancel').click();await page.setViewportSize({width:1440,height:1000});
 assert.deepEqual(await page.evaluate(()=>progressState.snapshot.lessons),[]);
 });
 await check('actual occurrence moves only the draft; stale context cannot apply an old date',async()=>{
 await progress(11);const before=await page.evaluate(()=>JSON.stringify(progressState.snapshot));await page.evaluate(()=>CalendarLessonEditor.open('eng'));
 await page.locator('#lessonEditDateTrigger').click();await dateButton('2026-11-29','수업 날짜').click();await page.locator('#lessonEditSave').click();
 assert.equal(await page.evaluate(()=>progressResult().actual.find(r=>r.id==='eng').date),'2026-11-29');assert.equal(await page.evaluate(()=>JSON.stringify(progressState.snapshot)),before);
 await page.locator('#undoCalendar').click();assert.equal(await page.evaluate(()=>progressResult().actual.find(r=>r.id==='eng').date),'2026-11-30');
 await page.evaluate(()=>CalendarLessonEditor.open('eng'));await page.locator('#lessonEditDateTrigger').click();await page.evaluate(()=>document.getElementById('studentName').value='다른 검증학생');await dateButton('2026-11-27','수업 날짜').click();assert.equal(await page.locator('#lessonEditDate').inputValue(),'2026-11-30');await page.locator('#lessonEditCancel').click();
 });
 await check('new-course card, empty terms and reviewed next-month selections stay explicit',async()=>{
 await progress();await page.getByRole('button',{name:'1일 임시 수업 추가',exact:true}).click();await page.locator('#temporaryCourseCards button').filter({hasText:'새 수업 직접 입력'}).click();assert.equal(await page.locator('#temporaryConfirm').isDisabled(),true);assert.equal(await page.locator('#temporaryName').isVisible(),true);await page.locator('#temporaryCancel').click();
 await page.locator('#plannerTemplates button').filter({hasText:'영어'}).click();await dateButton('2026-12-07','예상 수업').click();await page.evaluate(()=>openNextMonthWizard());
 assert.equal(await page.locator('#nextMonthRows .next-pattern').count(),1);assert.match(await page.locator('#nextMonthRows').innerText(),/예상 수업 기준/);await page.locator('#nextMonthRows input').uncheck();assert.equal(await page.locator('#nextMonthConfirm').isDisabled(),true);await page.locator('#nextMonthCancel').click();
 });
 assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>qaWrites),0);fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({results,errors,productionWrites:0},null,2));
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
