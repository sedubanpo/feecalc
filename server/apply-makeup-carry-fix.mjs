// Narrow backport from the verified intranetApi 00198-zor deployment.
// Never copy the full working-tree bundle into the calculator deployment.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const [dir,intranetDir]=process.argv.slice(2);
if(!dir||!intranetDir)throw Error('Verified calculator and intranet deployment directories required');
const hash=value=>createHash('sha256').update(value).digest('hex');
const file=path.join(dir,'feecalcBilling.generated.js');
let source=fs.readFileSync(file,'utf8');
const originalHash=hash(source);
if(originalHash!=='db958a0f63b600c7619ba21d12d42819376441fdc7c0e9601e277e3ce53c8961')throw Error('Unexpected calculator baseline; review before applying');
const intranet=fs.readFileSync(path.join(intranetDir,'feecalcBilling.generated.js'),'utf8');
const helper=intranet.slice(intranet.indexOf('function makeupRateRecommendations('),intranet.indexOf('function applyReviewedBaseRates('));
if(hash(helper)!=='d418e5aa0ccd7eb632d1ece1bfed91c865de282754fedbe2c3dd9802fdb4fb87')throw Error('Unexpected intranet makeup rules; review before applying');
function replaceOnce(before,after){
 if(source.split(before).length!==2)throw Error('Unexpected calculator source layout');
 source=source.replace(before,after);
}
// Reuse confirmed course prices with the same exclusions as the live intranet.
replaceOnce('function applyReviewedBaseRates(',helper+'function applyReviewedBaseRates(');
replaceOnce('lessons: applyReviewedBaseRates(automaticCourseFees(',
 'lessons: applyReviewedBaseRates(applyMakeupRates(automaticCourseFees(');
replaceOnce('    }), studentId, month)\n  };\n}\nfunction removeFeeProjection(',
 '    }), studentId, month, scopedAssignments, defaults), studentId, month)\n  };\n}\nfunction removeFeeProjection(');
replaceOnce('const entered = l.rateOverride !== void 0 && l.rate === l.rateOverride || l.feeProjection?.sourceType === "daily-fee-override";',
 'const entered = l.feeProjection?.sourceType === "makeup-course-rate" || l.rateOverride !== void 0 && l.rate === l.rateOverride || l.feeProjection?.sourceType === "daily-fee-override";');
source=source.replace(/\nexport const billingModelVersion = "[a-f0-9]+";\n?$/,'');
const modelVersion=hash(source);
fs.writeFileSync(file,source+'\nexport const billingModelVersion = "'+modelVersion+'";\n');
console.log(JSON.stringify({originalHash,helperHash:hash(helper),modelVersion,fileHash:hash(fs.readFileSync(file))}));
