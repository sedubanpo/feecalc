(function(){
    const clone=value=>JSON.parse(JSON.stringify(value));
    const fingerprint=(payload,total)=>FeeNoticeRecordCore.content(payload,total,ProgressCore,progressToday());
    let pending=null,pendingKey='',retry=null;
    function status(message,tone='info'){
        let host=document.getElementById('noticeRecordStatus');
        if(!host){
            const tools=document.getElementById('noticeTools');if(!tools)return;
            const hint=document.createElement('p');hint.className='notice-record-hint';hint.textContent='이미지 저장·복사, 텍스트 복사 시 새 기록을 자동 저장합니다. 같은 수강료 내역은 한 번만 저장됩니다.';
            host=document.createElement('p');host.id='noticeRecordStatus';host.setAttribute('role','status');host.setAttribute('aria-live','polite');
            const button=document.createElement('button');button.type='button';button.id='noticeRecordRetry';button.hidden=true;button.textContent='기록 저장 재시도';button.onclick=()=>{if(retry)save(retry);};tools.prepend(hint,host,button);
        }
        host.dataset.tone=tone;host.textContent=message;
        document.getElementById('noticeRecordRetry').hidden=tone!=='error'||!retry;
    }
    function capture(){
        const payload=clone(collectCalculatorState()),total=document.getElementById('dispTotal')?.innerText||'0원';
        return {payload,total,epoch:staffAuthEpoch,key:fingerprint(payload,total)};
    }
    function isCurrent(item){return item.epoch===staffAuthEpoch&&item.key===fingerprint(collectCalculatorState(),document.getElementById('dispTotal')?.innerText||'0원');}
    async function save(item){
        if(pending){const previous=pending,key=pendingKey;await previous;if(key===item.epoch+'|'+item.key)return previous;return save(item);}
        pendingKey=item.epoch+'|'+item.key;
        pending=Promise.resolve().then(async()=>{
            try{
                if(!isCurrent(item)){retry=null;throw Error('계산 내용이나 로그인 상태가 바뀌었습니다. 현재 안내서를 다시 복사·저장해 주세요.');}
                retry=item;status('안내서 기록을 저장하고 있습니다.');
                const result=await saveServerRecord('insert',{snapshot:item.payload,totalText:item.total,expectedEpoch:item.epoch,automatic:true});
                if(!result?.recordId)throw Error(result?.error||'기록을 저장하지 못했습니다. 최신 수업과 금액을 확인한 뒤 다시 시도해 주세요.');
                retry=null;status(result.duplicate?'같은 수강료 내역이 이미 저장되어 있습니다. 중복 기록을 만들지 않았습니다.':'안내서의 수강료 내역을 새 기록으로 저장했습니다.','success');
                return result;
            }catch(error){status('출력 후 기록 저장 미완료 · '+error.message,'error');return {error:error.message};}
            finally{pending=null;}
        });return pending;
    }
    // Serialize saves across same-origin tabs as well as rapid clicks. The server
    // list is checked under the lock, so a subsequent export sees the first save.
    const original=window.saveServerRecord;
    window.saveServerRecord=function(mode='insert',options={}){
        const item=options.snapshot?{payload:options.snapshot,total:options.totalText,epoch:options.expectedEpoch,key:fingerprint(options.snapshot,options.totalText)}:capture();
        const run=()=>{
            if(!isCurrent(item))return {error:'저장 대기 중 계산 내용이 바뀌었습니다. 다시 저장해 주세요.'};
            return original(mode,{...options,snapshot:item.payload,totalText:item.total,expectedEpoch:item.epoch});
        };
        return navigator.locks?.request?navigator.locks.request('feecalc-record-save',run):run();
    };
    window.FeeNoticeRecords={capture,save,status};
    const oldLoad=window.onload;window.onload=async function(...args){const result=await oldLoad?.apply(this,args);status('');return result;};
})();
