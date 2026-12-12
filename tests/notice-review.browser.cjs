// Synthetic student, local or deployed static assets. All record writes stay in the test page.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=process.env.EVIDENCE_ROOT;
const mime={'.svg':'image/svg+xml','.png':'image/png','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.html':'text/html'};
const server=http.createServer((req,res)=>{
 const file=path.resolve(root,req.url==='/'?'index.html':'.'+req.url.split('?')[0]);
 if(!file.startsWith(root+'/')||!mime[path.extname(file)])return res.writeHead(404).end();
 fs.readFile(file,(err,data)=>err?res.writeHead(404).end():res.writeHead(200,{'Content-Type':mime[path.extname(file)]}).end(data));
});
(async()=>{
 if(out)fs.mkdirSync(out,{recursive:true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:1000},locale:'ko-KR',serviceWorkers:'block'}),errors=[];
 await page.clock.setFixedTime(new Date('2026-12-12T03:00:00Z'));
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route(/https:\/\/.*(cloudfunctions\.net|supabase\.co|run\.app|firestore\.googleapis\.com)\//,r=>r.abort());
 await page.route('**/auth-client.mjs*',r=>r.fulfill({contentType:'text/javascript',body:`export async function initializeAuth(onState){
  window.writes=[];
  const gateway={rpc:async(rpc,p)=>{
   if(rpc==='feecalc_students')return{data:[{id:'qa',name:'예시원',school:'검증중',grade:'2'}]};
   if(rpc==='feecalc_progress')return{data:{studentId:'qa',month:p.p_month,lessons:[{id:'one',className:'수학-개별-예시',teacher:'예시',date:p.p_month+'-02',start:'18:00',end:'21:00',minutes:180,kind:'regular',amount:100000}]}};
   if(['feecalc_desk_payments','feecalc_intranet_opening'].includes(rpc)){
    const row=(id,label,amount,kind='other')=>({id,label,amount,kind,fingerprint:'a'.repeat(64)});
    const rows=rpc==='feecalc_desk_payments'?[row('paid','납부',-200000),row('refund','환불',5000)]:[row('carry','전월 초과금',93750,'extra')];
    return{data:{studentId:'qa',month:p.p_month,rows}};
   }
   if(rpc==='feecalc_save_record'){writes.push(p);return{data:{record_id:crypto.randomUUID(),saved_at:new Date().toISOString()}};}
   return{data:rpc==='feecalc_get_app_settings'?{}:[]};
  }};
  queueMicrotask(()=>onState({state:'ready',actor:{uid:'qa',name:'검증'},user:{uid:'qa'},gateway}));return{gateway};
 }`}));
 await page.goto(process.env.TEST_URL||'http://127.0.0.1:'+server.address().port+'/',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>registryState==='ready');
 const fixture={version:8,studentId:'qa',studentName:'예시원',targetYear:2026,targetMonth:12,discountRate:12.75,
  adjustmentItems:[{label:'11월 초과금',amount:93750,kind:'extra'},{label:'12월 기납부 수강료 (계좌이체)',amount:-500000,kind:'other'}],
  autoRows:[{name:'수학-개별(예시)-3h',hours:3,rate:87500,rateMode:'perClass',days:[5]},{name:'영어-개별(예시)-1h',hours:1,rate:29167,rateMode:'perHour',days:[5]}],
  selectRows:[{name:'수학-개별(예시)-3h',hours:3,rate:87500,rateMode:'perClass',dates:[4,11,18,25]}],
  manualRows:[{name:'영어-개별(예시)-2h',time:2,count:3,rate:30000,rateMode:'perHour'}],
  guideRows:[{name:'예시원',baseAmount:300000,adjustment:10000}],
  firstRows:[{name:'국어-개별(예시)-2h',weekdays:[2],hours:2,rate:60000,rateMode:'perClass',startDate:'2026-12-01'}],
  historyData:[{year:2026,month:12,day:1,subject:'수학',teacher:'예시',attend:'출석',hours:2,amount:62500}],
  paymentRows:[{type:'class',name:'수학',amount:60000,discount:10000},{type:'payment',name:'납부',amount:50000}]};
 const show=(mode,patch={})=>page.evaluate(s=>{applyCalculatorState(s);FeeCalendar.navigate('notice');},{...fixture,currentTab:mode,...patch});
 const value=()=>page.locator('#dispTotal').textContent(),text=()=>page.locator('#generatedTextArea').inputValue();
 const copy=page.locator('[onclick="copyGeneratedText()"]');
 const shot=async(selector,file)=>{if(out)await page.locator(selector).screenshot({path:path.join(out,file+'.png')});};
 for(const [mode,due] of Object.entries({auto:918,select:-100875,manual:-249200,guide:-134500,first:-196850,history:-351719,payment:-6375})){
  await show(mode);
  const formatted=due.toLocaleString('ko-KR')+'원';
  assert.equal(await value(),formatted,mode);
  assert.ok((await page.locator('#workAmount').textContent()).includes(formatted),mode);
  assert.match(await page.locator('#priceSummaryArea').textContent(),/12\.75%/);
  if(due<0){
   assert.match(await page.locator('#priceSummaryArea').textContent(),/이월금추가 납부 없음/);
   if(mode!=='payment')assert.ok((await text()).includes(formatted.slice(1)),mode);
   assert.doesNotMatch(await text(),/결제링크|입금 부탁|방문 예정/);
  }else assert.match(await text(),/예상 납부액: 918원/);
  if(mode==='first'){
   assert.match(await page.locator('#workSummary').textContent(),/4주 기준 4회 · 달력 5회/);
   assert.match(await page.locator('#thAmount').textContent(),/4주 기준/);
  }
  await page.evaluate(()=>applyCalculatorState(collectCalculatorState()));
  assert.equal(await value(),formatted,mode+' restore');
  console.log('PASS',mode,formatted);
 }
 await show('select',{discountRate:0.7,adjustmentItems:[],selectRows:[{...fixture.selectRows[0],dates:[4]}]});
 assert.equal(await value(),'86,887원');
 assert.match(await text(),/613원/);
 console.log('PASS exact half-won discount in paper and text');
 await show('first',{firstRows:[{...fixture.firstRows[0],weekdays:[]}]});
 assert.match(await text(),/요일을 선택/);
 assert.equal(await page.locator('.first-weekday:checked').count(),0);
 for(const [mode,patch] of [
  ['first',{firstRows:[{...fixture.firstRows[0],rate:null}]}],
  ['manual',{manualRows:[{...fixture.manualRows[0],time:0}]}],
  ['manual',{manualRows:[{...fixture.manualRows[0],rate:null}]}],
  ['select',{selectRows:[{...fixture.selectRows[0],rate:-300}]}],
  ['history',{historyData:[{...fixture.historyData[0],amount:null}]}]
 ]){
  await show(mode,patch);
  assert.ok(await copy.isDisabled(),mode);
  assert.match(await value(),/확인 필요/);
  assert.doesNotMatch(await text(),/결제링크/);
  await page.evaluate(()=>downloadImage());
  assert.match(await page.locator('#imageOutputStatus').textContent(),/확인/);
 }
 assert.equal(await page.evaluate(()=>writes.length),0);
 console.log('PASS incomplete data blocks copy and export');
 await show('first',{firstRows:[{...fixture.firstRows[0],rate:0}],adjustmentItems:[]});
 await page.evaluate(()=>applyCalculatorState(collectCalculatorState()));
 assert.equal(await value(),'0원');
 assert.equal(await copy.isDisabled(),false);
 assert.doesNotMatch(await text(),/결제링크/);
 assert.equal(await page.locator('.first-reg-row .sub-rate').inputValue(),'0');
 await show('select',{siblingMode:true,siblingRows:[{name:'예시동',amount:100875}]});
 assert.equal(await value(),'0원');
 assert.match(await text(),/추가로 납부하실 금액은 없습니다/);
 await show('select',{siblingMode:true,siblingRows:[{name:'예시동',amount:110875}]});
 assert.equal(await value(),'10,000원');
 assert.match(await text(),/합산 납부액: 10,000원/);
 await page.locator('#messagePaymentType').selectOption('transferCustom');
 assert.ok(await copy.isDisabled());
 await page.locator('#customTransferAccount').fill('검증 계좌');
 assert.equal(await copy.isDisabled(),false);
 assert.match(await text(),/검증 계좌/);
 console.log('PASS free, sibling offset, positive combined balance and direct transfer');
 await show('progress',{targetMonth:11,discountRate:10,adjustmentItems:[]});
 await page.evaluate(()=>loadProgressLessons({preserveForecast:true}));
 await page.waitForFunction(()=>progressReady()&&!progressLoading);
 assert.equal(await value(),'-11,250원');
 assert.match(await text(),/이월금 11,250원/);
 assert.doesNotMatch(await text(),/결제링크|입금 부탁/);
 assert.match(await page.locator('#noticeBalanceExplanation').innerText(),/−11,250원/);
 await shot('#priceSummaryArea','credit');
 await page.evaluate(()=>document.getElementById('returnWork').click());
 await shot('#adjustmentArea','sources');
 console.log('PASS opening, percentage discount, payment, refund and settlement');
 await show('auto');
 assert.match(await page.locator('#receiptBody').textContent(),/소계 \+350,000원/);
 for(const width of [1440,375,320]){
  await page.setViewportSize({width,height:900});
  const overflow=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('#priceSummaryArea,#dispAdjRow,#captureArea .receipt-variant,#dispTotal')].filter(el=>el.scrollWidth>el.clientWidth+1&&el.clientWidth).map(el=>el.id||el.tagName));
  assert.deepEqual(overflow,[],width+'px');
  const jump=page.locator('#captureArea .jump-to-lesson');
  assert.equal(await jump.isVisible(),width<=375);
  if(width<=375){
   await page.locator('#captureArea .notice-calendar-scroll').evaluate(n=>n.scrollLeft=0);
   await jump.click();
   await page.waitForFunction(()=>{
    const clip=document.querySelector('#captureArea .notice-calendar-scroll').getBoundingClientRect();
    const event=document.querySelector('#captureArea .notice-event').getBoundingClientRect();
    return event.left>=clip.left && event.right<=clip.right;
   });
  }
  if(width!==320)await shot('#captureArea','paper-'+width);
 }
 if(out){
  const download=page.waitForEvent('download',{timeout:20000});
  await page.locator('#saveNoticeImage').click();
  const file=path.join(out,'export.png');
  await (await download).saveAs(file);
  assert.equal(fs.readFileSync(file).readUInt32BE(16),2240);
  await page.waitForFunction(()=>writes.length===1);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS mobile, desktop and grouped charges');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
