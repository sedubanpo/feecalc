// Apply to a fresh, verified feeCalculatorApi deployment source only.
import fs from 'node:fs';
import path from 'node:path';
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
// Match intranetApi's deployed receipt contract (2026-12-04). A student's
// receipts may be collected at any known campus; unknown campuses stay blocked.
update('contracts.js',[
 ['  const linkLifecycleCandidate = row?.source === "desk_portal_payment_link";',
  '  const branch = String(row.business || "").trim().replace(/관$/, "");\n  const campus = ["반포", "세곡", "압구정", "대치"].includes(branch) ? branch + "관" : "";\n  const linkLifecycleCandidate = row?.source === "desk_portal_payment_link";'],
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
