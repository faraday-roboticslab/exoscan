// Vérifie que le moteur du navigateur (index.html) et celui du serveur (api/_engine.js) restent identiques.
import fs from 'node:fs';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const eng=fs.readFileSync(new URL('../api/_engine.js',import.meta.url),'utf8');
const norm=s=>s.replace(/\s+/g,'').replace(/;(?=[}\)])/g,'').replace(/;+/g,';');
function grab(src,name){
  const re=new RegExp('(?:async )?function '+name+'\\(');const m=re.exec(src);if(!m)return null;
  let i=src.indexOf('{',m.index),d=0,q=null,esc=false,rx=false;
  for(let k=i;k<src.length;k++){const c=src[k];
    if(q){if(esc)esc=false;else if(c==='\\')esc=true;else if(c===q)q=null;continue;}
    if(c==="'"||c==='"'||c==='`'){q=c;continue;}
    if(c==='/'&&src[k+1]==='*'){k=src.indexOf('*/',k)+1;continue;}
    if(c==='/'&&src[k+1]==='/'&&src[k-1]!==':'){k=src.indexOf('\n',k);continue;}
    if(c==='{')d++;else if(c==='}'){d--;if(!d)return src.slice(m.index,k+1);}}
  return null;}
const names=['parseFits','prepare','flatten','blsRun','vetStats','vetTrend','vetInOut','vetShape','blsVet','vetSum','rhoStar','transitDur','coreFactory'];
let bad=0;
for(const n of names){const a=grab(html,n),b=grab(eng,n);
  if(!a||!b){console.log('ABSENT',n,a?'(serveur)':'(navigateur)');bad++;continue;}
  const same=norm(a)===norm(b);console.log(same?'identique':'DIFFÉRENT',n);if(!same)bad++;}
if(bad){console.error(bad+' fonction(s) divergent entre index.html et api/_engine.js');process.exit(1);}
console.log('Parité navigateur / serveur : OK ('+names.length+' fonctions)');
