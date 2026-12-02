import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const input=resolve(import.meta.dirname,'../../catalog/apps.json');
const output=resolve(import.meta.dirname,'../src/catalog.generated.json');
const catalog=JSON.parse(readFileSync(input,'utf8'));
const mobileApps=catalog.filter(app=>app.os.includes('android')||app.os.includes('ios'));
writeFileSync(output,JSON.stringify(mobileApps,null,2)+'\n');
console.log(`Mobile catalog synchronized: ${mobileApps.length}`);
