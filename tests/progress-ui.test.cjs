const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../progress-ui.js'),'utf8');
test('saved past-month refresh replaces deleted lessons and stops automatic forecasts without erasing local drafts',async()=>{
 const core=require('../progress-core.js'),lesson=(id,date,amount)=>({id,date,amount,minutes:180,className:'수학-개별-검증',teacher:'검증',start:'18:00',end:'21:00',kind:'regular'});
 const snapshot={studentId:'qa',month:'2026-09',lessons:[lesson('math','2026-09-23',87500)]};
 const context=vm.createContext({FeeFinancialAuto:{begin:()=>({}),sync:async()=>true,fail:()=>{},issue:()=>'',ready:()=>true},document:{dispatchEvent:()=>{}},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},FeeDiscount:require('../discount-core.js'),ProgressCore:core,progressRequest:0,progressLoading:false,progressVerified:true,progressStatus:'',staffAuthEpoch:1,progressState:{snapshot:{...snapshot,lessons:[...snapshot.lessons,lesson('deleted','2026-09-15',87500)]},mode:'auto',cutoff:'2026-09-29',endDate:'2026-09-30',excluded:['keep'],manual:[],temporary:[lesson('local:keep','2026-09-25',0)],edits:[],removedActual:[]},matchedStudent:()=>({id:'qa'}),progressMonth:()=>'2026-09',isServerConfigured:()=>true,progressBound:()=>true,progressToday:()=>'2026-10-03',renderProgress:()=>{},getSupabaseClient:()=>({rpc:async()=>({data:snapshot})})});
 vm.runInContext(source.slice(source.indexOf('let progressResultCache'),source.indexOf('const progressButton')),context);
 vm.runInContext(source.slice(source.indexOf('async function loadProgressLessons'),source.indexOf('function setProgressMode')),context);
 await context.loadProgressLessons({preserveForecast:true});assert.equal(context.progressState.snapshot.lessons.length,1);assert.equal(context.progressState.excluded[0],'keep');assert.equal(context.progressState.temporary.length,1);
 const r=context.progressResult();assert.equal(r.actualAmount,87500);assert.equal(r.predicted.length,1);assert.equal(r.predicted[0].temporary,true);assert.equal(r.automaticForecastEnded,true);assert.equal(context.progressReady(),true);
 context.getSupabaseClient=()=>({rpc:async()=>({error:{message:'offline'}})});await context.loadProgressLessons({preserveForecast:true});assert.equal(context.progressReady(),false);assert.equal(context.progressState.snapshot.lessons.length,1);
});
test('restored old snapshot refresh advances Sep10 to Sep15 and preserves end and exclusions',async()=>{
 const context=vm.createContext({FeeFinancialAuto:{begin:()=>({}),sync:async()=>true,fail:()=>{},issue:()=>'',ready:()=>true},document:{dispatchEvent:()=>{}},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},FeeDiscount:require('../discount-core.js'),progressRequest:0,progressLoading:false,progressVerified:false,progressStatus:'',staffAuthEpoch:1,progressState:{snapshot:{},mode:'auto',cutoff:'2026-09-10',endDate:'2026-09-20',excluded:['x'],manual:[]},matchedStudent:()=>({id:'qa'}),progressMonth:()=>'2026-09',isServerConfigured:()=>true,progressBound:()=>true,progressToday:()=>'2026-09-16',renderProgress:()=>{},ProgressCore:{preserveSessionDraft:x=>x,validMonth:()=>true,validateSnapshot:x=>x,defaultCutoff:()=> '2026-09-15',monthEnd:()=> '2026-09-30'},getSupabaseClient:()=>({rpc:async()=>({data:{studentId:'qa',month:'2026-09',lessons:[{date:'2026-09-15'}]}})})});
 vm.runInContext(source.slice(source.indexOf('async function loadProgressLessons'),source.indexOf('function setProgressMode')),context);
 await context.loadProgressLessons({preserveForecast:true});assert.equal(context.progressState.cutoff,'2026-09-15');assert.equal(context.progressState.endDate,'2026-09-20');assert.equal(context.progressState.excluded[0],'x');assert.equal(context.progressVerified,true);
 context.progressVerified=false;context.getSupabaseClient=()=>({rpc:async()=>({error:{message:'offline'}})});await context.loadProgressLessons({preserveForecast:true});assert.equal(context.progressVerified,false);assert.match(context.progressStatus,/offline/);assert.equal(context.progressState.snapshot.lessons.length,1);
});
test('legacy restore defaults end to month end and requires refresh before export',()=>{
 const core=require('../progress-core.js'),snapshot={studentId:'qa',month:'2026-09',lessons:[]};
 const context=vm.createContext({FeeFinancialAuto:{begin:()=>({}),sync:async()=>true,fail:()=>{},issue:()=>'',ready:()=>true},document:{dispatchEvent:()=>{}},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},FeeDiscount:require('../discount-core.js'),ProgressCore:core,applyCalculatorState:()=>{},renderProgress:()=>{},progressRequest:0});
 vm.runInContext(source.slice(source.indexOf('const progressOriginalApply'),source.indexOf('const progressOriginalClear')),context);
 context.applyCalculatorState({studentId:'qa',targetYear:2026,targetMonth:9,progress:{snapshot,cutoff:'2026-09-10'}});
 assert.equal(context.progressState.endDate,'2026-09-30');assert.equal(context.progressRefreshPending,true);assert.equal(context.progressVerified,false);
 assert.throws(()=>context.applyCalculatorState({studentId:'qa',targetYear:2026,targetMonth:9,progress:{snapshot,cutoff:'2026-09-10',endDate:'2026-09-09'}}));
});
test('compact receipt groups subject/teacher across actual and forecast, preserving types and totals',()=>{
 const context=vm.createContext({FeeFinancialAuto:{begin:()=>({}),sync:async()=>true,fail:()=>{},issue:()=>'',ready:()=>true},document:{dispatchEvent:()=>{}},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},FeeDiscount:require('../discount-core.js'),parseSubjectInfo:name=>({mainName:name.split('-')[0],type:name.split('-')[1]})});
 vm.runInContext(source.slice(source.indexOf('function groupProgressReceipt'),source.indexOf('function renderProgressReceipt')),context);
 const row=(predicted,extra={})=>({className:'국어-개별-2h',teacher:'검증',minutes:120,amount:62500,kind:'regular',date:'2026-09-10',predicted,...extra});
 const groups=context.groupProgressReceipt([row(false),row(true),row(false,{kind:'absence',minutes:0,amount:0}),row(true,{className:'국어-1:1-2h',amount:200000})]);
 assert.equal(groups.length,1);assert.equal(groups[0].teachers.length,1);
 const group=groups[0].teachers[0];assert.equal(group.total,325000);assert.equal(group.variants.size,3);
 assert.equal([...group.variants.values()][0].count,2);assert.equal([...group.variants.values()][0].predicted,1);
});
test('progress message retains offsetting named adjustments and manual provenance',()=>{
 const adjustments=[{label:'8월 이월금',amount:-50000},{label:'8월 초과금',amount:50000}];
 const context=vm.createContext({FeeFinancialAuto:{begin:()=>({}),sync:async()=>true,fail:()=>{},issue:()=>'',ready:()=>true},document:{dispatchEvent:()=>{}},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},FeeDiscount:require('../discount-core.js'),FeeNoticeTotals:require('../notice-totals.js'),collectAdjustmentItems:()=>adjustments,getCurrentStudentName:()=>'검증학생',progressEl:()=>({value:9}),buildPaymentGuideText:()=>'결제링크 안내',progressMoney:n=>n.toLocaleString('ko-KR')+'원',buildAdjustmentMessageLines:items=>items.map(x=>`${x.label}: ${x.amount.toLocaleString('ko-KR')}원`),getAdjustmentTotal:items=>items.reduce((s,x)=>s+x.amount,0),progressState:{cutoff:'2026-09-15',mode:'manual'}});
 vm.runInContext(source.slice(source.indexOf('function buildProgressMessage'),source.indexOf('const progressOriginalSwitch')),context);
 const text=context.buildProgressMessage({actual:[{}],predicted:[{}],actualAmount:100000,predictedAmount:50000},150000,{amount:0});
 assert.match(text,/8월 이월금: -50,000원/);assert.match(text,/8월 초과금: 50,000원/);assert.match(text,/조정 합계: 0원/);assert.match(text,/선택한 날짜/);assert.doesNotMatch(text,/할인/);
 const discounted=context.buildProgressMessage({actual:[{}],predicted:[{}],actualAmount:100000,predictedAmount:50000},135000,{amount:15000,rate:10});
 assert.match(discounted,/추가 할인: −15,000원 \(10%\)/);
 assert.match(discounted,/결제링크 안내/);
 for(const total of [0,-5000]){
  const message=context.buildProgressMessage({actual:[{}],predicted:[],actualAmount:0,predictedAmount:0},total,{amount:0});
  assert.doesNotMatch(message,/결제링크|납부액: -/);
  assert.match(message,/추가로 납부하실 금액은 없습니다/);
 }
 const imported=context.buildProgressMessage({actual:[{amount:70000,discountParts:[{base:100000,amount:70000,percent:30,special:false}]}],predicted:[],actualAmount:70000,predictedAmount:0},70000,{amount:0,rate:0});
 assert.match(imported,/인트라넷 30% 할인 반영/);assert.doesNotMatch(imported,/추가 할인/);
});
test('legacy and modern class names share compact details without repeating teacher',()=>{
 const context=vm.createContext({FeeFinancialAuto:{begin:()=>({}),sync:async()=>true,fail:()=>{},issue:()=>'',ready:()=>true},document:{dispatchEvent:()=>{}},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},FeeDiscount:require('../discount-core.js'),parseSubjectInfo:name=>({mainName:name.split('-')[0],type:'김경석'})});
 vm.runInContext(source.slice(source.indexOf('function groupProgressReceipt'),source.indexOf('function renderProgressReceipt')),context);
 const row=className=>({className,teacher:'김경석',minutes:120,amount:220000,kind:'regular',date:'2026-09-12'});
 const group=context.groupProgressReceipt([row('국어-1:1(김경석)-1h'),row('국어-1:1-김경석')])[0].teachers[0];
 assert.equal(group.variants.size,1);assert.equal([...group.variants.values()][0].type,'1:1');assert.equal([...group.variants.values()][0].count,2);assert.equal(group.total,440000);
});
test('month invalidation settles before the first fetch request token',async()=>{
 const context=vm.createContext({FeeFinancialAuto:{begin:()=>({}),sync:async()=>true,fail:()=>{},issue:()=>'',ready:()=>true},document:{dispatchEvent:()=>{}},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},FeeDiscount:require('../discount-core.js'),progressRequest:0,progressLoading:false,progressStatus:'',staffAuthEpoch:1,progressState:{mode:'auto'},matchedStudent:()=>({id:'qa'}),progressMonth:()=>'2026-10',isServerConfigured:()=>true,progressBound:()=>false,progressToday:()=>'2026-09-16',ProgressCore:require('../progress-core.js'),getSupabaseClient:()=>({rpc:async(_,p)=>({data:{studentId:'qa',month:p.p_month,lessons:[]}})})});
 let first=true;context.renderProgress=()=>{if(first){first=false;context.progressRequest++;context.progressLoading=false;}};
 vm.runInContext(source.slice(source.indexOf('async function loadProgressLessons'),source.indexOf('function setProgressMode')),context);
 await context.loadProgressLessons();assert.equal(context.progressState.snapshot.month,'2026-10');assert.equal(context.progressLoading,false);assert.match(context.progressStatus,/입력 수업이 없습니다/);
});
test('same-user auth retry preserves forecast; sign-out clears it',async()=>{
 const context=vm.createContext({FeeFinancialAuto:{begin:()=>({}),sync:async()=>true,fail:()=>{},issue:()=>'',ready:()=>true},document:{dispatchEvent:()=>{}},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},FeeDiscount:require('../discount-core.js'),handleStaffAuthState:async()=>{},previousStaffUid:'one',progressRequest:0,progressLoading:false,progressState:{snapshot:{studentId:'qa'},manual:[{date:'2026-09-21'}]}});
 vm.runInContext(source.slice(source.indexOf('const progressOriginalAuth'),source.indexOf('const progressOriginalSaveUi')),context);
 await context.handleStaffAuthState({state:'pending',user:{uid:'one'}});assert.equal(context.progressState.manual.length,1);
 await context.handleStaffAuthState({state:'signed-out',user:null});assert.equal(context.progressState.snapshot,null);
});

