import {fixture,payment} from './monthly-history/fixture.mjs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const dir=process.env.FEE_HISTORY_SERVER_DIR;
if(!dir)throw Error('Set FEE_HISTORY_SERVER_DIR to the verified feeCalculatorApi source');
export const load=name=>import(pathToFileURL(path.resolve(dir,name)));
const {hash}=await load('contracts.js');

export const receipt=(business,patch={})=>payment('link',{
 business,sourceMonth:'26-12',sourceDueMonth:'26-12s',paidAt:'2026-12-23',amount:-937500,
 source:'desk_portal_payment_link',paymentType:'결제링크',itemName:'결제링크',entryKind:'payment',
 countsAsPayment:true,importOriginalPaidAt:'2026-12-23 12:00:00',importEventType:'결제',...patch
});
export function record(payments,charges=975000,periods={'2026-12':{opening:{amount:0}}}){
 const lesson={id:'lesson',studentId:'one',date:'2026-12-18',className:'수학-개별-검증',teacher:'검증',
  kind:'regular',start:'17:00',end:'19:00',sourceMinutes:120,billMinutes:120,payMinutes:120,
  rate:charges,rateUnit:'perClass',reviewed:true,warnings:[],note:''};
 return fixture({periods,payments,documents:{'students/one':{name:'검증학생'},
  ['intranetStudentPeriods/'+hash('one|2026-12')]:{studentId:'one',month:'2026-12',lessons:[lesson]}}});
}
