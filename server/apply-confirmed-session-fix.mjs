// Backport only the confirmed split-session tariff rule from intranetApi 00198-zor.
// Start with the downloaded feeCalculatorApi 00048-gep source, not a working tree.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const [dir,intranetDir]=process.argv.slice(2);
if(!dir||!intranetDir)throw Error('Verified calculator and intranet deployment directories required');
const hash=value=>createHash('sha256').update(value).digest('hex');
const file=path.join(dir,'feecalcBilling.generated.js');
let source=fs.readFileSync(file,'utf8');
const originalHash=hash(source);
if(originalHash!=='9ed034f231279c3dab407a0d18dad7a07b3df7465c9e17a517c135c5b92edb3c')throw Error('Unexpected calculator baseline; review before applying');
const intranet=fs.readFileSync(path.join(intranetDir,'feecalcBilling.generated.js'),'utf8');
const helper=intranet.slice(intranet.indexOf('function standardMinutes('),intranet.indexOf('function applySessionFees('));
if(hash(helper)!=='e82dc90f1eada1929203843d2e2aa0307a1713d8690c0fbd87feda7a285d50c9')throw Error('Unexpected intranet session rules; review before applying');
function replaceOnce(before,after){
 if(source.split(before).length!==2)throw Error('Unexpected calculator source layout');
 source=source.replace(before,after);
}
replaceOnce('function applySessionFees(',helper+'function applySessionFees(');
replaceOnce('return fillSplitCancellationFees(rows.map((l) => replacements.get(l.id) || l), saved);',
 'return fillSplitCancellationFees(fillConfirmedGroupRates(rows.map((l) => replacements.get(l.id) || l), sessions, saved), saved);');
source=source.replace(/\nexport const billingModelVersion = "[a-f0-9]+";\n?$/,'');
const modelVersion=hash(source);
fs.writeFileSync(file,source+'\nexport const billingModelVersion = "'+modelVersion+'";\n');
console.log(JSON.stringify({originalHash,helperHash:hash(helper),modelVersion,fileHash:hash(fs.readFileSync(file))}));