test('two-month basis fetch is atomic, student-bound and preserves prior manual dates',async()=>{
 const core=require('../progress-core.js'),basis={studentId:'qa',month:'2026-09',lessons:[{id:'old',date:'2026-09-24',className:'국어',teacher:'검증',start:'16:00',end:'18:00',minutes:120,amount:60000,kind:'regular'}]},snapshot={studentId:'qa',month:'2026-10',lessons:[]};
 const old={snapshot,basis:[basis],mode:'manual',cutoff:'2026-10-01',manual:[{templateId:'basis:2026-09:old',date:'2026-10-08'}],excluded:[],temporary:[],edits:[],removedActual:[]},calls=[];
 const context=vm.createContext({FeeFinancialAuto:{begin:()=>({}),sync:async()=>true,fail:()=>{},issue:()=>'',ready:()=>true},document:{dispatchEvent:()=>{}},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},FeeDiscount:require('../discount-core.js'),ProgressCore:core,progressRequest:0,progressLoading:false,progressVerified:true,progressStatus:'',staffAuthEpoch:1,progressState:old,matchedStudent:()=>({id:'qa'}),progressMonth:()=>'2026-10',isServerConfigured:()=>true,progressBound:()=>true,progressToday:()=>'2026-10-04',renderProgress:()=>{},getSupabaseClient:()=>({rpc:async(_,p)=>{calls.push(p);return {data:p.p_month==='2026-10'?snapshot:basis};}})});
 vm.runInContext(source.slice(source.indexOf('async function loadProgressLessons'),source.indexOf('function setProgressMode')),context);
 await context.loadProgressLessons({preserveForecast:true,withBasis:true});assert.equal(calls.length,2);assert.equal(context.progressVerified,true);assert.equal(core.calculate(context.progressState).predictedAmount,60000);
 const before=JSON.stringify(context.progressState);context.getSupabaseClient=()=>({rpc:async(_,p)=>({data:p.p_month==='2026-10'?snapshot:{...basis,studentId:'other'}})});
 await context.loadProgressLessons({preserveForecast:true,withBasis:true});assert.equal(context.progressVerified,false);assert.equal(JSON.stringify(context.progressState),before);assert.match(context.progressStatus,/학생·월/);
});
test('explicit date edits keep the end unless cutoff passes it',()=>{
 const context=vm.createContext({FeeFinancialAuto:{begin:()=>({}),sync:async()=>true,fail:()=>{},issue:()=>'',ready:()=>true},ProgressCore:require('../progress-core.js'),progressState:{cutoff:'2026-10-01',endDate:'2026-10-31'},progressMonth:()=>'2026-10',renderProgress:()=>{}});
 vm.runInContext(source.slice(source.indexOf('function setProgressCutoff'),source.indexOf('function toggleProgressDate')),context);
 context.setProgressCutoff('2026-10-26');assert.equal(context.progressState.endDate,'2026-10-31');assert.equal(context.progressState.rangeExplicit,true);
 context.setProgressEnd('2026-10-28');context.setProgressCutoff('2026-10-29');assert.equal(context.progressState.endDate,'2026-10-29');
});

