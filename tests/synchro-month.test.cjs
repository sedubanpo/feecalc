const {test}=require('node:test'),assert=require('node:assert/strict');
const S=require('../synchro-month-core.js'),C=require('../calendar-core.js');
const ctx={studentId:'qa',month:'2026-12'},tag={id:'dec',name:'26년-12월'};
const lesson=(n,start,end,fields={})=>({date:'2026-12-'+String(n).padStart(2,'0'),subject:'수학',teacher:'예시',type:'개별정규',source:'recurring',start,end,...fields});
const data=lessons=>({...ctx,tag,tags:[tag],lessons});
test('scope, tags, dates, types and availability cannot leak into lesson rows',()=>{
 const x=data([lesson(1,'09:00','11:00')]);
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
