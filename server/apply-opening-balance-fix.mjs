// Apply to a fresh, verified feeCalculatorApi deployment source only.
import fs from 'node:fs';
import path from 'node:path';
import {campusRule} from './receipt-campus-rule.mjs';
const dir=process.argv[2];
if(!dir)throw Error('Verified deployment source directory required');
function update(name,changes){
 const file=path.join(dir,name);let source=fs.readFileSync(file,'utf8');
 for(const [before,after] of changes){
  if(source.includes(after))continue;
  if(source.split(before).length!==2)throw Error(`Unexpected ${name} source; review before applying`);
  source=source.replace(before,after);
 }
 fs.writeFileSync(file,source);
}
// Never insert a second mapping when replaying the legacy balance patch.
const contract=fs.readFileSync(path.join(dir,'contracts.js'),'utf8');
if(contract.includes('const branch = String(row.business')&&!contract.includes(campusRule))
 throw Error('Review receipt rules with apply-receipt-campus.mjs before the balance patch.');
const linkCheck='  const linkLifecycleCandidate = row?.source === "desk_portal_payment_link";';
update('contracts.js',[
 [linkCheck,campusRule+'\n'+linkCheck],
 ['        : !["반포", "반포관"].includes(row.business)','        : !campus'],
 ['    date: paid,\n    amount: Math.abs(amount),','    date: paid,\n    campus,\n    amount: Math.abs(amount),']
]);
// Expected data-review failures must reach the UI as actionable 409 responses,
// rather than being masked by the gateway as an unexpected 500 server error.
update('feecalcBalancePolicy.js',[
 ["import {projectBalanceMonth} from './feecalcBilling.generated.js';", "import {projectBalanceMonth,studentDeskExceptions} from './feecalcBilling.generated.js';"],
 [" // Keep absence segments in the session when determining its full-duration rate.",
  ` const reject=message=>{throw Object.assign(Error(message),{status:409});};
 const exceptions=studentDeskExceptions(desk,student.id);
 const names=new Set((desk.mappings||[]).filter(m=>m.studentId===student.id).map(m=>m.deskName));
 if(exceptions.length||!names.size)reject(\`\${month} 수납 연결을 확인하세요.\`);
 const reasons=[...new Set(desk.payments.filter(p=>names.has(p.studentName)&&p.blocked).map(p=>p.blocked))];
 if(reasons.length)reject(\`\${month} 수납 자료 확인 필요: \${reasons.join(' · ')}\`);
 // Keep absence segments in the session when determining its full-duration rate.`]
]);
console.log('Applied receipt campus parity and actionable balance validation.');
