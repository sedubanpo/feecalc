// Compare billable content, not fetch timestamps, UI options or transient row IDs.
(function(root){
    const sorted=value=>Array.isArray(value)?value.map(sorted).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorted(value[k])])):value;
    const pick=(value,keys)=>Object.fromEntries(keys.filter(k=>value?.[k]!==undefined).map(k=>[k,value[k]]));
    const clean=value=>Array.isArray(value)?value.map(clean):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).filter(([k])=>!['id','sourceIds','candidateKeys','fetchedAt','updatedAt','createdAt','fingerprint','sourceFingerprint','source','sourceMonth','origin','aliases','templateId'].includes(k)).map(([k,v])=>[k,clean(v)])):value;
    function adjustmentContent(row){
        const item=pick(row,['type','kind','label','amount']);
        // Equal totals may reopen differently when only one record holds an
        // explicit edit against the current verified balance.
        const source=row?.source;
        if(source?.provider==='intranet'&&Number.isFinite(source.editedAmount)&&source.editedAmount===row.amount){
            item.openingEdit=pick(source,['id','originalAmount','fingerprint']);
        }
        return item;
    }
    function content(payload,total,core=root.ProgressCore,today){
        const mode=payload.currentTab||'auto';
        const result={schema:1,studentId:payload.studentId||'',studentName:String(payload.studentName||'').trim(),year:Number(payload.targetYear),month:Number(payload.targetMonth),mode,total:String(total||'').replace(/[,\s]/g,''),discount:Number(payload.discountRate||0),adjustment:Number(payload.adjustment||0),adjustments:(payload.adjustmentItems||[]).map(adjustmentContent),siblingMode:!!payload.siblingMode,siblings:payload.siblingMode?payload.siblingRows||[]:[]};
        const rows={auto:'autoRows',select:'selectRows',manual:'manualRows',guide:'guideRows',first:'firstRows',history:'historyData',payment:'paymentRows',timetable:'ttRows',ai:'aiData'};
        if(mode==='progress'){
            if(!payload.progress?.snapshot||!core)throw Error('진행형 수업 정보를 확인할 수 없습니다. 다시 조회하세요.');
            const calculated=core.calculate(payload.progress,today);
            const keys=['date','className','teacher','start','end','minutes','amount','kind','predicted','temporary','discountParts'];
            result.lessons=[...calculated.actual,...calculated.predicted].map(r=>pick(r,keys));
        }else{
            result.rows=clean(payload[rows[mode]]||[]);
            if(['auto','select','first','timetable'].includes(mode))result.excludedDates=payload.excludedDates||[];
            if(mode==='select')Object.assign(result,pick(payload,['selectCutoffDay','selectCutoffExcludedDates']));
            if(['history','payment','ai'].includes(mode))result.sameDayCancel=!!payload.sameDayCancelAsAttendance?.[mode];
            if(mode==='timetable')result.placements=clean(payload.calendarWorkspace?.placements||[]);
        }
        return JSON.stringify(sorted(result));
    }
    async function findEquivalent({payload,total,client,map,check,core,today}){
        const key=content(payload,total,core,today);
        const response=await client.rpc('feecalc_search_records',{p_keyword:payload.studentName||'',p_limit:500});check();
        if(response.error)throw Error('기존 기록을 확인하지 못했습니다. 잠시 후 다시 저장해 주세요.');
        for(const raw of response.data||[]){
            const record=map(raw);
            if(record.studentName!==payload.studentName||Number(record.targetYear)!==Number(payload.targetYear)||Number(record.targetMonth)!==Number(payload.targetMonth)||record.currentTab!==(payload.currentTab||'auto'))continue;
            let saved=record.payload;
            if(!saved){
                const response=await client.rpc('feecalc_get_record',{p_record_id:record.recordId});check();
                if(response.error)throw Error('기존 기록의 상세 내역을 확인하지 못했습니다. 다시 시도해 주세요.');
                saved=(Array.isArray(response.data)?response.data[0]:response.data)?.payload;
                if(!saved)throw Error('기존 기록의 상세 내역을 확인하지 못했습니다. 다시 시도해 주세요.');
            }
            try{if(content(saved,record.totalText,core,today)===key)return record;}catch{/* Unsupported legacy payloads are not assumed equivalent. */}
        }
        return null;
    }
    const api={content,findEquivalent};
    if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.FeeNoticeRecordCore=api;
})(typeof window==='undefined'?{}:window);
