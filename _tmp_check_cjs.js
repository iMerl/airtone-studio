const fs = require('fs');
const c = fs.readFileSync('packages/shared/dist/index.cjs','utf8');
const lines = c.split(/\n/);
console.log('NEWLINE LINES (split n)=', lines.length, 'ACTUAL CHARS=', c.length);
let imp = 0, exp = 0;
for (let i=0;i<c.length-20;i++){
  if (c[i]===';' && c.slice(i+1,i+20).startsWith('import{z')) imp++;
  if (c[i]===')' && c[i+1]===';' && c.slice(i+2,i+10)==='export{') exp++;
}
const imAll = (c.match(/import\{[^}]+\}from"[^"]+"/g) || []);
const exAll = (c.match(/^export\{[^}]+\}/gm) || []);
console.log('Regex imports count =', imAll.length, ' first 3:', imAll.slice(0,3));
console.log('Regex exports count =', exAll.length, ' first 1:', exAll.slice(0,1));
console.log('First 300 chars:', c.slice(0,300));
