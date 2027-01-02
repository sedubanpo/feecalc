// Synthetic timetable and gateway. Never access or change any live records.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=process.env.EVIDENCE_ROOT;
const mime={'.svg':'image/svg+xml','.png':'image/png','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.html':'text/html'};
const server=http.createServer((req,res)=>{
 const file=path.resolve(root,req.url==='/'?'index.html':'.'+req.url.split('?')[0]);
 if(!file.startsWith(root+'/')||!mime[path.extname(file)])return res.writeHead(404).end();
 fs.readFile(file,(err,data)=>err?res.writeHead(404).end():res.writeHead(200,{'Content-Type':mime[path.extname(file)]}).end(data));
});
function mockGateway(onState){
 window.calls=[];window.writes=[];
 const tag={id:'dec',name:'26년-12월'};
 const lessons=[];
 const add=(day,subject,start,end,attr={})=>lessons.push({date:'2026-12-'+String(day).padStart(2,'0'),subject,
  start:start+':00',end:end+':00',type:['국어','영어'].includes(subject)?'1:1':'개별정규',teacher:'예시',source:'recurring',...attr});
 for(const day of [2,9,30])add(day,'수학',18,22);
 for(const day of [16,23])add(day,'수학',17,21,{changed:true});
 for(const day of [5,12,19,26])add(day,'과학',19,22);
 for(const day of [6,13,20,27]){add(day,'국어',15,17);add(day,'영어',20,22);}
 add(21,'수학',17,20,{source:'one_off'});add(22,'수학',17,21,{source:'one_off',holiday:true});
 // A new year's first week has no classes. Two sessions on Tue/Thu, each with its own rate.
 const january=[];
 for(const first of [4,11,18,25]){
   for(const [offset,subject,start,end,type] of [[0,'수학',14,17],[1,'과학',17,20],[1,'영어',20,22,'1:1'],
      [2,'수학',17,20],[3,'국어',17,19,'1:1'],[3,'사문',19,22]]){
     january.push({date:'2027-01-'+String(first+offset).padStart(2,'0'),subject,start:start+':00',end:end+':00',
       teacher:'예시',type:type||'개별정규',source:'recurring'});
   }
 }
 const clinic={date:'2027-01-04',subject:'클리닉',originalSubject:'클리닉',type:'조교 관리',teacher:'',teacherId:'',
   start:'17:00',end:'19:00',source:'one_off'};
 january.push(clinic);
 const gateway={
  synchroMonth:async(args)=>{
   calls.push(args);
   if(args.month==='2027-01'){
     const jan={id:'jan',name:'#27년-1월'};
     return {studentId:args.studentId,month:args.month,tags:[jan],tag:jan,lessons:window.empty?[]:window.clinicOnly?[clinic]:january};
   }
   const result={...args,tags:[tag],tag,lessons};
   if(window.pause)await new Promise(r=>window.resumeQuery=r);
   if(window.choose&&!args.tagId)return {...result,chooseTag:true};
   if(window.changed)return {...result,lessons:lessons.slice(1)};
   if(window.other)return {...result,studentId:'other'};
   return result;
  },
  rpc:async(rpc,p,options={})=>{
   if(rpc==='feecalc_students')return{data:[{id:'qa',name:'예시원',school:'검증중',grade:'2'},{id:'other',name:'예시준'}]};
   if(rpc==='feecalc_get_record')return{data:structuredClone(window.januaryRecord)};
   if(rpc==='feecalc_save_record'||rpc==='feecalc_update_record'){
    writes.push(rpc);
    window.mockSaved=JSON.parse(JSON.stringify(p));
    return {data:{recordId:'jan-edited',savedAt:'2026-12-29T10:00:00Z'}};
   }
   if(rpc==='feecalc_progress'){
    const data={studentId:p.p_student_id,month:p.p_month,lessons:[]};
    if(!window.priceCase||p.p_month!=='2026-12'||p.p_student_id!=='qa')return{data};
    (window.priceLog??=[]).push([p.p_student_id,p.p_month,!!options.fresh]);
    if(window.priceCase==='denied')return{error:{message:'권한 없음'}};
    if(window.priceCase==='other')data.studentId='other';
    if(window.priceCase==='wait')await new Promise(resolve=>window.resumePrice=resolve);
    const mixed=window.priceCase==='mixed';
    const price=(subject,minutes,amount,teacher='예시T')=>{
      const type=['영어','국어'].includes(subject)?'1:1':'개별';
      const id='p'+data.lessons.length;
      data.lessons.push({id,subject,className:subject+'-'+type+'('+teacher+')',teacher,kind:'regular',
        minutes,date:'2026-12-0'+(data.lessons.length+1),amount,start:'15:00',end:minutes===120?'17:00':'18:00'});
    };
    price('수학',180,100000);price('수학',180,100000);price('수학',120,62500);
    price('과학',180,100000);if(mixed)price('과학',180,90000);
    price('영어',120,100000);price('국어',120,100000,mixed?'다른강사':'예시');
    price('사문',180,window.priceCase==='changed'?95000:100000);
    return{data};
   }
   if(['feecalc_desk_payments','feecalc_intranet_opening'].includes(rpc)){
    if(!options.fresh)throw Error('Expected fresh financial data');
    (window.fundsLog??=[]).push([rpc,p.p_student_id,p.p_month]);
    if(window.failDesk&&rpc==='feecalc_desk_payments')return{error:{message:'데스크 조회 실패'}};
    if(window.pauseDesk&&rpc==='feecalc_desk_payments')await new Promise(r=>window.resumeDesk=r);
    const row=(id,label,amount,kind='other')=>({id,label,amount,kind,fingerprint:'a'.repeat(64)});
    if(window.carry!=null)return{data:{studentId:p.p_student_id,month:p.p_month,
      rows:rpc==='feecalc_desk_payments'?[]:[row('carry','12월 이월금',window.carry,'carry')]}};
    const rows=rpc==='feecalc_desk_payments'?[row('paid','납부',-200000),row('refund','환불',5000)]:[row('carry','전월 초과금',93750,'extra')];
    return{data:{studentId:p.p_student_id,month:p.p_month,rows}};
   }
   return{data:rpc==='feecalc_get_app_settings'?{}:[]};
  }};
 queueMicrotask(()=>onState({state:'ready',actor:{uid:'qa',name:'검증'},user:{uid:'qa'},gateway}));return{gateway};
}
(async()=>{
 if(out)fs.mkdirSync(out,{recursive:true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 const page=await browser.newPage({viewport:{width:1440,height:1000},locale:'ko-KR',serviceWorkers:'block'}),errors=[];
 const shot=async name=>{if(out)await page.screenshot({path:path.join(out,name+'.png')});};
 try{
 page.setDefaultTimeout(7500);
 await page.clock.setFixedTime(new Date('2026-12-14T03:00:00Z'));
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route(/https:\/\/.*(cloudfunctions\.net|supabase\.co|run\.app|hosted\.app|firestore\.googleapis\.com)\//,r=>r.abort());
 await page.route('**/auth-client.mjs*',r=>r.fulfill({contentType:'text/javascript',body:'export const initializeAuth='+mockGateway.toString()}));
 await page.goto(process.env.TEST_URL||'http://127.0.0.1:'+server.address().port+'/',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>registryState==='ready');
 // Start in the ordinary calculation pane and use only staff-visible controls to create the advance bill.
 assert.equal(await page.evaluate(()=>currentTab),'auto');
 await page.click('#synchroOpen');
 assert.equal(await page.isVisible('#synchroDialog'),false);
 assert.equal(await page.evaluate(()=>calls.length),0);
 await page.fill('#studentName','예시원');
 await page.getByRole('button',{name:'계산 월 다음 달',exact:true}).click();
 await page.fill('#discountRate','10');
 await shot('entry');
 await page.evaluate(()=>window.empty=true);
 await page.click('#synchroOpen');
 await page.waitForSelector('#synchroCalendar');
 assert.match(await page.innerText('#synchroStatus'),/등록된 수업이 없습니다/);
 assert.equal(await page.isDisabled('#synchroApply'),true);
 assert.equal(await page.locator('.synchro-date.no-class').count(),31);
 await page.evaluate(()=>{window.empty=false;window.clinicOnly=true;});
 await page.click('#synchroQuery');
 await page.waitForFunction(()=>document.getElementById('synchroStatus').innerText.includes('클리닉만'));
 assert.equal(await page.isDisabled('#synchroApply'),true);
 assert.equal(await page.locator('#synchroPrices input').count(),0);
 await page.evaluate(()=>window.clinicOnly=false);
 await page.click('#synchroQuery');await page.waitForSelector('#synchroPrices input');
 assert.match(await page.innerText('#synchroWho'),/예시원.*2027년 1월/);
 assert.match(await page.innerText('#synchroStatus'),/16일 · 수업 24건 · 64시간 · 수업 없음 15일/);
 assert.match(await page.innerText('#synchroStatus'),/클리닉 1건/);
 assert.doesNotMatch(await page.innerText('#synchroLessons'),/클리닉/);
 assert.equal(await page.locator('.synchro-date.no-class').count(),15);
 assert.equal(await page.locator('.synchro-date.class-date').count(),16);
 assert.equal(await page.locator('#synchroLessons input:checked').count(),24);
 await shot('january');
 await page.click('#synchroWeek');
 const week=n=>page.locator(`#synchroCalendar input[value="${n}"]`);
 assert.equal(await week(1).isDisabled(),true);
 assert.equal(await page.isDisabled('#synchroApply'),true);
 await week(2).check();assert.match(await page.innerText('#synchroTotals'),/4일 · 6건 · 16시간/);
 await week(4).check();
 assert.equal(await page.locator('#synchroLessons input:visible').count(),12);
 assert.match(await page.innerText('#synchroTotals'),/8일 · 12건 · 32시간/);
 assert.equal(await page.isDisabled('#synchroApply'),true);
 await shot('weeks');
 await page.setViewportSize({width:375,height:812});await shot('weeks-mobile');
 assert.equal(await page.locator('.synchro-content').evaluate(n=>n.scrollWidth-n.clientWidth),0);
 await week(2).uncheck();
 assert.equal(await page.locator('#synchroLessons input:checked').count(),6);
 await page.click('#synchroToggle');
 assert.equal(await page.locator('#synchroLessons input:checked').count(),0);
 await page.click('#synchroMonth');
 assert.equal(await page.locator('#synchroLessons input:checked').count(),18);
 await page.click('#synchroWeek');await page.click('#synchroToggle');await week(2).check();
 await page.click('#synchroFindRate');
 assert.equal(await page.locator('#synchroPrices input:focus').count(),1);
 await page.setViewportSize({width:1440,height:1000});
 const enterRates=async()=>{
   const prices=page.locator('#synchroPrices input:visible');
   assert.equal(await prices.count(),5);
   for(let i=0;i<5;i++)await prices.nth(i).fill('100,000');
 };
 const commit=async()=>{
   await page.click('#synchroApply');
   await page.waitForSelector('#synchroDialog',{state:'hidden'});
   await page.waitForFunction(()=>currentTab==='select'&&FeeFinancialAuto.ready());
 };
 await enterRates();
 await page.click('#synchroQuery');
 await page.waitForSelector('#synchroPrices input');
 assert.equal(await page.locator('#synchroWeek').getAttribute('aria-pressed'),'true');
 assert.equal(await page.isVisible('#synchroFindRate'),false);
 assert.match(await page.innerText('#synchroTotals'),/1,200,000원/);
 assert.equal(await page.evaluate(()=>window.fundsLog?.length||0),0);
 await commit();
 assert.deepEqual(await page.evaluate(()=>[...new Set(FeeCalendar.activeLessons().map(l=>l.day))]),[4,5,6,7,18,19,20,21]);
 assert.deepEqual(await page.evaluate(()=>FeeCalendar.synchro().weeks),[2,4]);
 assert.equal(await page.locator('#workCalendar .synchro-empty').count(),15);
 assert.deepEqual(await page.evaluate(()=>fundsLog.map(f=>f.slice(1))),[['qa','2027-01'],['qa','2027-01']]);
 assert.match(await page.innerText('#workAmount'),/978,750/);
 await shot('weekly-draft');
 await page.click('#viewNotice');
 assert.match(await page.innerText('#receiptContext'),/주간 시간표 2·4주차/);
 assert.doesNotMatch(await page.innerText('#captureArea'),/클리닉/);
 assert.doesNotMatch(await page.inputValue('#generatedTextArea'),/클리닉/);
 assert.match(await page.inputValue('#generatedTextArea'),/주간 시간표 2·4주차.*선납/);
 assert.match(await page.inputValue('#generatedTextArea'),/978,750/);
 await page.click('#returnWork');await page.click('#synchroReload');
 await page.waitForSelector('#synchroPrices input');
 assert.equal(await page.locator('#synchroWeek').getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#synchroLessons input:checked').count(),12);
 await page.click('#synchroMonth');await enterRates();await commit();
 assert.deepEqual(await page.evaluate(()=>[FeeCalendar.activeLessons().length,FeeCalendar.activeLessons().reduce((s,l)=>s+l.hours,0),getAdjustmentTotal()]),[24,64,-101250]);
 assert.match(await page.innerText('#workAmount'),/2,058,750/);
 assert.equal(await page.locator('#workCalendar .calendar-event').count(),24);
 assert.equal(await page.locator('#workCalendar [data-day="1"] .calendar-event').count(),0);
 await page.evaluate(()=>{window.monthlyDraft=collectCalculatorState();});
 await page.click('#undoCalendar');
 await page.waitForFunction(()=>FeeFinancialAuto.ready());
 assert.deepEqual(await page.evaluate(()=>[FeeCalendar.synchro().weeks,FeeCalendar.activeLessons().length]),[[2,4],12]);
 console.log('PASS next year via calculator, 24 lessons / 64h / 16 days, blank week, multiple weeks, mobile, 10% discount, monthly adjustments once, notice and undo');
 const rates=page.locator('#synchroPrices'),priceRow=name=>rates.locator('.synchro-price').filter({hasText:name});
 const reloadRates=async(priceCase,button='#synchroQuery')=>{
    await page.evaluate(mode=>window.priceCase=mode,priceCase);
    await page.click(button);
    await page.waitForSelector('#synchroPrices input');
 };
 await reloadRates('mixed','#synchroReload');
 assert.match(await page.innerText('#synchroRatesNote'),/2026년 12월.*자동 반영 3개.*확인 필요 2개/);
 assert.equal(await priceRow('수학').locator('input').inputValue(),'100,000');
 assert.match(await priceRow('수학').innerText(),/지난달 2회/);
 assert.equal(await priceRow('과학').locator('input').inputValue(),'');
 assert.equal(await priceRow('국어').locator('input').inputValue(),'');
 assert.equal(await page.isDisabled('#synchroApply'),true);
 await page.click('#synchroFindRate');
 assert.equal(await priceRow('과학').locator('button:focus').count(),1);
 await shot('prior-rates');
 await page.setViewportSize({width:375,height:812});
 await page.locator('#synchroRatesNote').evaluate(n=>n.scrollIntoView({block:'start'}));await shot('prior-rates-mobile');
 assert.equal(await page.locator('.synchro-content').evaluate(n=>n.scrollWidth-n.clientWidth),0);
 await priceRow('과학').getByRole('button',{name:'100,000원 · 1회'}).click();
 await page.click('#synchroFindRate');
 assert.equal(await priceRow('국어').locator('input:focus').count(),1);
 await priceRow('국어').locator('input').fill('96000');
 await page.setViewportSize({width:1440,height:1000});
 await reloadRates('mixed');
 assert.match(await page.innerText('#synchroTotals'),/1,192,000원/);
 assert.equal(await priceRow('과학').locator('[aria-pressed=true]').count(),1);
 await page.click('#synchroCancel');
 for(const mode of ['other','denied']){
    await reloadRates(mode,'#synchroReload');
    assert.match(await page.innerText('#synchroRatesNote'),/확인할 수 없습니다/);
    assert.equal(await rates.locator('[data-missing]').count(),5);
    assert.equal(await page.isDisabled('#synchroApply'),true);
    await page.click('#synchroCancel');
 }
 await reloadRates('all','#synchroReload');
 assert.equal(await rates.locator('[data-source=auto]').count(),5);
 assert.equal(await page.isEnabled('#synchroApply'),true);
 assert.match(await page.innerText('#synchroTotals'),/1,200,000원/);
 await priceRow('수학').locator('select').last().selectOption('perHour');
 assert.equal(await priceRow('수학').locator('input').inputValue(),'');
 assert.equal(await page.isDisabled('#synchroApply'),true);
 await page.click('#synchroCancel');await reloadRates('all','#synchroReload');
 await page.click('#synchroMonth');
 assert.match(await page.innerText('#synchroTotals'),/2,400,000원/);
 const reads=await page.evaluate(()=>window.fundsLog.length);
 await page.evaluate(()=>window.priceCase='changed');
 await page.click('#synchroApply');
 await page.waitForFunction(()=>document.getElementById('synchroHint').innerText.includes('지난달 단가가 바뀌'));
 assert.equal(await page.evaluate(()=>window.fundsLog.length),reads);
 assert.equal(await page.evaluate(()=>FeeCalendar.activeLessons().length),12);
 assert.equal(await priceRow('사문').locator('input').inputValue(),'95,000');
 assert.match(await page.innerText('#synchroTotals'),/2,380,000원/);
 await commit();
 assert.ok(await page.evaluate(()=>priceLog.some(r=>r[0]==='qa'&&r[1]==='2026-12'&&r[2])));
 assert.equal(await page.evaluate(()=>FeeCalendar.activeLessons().reduce((total,r)=>total+r.amount,0)),2380000);
 await reloadRates('all','#synchroReload');
 await page.evaluate(()=>window.priceCase='denied');await page.click('#synchroApply');
 await page.waitForFunction(()=>document.getElementById('synchroHint').innerText.includes('다시 확인하지 못했습니다'));
 assert.equal(await rates.locator('[data-missing]').count(),5);
 assert.equal(await page.evaluate(()=>FeeCalendar.activeLessons().reduce((total,r)=>total+r.amount,0)),2380000);
 await page.click('#synchroCancel');
 await page.evaluate(()=>window.priceCase='wait');await page.click('#synchroReload');
 await page.waitForFunction(()=>!!window.resumePrice);await page.click('#synchroCancel');
 await page.evaluate(()=>{window.priceCase=null;window.resumePrice();});
 assert.equal(await page.locator('#synchroPrices input').count(),0);
 console.log('PASS previous month exact rates, competing choices, manual edit, mobile, year boundary, failed/rejected reads, fresh price check and stale response');
 // A stored January draft should recheck both sources without touching saved tuition rates.
 const restoreReads=await page.evaluate(()=>{
   const payload=structuredClone(monthlyDraft);
   payload.adjustmentItems.push({label:'직접 조정',amount:5000,kind:'other'});
   window.januaryRecord={recordId:'jan',savedAt:'2026-12-28T10:00:00Z',totalText:'2,063,750원',payload};
   serverRecordHistory=[mapRecordRow(januaryRecord)];renderServerRecordList();
   window.carry=-140000;window.pauseDesk=true;
   return fundsLog.length;
 });
 await page.click('.record-open-btn');await page.locator('.record-preview .record-edit:enabled').waitFor();
 assert.equal(await page.evaluate(()=>fundsLog.length),restoreReads);
 await page.click('.record-preview .record-edit');await page.waitForSelector('.record-preview',{state:'hidden'});
 await page.click('#viewNotice');
 assert.equal(await page.innerText('#dispSubtotal'),'+2,400,000원');
 assert.match(await page.innerText('#dispTotal'),/잔액·수납 확인 중/);
 assert.equal(await page.evaluate(()=>fundsLog.length),restoreReads+2);
 assert.equal(await page.evaluate(()=>getAdjustmentTotal()),-96250);
 const outputs=page.locator('#saveNoticeImage,#copyNoticeImage,[onclick="copyGeneratedText()"],[onclick^="saveServerRecord("]');
 const locked=async value=>assert.deepEqual(await outputs.evaluateAll(nodes=>nodes.map(n=>n.disabled)),Array(5).fill(value));
 await locked(true);await shot('restored-pending');
 await page.evaluate(()=>{window.pauseDesk=false;resumeDesk();delete window.resumeDesk;});
 await page.waitForFunction(()=>FeeFinancialAuto.ready());
 await locked(false);
 assert.equal(await page.innerText('#dispTotal'),'2,025,000원');
 assert.match(await page.inputValue('#generatedTextArea'),/2,025,000원/);
 assert.equal(await page.evaluate(()=>getAdjustmentTotal()),-135000);
 assert.equal(await page.evaluate(()=>currentLoadedRecordId),'jan');
 assert.equal(await page.evaluate(()=>FeeCalendar.activeLessons().length),24);
 assert.equal(await page.evaluate(()=>fundsLog.length),restoreReads+2);
 assert.match(await page.innerText('#noticeFundsWarning'),/이전 −101,250원 → 현재 −140,000원.*직접 입력/);
 assert.equal(await page.locator('#serverInsertButton').getAttribute('title'),null);
 assert.doesNotMatch(await page.inputValue('#generatedTextArea'),/잔액·수납 합계/);
 await shot('restored-verified');
 await page.evaluate(()=>{window.failDesk=true;window.carry=-170000;applyCalculatorState(collectCalculatorState());});
 await page.click('#viewNotice');
 await page.waitForFunction(()=>document.getElementById('financialAutoSummary').dataset.state==='error');
 assert.equal(await page.innerText('#dispSubtotal'),'+2,400,000원');
 assert.match(await page.innerText('#noticeControls'),/데스크 조회 실패/);
 assert.doesNotMatch(await page.innerText('#dispTotal'),/단가|조건/);
 await locked(true);await shot('restored-failure');
 await page.setViewportSize({width:375,height:812});
 assert.ok(await page.locator('#noticeFundsWarning').evaluate(n=>n.scrollWidth<=n.clientWidth+1&&n.getBoundingClientRect().right<=innerWidth+1));
 await shot('restored-failure-mobile');
 await page.setViewportSize({width:1440,height:1000});
 await page.evaluate(async()=>{await saveServerRecord('insert');await copyGeneratedText();await downloadImage();});
 assert.deepEqual(await page.evaluate(()=>[getAdjustmentTotal(),fundsLog.length,writes.length]),[-135000,restoreReads+4,0]);
 await page.evaluate(()=>window.failDesk=false);
 await page.getByRole('button',{name:'잔액·수납 다시 확인',exact:true}).click();
 await page.waitForFunction(()=>FeeFinancialAuto.ready());
 await locked(false);
 assert.equal(await page.innerText('#dispTotal'),'1,995,000원');
 assert.equal(await page.evaluate(()=>fundsLog.length),restoreReads+6);
 await page.evaluate(()=>{
    const draft=collectCalculatorState();
    draft.selectRows[0].rateKnown=false;
    applyCalculatorState(draft);FeeCalendar.navigate('notice');
 });
 await page.waitForFunction(()=>FeeFinancialAuto.ready());
 assert.match(await page.innerText('#dispTotal'),/단가/);
 await locked(true);
 await page.evaluate(()=>{window.pauseDesk=true;applyCalculatorState(monthlyDraft);});
 await page.waitForFunction(()=>!!window.resumeDesk);
 await page.evaluate(()=>{
    window.pauseDesk=false;window.carry=null;
    applyCalculatorState({version:8,studentId:'qa',studentName:'예시원',currentTab:'select',targetYear:2027,targetMonth:1,
      adjustmentItems:[{label:'다른 초안',amount:7000,kind:'other'}]});
    resumeDesk();delete window.resumeDesk;
 });
 await page.waitForFunction(()=>!document.querySelector('#synchroSource:not([hidden])'));
 assert.deepEqual(await page.evaluate(()=>[getAdjustmentTotal(),FeeFinancialAuto.ready(),writes.length]),[7000,false,0]);
 // A progress query supersedes the timetable lookup. Cancelling progress
 // must not restore the superseded request as a permanently pending check.
 await page.evaluate(()=>{window.pauseDesk=true;window.carry=-100000;applyCalculatorState(monthlyDraft);});
 await page.waitForFunction(()=>!!window.resumeDesk);
 await page.evaluate(()=>{
   window.oldCheck=window.resumeDesk;delete window.resumeDesk;
   window.carry=-200000;switchTab('progress');
 });
 await page.waitForFunction(()=>!!window.resumeDesk);
 await page.evaluate(()=>{
   window.pauseDesk=false;window.carry=-300000;switchTab('select');
 });
 await page.waitForFunction(()=>FeeFinancialAuto.ready());
 await page.evaluate(()=>{oldCheck();resumeDesk();delete window.resumeDesk;window.carry=null;});
 assert.deepEqual(await page.evaluate(()=>[getAdjustmentTotal(),FeeFinancialAuto.ready(),writes.length]),[-300000,true,0]);
 console.log('PASS saved January preview, automatic fresh pairing, protected subtotal, retry in notice, missing rate and superseded drafts and lookups');
 // A local edit replaces the automatic amount even if the new amount is zero.
 await page.evaluate(()=>{window.carry=-398125;applyCalculatorState(januaryRecord.payload);FeeCalendar.navigate('calculate');});
 await page.waitForFunction(()=>FeeFinancialAuto.ready());
 const balanceEdit=page.getByRole('button',{name:'금액 수정',exact:true});
 const saveBalance=page.locator('#openingEditDialog [type="submit"]');
 await balanceEdit.click();await page.fill('#openingAmount','370000');
 assert.equal(await page.inputValue('#openingKind'),'carry');
 assert.equal(await page.innerText('#openingOriginal'),'−398,125원');
 assert.equal(await page.innerText('#openingPreview'),'−370,000원');
 await shot('opening-editor');await saveBalance.click();
 assert.equal(await page.evaluate(()=>getAdjustmentTotal()),-365000);
 assert.match(await page.innerText('#workAmount'),/1,795,000원/);
 assert.match(await page.innerText('#financialAutoSummary'),/직접 수정 · 원본 −398,125원/);
 await shot('opening-edited');
 await page.click('#viewNotice');await locked(false);
 assert.equal(await page.innerText('#dispTotal'),'1,795,000원');
 assert.match(await page.inputValue('#generatedTextArea'),/12월 이월금.*370,000원/);
 assert.doesNotMatch(await page.inputValue('#generatedTextArea'),/398,125|직접 수정/);
 await page.click('#returnWork');await page.click('#undoCalendar');
 await page.waitForFunction(()=>FeeFinancialAuto.ready());
 assert.equal(await page.evaluate(()=>getAdjustmentTotal()),-393125);
 await page.setViewportSize({width:375,height:812});
 await balanceEdit.click();await page.fill('#openingAmount','0');await shot('opening-editor-mobile');
 assert.ok(await page.locator('#openingEditDialog').evaluate(n=>n.scrollWidth<=n.clientWidth+1&&n.getBoundingClientRect().right<=innerWidth));
 await saveBalance.click();
 assert.ok(await page.locator('#financialAutoSummary').evaluate(n=>n.scrollWidth<=n.clientWidth+1&&n.getBoundingClientRect().right<=innerWidth));
 assert.equal(await page.evaluate(()=>getAdjustmentTotal()),5000);
 await shot('opening-zero-mobile');
 await page.setViewportSize({width:1440,height:1000});
 await page.click('#serverInsertButton');
 await page.waitForFunction(()=>!serverSavePending&&currentLoadedRecordId==='jan-edited');
 assert.deepEqual(await page.evaluate(()=>[writes,mockSaved.p_total_text]),[['feecalc_save_record'],'2,165,000원']);
 await page.evaluate(()=>{window.pauseDesk=true;applyCalculatorState(mockSaved.p_payload);});
 await page.waitForFunction(()=>!!window.resumeDesk);
 assert.equal(await balanceEdit.count(),0);
 await page.evaluate(()=>{window.pauseDesk=false;resumeDesk();delete window.resumeDesk;});
 await page.waitForFunction(()=>FeeFinancialAuto.ready());
 assert.equal(await page.evaluate(()=>getAdjustmentTotal()),5000);
 assert.doesNotMatch(await page.inputValue('#generatedTextArea'),/398,125|12월 이월금/);
 await balanceEdit.click();await page.click('#openingReset');await saveBalance.click();
 assert.equal(await page.evaluate(()=>getAdjustmentTotal()),-393125);
 await page.evaluate(()=>{window.carry=null;});
 console.log('PASS January draft opening edit, notice, undo, mobile, zero, restore and reset');
 await page.evaluate(()=>{
   applyCalculatorState({version:8,currentTab:'payment',studentId:'qa',studentName:'예시원',targetYear:2026,targetMonth:12,
     adjustmentItems:[{label:'조정',amount:3000,kind:'other'}],
     selectRows:[{name:'기존-개별(예시)-3h',hours:3,rate:75000,rateMode:'perClass',dates:[1]}]});
   window.choose=true;
 });
 const visibleTabs=()=>page.locator('#tabNavRow button:visible').evaluateAll(items=>items.map(b=>b.id));
 const allModes=['btn-auto','btn-select','btn-manual','btn-guide','btn-first','btn-progress','btn-payment','btn-synchro'];
 assert.deepEqual(await visibleTabs(),allModes);
 await page.click('#btn-progress');assert.deepEqual(await visibleTabs(),allModes);
 // Progress now loads the linked amounts automatically. Wait for that
 // independent change before testing that preview/cancel leaves them intact.
 await page.waitForFunction(()=>progressVerified&&!progressLoading&&FeeFinancialAuto.ready());
 const previewDraft=()=>page.evaluate(()=>[currentTab,collectCalculatorState().selectRows[0].dates,collectAdjustmentItems(true)]);
 const beforePreview=await previewDraft();
 assert.deepEqual(beforePreview.slice(0,2),['progress',[1]]);
 assert.deepEqual(beforePreview[2].map(r=>r.amount),[3000,93750,-200000,5000]);
 await page.click('#btn-synchro');
 await page.locator('#synchroTag').selectOption('dec');
 await page.waitForSelector('#synchroPrices input');
 assert.equal(await page.locator('#synchroLessons input:checked').count(),19);
 assert.match(await page.innerText('#synchroStatus'),/15일 · 수업 19건 · 55시간/);
 assert.equal(await page.isDisabled('#synchroApply'),true);
 const fill=async()=>{
   const inputs=page.locator('#synchroPrices input');
   await inputs.first().waitFor();
   assert.equal(await inputs.count(),5);
   for(let i=0;i<5;i++)await inputs.nth(i).fill('100,000');
   assert.match(await page.innerText('#synchroTotals'),/1,900,000원/);
 };
 await fill();await shot('desktop');
 await page.setViewportSize({width:375,height:812});await shot('mobile');
 assert.equal(await page.locator('.synchro-content').evaluate(n=>n.scrollWidth-n.clientWidth),0);
 await page.locator('#synchroLessons input').first().uncheck();
 assert.match(await page.innerText('#synchroTotals'),/1,800,000원/);
 await page.locator('#synchroLessons input').first().check();
 await page.setViewportSize({width:1440,height:1000});
 await page.evaluate(()=>window.changed=true);
 await page.click('#synchroApply');await page.waitForFunction(()=>document.getElementById('synchroHint').innerText.includes('시간표가 변경'));
 assert.deepEqual(await previewDraft(),beforePreview);
 await page.evaluate(()=>{window.changed=false;window.failDesk=true;});
 await page.click('#synchroQuery');await fill();
 await page.click('#synchroApply');await page.waitForFunction(()=>document.getElementById('synchroHint').innerText.includes('데스크 조회 실패'));
 assert.deepEqual(await previewDraft(),beforePreview);
 await page.evaluate(()=>{window.failDesk=false;window.pauseDesk=true;});
 await page.click('#synchroApply');await page.waitForFunction(()=>window.resumeDesk!==undefined);
 await page.keyboard.press('Escape');await page.evaluate(()=>{window.pauseDesk=false;window.resumeDesk();});
 assert.deepEqual(await previewDraft(),beforePreview);
 const apply=async(button)=>{
   await page.click(button);await fill();await page.click('#synchroApply');
   await page.waitForSelector('#synchroDialog',{state:'hidden'});
   await page.waitForFunction(()=>currentTab==='select'&&FeeFinancialAuto.ready());
   const lessons=await page.evaluate(()=>FeeCalendar.activeLessons());
   assert.equal(lessons.length,19);assert.equal(lessons.reduce((s,r)=>s+r.hours,0),55);
   assert.equal(lessons.reduce((s,r)=>s+r.amount,0),1900000);
   assert.equal(lessons.find(r=>r.day===16).start,'17:00');
   assert.equal(lessons.filter(r=>r.day===26).length,1);
   assert.equal(await page.evaluate(()=>getAdjustmentTotal()),-98250);
 };
 await page.evaluate(()=>window.choose=false);
 await apply('#btn-synchro');await shot('calendar');
 await apply('#synchroReload');
 await page.evaluate(()=>FeeCalendar.navigate('notice'));await shot('notice');
 assert.match(await page.innerText('#dispTotal'),/1,801,750/);
 assert.match(await page.innerText('#receiptContext'),/출결 반영 전/);
 assert.match(await page.inputValue('#generatedTextArea'),/월별 시간표.*예상/);
 assert.match(await page.inputValue('#generatedTextArea'),/1,801,750/);
 await page.evaluate(()=>{const p=collectCalculatorState();FeeCalendar.navigate('calculate');applyCalculatorState(p);});
 assert.equal(await page.evaluate(()=>FeeCalendar.activeLessons().length),19);
 await page.waitForFunction(()=>FeeFinancialAuto.ready());
 assert.equal(await page.evaluate(()=>getAdjustmentTotal()),-98250);
 await page.evaluate(()=>window.other=true);await page.click('#synchroReload');
 await page.waitForFunction(()=>document.getElementById('synchroStatus').innerText.includes('일치하지'));
 await page.click('#synchroCancel');
 assert.equal(await page.evaluate(()=>FeeCalendar.activeLessons().length),19);
 await page.fill('#studentName','예시준');
 assert.equal(await page.evaluate(()=>FeeCalendar.activeLessons().length),0);
 await page.fill('#studentName','예시원');
 await page.evaluate(()=>{window.savedMonthly=collectCalculatorState();openNextMonthWizard();});
 assert.equal(await page.isDisabled('#nextMonthClearSelectedDates'),true);
 await page.click('#nextMonthConfirm');
 assert.deepEqual(await page.evaluate(()=>[FeeCalendar.activeLessons().length,getAdjustmentTotal(),document.getElementById('targetYear').value,document.getElementById('targetMonth').value]),[0,0,'2027','1']);
 await page.evaluate(()=>{applyCalculatorState(window.savedMonthly);window.other=false;window.pause=true;});
 await page.click('#synchroReload');await page.waitForFunction(()=>!!window.resumeQuery);
 await page.evaluate(()=>{document.getElementById('targetMonth').value='11';resetAndUpdate();window.resumeQuery();});
 await page.waitForSelector('#synchroDialog',{state:'hidden'});
 assert.equal(await page.evaluate(()=>FeeCalendar.activeLessons().length),0);
 assert.deepEqual(errors,[]);
 console.log('PASS monthly schedule, 19 lessons on 15 dates / 55h, exceptions, financial retry, cancel, re-import, parent notice, restoration, identity, stale month and mobile');
 }catch(e){await shot('failure');console.error(errors,await page.locator('#synchroHint,#synchroStatus,#synchroFundsStatus').allTextContents());throw e;}
 finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
