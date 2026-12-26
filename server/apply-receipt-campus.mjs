// Patch a separate, verified feeCalculatorApi source tree, never the live intranet tree.
// The intranet contract is the authority. Do not infer a campus from the student,
// label, payment method or a prefix, and do not import unrelated intranet edits.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {campusRule} from './receipt-campus-rule.mjs';
const [dir,reference,flag]=process.argv.slice(2);
if(!dir||!reference||flag&&flag!=='--check'||fs.realpathSync(dir)===fs.realpathSync(reference)){
 throw Error('Usage: node server/apply-receipt-campus.mjs CALCULATOR_SOURCE INTRANET_SOURCE [--check]');
}
const read=(root,name)=>fs.readFileSync(path.join(root,name),'utf8');
const digest=s=>createHash('sha256').update(s).digest('hex');
const original=read(dir,'contracts.js'),official=read(reference,'contracts.js');
const paymentContract=s=>{
 const begin=s.indexOf('export function deskPayment(');
 const end=s.indexOf('\n}',begin);
 if(begin<0||end<0)throw Error('Cannot locate deskPayment');
 return s.slice(begin,end+2);
};
const changes=[];
function replace(name,beforeHash,oldText,newText){
 const current=read(dir,name);
 if(current.includes(newText))return current;
 if(flag==='--check'||digest(current)!==beforeHash||current.split(oldText).length!==2)
  throw Error('Review unexpected source or missing receipt metadata in '+name);
 const patched=current.replace(oldText,newText);
 changes.push([name,patched]);return patched;
}
let candidate=original;
if(paymentContract(original)!==paymentContract(official)){
 if(flag==='--check')throw Error('Receipt validation drift between feeCalculatorApi and intranetApi');
 if(digest(official)!=='21a5ea336d8daa5e9aee56cc1fefa88c6ab7a0f652bc984d31e7d1ec0f074e9f')
  throw Error('Unreviewed intranet contract. Compare the two deployed sources first.');
 candidate=replace('contracts.js','7dfe52da19bb0b8b34b8ef26f43afc998fcb49adbe4c84bd030fef1b72066acd',
   campusRule.replace('"반포2", ',''),campusRule);
}
if(paymentContract(candidate)!==paymentContract(official))throw Error('Desk receipt rules differ.');
replace('feecalcFinancialSources.js','40197ed43f0d59582b1ec749ef6bb74adc0853f3d72eb6e61e79857020d05ccf',
 'date:text(p.date),method:text(p.paymentType)','date:text(p.date),campus:text(p.campus),method:text(p.paymentType)');
replace('feecalcMonthlyHistory.js','da50a39f5144181f68e3e17dd53510d13a1f824cec4af72825f94f7f382bd953',
 '({id,amount,date,label,blocked})=>({id,amount,date,label,blocked})',
 '({id,amount,date,campus,label,blocked})=>({id,amount,date,campus,label,blocked})');
for(const [name,source] of changes)fs.writeFileSync(path.join(dir,name),source);
console.log('Calculator and intranet receipt rules agree. Updated files:',changes.map(([name])=>name));
