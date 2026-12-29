const {test}=require('node:test'),assert=require('node:assert/strict');
const S=require('../synchro-month-core.js'),C=require('../calendar-core.js');
const ctx={studentId:'qa',month:'2026-12'},tag={id:'dec',name:'26년-12월'};
const lesson=(n,start,end,fields={})=>({date:'2026-12-'+String(n).padStart(2,'0'),subject:'수학',teacher:'예시',type:'개별정규',source:'recurring',start,end,...fields});
const data=lessons=>({...ctx,tag,tags:[tag],lessons});
test('scope, tags, dates, types and availability cannot leak into lesson rows',()=>{
 const x=data([lesson(1,'09:00','11:00')]);
 const jan={id:'jan',name:'#27년-1월'};
 assert.throws(()=>S.read({...x,tags:[jan],tag:jan},ctx),/태그와 계산 월/);
 for(const v of [{studentId:'another'},{month:'2027-01'},{tags:[]},{tags:[tag,tag]}])assert.throws(()=>S.read({...x,...v},ctx));
 for(const v of [{source:'blocked'},{date:'2026-12-32'},{date:'2026-11-01'},{teacher:''},{end:'08:00'},{start:'9:00'}])assert.throws(()=>S.read(data([{...x.lessons[0],...v}]),ctx));
 assert.throws(()=>S.read(x,{...ctx,tagId:'another'}));
 assert.equal(S.read({...x,chooseTag:true},ctx).lessons,undefined);
 assert.deepEqual(S.read(data([]),ctx).lessons,[]);
});
test('two same-day sessions stay distinct, 24:00 is valid only as an end, hourly fees round per session',()=>{
 const model=S.read(data([lesson(1,'22:30','24:00'),lesson(1,'17:00','18:30'),lesson(8,'17:00','18:30')]),ctx);
 const group=model.groups[0];
 assert.equal(model.groups.length,1);
 for(const v of ['','-1','10.1',null,'0x10','1e3']){group.rate=v;assert.equal(S.calculate(model).subtotal,null);}
 group.rate='0';assert.equal(S.calculate(model).subtotal,0);
 group.rateMode='perHour';group.rate='29167';
 const result=S.calculate(model);
 assert.equal(result.rows.length,2);assert.equal(result.minutes,270);assert.equal(result.subtotal,43751*3);
 result.rows.forEach(r=>C.validateSchedule(r.schedule,ctx.month));
 const lessons=C.expand(result.rows,'select',ctx.month);
 assert.equal(lessons.length,3);assert.equal(lessons.reduce((s,l)=>s+l.amount,0),result.subtotal);
 assert.deepEqual(lessons.map(r=>r.start).sort(),['17:00','17:00','22:30']);
 assert.throws(()=>C.validateSchedule({overrides:{1:{start:'24:00',end:'24:00'}}},ctx.month));
});
test('absence, conflict and overlap require review, overlapping rows cannot both be charged',()=>{
 const m=S.read(data([lesson(3,'10:00','13:00'),lesson(3,'12:00','15:00'),lesson(7,'10:00','13:00',{absence:true}),lesson(10,'10:00','13:00',{conflict:true})]),ctx);
 assert.equal(m.weeks[0].minutes,300);
 assert.equal(m.monthMinutes,660);
 assert.equal(S.calculate(m).count,0);
 m.groups[0].rate='80000';m.lessons[0].selected=true;m.lessons[1].selected=true;
 assert.match(S.calculate(m).issue,/겹치는/);m.lessons[1].selected=false;
 assert.equal(S.calculate(m).subtotal,80000);
});
test('gateway requires staff, forwards only ID/month/tag and discards a late response after reset',async()=>{
 const {createGateway}=await import('../auth-client.mjs');
 const user={uid:'uid',getIdToken:async()=>'mock'};
 let calls=0,late=false;
 const gateway=createGateway({getUser:()=>user,fetcher:async(url,options)=>{
    if(url.endsWith('/session'))return {ok:true,json:async()=>({data:{uid:user.uid}})};
    calls++;
    assert.equal(options.headers.Authorization,'Bearer mock');
    assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');
    assert.equal(new URL(url).origin,'https://synchro-s--fir-lms-prod.us-east4.hosted.app');
    assert.deepEqual(Object.fromEntries(new URL(url).searchParams),{mode:'fee-month',firebaseStudentId:'qa',month:ctx.month,tagId:'dec'});
    return {ok:true,json:async()=>{if(late)gateway.reset();return data([]);}};
 }});
 const args={...ctx,tagId:'dec',name:'ignored'};
 await assert.rejects(gateway.synchroMonth(args));assert.equal(calls,0);
 await gateway.authorize();assert.deepEqual(await gateway.synchroMonth(args),data([]));
 late=true;await assert.rejects(gateway.synchroMonth(args));
});

