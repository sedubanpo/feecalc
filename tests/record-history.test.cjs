const test=require('node:test'),assert=require('node:assert/strict'),{groupRecords}=require('../record-history.js');
const row=(recordId,studentName,savedAt,extra={})=>({recordId,studentName,savedAt,...extra});
test('groups same display name, newest version first, without mutating records or mixing payloads',()=>{
 const records=[row('a','검증학생','2026-10-01',{payload:{studentId:'one'}}),row('b','다른학생','2026-10-05'),row('c','검증학생','2026-10-09',{payload:{studentId:'two'}})];
 const before=JSON.stringify(records),groups=groupRecords(records);
 assert.equal(groups.length,2);assert.deepEqual(groups[0].records.map(r=>r.recordId),['c','a']);
 assert.equal(groups[0].records[0].payload.studentId,'two');assert.equal(groups[0].records[1].payload.studentId,'one');
 assert.equal(JSON.stringify(records),before);assert.equal(groups[1].name,'다른학생');
});
test('equal timestamps remain distinct versions and unnamed records stay separate',()=>{
 const records=[row('a',' 검증학생 ','2026-10-09'),row('b','검증학생','2026-10-09'),row('c','',''),row('d','','')];
 const groups=groupRecords(records);assert.equal(groups.length,3);assert.deepEqual(groups[0].records.map(r=>r.recordId),['a','b']);
 assert.deepEqual(groupRecords([]),[]);
});
test('unicode names normalize without collapsing meaningful name distinctions',()=>{
 const groups=groupRecords([row('a','가학생',''),row('b','가학생'.normalize('NFD'),''),row('c','가학생b','')]);
 assert.equal(groups.length,2);assert.equal(groups[0].records.length,2);
});

const {sameStudentMonth,validate}=require('../record-history.js');
const payload={studentName:'검증 학생',studentId:'a',targetYear:2026,targetMonth:10,currentTab:'progress'};
const saved=row('v1',payload.studentName,'2026-10-08T12:00:00Z',{...payload,payload,totalText:'123,000원'});
test('only the same student and billing month may overwrite a version',()=>{
 assert.equal(sameStudentMonth(payload,{...payload,targetMonth:'10'}),true);
 for(const different of [{studentId:'b'},{studentId:''},{studentName:'다른 학생'},{targetMonth:9},{targetYear:2027}]){
  assert.equal(sameStudentMonth(payload,{...payload,...different}),false);
 }
});
test('reading and applying versions reject missing, stale and mismatched snapshots',()=>{
 const summary={...saved,payload:null};
 assert.doesNotThrow(()=>validate({...saved,savedAt:'2026-10-08T21:00:00+09:00'},'v1',summary));
 for(const different of [{recordId:'v2'},{savedAt:'2026-10-09'},{totalText:'90,000원'},{payload:null},{payload:{}},
  {payload:{...payload,studentName:'다른 학생'}},{payload:{...payload,targetYear:2027}},{payload:{...payload,studentId:'b'}}]){
  assert.throws(()=>validate({...saved,...different},'v1',saved));
 }
});