function emptyMonthContext(rpc,month='2026-12') {
 const core=require('../progress-core.js');
 const c=vm.createContext({FeeFinancialAuto:{begin:()=>({}),sync:async()=>true,fail:()=>{},issue:()=>'',ready:()=>true},document:{dispatchEvent:()=>{}},CustomEvent:class{},ProgressCore:core,progressRequest:0,progressLoading:false,progressVerified:false,progressStatus:'',staffAuthEpoch:1,progressState:{mode:'auto'},matchedStudent:()=>({id:'qa'}),progressMonth:()=>month,isServerConfigured:()=>true,progressBound:()=>false,progressToday:()=>month+'-02',renderProgress:()=>{},getSupabaseClient:()=>({rpc})});
 vm.runInContext(source.slice(source.indexOf('async function loadProgressLessons'),source.indexOf('function setProgressMode')),c);return c;
}
const priorLesson={id:'prior',date:'2026-11-30',className:'영어-개별-검증',teacher:'검증',start:'18:00',end:'21:00',minutes:180,amount:87500,kind:'regular'};
test('empty month automatically loads prior templates, opens manual dates including day one, and charges only selected dates',async()=>{
 const calls=[],c=emptyMonthContext(async(_,p)=>{calls.push(p.p_month);return {data:{studentId:'qa',month:p.p_month,lessons:p.p_month==='2026-11'?[priorLesson]:[]}};});
 await c.loadProgressLessons();assert.deepEqual(calls,['2026-12','2026-11']);assert.equal(c.progressVerified,true);assert.equal(c.progressState.mode,'manual');assert.equal(c.progressState.rangeExplicit,true);
 let result=c.ProgressCore.calculate(c.progressState,'2026-12-02');assert.equal(result.actual.length,0);assert.equal(result.predictedAmount,0);assert.equal(result.templates.length,1);
 c.progressState.manual.push({templateId:result.templates[0].id,date:'2026-12-01'});result=c.ProgressCore.calculate(c.progressState,'2026-12-02');assert.equal(result.predictedAmount,87500);assert.equal(result.predicted[0].date,'2026-12-01');assert.equal(c.progressState.basis[0].lessons[0].date,'2026-11-30');
});
test('nonempty month does not fetch prior month automatically',async()=>{
 const calls=[],c=emptyMonthContext(async(_,p)=>{calls.push(p.p_month);return {data:{studentId:'qa',month:p.p_month,lessons:[{...priorLesson,date:'2026-12-01'}]}};});
 await c.loadProgressLessons();assert.deepEqual(calls,['2026-12']);assert.equal(c.progressState.mode,'auto');
});
test('empty January fetches December and reports both empty months',async()=>{
 const calls=[],c=emptyMonthContext(async(_,p)=>{calls.push(p.p_month);return {data:{studentId:'qa',month:p.p_month,lessons:[]}};},'2027-01');
 await c.loadProgressLessons();assert.deepEqual(calls,['2027-01','2026-12']);assert.equal(c.progressVerified,true);assert.match(c.progressStatus,/모두 입력 수업이 없습니다/);
});
for(const problem of ['network','identity','stale'])test(`fallback ${problem} cannot approve or replace current draft`,async()=>{
 let c;c=emptyMonthContext(async(_,p)=>{if(p.p_month==='2026-12')return {data:{studentId:'qa',month:p.p_month,lessons:[]}};
 if(problem==='network')return {error:{message:'조회 실패'}};
 if(problem==='stale'){c.progressRequest++;c.progressLoading=false;}
 return {data:{studentId:problem==='identity'?'other':'qa',month:p.p_month,lessons:[priorLesson]}};});
 await c.loadProgressLessons();assert.equal(c.progressVerified,false);assert.equal(c.progressState.snapshot,undefined);
});