test('week selections use the actual dates after moves, no-class days, partial weeks and cancellations',()=>{
 const rows=[
   lesson(1,'09:00','12:00'),lesson(6,'10:00','12:00',{absence:true}),
   lesson(8,'09:00','12:00'),lesson(9,'10:00','12:00',{conflict:true}),
   // Tue 15 is cancelled. Its replacement runs on Thu 17, with an extra class that day.
   lesson(17,'11:00','13:00',{source:'rescheduled',changed:true}),
   lesson(17,'14:00','16:00',{source:'one_off',holiday:true}),lesson(31,'19:00','21:00')
 ];
 const model=S.read(data(rows),ctx);
 for(const g of model.groups){g.rate='30000';g.rateMode='perHour';}
 const calculate=()=>S.calculate(model);
 assert.deepEqual(model.weeks.map(w=>[w.first,w.last]),[[1,6],[7,13],[14,20],[21,27],[28,31]]);
 assert.deepEqual(model.lessons.map(l=>l.week),[1,1,2,2,3,3,5]);
 assert.ok(model.emptyDays.includes(15)&&!model.emptyDays.includes(17));
 assert.equal(calculate().subtotal,360000);
 model.mode='week';
 assert.match(calculate().issue,/주를 선택/);
 model.selectedWeeks=new Set([4]);
 assert.equal(calculate().subtotal,null);
 model.selectedWeeks=new Set([5,3,2]);
 const result=calculate(),expanded=C.expand(result.rows,'select',ctx.month);
 assert.deepEqual(result.weeks,[2,3,5]);
 assert.deepEqual(expanded.map(r=>[r.day,r.start]),[[8,'09:00'],[17,'11:00'],[17,'14:00'],[31,'19:00']]);
 assert.deepEqual([result.days,result.count,result.minutes,result.subtotal],[3,4,540,270000]);
 assert.equal(S.periodLabel({mode:'week',weeks:result.weeks}),'주간 시간표 2·3·5주차');
 assert.equal(S.periodLabel({}),'월별 시간표');
});
test('weeks match the Monday-first student calendar for leap months, Sundays and six-week months',()=>{
 for(const [month,last,count,firstSunday] of [['2028-02',29,5,6],['2026-02',28,5,1],['2027-05',31,6,2],['2027-02',28,4,7]]){
   const k={studentId:ctx.studentId,month},days=Array.from({length:last},(_,i)=>i+1);
   const lessons=days.map(d=>lesson(d,'13:00','14:00',{date:month+'-'+String(d).padStart(2,'0')}));
   const monthTag={id:month,name:month};
   const model=S.read({...data(lessons),...k,tag:monthTag,tags:[monthTag]},k);
   assert.equal(model.weeks.length,count);assert.equal(model.weeks[0].last,firstSunday);
   assert.equal(model.weeks.at(-1).last,last);
   assert.deepEqual(model.weeks.flatMap(w=>w.lessons.map(l=>Number(l.date.slice(-2)))),days);
   model.groups[0].rate='100';model.mode='week';
   for(const w of model.weeks){
     model.selectedWeeks=new Set([w.number]);
     assert.equal(S.calculate(model).subtotal,(w.last-w.first+1)*100);
   }
 }
});
