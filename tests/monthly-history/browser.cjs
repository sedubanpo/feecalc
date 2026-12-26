const {chromium}=require('playwright');const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),proof=process.env.EVIDENCE_ROOT||'/tmp/fee-period-cards-artifacts';fs.mkdirSync(proof,{recursive:true});
function makeData(id='one',month='2026-10'){
 const shift=(m,n)=>{const d=new Date(m+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7);};
 let opening=0;const months=[-2,-1,0].map((delta,i)=>{const m=shift(month,delta),lessons=[];for(let d=1;d<=28;d+=3){const math=d%2===1;lessons.push({id:m+'-'+d,date:m+'-'+String(d).padStart(2,'0'),className:math?'수학-개별정규':'영어-개별정규',teacher:'검증강사',kind:d===7?'cancel':'regular',minutes:90,amount:50000,start:'17:00',end:'18:30',scheduled:m>='2026-10'&&d>21});}const charges=500000,paid=i===0?550000:i===1?400000:450000,closing=opening+charges-paid,r={month:m,opening,openingSource:i?'automatic':'saved',charges,paid,paidSource:'receipts',closing,nextOpening:closing,nextOpeningSource:'automatic',openingAdjustment:null,blockers:[],provisional:i===2,lessons,receipts:[{id:'receipt'+i,date:m+'-02',amount:-paid,label:'납부금액',campus:i===2?'반포2관':'반포관',blocked:''}]};opening=closing;return r;});
 return {version:1,studentId:id,studentName:id==='one'?'가상학생':'두번째학생',month,asOf:'2026-10-21T08:00:00Z',fingerprint:'fixture-v1-'+id+month,months};
}
(async()=>{
 const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+(req.url==='/'?'/index.html':req.url.split('?')[0]));if(!file.startsWith(root+'/'))return res.writeHead(403).end();try{res.setHeader('Content-Type',file.endsWith('.svg')?'image/svg+xml':file.endsWith('.css')?'text/css':/\.m?js$/.test(file)?'text/javascript':'text/html');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}}).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});const context=await browser.newContext({viewport:{width:1440,height:1000},locale:'ko-KR',acceptDownloads:true}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await context.addInitScript(()=>{let text='';Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{text=value;},readText:async()=>text}});});
 await context.route(/https:\/\/.*(cloudfunctions\.net|supabase\.co|run\.app|firestore\.googleapis\.com)\//,r=>r.abort());
 await context.route('**/auth-client.mjs*',r=>r.fulfill({contentType:'text/javascript',body:`export async function initializeAuth(onState){window.historyCalls=0;window.historyWrites=[];window.makeHistory=${makeData.toString()};const gateway={rpc:async(rpc,p)=>{if(rpc==='feecalc_students')return{data:[{id:'one',name:'가상학생',school:'검증중',grade:'2'},{id:'two',name:'두번째학생',school:'검증고',grade:'1'},{id:'third',name:'동명이인',school:'여름고',grade:'1'},{id:'fourth',name:'동명이인',school:'겨울고',grade:'2'}]};if(rpc==='feecalc_monthly_history'){window.historyCalls++;if(window.historyDelay)await new Promise(resolve=>window.releaseHistory=resolve);if(window.historyFail)return{error:{message:'가상 연결 오류'}};const data=makeHistory(p.p_student_id,p.p_month);for(const row of data.months){if(window.historyPending&&row.month===p.p_month||row.month===window.historyPendingMonth){row.closing=null;row.nextOpening=null;row.blockers=['단가 확인 필요'];}}if(window.historyDense){for(const row of data.months){row.lessons=Array.from({length:20},(_,i)=>({...row.lessons[0],id:'dense-'+i,date:row.month+'-28',kind:i===0?'absence':i===1?'makeup':'regular',scheduled:true,amount:i===0?0:50000}));row.charges=950000;row.closing=row.opening+row.charges-row.paid;row.nextOpening=row.closing;}data.fingerprint+='dense';}if(window.historyMissing){
 const m=data.months.at(-1);
 m.lessons=m.lessons.filter(l=>!l.scheduled);
 Object.assign(m,{opening:781250.5,openingSource:'saved',charges:350000,paid:0,receipts:[],closing:1131250.5,nextOpening:1131250.5});
 data.fingerprint+='missing';
}if(window.manyLessons){
 data.asOf='2026-12-22T08:00:00Z';
 for(const [n,m] of data.months.entries()){
  const names=['수학','국어','영어','과학','물리','사회','지리'];
  m.lessons=Array.from({length:n===2?69:91},(_,i)=>{
   const absent=i%8===1,subject=names[(i%12)<6?i%2:1+i%6];
   return {...m.lessons[0],id:'sample-'+i,date:m.month+'-'+String(1+i%(n===2?21:30)).padStart(2,'0'),className:subject+'-개별정규',teacher:'예시강사',amount:absent?0:75000+12500*(i%4),minutes:absent?0:90,start:'17:00',end:'18:30',kind:absent?'absence':'regular',scheduled:false};
  });
  m.charges=m.lessons.reduce((v,l)=>v+l.amount,0);
  m.opening=n?data.months[n-1].closing:0;
  m.paid=n===2?0:m.charges-125000;
  m.receipts=n===2?[]:[{...m.receipts[0],amount:-m.paid}];
  m.nextOpening=m.closing=m.opening+m.charges-m.paid;
 }
 data.fingerprint+='large';
}if(window.historyChanged)data.fingerprint+='changed';return{data};}if(rpc.includes('save')||rpc.includes('update'))window.historyWrites.push(rpc);return{data:rpc==='feecalc_get_app_settings'?{}:[]};}};queueMicrotask(()=>onState({state:'ready',actor:{uid:'qa',name:'검증'},user:{uid:'qa'},gateway}));window.testAuthState=onState;return{gateway};}` }));
 const periodChecks=[];const check=async(name,fn)=>{await fn();periodChecks.push(name);console.log('PASS',name);};
 const pick=value=>page.locator('.mh-range-card').filter({has:page.locator('input[value="'+value+'"]')}).click();
 try{
 await page.goto(process.env.HISTORY_TEST_URL||'http://127.0.0.1:'+server.address().port+'/',{waitUntil:'networkidle'});await page.waitForFunction(()=>registryState==='ready');
 await page.evaluate(()=>{document.getElementById('targetYear').value='2026';document.getElementById('targetMonth').value='10';});
 await page.getByRole('button',{name:'월별 수강료 히스토리',exact:true}).click();
 const lookup=page.getByRole('combobox',{name:'학생 찾기'});
 const find=async name=>{await lookup.fill(name);await lookup.press('Enter');await page.waitForFunction(n=>document.querySelector('.mh-selected-context')?.textContent.includes(n),name);};
 await check('one-field lookup respects Korean composition, ambiguous names, school results and exact selection',async()=>{
  await lookup.fill('동명이인');await page.waitForTimeout(320);
  assert.equal(await page.locator('#mhSuggestions [role=option]').count(),2);
  assert.match(await page.locator('#mhSuggestions').innerText(),/겨울고 · 2학년/);
  assert.equal(await page.evaluate(()=>historyCalls),0);
  await lookup.press('ArrowDown');await lookup.press('ArrowDown');
  assert.match(await page.locator('#mhSuggestions [aria-selected=true]').innerText(),/겨울고/);
  await page.screenshot({path:path.join(proof,'matches.png')});
  await lookup.press('Escape');assert.ok(await page.locator('#mhSuggestions').isHidden());
  await lookup.fill('검증중');assert.equal(await page.locator('#mhSuggestions [role=option]').count(),1);
  await lookup.fill('없는학생');assert.match(await page.locator('#mhStatus').innerText(),/일치하는 학생이 없/);
  await lookup.dispatchEvent('compositionstart');await lookup.fill('가상학생');await page.waitForTimeout(320);
  assert.equal(await page.evaluate(()=>historyCalls),0);
  await lookup.dispatchEvent('compositionend');await page.waitForSelector('#mhBody [data-lesson]');
  assert.match(await page.locator('#mhMatch').innerText(),/검증중/);
  assert.match(await page.locator('#mhSource').textContent(),/반포2관/);
 });
 assert.match(await page.locator('#mhBody').innerText(),/100,000원/);assert.equal(await page.locator('#mhBody [data-lesson]').count(),10);assert.equal(await page.locator('#workspaceGrid').isVisible(),false);assert.equal(await page.evaluate(()=>historyCalls),1);
 await check('a changed request, net prepayment and replacement remaining fee match across views and exports',async()=>{
  const field=key=>page.locator('#mh-'+key),story=page.locator('#mhStatement');
  const fill=async(key,text)=>{await field(key).fill(text);await field(key).press('Tab');};
  assert.match(await story.innerText(),/350,000원/);
  await fill('quote','500,000');
  assert.match(await story.innerText(),/50,000원 늘었어요/);
  await fill('payment','600000');
  assert.match(await story.innerText(),/50,000원 차감/);
  await fill('remaining','175000');await fill('reason','수학 보강 1회 추가');
  assert.equal(await field('payment').inputValue(),'600,000');
  const checkSummary=async el=>{
   const text=await el.innerText();
   for(const re of [/25,000원 차감/,/500,000원/,/75,000원 늘었어요/,/수학 보강 1회 추가/,/350,000원/,/175,000원/,/575,000원/,/600,000원/])assert.match(text,re);
   assert.doesNotMatch(text,/NaN|undefined|450,000원/);
  };
  await checkSummary(story);
  assert.equal(await page.locator('#mhBody [data-lesson]').count(),7);
  assert.equal(await page.evaluate(()=>historyCalls),1);
  await page.evaluate(()=>scrollTo(0,0));
  await page.screenshot({path:path.join(proof,'estimate-work.png')});
  await page.locator('#mhParent').click();
  await checkSummary(page.locator('#mhPages .mh-paper-summary'));
  await page.locator('#mhPages .mh-paper').screenshot({path:path.join(proof,'estimate-parent.png')});
  await page.locator('#mhRangeCopy').click();
  const copied=await page.evaluate(()=>navigator.clipboard.readText());
  assert.match(copied,/25,000원 차감/);assert.match(copied,/75,000원 늘어/);assert.match(copied,/575,000원/);
  await pick('2026-09_2026-10');
  assert.match(await page.locator('#mhPages .mh-comparison').innerText(),/−25,000원/);
  await pick('');
  for(const width of [390,320]){
   await page.setViewportSize({width,height:844});
   await page.locator('#mhPages').scrollIntoViewIfNeeded();
   await page.evaluate(()=>document.querySelector('#mhPages').scrollIntoView({block:'start'}));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.screenshot({path:path.join(proof,'estimate-parent-'+width+'.png')});
   await page.locator('.mh-estimate').screenshot({path:path.join(proof,'estimate-work-'+width+'.png')});
  }
  await page.setViewportSize({width:1440,height:1000});
  const image=page.waitForEvent('download');
  await page.locator('#mhRangeImage').click();await(await image).saveAs(path.join(proof,'estimate.png'));
  await page.waitForFunction(()=>!document.getElementById('mhRangeImage').disabled);
  const pdf=page.waitForEvent('download');
  await page.locator('#mhRangePdf').click();await(await pdf).saveAs(path.join(proof,'estimate.pdf'));
  await page.waitForFunction(()=>!document.getElementById('mhRangePdf').disabled);
  await fill('payment','-1');
  assert.equal(await page.locator('#mhPreview').isVisible(),false);
  assert.equal(await field('payment').getAttribute('aria-invalid'),'true');
  for(const id of ['mhCopy','mhParent','mhPdf','mhImage'])assert.ok(await page.locator('#'+id).isDisabled());
  await fill('payment','575000');
  assert.match(await story.innerText(),/정산 차액 0원/);
  await page.locator('[data-month="2026-09"]').click();assert.equal(await field('payment').inputValue(),'');
  await page.locator('[data-month="2026-10"]').click();assert.match(await story.innerText(),/정산 차액 0원/);
  await fill('reason','<b>시간표 변경</b>');
  assert.equal(await page.locator('.mh-reason b').count(),0);
  await page.locator('#mhReset').click();assert.equal(await field('payment').inputValue(),'');
  assert.match(await story.innerText(),/100,000원 추가/);
  assert.equal(await page.locator('#mhBody [data-lesson]').count(),10);
 });
 await check('unpaid totals are ready without manual zeros, overrides stay scoped to the selected student',async()=>{
  await page.evaluate(()=>window.historyMissing=true);
  await page.locator('#mhReload').click();
  await page.waitForSelector('#mh-payment[aria-invalid="false"]');
  assert.ok(await page.locator('#mhParent').isEnabled());
  assert.match(await page.locator('#mhStatement').innerText(),/1,131,250.5원/);
  assert.doesNotMatch(await page.locator('#mhStatement').innerText(),/확인 필요|11월 수강료에/);
  await page.locator('#mh-payment').fill('1200000');
  assert.ok(await page.locator('#mhCopy').isEnabled());
  await page.locator('#mh-remaining').fill('0');
  assert.match(await page.locator('#mhStatement').innerText(),/68,749.5원 차감/);
  assert.ok(await page.locator('#mhParent').isEnabled());
  await page.locator('#mh-remaining').fill('100000');
  assert.match(await page.locator('#mhStatement').innerText(),/31,250.5원 추가/);
  await page.evaluate(()=>window.historyMissing=false);
  await lookup.fill('두번');
  assert.equal(await page.locator('#mhBody').innerText(),'');
  assert.ok(await page.locator('#mhPdf').isDisabled());
  await page.getByRole('option',{name:/두번째학생/}).click();
  await page.waitForFunction(()=>document.querySelector('.mh-selected-context')?.textContent.includes('두번째학생'));
  assert.equal(await page.locator('#mh-payment').inputValue(),'');
  assert.equal(await page.locator('#mh-remaining').inputValue(),'');
  await find('가상학생');
  await page.locator('#mhReload').click();
  await page.waitForSelector('#mh-payment[aria-invalid="false"]');
  assert.equal(await page.locator('#mh-payment').inputValue(),'');
 });
 await check('69 and 91 records have a compact overview, readable notice and optional complete calendar',async()=>{
  const month=async(value,many)=>{
   await page.evaluate(([v,d])=>{window.manyLessons=d;document.getElementById('mhMonth').value=v;},[value,many]);
   await page.locator('#mhReload').click();await page.waitForSelector('#mhStatement');
  };
  await month('2026-12',true);
  assert.equal(await page.locator('[data-lesson]').count(),69);
  assert.equal(await page.locator('#mhIncludeCalendar').isChecked(),false);
  assert.match(await page.locator('#mhFlow').innerText(),/미납/);
  assert.doesNotMatch(await page.locator('#mhStatement').innerText(),/확인 필요|1월 수강료에/);
  assert.ok(await page.locator('.mh-group-row').count()>=6);
  assert.equal(await page.locator('#mhActivity .mh-zero-count').evaluateAll(rows=>rows.reduce((n,x)=>n+(parseInt(x.textContent)||0),0)),9);
  assert.match(await page.locator('#mhStatement').innerText(),/5,912,500원/);
  await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(proof,'many-work.png'),fullPage:true});
  await page.locator('[data-subject="수학"]').click();await page.locator('[data-day]').first().click();
  assert.match(await page.locator('.mh-daily').innerText(),/수학/);
  assert.doesNotMatch(await page.locator('.mh-daily').innerText(),/국어/);
  await page.locator('[data-subject="수학"]').click();
  await page.locator('.mh-full summary').click();assert.equal(await page.locator('[data-lesson]:visible').count(),69);
  await page.locator('.mh-full summary').click();await page.locator('#mhParent').click();
  assert.equal(await page.locator('#mhPages .mh-parent-calendar').count(),0);
  assert.equal(await page.locator('#mhPages .mh-group-row').count(),await page.locator('#mhActivity .mh-group-row').count());
  await page.locator('#mhRangeCopy').click();const text=await page.evaluate(()=>navigator.clipboard.readText());
  assert.match(text,/12월 현재 납부할 금액/);assert.match(text,/수납 기록이 없어/);
  await page.locator('#mhPreviewCalendar').check();assert.equal(await page.locator('#mhPages .mh-event').count(),69);
  await page.locator('#mhPreviewCalendar').uncheck();
  for(const width of [320,390,768]){
   await page.setViewportSize({width,height:844});
   await page.locator('#mhPages .mh-paper').screenshot({path:path.join(proof,'many-paper-'+width+'.png')});
   await page.locator('#mhActivity').screenshot({path:path.join(proof,'many-work-'+width+'.png')});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }
  await page.setViewportSize({width:1440,height:1000});
  for(const [type,ext] of [['Image','png'],['Pdf','pdf']]){
   const download=page.waitForEvent('download');await page.locator('#mhRange'+type).click();
   await(await download).saveAs(path.join(proof,'many.'+ext));
  }
  await page.locator('[data-month="2026-11"]').click();assert.equal(await page.locator('[data-lesson]').count(),91);
  await page.locator('#mhParent').click();
  await page.locator('#mhPages .mh-paper').screenshot({path:path.join(proof,'many-paid.png')});
  await pick('2026-11_2026-12');
  assert.match(await page.locator('#mhPages').innerText(),/수납 기록이 없어/);
  await month('2026-10',false);
 });
 const callsBeforeMonth=await page.evaluate(()=>historyCalls);
 if(process.env.ESTIMATE_ONLY){assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>historyWrites),[]);return;}
 await page.locator('[data-subject="수학"]').click();assert.equal(await page.locator('.mh-dim').count(),5);await page.locator('[data-subject="수학"]').click();
 await page.locator('[data-lesson="2026-10-7"]').click();assert.match(await page.locator('#mhLessonDetail').innerText(),/당일취소/);
 await page.screenshot({path:path.join(proof,'desktop.png'),fullPage:true});
 await page.locator('[data-month="2026-09"]').click();assert.match(await page.locator('.mh-story h2').innerText(),/50,000원/);assert.equal(await page.evaluate(()=>historyCalls),callsBeforeMonth);assert.match(await page.locator('.mh-selected-context').innerText(),/2026년 9월/);assert.match(await page.locator('[data-month="2026-09"]').innerText(),/선택/);
 await page.locator('#mhParent').click();assert.equal(await page.locator('.mh-paper').count(),1);
 await check('period cards expose all four choices with one checked and native keyboard selection',async()=>{
  assert.equal(await page.locator('#mhRange').isVisible(),false);
  assert.equal(await page.getByRole('radio').count(),4);
  assert.deepEqual(await page.locator('#mhRangeCards input').evaluateAll(nodes=>nodes.map(n=>n.value)),['','2026-08_2026-09','2026-09_2026-10','2026-08_2026-10']);
  assert.equal(await page.locator('#mhRangeCards input:checked').count(),1);
  assert.equal(await page.locator('#mhRangeSummaryTitle').innerText(),'2026년 9월');
  await page.locator('#mhRangeCards input:checked').focus();await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('#mhRange').inputValue(),'2026-08_2026-09');assert.equal(await page.locator('#mhIncludeDetails').isDisabled(),true);
  await page.keyboard.press('ArrowLeft');assert.equal(await page.locator('#mhRange').inputValue(),'');assert.equal(await page.locator('#mhIncludeDetails').isDisabled(),false);
 });
 await check('each card updates the summary, continuous calendars and copied months without scrolling away',async()=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  for(const [value,months,label] of [['',[9],'2026년 9월'],['2026-08_2026-09',[8,9],'2026년 8월 – 9월'],['2026-09_2026-10',[9,10],'2026년 9월 – 10월'],['2026-08_2026-10',[8,9,10],'2026년 8월 – 10월']]){
   await page.locator('.mh-range-tools').scrollIntoViewIfNeeded();const y=await page.evaluate(()=>scrollY);await pick(value);
   assert.ok(Math.abs(await page.evaluate(()=>scrollY)-y)<=2);
   assert.equal(await page.locator('#mhRangeSummaryTitle').innerText(),label);
   assert.equal(await page.locator('#mhRangeCards input:checked').inputValue(),value);
   assert.equal(await page.locator('#mhPages .mh-paper').count(),1);
   assert.deepEqual(await page.locator('#mhPages .mh-parent-calendar h3').allTextContents(),months.map(m=>`2026년 ${m}월 수업 달력`));
   await page.locator('#mhRangeCopy').click();const text=await page.evaluate(()=>navigator.clipboard.readText());
   for(const m of months)assert.ok(text.includes('2026-'+String(m).padStart(2,'0')));
   assert.match(await page.locator('#mhRangeCopyStatus').innerText(),/복사했습니다/);
  }
  await pick('');assert.equal(await page.locator('#mhRangeCopyStatus').innerText(),'');
 });
 await page.locator('.mh-range-card:has(input[value="2026-09_2026-10"])').click();
 assert.equal(await page.locator('.mh-comparison').count(),1);
 assert.match(await page.locator('.mh-comparison section:has(.mh-transfer)').innerText(),/9월 말 초과금 50,000원이 10월 시작 잔액/);
 async function checkCalendars(monthNumbers){
  const calendars=page.locator('#mhPages .mh-parent-calendar');
  assert.equal(await page.locator('#mhPages article').count(),1);
  assert.deepEqual(await calendars.locator('h3').allTextContents(),monthNumbers.map(m=>`2026년 ${m}월 수업 달력`));
  for(const [index,month] of monthNumbers.entries()){
   const days=calendars.nth(index).locator('.mh-date');
   assert.equal(await days.last().innerText(),String(new Date(2026,month,0).getDate()));
   assert.equal(await calendars.nth(index).locator('.mh-event').count(),10);
  }
  const download=page.waitForEvent('download');
  await page.locator('#mhRangeImage').click();
  const file=await download;
  await file.saveAs(path.join(proof,'comparison-'+monthNumbers.length+'.png'));
  const png=fs.readFileSync(await file.path());
  assert.ok(png.readUInt32BE(20)>png.readUInt32BE(16));
 }
 await checkCalendars([9,10]);
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 for(const id of ['mhCopy','mhRangeCopy']){
  await page.locator('#'+id).click();
  const copied=await page.evaluate(()=>navigator.clipboard.readText());
  assert.match(copied,/2026-09 정산[\s\S]*월말 잔액 \+50,000원[\s\S]*2026-10 정산 \(잠정\)[\s\S]*시작 잔액 \+50,000원/);
  assert.ok(copied.includes(await page.locator('.mh-comparison section p').innerText()));
 }
 await page.locator('.mh-range-card:has(input[value="2026-08_2026-10"])').click();
 await checkCalendars([8,9,10]);
 assert.equal(await page.locator('.mh-comparison thead th').count(),4);
 await page.locator('#mhRangeCopy').click();
 const threeMonths=await page.evaluate(()=>navigator.clipboard.readText());
 const links=await page.locator('.mh-comparison section p').allInnerTexts();
 assert.equal(links.length,2);
 assert.match(links[0],/8월 말 이월금 50,000원이 9월/);
 assert.match(links[1],/9월 말 초과금 50,000원이 10월/);
 assert.ok(links.every(text=>threeMonths.includes(text)));
 assert.match(threeMonths,/11월 수강료에 100,000원 추가 예상/);
 const comparisonDownload=page.waitForEvent('download');
 await page.locator('#mhRangePdf').click();
 const comparisonPdf=await comparisonDownload;
 assert.match(comparisonPdf.suggestedFilename(),/2026-08_2026-10/);
 assert.match(fs.readFileSync(await comparisonPdf.path()).toString('latin1'),/\/Count 1\b/);

 await check('desktop, tablet and mobile keep selected period visible with full-card touch targets',async()=>{
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:width>=768?1000:844});
   await page.evaluate(()=>document.getElementById('mhPreview').scrollIntoView({block:'start'}));
   await pick('2026-09_2026-10');
   assert.equal(await page.locator('#mhRangeSummaryTitle').innerText(),'2026년 9월 – 10월');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   const metrics=await page.locator('.mh-range-card').evaluateAll(nodes=>nodes.map(n=>({w:n.getBoundingClientRect().width,h:n.getBoundingClientRect().height,overflow:n.scrollWidth>n.clientWidth+1})));
   assert.ok(metrics.every(m=>m.w>=44&&m.h>=44&&!m.overflow));
   assert.ok((await page.locator('.mh-range-actions button').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().height))).every(h=>h>=44));
   assert.equal(await page.locator('.mh-range-card:has(input:checked)').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(225, 238, 234)');
   if(width<768){assert.equal(await page.locator('.mh-range-cards').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),2);assert.ok(await page.locator('#mhRangeSummary').evaluate(n=>n.getBoundingClientRect().bottom<innerHeight));}
   await page.screenshot({path:path.join(proof,'periods-'+width+'.png')});
  }
  await page.setViewportSize({width:1440,height:1000});
 });
 await check('export locks period choices, retains selection afterwards, and reports failures beside actions',async()=>{
  await page.evaluate(()=>{historyDelay=true;window.releaseHistory=null;});
  const download=page.waitForEvent('download');await page.locator('#mhRangeImage').click();await page.waitForFunction(()=>typeof releaseHistory==='function');
  assert.equal(await page.locator('#mhRangeCards input:disabled').count(),4);
  assert.equal(await page.locator('.mh-range-actions button:disabled').count(),3);
  assert.match(await page.locator('#mhRangeCopyStatus').innerText(),/만들고 있어요/);
  await page.evaluate(()=>{historyDelay=false;releaseHistory();});const image=await download;
  assert.match(image.suggestedFilename(),/2026-09_2026-10/);await page.waitForFunction(()=>!document.getElementById('mhRangeImage').disabled);
  assert.equal(await page.locator('#mhRangeCards input:checked').inputValue(),'2026-09_2026-10');assert.equal(await page.locator('#mhRangeCards input:disabled').count(),0);
  await page.evaluate(()=>historyFail=true);await page.locator('#mhRangePdf').click();await page.waitForFunction(()=>document.getElementById('mhRangeCopyStatus').textContent.includes('가상 연결 오류'));
  assert.equal(await page.locator('#mhRangePdf').isDisabled(),false);await page.evaluate(()=>historyFail=false);
 });
 await check('unresolved months stay visibly unavailable and keyboard navigation skips their cards',async()=>{
  await page.evaluate(()=>historyPendingMonth='2026-08');await page.locator('#mhReload').click();await page.waitForFunction(()=>document.getElementById('mhStatus').textContent.includes('조회 기준'));await page.locator('#mhParent').click();
  assert.equal(await page.locator('#mhRangeCards input:disabled').count(),2);
  assert.match(await page.locator('.mh-range-card:has(input[value="2026-08_2026-09"])').innerText(),/8월 금액 확인 필요/);
  await page.locator('.mh-range-card:has(input[value="2026-08_2026-09"])').click({force:true});assert.equal(await page.locator('#mhRange').inputValue(),'');
  await page.locator('#mhRangeCards input:checked').focus();await page.keyboard.press('ArrowRight');assert.equal(await page.locator('#mhRange').inputValue(),'2026-09_2026-10');
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>document.getElementById('mhPreview').scrollIntoView({block:'start'}));await page.screenshot({path:path.join(proof,'periods-pending.png')});
  await page.evaluate(()=>historyPendingMonth='');await page.locator('#mhReload').click();await page.waitForFunction(()=>document.getElementById('mhStatus').textContent.includes('조회 기준'));await page.locator('#mhParent').click();assert.equal(await page.locator('#mhRangeCards input:disabled').count(),0);
 });
 await check('year-spanning periods name both years and query changes or reopening reset the selection',async()=>{
  await page.evaluate(()=>document.getElementById('mhMonth').value='2027-01');await page.locator('#mhReload').click();await page.waitForFunction(()=>document.getElementById('mhStatus').textContent.includes('2027-01'));assert.equal(await page.locator('#mhPreview').isVisible(),false);await page.locator('#mhParent').click();
  await pick('2026-12_2027-01');assert.equal(await page.locator('#mhRangeSummaryTitle').innerText(),'2026년 12월 – 2027년 1월');
  await page.locator('#mhRangeCopy').click();assert.match(await page.evaluate(()=>navigator.clipboard.readText()),/2026-12 ~ 2027-01/);
  await page.setViewportSize({width:320,height:844});await page.evaluate(()=>document.getElementById('mhPreview').scrollIntoView({block:'start'}));await page.screenshot({path:path.join(proof,'periods-year-rollover.png')});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.locator('#mhClosePreview').click();await page.locator('#mhParent').click();assert.equal(await page.locator('#mhRange').inputValue(),'');assert.equal(await page.locator('#mhRangeSummaryTitle').innerText(),'2027년 1월');
  await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>document.getElementById('mhMonth').value='2026-10');await page.locator('#mhReload').click();await page.waitForFunction(()=>document.getElementById('mhStatus').textContent.includes('2026-10'));await page.locator('#mhParent').click();
 });
 await page.locator('.mh-range-card:has(input[value=""])').click();await page.locator('#mhIncludeDetails').check();assert.equal(await page.locator('.mh-paper').count(),1);assert.ok(await page.locator('#mhPages .mh-table').count()>=2);assert.doesNotMatch(await page.locator('#mhPages').innerText(),/업무 메모|receipt1/);await page.screenshot({path:path.join(proof,'parent-preview.png'),fullPage:true});await page.locator('#mhClosePreview').click();
 assert.doesNotMatch(await page.locator('#mhPages').innerText(),/반포2관/);
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>scrollTo(0,0));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:path.join(proof,'mobile.png'),fullPage:true});
 await page.setViewportSize({width:1440,height:1000});
 const dl=page.waitForEvent('download');await page.locator('#mhPdf').click();const pdf=await dl;await pdf.saveAs(path.join(proof,'parent.pdf'));assert.ok(fs.statSync(path.join(proof,'parent.pdf')).size>10000);assert.match(await page.locator('#mhStatus').innerText(),/저장했습니다/);
 const imgdl=page.waitForEvent('download');await page.locator('#mhImage').click();await(await imgdl).saveAs(path.join(proof,'parent.png'));
 await page.evaluate(()=>historyDense=true);await page.locator('#mhReload').click();await page.waitForFunction(()=>document.querySelectorAll('#mhBody [data-lesson]').length===20);
 assert.equal(await page.locator('#mhIncludeCalendar').isChecked(),false);
 await page.locator('#mhIncludeCalendar').check();await page.locator('#mhIncludeDetails').uncheck();await page.locator('#mhParent').click();assert.equal(await page.locator('#mhPages .mh-event').count(),3);assert.match(await page.locator('#mhPages').innerText(),/수학 · 18회/);assert.equal(await page.locator('#mhPages .mh-paper').count(),1);assert.equal(await page.locator('#mhPages .mh-date').count(),31);assert.match(await page.locator('#mhPages').innerText(),/결석예고 · 0원 · 예정/);assert.match(await page.locator('#mhPages').innerText(),/보강 · 예정/);await page.locator('#mhPages .mh-paper').first().screenshot({path:path.join(proof,'dense-first.png')});const denseImage=page.waitForEvent('download');await page.locator('#mhImage').click();await(await denseImage).saveAs(path.join(proof,'dense.png'));const denseDownload=page.waitForEvent('download');await page.locator('#mhPdf').click();await(await denseDownload).saveAs(path.join(proof,'dense.pdf'));await page.locator('#mhClosePreview').click();await page.evaluate(()=>historyDense=false);await page.locator('#mhReload').click();await page.waitForFunction(()=>document.querySelectorAll('#mhBody [data-lesson]').length===10);
 await page.locator('[data-month="2026-09"]').click();await page.locator('#mhParent').click();
 const callsBeforeChange=await page.evaluate(()=>historyCalls);let changedDownloads=0;const countDownload=()=>changedDownloads++;page.on('download',countDownload);
 await page.evaluate(()=>historyChanged=true);await page.locator('#mhPdf').click();await page.waitForFunction(()=>document.getElementById('mhStatus').textContent.includes('원본 내역이 변경'));assert.match(await page.locator('#mhStatus').innerText(),/확인한 뒤 출력/);
 assert.equal(await page.evaluate(()=>historyCalls),callsBeforeChange+1,'changed source uses the verified response without a second query');assert.equal(changedDownloads,0);assert.equal(await page.locator('#mhPreview').isVisible(),false);assert.equal(await page.locator('#mhPages').innerText(),'');assert.match(await page.locator('.mh-selected-context').innerText(),/2026년 9월/);
 const retryDownload=page.waitForEvent('download');await page.locator('#mhPdf').click();await retryDownload;assert.equal(await page.evaluate(()=>historyCalls),callsBeforeChange+2,'retry still revalidates with the server');page.off('download',countDownload);
 await page.evaluate(()=>{historyPending=true;historyChanged=false;});await page.locator('#mhReload').click();await page.waitForFunction(()=>document.getElementById('mhStatus').textContent.includes('조회 기준'));assert.equal(await page.locator('#mhPdf').isDisabled(),true);assert.match(await page.locator('.mh-story h2').innerText(),/확인/);
 await page.evaluate(()=>{historyPending=false;historyFail=true;});await page.locator('#mhReload').click();await page.waitForFunction(()=>document.getElementById('mhStatus').textContent.includes('가상 연결 오류'));assert.equal(await page.locator('#mhPdf').isDisabled(),true);
 await page.evaluate(()=>{historyFail=false;historyDelay=true;});await page.locator('#mhReload').click();await page.waitForFunction(()=>typeof releaseHistory==='function');await page.locator('#mhClear').click();await page.evaluate(()=>{historyDelay=false;releaseHistory();});await page.waitForTimeout(50);assert.equal(await page.locator('#mhBody').innerText(),'');
 await find('두번째학생');await page.waitForFunction(()=>document.getElementById('mhStatus').textContent.includes('두번째학생'));assert.doesNotMatch(await page.locator('#mhStatus').innerText(),/가상학생/);
 await page.evaluate(()=>document.dispatchEvent(new Event('feecalc-auth-change')));assert.equal(await page.locator('#mhBody').innerText(),'');assert.equal(await page.locator('#mhPdf').isDisabled(),true);
 await page.getByRole('button',{name:'수강료 계산',exact:true}).click();assert.equal(await page.locator('#workspaceGrid').isVisible(),true);assert.equal(await page.locator('#monthlyHistory').isVisible(),false);
 assert.deepEqual(await page.evaluate(()=>historyWrites),[]);assert.deepEqual(errors,[]);fs.writeFileSync(path.join(proof,'results.json'),JSON.stringify({periodChecks,historyRegression:'pass',errors,productionWrites:0},null,2));console.log('PASS browser: navigation, three-month carry, calendar linkage, parent preview, desktop/mobile, PNG/PDF, stale-source block, pending/error, stale response, student/auth isolation, no writes');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
