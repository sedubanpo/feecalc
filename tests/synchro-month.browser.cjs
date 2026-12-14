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
 window.calls=[];
 const tag={id:'dec',name:'26년-12월'};
 const lessons=[];
 const add=(day,subject,start,end,attr={})=>lessons.push({date:'2026-12-'+String(day).padStart(2,'0'),subject,
  start:start+':00',end:end+':00',type:['국어','영어'].includes(subject)?'1:1':'개별정규',teacher:'예시',source:'recurring',...attr});
 for(const day of [2,9,30])add(day,'수학',18,22);
 for(const day of [16,23])add(day,'수학',17,21,{changed:true});
 for(const day of [5,12,19,26])add(day,'과학',19,22);
 for(const day of [6,13,20,27]){add(day,'국어',15,17);add(day,'영어',20,22);}
 add(21,'수학',17,20,{source:'one_off'});add(22,'수학',17,21,{source:'one_off',holiday:true});
 const gateway={
  synchroMonth:async(args)=>{
   calls.push(args);
   const result={...args,tags:[tag],tag,lessons};
   if(window.pause)await new Promise(r=>window.resumeQuery=r);
   if(window.choose&&!args.tagId)return {...result,chooseTag:true};
   if(window.changed)return {...result,lessons:lessons.slice(1)};
   if(window.other)return {...result,studentId:'other'};
   return result;
  },
  rpc:async(rpc,p)=>{
   if(rpc==='feecalc_students')return{data:[{id:'qa',name:'예시원',school:'검증중',grade:'2'},{id:'other',name:'예시준'}]};
   if(rpc==='feecalc_progress')return{data:{studentId:p.p_student_id,month:p.p_month,lessons:[]}};
   if(['feecalc_desk_payments','feecalc_intranet_opening'].includes(rpc)){
    if(window.failDesk&&rpc==='feecalc_desk_payments')return{error:{message:'데스크 조회 실패'}};
    if(window.pauseDesk&&rpc==='feecalc_desk_payments')await new Promise(r=>window.resumeDesk=r);
    const row=(id,label,amount,kind='other')=>({id,label,amount,kind,fingerprint:'a'.repeat(64)});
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
 await page.evaluate(()=>{
   applyCalculatorState({version:8,currentTab:'payment',studentId:'qa',studentName:'예시원',targetYear:2026,targetMonth:12,
     adjustmentItems:[{label:'조정',amount:3000,kind:'other'}],
     selectRows:[{name:'기존-개별(예시)-3h',hours:3,rate:75000,rateMode:'perClass',dates:[1]}]});
   window.choose=true;
 });
 const visibleTabs=()=>page.locator('#tabNavRow button:visible').evaluateAll(items=>items.map(b=>b.id));
 assert.deepEqual(await visibleTabs(),['btn-progress','btn-payment','btn-synchro']);
 await page.click('#btn-progress');assert.deepEqual(await visibleTabs(),['btn-progress','btn-payment','btn-synchro']);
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
 assert.deepEqual(await page.evaluate(()=>[currentTab,collectCalculatorState().selectRows[0].dates,getAdjustmentTotal()]),['progress',[1],3000]);
 await page.evaluate(()=>{window.changed=false;window.failDesk=true;});
 await page.click('#synchroQuery');await fill();
 await page.click('#synchroApply');await page.waitForFunction(()=>document.getElementById('synchroHint').innerText.includes('데스크 조회 실패'));
 assert.deepEqual(await page.evaluate(()=>[currentTab,collectCalculatorState().selectRows[0].dates,getAdjustmentTotal()]),['progress',[1],3000]);
 await page.evaluate(()=>{window.failDesk=false;window.pauseDesk=true;});
 await page.click('#synchroApply');await page.waitForFunction(()=>window.resumeDesk!==undefined);
 await page.keyboard.press('Escape');await page.evaluate(()=>{window.pauseDesk=false;window.resumeDesk();});
 assert.deepEqual(await page.evaluate(()=>[currentTab,collectCalculatorState().selectRows[0].dates,getAdjustmentTotal()]),['progress',[1],3000]);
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
 await page.click('#synchroFunds');await page.waitForFunction(()=>FeeFinancialAuto.ready());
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
