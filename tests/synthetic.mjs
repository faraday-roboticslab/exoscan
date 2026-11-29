// Tests synthétiques reproductibles (graine fixe) : injection-récupération, fausses alertes sur du bruit, règle des contrôles minimaux.
import {blsRun,vetSum} from '../api/_engine.js';
function rng(s){return()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const gauss=r=>Math.sqrt(-2*Math.log(r()+1e-12))*Math.cos(2*Math.PI*r());
function curve({P=0,durH=0,depth=0,span=27,noise=3e-4,seed=1,t0=2.1,red=0,sine=0.001}){const r=rng(seed),cad=2/1440,t=[],f=[];let w=0;
  for(let x=0;x<span;x+=cad){if(x>13.2&&x<14.1)continue;w=0.999*w+red*gauss(r);const ph=P?((x-t0)%P+P)%P:1e9;t.push(x);f.push(1+(ph<durH/24?-depth:0)+noise*gauss(r)+w+sine*Math.sin(2*Math.PI*x/6));}
  return[Float64Array.from(t),Float64Array.from(f)];}
let fail=0;const check=(c,m)=>{console.log((c?'OK     ':'ÉCHEC  ')+m);if(!c)fail++;};
// 1. injection-récupération (au moins 3 passages, durées 2 à 10 h)
const grid=[[3,2],[4,3],[5,4],[6,6],[7,8],[8,10],[9,5],[10,6]];let rec=0,depthRatio=[],short=[],long=[];
for(const [P,dh] of grid){for(const seed of [1,2]){const[t,f]=curve({P,durH:dh,depth:0.004,seed});const r=await blsRun(t,f);
  const okP=r.ok&&Math.abs(r.P/P-1)<0.01;if(okP){rec++;depthRatio.push(r.depth/0.004);([1,1.5,2,3,4,6,8,12].includes(dh)?short:long).push(r.depth/0.004);}}}
console.log(`injection-récupération : ${rec}/${grid.length*2} retrouvés, profondeur mesurée / injectée : min ${Math.min(...depthRatio).toFixed(2)} médiane ${depthRatio.sort((a,b)=>a-b)[depthRatio.length>>1].toFixed(2)}`);
check(rec/(grid.length*2)>=0.9,'au moins 90 % des transits injectés (profondeur 0,4 %, bruit 300 ppm) sont retrouvés à la bonne période');
console.log(`profondeur BLS brute / injectée : durées sur la grille de boîtes (1 à 12 h) min ${Math.min(...short).toFixed(2)} ; durées hors grille (5 h, 10 h) min ${Math.min(...long).toFixed(2)}`);
check(Math.min(...short)>=0.9,'durée sur la grille de boîtes : profondeur BLS retrouvée à 10 % près');
check(Math.min(...long)>=0.6,'durée entre deux boîtes : profondeur BLS brute sous-estimée de moins de 40 % (l\'ajustement de forme du contrôle « Fond du creux » la corrige ensuite)');
// 2. fausses alertes sur du bruit seul (blanc puis corrélé)
let fpW=0,fpR=0;const N=20;
for(let s=1;s<=N;s++){let[t,f]=curve({seed:100+s,sine:0});if((await blsRun(t,f)).ok)fpW++;[t,f]=curve({seed:200+s,red:6e-5,sine:0});if((await blsRun(t,f)).ok)fpR++;}
console.log(`bruit seul : ${fpW}/${N} alertes (blanc), ${fpR}/${N} (corrélé)`);
check(fpW/N<=0.1,'bruit blanc : au plus 10 % de signaux déclarés');
console.log('(le bruit fortement corrélé passe l\'étape BLS seule ; le contrôle « Résiste au bruit lent de l\'étoile » est censé l\'écarter ensuite, non testé ici)');
// 3. un candidat dont presque aucun contrôle n'a pu être mesuré n'est pas « sérieux »
const mk=(oks)=>vetSum({checks:oks.map(o=>({ok:o})),etoiles:false,ailleurs:false,douteux:false,softScore:0,soft:[]});
check(mk([null,null,null,null,null,true]).tier==='aconfirmer','1 contrôle mesuré sur 6 : « à confirmer », pas « sérieux »');
check(mk([true,true,true,null,null,null]).tier==='serieux','3 contrôles mesurés et réussis : « sérieux »');
check(vetSum({checks:[{ok:true},{ok:false}],etoiles:true,ailleurs:false,douteux:false,softScore:0,soft:[]}).tier==='rejete','un contrôle échoué : rejeté');
if(fail){console.error(fail+' échec(s)');process.exit(1);}console.log('Tests synthétiques : OK');
