// Both Synchro views use the student's dated lessons after calendar exceptions.
// Week numbers match CalendarWeeks in Synchro-S (Monday first, clipped to the month).
(function(root){
    const C=typeof module==='object'?require('./calendar-core.js'):root.FeeCalendarCore;
    const clock=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
    const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
    const overlap=(a,b)=>a.date===b.date&&a.start<b.end&&a.end>b.start;
    const text=v=>typeof v==='string'&&v.trim()&&v.length<=200;
    const printable=s=>s.trim().replace(/-/g,'‐').replace(/\(/g,'（').replace(/\)/g,'）');
    const duration=m=>[m>=60?Math.floor(m/60)+'시간':'',m%60?m%60+'분':''].filter(Boolean).join(' ');
    // Match the source's two summaries, including intersecting events pending review.
    // Its mini calendar counts shared minutes once, its monthly totals group by course.
    function scheduledMinutes(sorted,byCourse=false){
        const ends=new Map();
        let total=0;
        for(const row of sorted){
            const key=byCourse?JSON.stringify([row.date,row.course]):row.date;
            const end=minutes(row.end),previous=ends.get(key)||0;
            total+=Math.max(0,end-Math.max(previous,minutes(row.start)));
            ends.set(key,Math.max(end,previous));
        }
        return total;
    }
    function calendar(month,lessons){
        const offset=(C.weekday(month,1)+6)%7,last=C.daysInMonth(month);
        const weeks=Array.from({length:Math.ceil((last+offset)/7)},(_,i)=>({
            number:i+1,first:Math.max(1,i*7+1-offset),last:Math.min(last,(i+1)*7-offset),lessons:[]
        }));
        for(const row of lessons){
            const week=weeks[Math.floor((Number(row.date.slice(-2))-1+offset)/7)];
            row.week=week.number;
            week.lessons.push(row);
        }
        for(const w of weeks)w.minutes=scheduledMinutes(w.lessons);
        const scheduled=new Set(lessons.map(row=>Number(row.date.slice(-2))));
        return {weeks,monthMinutes:scheduledMinutes(lessons,true),emptyDays:Array.from({length:last},(_,i)=>i+1).filter(day=>!scheduled.has(day))};
    }
    function inPeriod(model,row){
        return model.mode==='month'||(model.mode==='week'&&model.selectedWeeks.has(row.week));
    }
    function periodLabel(source){
        if(source?.mode!=='week')return '월별 시간표';
        const weeks=Array.isArray(source.weeks)?source.weeks.filter(n=>Number.isInteger(n)&&n>0&&n<=6):[];
        return '주간 시간표'+(weeks.length?' '+weeks.join('·')+'주차':'');
    }
    function read(data,{studentId,month,tagId}){
        if(!studentId||data?.studentId!==studentId||data.month!==month||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))
            throw Error('조회한 학생 또는 계산 월이 일치하지 않습니다.');
        if(!Array.isArray(data.tags)||!data.tags.every(t=>text(t?.id)&&text(t.name))||new Set(data.tags.map(t=>t.id)).size!==data.tags.length)
            throw Error('시간표 태그를 확인할 수 없습니다.');
        if(data.chooseTag===true)return {tags:data.tags};
        const tag=data.tags.find(t=>t.id===data.tag?.id&&t.name===data.tag.name);
        if(!tag||(tagId&&tagId!==tag.id)||!Array.isArray(data.lessons))throw Error('선택한 시간표 태그의 수업을 다시 조회해 주세요.');
        // Same month naming conventions as Synchro-S tagMonth(). Generic tags remain selectable.
        const dated=tag.name.trim().match(/^#?\s*((?:19|20|21)?\d{2})\s*(?:년\s*[-./]?|[-./])\s*(0?[1-9]|1[0-2])\s*월?$/);
        if(dated&&((dated[1].length===2?'20':'')+dated[1]+'-'+dated[2].padStart(2,'0'))!==month)
            throw Error('시간표 태그와 계산 월이 일치하지 않습니다. 해당 월의 태그를 다시 선택하세요.');
        const groups=[],keys=new Map();
        const lessons=data.lessons.map(row=>{
            if(!text(row?.date)||row.date.slice(0,7)!==month||!/^20\d\d-\d\d-\d\d$/.test(row.date)||Number(row.date.slice(-2))<1||Number(row.date.slice(-2))>C.daysInMonth(month)
                ||!clock.test(row.start)||(!clock.test(row.end)&&row.end!=='24:00')||row.start>=row.end
                ||!['recurring','one_off','rescheduled','temporary'].includes(row.source)
                ||![row.subject,row.teacher,row.type].every(text))
                throw Error('수업 날짜·시각·과목·강사·유형 중 누락된 정보가 있습니다. 싱크로에스에서 확인해 주세요.');
            const length=minutes(row.end)-minutes(row.start);
            const subject=printable(row.subject),teacher=printable(row.teacher),type=printable(row.type).replace(/^개별$/,'개별정규');
            const key=JSON.stringify([subject,row.originalSubject||subject,row.teacherId,teacher,type,length]);
            if(!keys.has(key)){
                keys.set(key,groups.length);
                groups.push({subject,teacher,type,length,rate:'',rateMode:'perClass'});
            }
            const labels=[];
            if(row.changed||row.source==='rescheduled')labels.push('시간 변경');
            else if(row.holiday)labels.push('휴무일 예외');
            else if(row.source==='one_off')labels.push('일회성');
            else if(row.source==='temporary')labels.push('임시 수업');
            if(row.absence)labels.push('결석 표시');
            if(row.conflict)labels.push('충돌 확인');
            return {date:row.date,start:row.start,end:row.end,group:keys.get(key),course:[subject,row.teacherId||teacher],
                labels,review:!!(row.absence||row.conflict)};
        }).sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start)||a.end.localeCompare(b.end));
        for(const row of lessons){
            if(lessons.some(other=>row!==other&&overlap(row,other))){row.review=true;row.labels.push('시간 겹침');}
            row.selected=!row.review;
        }
        return {tags:data.tags,tag,groups,lessons,mode:'month',selectedWeeks:new Set(),...calendar(month,lessons)};
    }
    function charge(g){
        if(!['perHour','perClass'].includes(g.rateMode)||!/^\d{1,9}$/.test(String(g.rate)))return null;
        return C.lessonAmount(Number(g.rate),g.length/60,g.rateMode);
    }
    function calculate(model){
        const selected=model.lessons.filter(r=>r.selected&&inPeriod(model,r)),days=new Set(),used=new Set();
        let minutes=0,subtotal=0,missing=0;
        const rows=[];
        for(const row of selected){
            const g=model.groups[row.group],day=Number(row.date.slice(-2)),amount=charge(g);
            days.add(day);minutes+=g.length;
            if(amount===null&&!used.has(g))missing++;
            used.add(g);subtotal+=amount||0;
            // Each selection row holds one start/end override per date. Two non-overlapping
            // sessions with the same rate on the same day must occupy distinct rows.
            let bucket=rows.find(b=>b.group===row.group&&!b.dates.includes(day));
            if(!bucket){
                const hours=g.length/60;
                bucket={group:row.group,name:`${g.subject}-${g.type}(${g.teacher})-${hours}h`,hours,rate:Number(g.rate),rateMode:g.rateMode,dates:[],schedule:{overrides:{}}};
                rows.push(bucket);
            }
            bucket.dates.push(day);
            bucket.schedule.overrides[day]={start:row.start,end:row.end};
        }
        const issue=model.mode==='week'&&!model.selectedWeeks.size?'선납할 주를 선택하세요. 여러 주를 함께 선택할 수 있습니다.':
            !selected.length?'반영할 수업을 선택하세요.':
            selected.some((row,i)=>i>0&&overlap(row,selected[i-1]))?'시간이 겹치는 수업 중 한 회차만 선택하세요.':
            missing?`선택한 수업의 단가 ${missing}개를 입력하세요. 금액은 원 단위로 입력해 주세요.`:'';
        const weeks=[...new Set(selected.map(r=>r.week))];
        return {count:selected.length,days:days.size,minutes,weeks,subtotal:issue?null:subtotal,issue,rows:issue?[]:rows};
    }
    const api={read,charge,calculate,duration,inPeriod,periodLabel};
    if(typeof module==='object')module.exports=api;else root.FeeSynchroCore=api;
})(globalThis);
