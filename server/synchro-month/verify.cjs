// Run with SYNCHRO_APP pointing at the App Hosting app root after applying portal.patch.
const {createRequire}=require('node:module'),{createHash}=require('node:crypto'),assert=require('node:assert/strict');
const root=process.env.SYNCHRO_APP,esbuild=createRequire(root+'/package.json')('esbuild');
const mod=esbuild.buildSync({absWorkingDir:root,stdin:{resolveDir:root,contents:`
 export {feeMonth} from './lib/server/feeMonth';
 export {calendarFor} from './lib/server/monthlyTimetable';
 export {displayLessons} from './lib/monthCalendar';
 export {calendarWeeks} from './lib/calendarWeeks';
`},bundle:true,write:false,platform:'node',format:'cjs'}).outputFiles[0];
const out={};new Function('module','require',mod.text)(out,require);
const {feeMonth,calendarFor,displayLessons,calendarWeeks}=out.exports;
const id='student',tagId='dec',title='@synchro/calendar-unavailable/v1';
const hex=createHash('sha256').update([title,'student',id,'2026-12'].join('/')).digest('hex');
const blockId=[hex.slice(0,8),hex.slice(8,12),'8'+hex.slice(13,16),'a'+hex.slice(17,20),hex.slice(20,32)].join('-');
const lesson=(subjectName,weekday,startTime,endTime)=>({subjectName,subjectCode:subjectName,instructorId:'t',id:subjectName,weekday,startTime,endTime,studentIds:[id],scheduleMode:'recurring',classTypeCode:'regular',classTypeLabel:'개별정규'});
const math=lesson('수학',3,'18:00','22:00');
const db={
 students:[{id,is_active:true,student_name:'동명이인',firebase_student_id:'f'},{id:'other',is_active:true,student_name:'동명이인',firebase_student_id:'other'}],
 instructors:[{id:'t',is_active:true,instructor_name:'검증'}],
 schedule_tags:[{id:tagId,name:'26년-12월',is_active:true},{id:'nov',name:'26년 11월',is_active:true}],
 timetable_groups:[{id:'v1',tag_id:tagId,is_active:true,week_start:'2026-11-30',role_view:'student',target_id:id,snapshot_events:[
  math,lesson('과학',6,'19:00','22:00'),lesson('국어',7,'15:00','17:00'),lesson('영어',7,'20:00','22:00'),
  {...math,id:'cancel',weekday:1,progressStatus:'cancelled'}]}],
 student_availability_groups:[{id:blockId,student_id:id,is_active:false,title,month_start:'2026-12-01',
 date_overrides:{'2026-12-26':{ranges:[{startTime:'13:00',endTime:'17:00'}],note:'PRIVATE'}},
 weekly_availability:{
   calendarEntriesV1:[21,22].map(n=>({...math,id:'extra'+n,kind:'lesson',tagId,date:'2026-12-'+n,startTime:'17:00',endTime:n===21?'20:00':'21:00',holidayConfirmed:n===22,note:'PRIVATE'})),
   calendarChangesV1:[16,23].map(n=>({id:'move'+n,tagId,original:{...math,classDate:'2026-12-'+n},to:{classDate:'2026-12-'+n,startTime:'17:00',endTime:'21:00'},note:'PRIVATE'}))
 }}]
};
const mock={from(table){
 let rows=db[table]||[];
 const q={select:()=>q,order:()=>q,eq:(k,v)=>{rows=rows.filter(r=>r[k]===v);return q},limit:n=>{rows=rows.slice(0,n);return q},range:(a,b)=>{rows=rows.slice(a,b+1);return q},
 in:(k,v)=>{rows=rows.filter(r=>v.includes(r[k]));return q},gte:()=>q,lte:()=>q,then:fn=>fn({data:structuredClone(rows)})};return q;
}};
const get=(args={})=>feeMonth(mock,new URLSearchParams({firebaseStudentId:'f',month:'2026-12',...args}));
(async()=>{
 const {body}=await get(),l=body.lessons;
 const core=require('../../synchro-month-core.js'),calendar=require('../../calendar-core.js');
 const model=core.read(body,{studentId:'f',month:'2026-12'});
 for(const group of model.groups){group.rateMode='perHour';group.rate='30000';}
 const result=core.calculate(model);
 assert.deepEqual([result.days,result.count,result.minutes,result.subtotal],[15,19,3300,1650000]);
 const rows=calendar.expand(result.rows,'select',body.month);
 assert.deepEqual(rows.map(r=>[r.day,r.start,r.end,r.subject]).sort(),l.map(r=>[Number(r.date.slice(-2)),r.start,r.end,r.subject]).sort());
 assert.equal(l.length,19);assert.equal(new Set(l.map(r=>r.date)).size,15);
 assert.equal(l.reduce((s,r)=>s+parseInt(r.end)-parseInt(r.start),0),55);
 assert.deepEqual(l.filter(r=>r.date==='2026-12-16').map(r=>r.start),['17:00']);
 assert.equal(l.filter(r=>r.holiday).length,1);
 assert.doesNotMatch(JSON.stringify(body),/PRIVATE|同|동명이인|studentIds|other/);
 // Compare each week with the same mini-calendar module staff see in Synchro-S.
 const raw=await calendarFor(mock,tagId,body.month,'student',id);
 const weeks=calendarWeeks(body.month,displayLessons(raw.lessons,true),raw,'student');
 assert.deepEqual(model.weeks.map(w=>[w.lessons.length,w.minutes]),weeks.map(w=>[w.total,w.minutes]));
 model.mode='week';model.selectedWeeks.add(4);
 const fourth=core.calculate(model);
 assert.deepEqual([fourth.days,fourth.count,fourth.minutes,fourth.subtotal],[5,6,1080,540000]);
 // A single cancellation removes a regular date without removing the rest of that weekday.
 // Flagged blocks/absences remain reviewable but never default into the advance charge.
 const availability=db.student_availability_groups[0];
 availability.weekly_availability.calendarChangesV1.push({id:'skip',tagId,original:{...math,classDate:'2026-12-09'},to:null,note:'PRIVATE'});
 availability.date_overrides['2026-12-16']={allDay:true,ranges:[],note:'PRIVATE'};
 availability.weekly_availability.calendarEntriesV1.push({kind:'absence',id:'absent',tagId,date:'2026-12-26',allDay:true,startTime:'08:00',endTime:'24:00',note:'PRIVATE'});
 const revised=core.read((await get()).body,{studentId:'f',month:body.month});
 for(const group of revised.groups){group.rateMode='perHour';group.rate='30000';}
 assert.ok(revised.emptyDays.includes(9));
 assert.deepEqual(revised.lessons.filter(row=>!row.selected).map(row=>row.date),['2026-12-16','2026-12-26']);
 assert.deepEqual([core.calculate(revised).count,core.calculate(revised).subtotal],[16,1320000]);
 revised.mode='week';revised.selectedWeeks.add(4);
 assert.deepEqual([core.calculate(revised).count,core.calculate(revised).subtotal],[5,450000]);
 assert.equal((await get({firebaseStudentId:'missing',studentName:'동명이인'})).status,409);
 assert.equal((await get({month:'2026-13'})).status,400);
 assert.equal((await get({tagId:'nov'})).body.chooseTag,true);
 db.schedule_tags.push({id:'dec2',name:'2026.12',is_active:true});
 assert.equal((await get()).body.chooseTag,true);
 assert.equal((await get({tagId})).body.lessons.length,18);
 db.students[1].firebase_student_id='f';assert.equal((await get()).status,409);
 console.log('PASS 19 lessons / 15 dates / 55h, real month and week projections, exceptions, absences, blocks, cancellations, tags, identity, minimal fields');
})().catch(e=>{console.error(e);process.exitCode=1;});
