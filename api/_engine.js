const nf=(v,d)=>Number(v).toFixed(d==null?2:d).replace('.',',');const pct=v=>nf(v*100,v<0.001?3:2)+' %';const esc=s=>String(s);
function parseFits(buf,name){
  const u8=new Uint8Array(buf),dv=new DataView(buf);
  const asc=(o,l)=>{let s='';for(let i=0;i<l;i++)s+=String.fromCharCode(u8[o+i]);return s;};
  if(u8.length<2880||asc(0,6)!=='SIMPLE')throw new UserError('Ce fichier n\'est pas un fichier FITS valide (il ne commence pas par « SIMPLE »). Vérifie que tu as bien téléchargé un fichier « Light Curve » se terminant par _lc.fits.');
  const val=s=>{s=s.trim();if(s[0]==="'"){let o='',i=1;for(;i<s.length;i++){if(s[i]==="'"){if(s[i+1]==="'"){o+="'";i++;}else break;}else o+=s[i];}return o.trim();}
    const v=s.split('/')[0].trim();if(v==='T')return true;if(v==='F')return false;const x=Number(v);return v!==''&&!isNaN(x)?x:v;};
  const hdus=[];let off=0;
  while(off+2880<=u8.length){
    const c={};let end=false;
    while(!end){if(off+2880>u8.length)throw new UserError('Le fichier FITS est tronqué : un en-tête ne se termine pas. Le téléchargement est peut-être incomplet.');
      for(let i=0;i<36;i++){const card=asc(off+i*80,80),key=card.slice(0,8).trim();if(key==='END'){end=true;break;}if(card[8]==='='&&!(key in c))c[key]=val(card.slice(10));}
      off+=2880;}
    let size=0;const nax=c.NAXIS||0;if(nax>0){size=1;for(let k=1;k<=nax;k++)size*=c['NAXIS'+k];size=Math.abs(c.BITPIX||8)/8*(c.GCOUNT||1)*((c.PCOUNT||0)+size);}
    hdus.push({c:c,off:off,size:size});off+=Math.ceil(size/2880)*2880;
  }
  const P=hdus[0].c;
  const cols=h=>{const o=[];let p=0;for(let i=1;i<=(h.c.TFIELDS||0);i++){const f=String(h.c['TFORM'+i]||''),m=/^(\d*)([A-Z])/.exec(f);if(!m)throw new UserError('Table FITS illisible : format de colonne inconnu « '+f+' ».');
    const rep=m[1]===''?1:+m[1],sz={L:1,X:0,B:1,I:2,J:4,K:8,A:1,E:4,D:8,C:8,M:16,P:8,Q:16}[m[2]];if(sz===undefined)throw new UserError('Table FITS illisible : type de colonne « '+m[2]+' » non pris en charge.');
    const wd=m[2]==='X'?Math.ceil(rep/8):rep*sz;o.push({name:String(h.c['TTYPE'+i]||'').trim().toUpperCase(),type:m[2],rep:rep,off:p,unit:h.c['TUNIT'+i]});p+=wd;}o.width=p;return o;};
  const tabs=hdus.filter(h=>h.c.XTENSION==='BINTABLE');
  if(!tabs.length)throw new UserError('Ce fichier FITS ne contient aucune table de mesures. Est-ce un fichier d\'images (« Target Pixel ») ? Il faut un fichier « Light Curve » (_lc.fits).');
  let H=tabs.find(h=>String(h.c.EXTNAME||'').toUpperCase()==='LIGHTCURVE'),C=null;
  if(H)C=cols(H);else{for(const h of tabs){const cc=cols(h);if(cc.some(x=>x.name==='TIME')){H=h;C=cc;break;}}}
  if(!H)throw new UserError('Aucune table « LIGHTCURVE » avec une colonne TIME dans ce fichier. Tables trouvées : '+tabs.map(h=>h.c.EXTNAME||'(sans nom)').join(', ')+'. Il faut un fichier « Light Curve » (_lc.fits), pas un fichier de pixels.');
  const col=n=>C.find(x=>x.name===n);
  if(!col('TIME'))throw new UserError('La table LIGHTCURVE n\'a pas de colonne TIME. Colonnes trouvées : '+C.map(x=>x.name).join(', ')+'.');
  const cP=col('PDCSAP_FLUX'),cS=col('SAP_FLUX');
  if(!cP&&!cS)throw new UserError('Aucune colonne de flux reconnue (PDCSAP_FLUX ou SAP_FLUX). Colonnes trouvées : '+C.map(x=>x.name).join(', ')+'.');
  const n=H.c.NAXIS2,rw=H.c.NAXIS1;
  if(C.width!==rw)throw new UserError('Table FITS incohérente : la largeur des lignes ('+rw+' octets) ne correspond pas aux colonnes ('+C.width+' octets).');
  if(H.off+n*rw>u8.length)throw new UserError('Le fichier FITS est tronqué : '+n+' lignes annoncées mais les données sont incomplètes. Relance le téléchargement.');
  const rd=(cl,Arr)=>{if(!cl)return null;const a=new Arr(n),o=H.off+cl.off;for(let i=0;i<n;i++){const p=o+i*rw;a[i]=cl.type==='D'?dv.getFloat64(p):cl.type==='E'?dv.getFloat32(p):cl.type==='J'?dv.getInt32(p):cl.type==='I'?dv.getInt16(p):cl.type==='K'?Number(dv.getBigInt64(p)):cl.type==='B'?dv.getUint8(p):NaN;}return a;};
  const warn=[];
  const lc={name:name,size:buf.byteLength,kind:'fits',simulated:false,t:rd(col('TIME'),Float64Array),pdc:rd(cP,Float64Array),sap:rd(cS,Float64Array),err:rd(col(cP?'PDCSAP_FLUX_ERR':'SAP_FLUX_ERR'),Float64Array),q:rd(col('QUALITY')||col('SAP_QUALITY'),Int32Array),bkg:rd(col('SAP_BKG'),Float64Array),cx:rd(col('MOM_CENTR1'),Float64Array),cy:rd(col('MOM_CENTR2'),Float64Array)};
  if(!cP){lc.rawOnly=true;lc.pdc=lc.sap;lc.sap=null;lc.fluxLabel='flux brut (SAP)';warn.push('Colonne PDCSAP_FLUX absente : le flux brut SAP_FLUX est utilisé à la place.');}else lc.fluxLabel='flux corrigé (PDCSAP)';
  if(!lc.q)warn.push('Colonne QUALITY absente : aucun point ne peut être exclu par le masque de qualité.');
  if(!lc.err)warn.push('Colonne d\'incertitude absente (PDCSAP_FLUX_ERR).');
  const mission=/K2/i.test(String(P.MISSION||''))?'K2':/kepler/i.test(String(P.MISSION||P.TELESCOP||''))?'Kepler':'TESS',kid=mission==='TESS'?null:(P.KEPLERID||H.c.KEPLERID||null);
  const tic=mission!=='TESS'?null:P.TICID||H.c.TICID||(/(\d{5,})/.exec(String(P.OBJECT||H.c.OBJECT||''))||[])[1]||null;
  const sector=mission==='Kepler'?(P.QUARTER!=null?P.QUARTER:null):mission==='K2'?(P.CAMPAIGN!=null?P.CAMPAIGN:null):P.SECTOR!=null?P.SECTOR:H.c.SECTOR!=null?H.c.SECTOR:null;
  const org=String(P.ORIGIN||H.c.ORIGIN||'').trim(),low=name.toLowerCase();
  let prov=org||'non indiquée';
  if(low.indexOf('hlsp_tess-spoc')===0)prov='TESS-SPOC (produit HLSP, images plein champ)'+(org?' · '+org:'');
  else if(low.indexOf('hlsp_')===0)prov='HLSP '+(low.split('_')[1]||'').toUpperCase()+(org?' · '+org:'');
  else if(/NASA\/Ames/i.test(org))prov='SPOC (NASA/Ames)';
  if(mission!=='TESS')prov=mission+' (NASA/Ames)'+(P.DATA_REL?' · version '+P.DATA_REL:'');
  if(P.PROCVER)prov+=' · '+P.PROCVER;
  const sys=H.c.TIMESYS||P.TIMESYS,ref=(H.c.BJDREFI||0)+(H.c.BJDREFF||0),tunit=String(col('TIME').unit||'').trim();
  let tr='';if(ref)tr='BJD − '+ref+(ref===2457000?' (BTJD)':'');else tr=tunit||'jours';if(sys)tr+=', échelle '+sys;if(H.c.TIMEREF)tr+=', référence '+String(H.c.TIMEREF).toLowerCase();
  lc.meta={tic:tic,sector:sector,prov:prov,timeRef:tr,bjdRef:ref||null,object:P.OBJECT||null,camera:P.CAMERA,ccd:P.CCD,exposureD:H.c.EXPOSURE,columns:C.map(x=>x.name),telescope:P.TELESCOP||null,rstar:typeof P.RADIUS==='number'&&P.RADIUS>0?P.RADIUS:null,teff:typeof P.TEFF==='number'?P.TEFF:null,tmag:typeof P.TESSMAG==='number'?P.TESSMAG:typeof P.KEPMAG==='number'?P.KEPMAG:null,mission:mission,catKey:kid?(mission==='Kepler'?'KIC ':'EPIC ')+kid:null,crowd:typeof H.c.CROWDSAP==='number'?H.c.CROWDSAP:null,logg:typeof P.LOGG==='number'?P.LOGG:null,ra:typeof P.RA_OBJ==='number'?P.RA_OBJ:null,dec:typeof P.DEC_OBJ==='number'?P.DEC_OBJ:null};
  lc.warn=warn;return lc;
}
function prepare(lc,maskMode){
  const n=lc.t.length,bits=MASKS[maskMode].bits,st=new Uint8Array(n);let nG=0,nQ=0,nN=0;const g=[];
  for(let i=0;i<n;i++){if(!isFinite(lc.t[i])||!isFinite(lc.pdc[i])){nN++;continue;}if(lc.q&&bits&&(bits===-1?lc.q[i]!==0:(lc.q[i]&bits)!==0)){st[i]=2;nQ++;continue;}st[i]=1;nG++;g.push(lc.pdc[i]);}
  if(nG<10)throw new UserError('Ce fichier ne contient presque aucune mesure exploitable ('+nG+' mesures valides sur '+n+' lignes).');
  const med=CORE.median(g);let medS=NaN;if(lc.sap){const a=[];for(let i=0;i<n;i++)if(st[i]===1&&isFinite(lc.sap[i]))a.push(lc.sap[i]);medS=CORE.median(a);}
  const tG=new Float64Array(nG),fG=new Float64Array(nG),rG=new Float64Array(nG),tB=new Float64Array(nQ),fB=new Float64Array(nQ),rB=new Float64Array(nQ);let a=0,b=0,sorted=true;
  for(let i=0;i<n;i++){if(st[i]===1){tG[a]=lc.t[i];rG[a]=lc.pdc[i];fG[a]=lc.pdc[i]/med;if(a&&tG[a]<tG[a-1])sorted=false;a++;}else if(st[i]===2){tB[b]=lc.t[i];rB[b]=lc.pdc[i];fB[b]=lc.pdc[i]/med;b++;}}
  if(!sorted)throw new UserError('Les temps ne sont pas dans l\'ordre croissant. Trie le fichier par temps avant de l\'importer.');
  let tS=null,fS=null,rS=null;if(lc.sap){const tt=[],ff=[],rr=[];for(let i=0;i<n;i++)if(st[i]===1&&isFinite(lc.sap[i])){tt.push(lc.t[i]);rr.push(lc.sap[i]);ff.push(lc.sap[i]/medS);}tS=Float64Array.from(tt);fS=Float64Array.from(ff);rS=Float64Array.from(rr);}
  const dts=[];for(let i=1;i<nG;i++)dts.push(tG[i]-tG[i-1]);const cad=CORE.median(dts),thr=Math.max(4*cad,0.5/24),gaps=[];for(let i=1;i<nG;i++)if(tG[i]-tG[i-1]>thr)gaps.push([tG[i-1],tG[i]]);
  return{st:st,n:n,nGood:nG,nQual:nQ,nNaN:nN,med:med,medS:medS,tG:tG,fG:fG,rG:rG,tB:tB,fB:fB,rB:rB,tS:tS,fS:fS,rS:rS,cad:cad,gaps:gaps,mask:maskMode,bits:bits};
}
function flatten(t,f,win){const n=t.length,bw=0.05,t0=t[0],nb=Math.ceil((t[n-1]-t0)/bw)+1,B=Array.from({length:nb},()=>[]);for(let i=0;i<n;i++)B[((t[i]-t0)/bw)|0].push(f[i]);
  const md=B.map(a=>{if(!a.length)return NaN;a.sort((x,y)=>x-y);return a[a.length>>1];}),h=Math.round(win/2/bw),tr=new Float64Array(nb);
  for(let j=0;j<nb;j++){const v=[];for(let k=Math.max(0,j-h);k<=Math.min(nb-1,j+h);k++)if(isFinite(md[k]))v.push(md[k]);v.sort((x,y)=>x-y);tr[j]=v.length?v[v.length>>1]:NaN;}
  const o=new Float64Array(n);for(let i=0;i<n;i++){const r=tr[((t[i]-t0)/bw)|0];o[i]=isFinite(r)&&r>0?f[i]/r:f[i];}return o;}
async function blsRun(t,f0,prog,win){const f=flatten(t,f0,win||1.0),n=t.length,T0=t[0],span=t[n-1]-t[0];let mu=0;for(let i=0;i<n;i++)mu+=f[i];mu/=n;const y=new Float64Array(n);let v=0;for(let i=0;i<n;i++){y[i]=f[i]-mu;v+=y[i]*y[i];}const sig=Math.sqrt(v/n);
  const pMin=0.3,pMax=Math.max(pMin*2,span/2),dl=0.45*(1/24)/span,NP=Math.min(30000,Math.ceil(Math.log(pMax/pMin)/dl)),per=new Float64Array(NP),pow=new Float64Array(NP),info=new Array(NP);
  const durs=[1,1.5,2,3,4,6,8,12];const sb=new Float64Array(1600),cb=new Float64Array(1600);let last=performance.now();
  const powAt=P=>{const NB=Math.min(1600,Math.max(60,Math.ceil(P*24/0.5)));sb.fill(0,0,NB);cb.fill(0,0,NB);for(let i=0;i<n;i++){let ph=((t[i]-T0)/P)%1;const b=(ph*NB)|0;sb[b]+=y[i];cb[b]++;}
    let best=0,bi=0,bw=0;for(const dh of durs){if(dh/24>0.12*P)continue;const w=Math.max(1,Math.round(dh/24/P*NB));let s=0,c=0;for(let j=0;j<w;j++){s+=sb[j];c+=cb[j];}for(let j=0;j<NB;j++){if(c>3&&s<0){const p=s*s/(c*(1-c/n));if(p>best){best=p;bi=j;bw=w;}}const a=j,b2=(j+w)%NB;s+=sb[b2]-sb[a];c+=cb[b2]-cb[a];}}return[best,bi,bw,NB];};
  for(let k=0;k<NP;k++){const P=pMin*Math.exp(k*Math.log(pMax/pMin)/(NP-1));per[k]=P;const NB=Math.min(1600,Math.max(60,Math.ceil(P*24/0.5)));sb.fill(0,0,NB);cb.fill(0,0,NB);
    for(let i=0;i<n;i++){let ph=((t[i]-T0)/P)%1;const b=(ph*NB)|0;sb[b]+=y[i];cb[b]++;}
    let best=0,bi=0,bw=0;for(const dh of durs){if(dh/24>0.12*P)continue;const w=Math.max(1,Math.round(dh/24/P*NB));let s=0,c=0;for(let j=0;j<w;j++){s+=sb[j];c+=cb[j];}
      for(let j=0;j<NB;j++){if(c>3&&s<0){const p=s*s/(c*(1-c/n));if(p>best){best=p;bi=j;bw=w;}}const a=j,b2=(j+w)%NB;s+=sb[b2]-sb[a];c+=cb[b2]-cb[a];}}
    pow[k]=best;info[k]=[bi,bw,NB];
    if(performance.now()-last>40){prog&&prog(k/NP);await new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();r();};c.port2.postMessage(0);});last=performance.now();}}
  /* tendance douce retirée pour comparer les pics équitablement */
  const sde=new Float64Array(NP),B=Math.max(50,(NP/60)|0),med=new Float64Array(NP);for(let a=0;a<NP;a+=B){const seg=Array.from(pow.subarray(a,Math.min(NP,a+B))).sort((x,y)=>x-y),m=seg[seg.length>>1]||1e-30;med.fill(m,a,Math.min(NP,a+B));}
  {const g=Array.from(pow).sort((x,y)=>x-y)[NP>>1]||1e-30;for(let k=0;k<NP;k++)if(med[k]<0.5*g)med[k]=0.5*g;}
  let m1=0,m2=0;for(let k=0;k<NP;k++){const x=pow[k]/med[k];sde[k]=x;m1+=x;m2+=x*x;}m1/=NP;const sd=Math.sqrt(Math.max(1e-30,m2/NP-m1*m1));for(let k=0;k<NP;k++)sde[k]=(sde[k]-m1)/sd;
  /* candidats : pics locaux, du plus fort au plus faible ; on écarte ceux portés par 1 ou 2 passages seulement */
  const peaks=[];for(let k=1;k<NP-1;k++)if(sde[k]>=sde[k-1]&&sde[k]>=sde[k+1]&&sde[k]>3)peaks.push(k);peaks.sort((x,y)=>sde[y]-sde[x]);
  const check=k=>{const P=per[k],[bi,bw,NB]=info[k],tc=T0+((bi+bw/2)/NB)*P,dur=bw/NB*P,E=new Map();let s=0,c=0;
    for(let i=0;i<n;i++){const e=Math.round((t[i]-tc)/P);if(Math.abs(t[i]-tc-e*P)<dur/2){s+=y[i];c++;const v=E.get(e)||[0,0];v[0]+=y[i];v[1]++;E.set(e,v);}}
    const ep=[...E.values()].filter(v=>v[1]>=2),tot=ep.reduce((a,v)=>a+v[0],0);if(ep.length<2||tot>=0)return null;const L=ep.map(v=>v[0]).sort((a,b)=>a-b),top1=L[0]/tot,top2=(L[0]+(L[1]||0))/tot;
    const snr=c?(-s/c)/(sig/Math.sqrt(c)):0;const ne=ep.length,dom=ne<=3?top1<0.7:ne<=5?(top1<0.55&&top2<0.8):top2<0.6;return snr>=5&&dom?{snr:snr}:null;};
  let kb=-1;for(const k of peaks.slice(0,60)){if(check(k)){kb=k;break;}}if(kb<0){kb=0;for(let k=1;k<NP;k++)if(sde[k]>sde[kb])kb=k;}
  const kb0=kb;const lr=Math.log(pMax/pMin)/(NP-1);{/* la vraie période porte le creux le plus fort parmi ses multiples */let bk=kb;for(let m=2;m<=12;m++){const c2=Math.round(kb0+Math.log(m)/lr);if(c2>=NP-2)break;let k2=c2;for(let j=c2-6;j<=c2+6;j++)if(j>=0&&j<NP&&pow[j]>pow[k2])k2=j;if(pow[k2]>1.25*pow[bk]&&check(k2))bk=k2;}kb=bk;}
  const near=(P0)=>{let k=0,bd=1e9;for(let j=0;j<NP;j++){const d=Math.abs(Math.log(per[j]/P0));if(d<bd){bd=d;k=j;}}let k2=k;for(let j=k-6;j<=k+6;j++)if(j>=0&&j<NP&&pow[j]>pow[k2])k2=j;return bd<0.02?k2:-1;};
  const meas=(kb)=>{const P=per[kb],[bi,bw,NB]=info[kb],tc0=T0+((bi+bw/2)/NB)*P,dur=bw/NB*P;
  /* mesures sur la courbe repliée */
  const ep=x=>Math.round((x-tc0)/P),inT=x=>Math.abs(x-tc0-ep(x)*P)<dur/2;let si=0,ci=0,so=0,co=0,odd=[0,0],even=[0,0],sec=[0,0];const eps=new Set();
  for(let i=0;i<n;i++){const d=t[i]-tc0-ep(t[i])*P;if(Math.abs(d)<dur/2){si+=f[i];ci++;eps.add(ep(t[i]));const o=Math.abs(ep(t[i]))%2;(o?odd:even)[0]+=f[i];(o?odd:even)[1]++;}else if(Math.abs(d)>dur){so+=f[i];co++;}
    const ds=((t[i]-tc0)/P%1+1)%1;if(Math.abs(ds-0.5)<dur/2/P){sec[0]+=f[i];sec[1]++;}}
  const out=co?so/co:1,depth=ci?out-si/ci:0,dOdd=odd[1]?out-odd[0]/odd[1]:null,dEven=even[1]?out-even[0]/even[1]:null,dSec=sec[1]?out-sec[0]/sec[1]:null;
  const eO=odd[1]?sig/Math.sqrt(odd[1]):1,eE=even[1]?sig/Math.sqrt(even[1]):1,eS=sec[1]?sig/Math.sqrt(sec[1]):1;
  const snrF=ci?depth/(sig/Math.sqrt(ci)):0,sdeF=Math.max(sde[kb],sde[kb0]),passed=!!check(kb);
  return{kb:kb,ok:eps.size>=2&&passed&&((sdeF>=7&&snrF>=10)||(sdeF>=9&&snrF>=7)||snrF>=30||(sdeF>=4.5&&snrF>=14)),per:per,sde:sde,P:P,tc:tc0,dur:dur,depth:depth,snr:snrF,nTr:eps.size,sdeMax:sdeF,sdeP:sde[kb],dOdd:dOdd,dEven:dEven,oeSig:(dOdd!=null&&dEven!=null)?Math.abs(dOdd-dEven)/Math.hypot(eO,eE):null,dSec:dSec,secSig:dSec!=null?dSec/eS:null,sig:sig,span:span,fd:f}};
  /* correction d'alias : creux identique à mi-phase => période/2 ; un passage sur deux vide => période×2 */
  let r=meas(kb);for(let it=0;it<3;it++){let k2=-1;let half=false;if(r.dSec!=null&&r.secSig>3&&r.dSec>0.4*r.depth&&r.dSec<1.6*r.depth){k2=near(r.P/2);half=true;}else if(r.dOdd!=null&&r.dEven!=null&&r.oeSig>4&&Math.min(r.dOdd,r.dEven)<0.3*Math.max(r.dOdd,r.dEven))k2=near(r.P*2);if(k2<0||k2===r.kb)break;const r2=meas(k2);if(r2.nTr<2)break;if(half&&r2.oeSig!=null&&r2.oeSig>5&&Math.min(r2.dOdd,r2.dEven)<0.75*Math.max(r2.dOdd,r2.dEven))break;r=r2;}
  /* affinage : la grille de recherche est trop large pour bien superposer des dizaines de passages */
  {const kb=r.kb,P0=per[kb];let bp=pow[kb],bP=P0,bI=info[kb];for(let q=-40;q<=40;q++){if(!q)continue;const o=powAt(P0*(1+q*0.0001));if(o[0]>bp){bp=o[0];bP=P0*(1+q*0.0001);bI=[o[1],o[2],o[3]];}}if(bP!==P0){const sv=[per[kb],info[kb]];per[kb]=bP;info[kb]=bI;const r3=meas(kb);if(r3.nTr>=2&&r3.snr>=r.snr)r=r3;else{per[kb]=sv[0];info[kb]=sv[1];}}}
  return r;}
function vetStats(a){let s=0,n=a.length;for(const v of a)s+=v;const m=n?s/n:0;let q=0;for(const v of a)q+=(v-m)*(v-m);return{m:m,sd:n>1?Math.sqrt(q/(n-1)):0,n:n};}
function vetTrend(t,v,win){/* médiane glissante (jours), valeurs additives */const n=t.length,bw=0.05,t0=t[0],nb=Math.ceil((t[n-1]-t0)/bw)+1,B=Array.from({length:nb},()=>[]);for(let i=0;i<n;i++)if(isFinite(v[i]))B[((t[i]-t0)/bw)|0].push(v[i]);
  const md=B.map(a=>{if(!a.length)return NaN;a.sort((x,y)=>x-y);return a[a.length>>1];}),h=Math.round(win/2/bw),tr=new Float64Array(nb);
  for(let j=0;j<nb;j++){const w=[];for(let k=Math.max(0,j-h);k<=Math.min(nb-1,j+h);k++)if(isFinite(md[k]))w.push(md[k]);w.sort((x,y)=>x-y);tr[j]=w.length?w[w.length>>1]:NaN;}
  const o=new Float64Array(n);for(let i=0;i<n;i++){const r=tr[((t[i]-t0)/bw)|0];o[i]=isFinite(r)&&isFinite(v[i])?v[i]-r:NaN;}return o;}
function vetInOut(t,v,r){const P=r.P,tc=r.tc,dur=r.dur,I=[],O=[],blocks=new Map(),eps=new Set();
  for(let i=0;i<t.length;i++){if(!isFinite(v[i]))continue;const e=Math.round((t[i]-tc)/P),d=Math.abs(t[i]-tc-e*P);if(d<dur*0.4){I.push(v[i]);eps.add(e);}else if(d>dur){O.push(v[i]);const k=Math.floor((t[i]-t[0])/dur),b=blocks.get(k)||[0,0];b[0]+=v[i];b[1]++;blocks.set(k,b);}}
  if(I.length<4||O.length<30)return null;const si=vetStats(I),so=vetStats(O),cnt=[...blocks.values()].map(b=>b[1]).sort((a,b)=>a-b),full=cnt[cnt.length>>1]||1;
  const bm=[...blocks.values()].filter(b=>b[1]>=0.6*full).map(b=>b[0]/b[1]),sb=vetStats(bm),white=so.sd/Math.sqrt(Math.max(1,I.length)),red=bm.length>=8?sb.sd/Math.sqrt(Math.max(1,eps.size)):white;
  return{delta:so.m-si.m,err:Math.max(white,red),white:white,red:red,beta:white>0?red/white:1,n:I.length,nTr:eps.size,sdOut:so.sd};}
function vetShape(t,f,r,sig){const P=r.P,tc=r.tc,dur=r.dur,W=2*dur,NB=64,sy=new Float64Array(NB),c=new Float64Array(NB);
  for(let i=0;i<t.length;i++){const e=Math.round((t[i]-tc)/P),d=t[i]-tc-e*P;if(Math.abs(d)<W){const b=Math.min(NB-1,((d+W)/(2*W)*NB)|0);sy[b]+=f[i];c[b]++;}}
  const X=[],Y=[],Wt=[];for(let b=0;b<NB;b++)if(c[b]>=2){X.push(-W+(b+0.5)*2*W/NB);Y.push(sy[b]/c[b]);Wt.push(c[b]/(sig*sig));}
  if(X.length<20)return null;let best=null,bestV=null,bestU=null;
  for(let Tm=0.7;Tm<=2.6;Tm+=0.1){const T=Tm*dur;for(let q=0;q<=0.92;q+=0.08){for(let cs=-0.25;cs<=0.2501;cs+=0.05){const c0=cs*dur;let Sw=0,Ss=0,Sss=0,Sy=0,Ssy=0,Syy=0;
    for(let j=0;j<X.length;j++){const a=Math.abs(X[j]-c0),s=a<=q*T/2?1:a>=T/2?0:(T/2-a)/(T/2-q*T/2),w=Wt[j];Sw+=w;Ss+=w*s;Sss+=w*s*s;Sy+=w*Y[j];Ssy+=w*s*Y[j];Syy+=w*Y[j]*Y[j];}
    const det=Sw*Sss-Ss*Ss;if(det<=0)continue;const base=(Sss*Sy-Ss*Ssy)/det,amp=(Sw*Ssy-Ss*Sy)/det;if(amp>=0)continue;const chi=Syy-base*Sy-amp*Ssy,o={chi:chi,q:q,T:T,depth:-amp,base:base};
    if(!best||chi<best.chi)best=o;if(q<0.04&&(!bestV||chi<bestV.chi))bestV=o;if(q>=0.47&&(!bestU||chi<bestU.chi))bestU=o;}}}
  if(!best)return null;return{q:best.q,T:best.T,depth:best.depth,vPref:bestU&&bestV?bestU.chi-bestV.chi:0,uPref:bestU&&bestV?bestV.chi-bestU.chi:0};}
function blsVet(r,lc,p){const C=[],add=(id,label,ok,txt)=>C.push({id:id,label:label,ok:ok,txt:txt}),M={},t=p.tG,f=r.fd||p.fG,pc=v=>typeof pct==='function'?pct(v):(v*100).toFixed(2)+' %',n1=(v,d)=>typeof nf==='function'?nf(v,d):v.toFixed(d);
  const io=vetInOut(t,f,r),beta=io?Math.max(1,io.beta):1;
  /* 1. pairs / impairs (erreur élargie quand l'étoile ondule) */
  const oeS=r.oeSig!=null?r.oeSig/beta:null,oeBad=oeS!=null&&oeS>3;M.oeSig=oeS;
  add('pairs','Creux pairs et impairs identiques',r.oeSig==null?null:!oeBad,r.oeSig==null?'pas assez de passages pour comparer':oeBad?'creux pairs '+pc(r.dEven)+' et impairs '+pc(r.dOdd)+' : deux étoiles de tailles différentes, la vraie période est le double':'pairs '+pc(r.dEven)+', impairs '+pc(r.dOdd));
  /* 2. mi-tour */
  const secS=r.secSig!=null?r.secSig/beta:null,secBig=r.dSec!=null&&secS>3&&r.dSec>0.1*r.depth;M.secSig=secS;M.secRatio=r.dSec!=null&&r.depth>0?r.dSec/r.depth:null;
  add('mitour','Rien à mi-tour',r.dSec==null?null:!secBig,r.dSec==null?'non mesurable':secBig?'seconde baisse de '+pc(r.dSec)+' à mi-tour : une étoile compagne passe derrière':secS>3?'légère baisse de '+n1(r.dSec*1e6,0)+' ppm, compatible avec une planète très chaude':'aucune baisse à mi-tour');
  /* 3. forme du creux */
  const dts=[];for(let i=1;i<Math.min(t.length,400);i++)dts.push(t[i]-t[i-1]);dts.sort((a,b)=>a-b);const cad=dts[dts.length>>1]||0.0014,sh=vetShape(t,f,r,r.sig||1e-3);let depth=r.depth,vBad=false;
  if(sh){M.q=+sh.q.toFixed(2);M.vPref=+sh.vPref.toFixed(1);M.T=sh.T;if(sh.depth>0)depth=Math.max(depth,sh.depth);const sampled=sh.T/cad>=8&&r.snr>=12;vBad=sampled&&((sh.q<=0.16&&sh.vPref>=4.5)||(sh.q<=0.24&&sh.vPref>30));
    add('forme','Fond du creux plat',!sampled?null:vBad?false:sh.q>=0.3||sh.uPref>4?true:null,!sampled?'creux trop court ou trop faible pour juger sa forme':vBad?'creux en V, sans fond plat : signe de deux étoiles qui se frôlent':'fond plat sur '+n1(sh.q*100,0)+' % de la durée du passage');}
  else add('forme','Fond du creux plat',null,'forme non mesurable');
  M.depth=depth;
  /* 4. taille de l'objet */
  const rs=lc&&lc.meta?lc.meta.rstar:null,k=Math.sqrt(Math.max(0,depth));let sizeBad=false;
  if(rs){const rj=k*rs/0.10045;M.rj=+rj.toFixed(2);sizeBad=rj>2.2;add('taille','Taille d\'une planète',!sizeBad,'objet d\'environ '+(rj>=0.3?n1(rj,2)+' fois Jupiter':n1(rj*11.209,1)+' fois la Terre')+(sizeBad?' : trop gros pour une planète (limite : 2,2 fois Jupiter), c\'est une petite étoile':'')+' (étoile de '+n1(rs,2)+' rayon solaire)');}
  else{sizeBad=depth>0.04;add('taille','Taille d\'une planète',sizeBad?false:null,sizeBad?'baisse de '+pc(depth)+' : trop profonde pour une planète':'rayon de l\'étoile inconnu : l\'objet cache '+pc(depth)+' du disque');}
  /* 5. bruit lent de l'étoile */
  let redBad=false;if(io){const s=io.delta/io.err;M.snrRed=+s.toFixed(1);M.beta=+io.beta.toFixed(2);redBad=s<6;add('lent','Résiste au bruit lent de l\'étoile',!redBad,'netteté de '+n1(s,1)+' une fois comptées les ondulations de l\'étoile (seuil 6)'+(io.beta>1.5?' : elles sont '+n1(io.beta,1)+' fois plus fortes que le bruit fin':''));}
  else add('lent','Résiste au bruit lent de l\'étoile',null,'non mesurable');
  /* 6. centre de lumière et 7. fond du ciel, sur tous les passages réunis */
  let cenBad=false,bkgBad=false;const full=lc&&lc.t&&p.st;
  if(full&&lc.cx&&lc.cy){const tt=[],xx=[],yy=[];for(let i=0;i<lc.t.length;i++)if(p.st[i]===1&&isFinite(lc.cx[i])&&isFinite(lc.cy[i])){tt.push(lc.t[i]);xx.push(lc.cx[i]);yy.push(lc.cy[i]);}
    if(tt.length>200){const T=Float64Array.from(tt),dx=vetInOut(T,vetTrend(T,xx,1),r),dy=vetInOut(T,vetTrend(T,yy,1),r);
      if(dx&&dy){const s=Math.hypot(dx.delta,dy.delta),er=Math.hypot(dx.err,dy.err),off=depth>0?s/depth:0,sg=er>0?s/er:0;M.cenSig=+sg.toFixed(1);M.cenOff=+off.toFixed(2);cenBad=(sg>4&&off>0.2)||(sg>3.5&&off>1);
        add('centre','La baisse vient bien de cette étoile',!cenBad,cenBad?'le centre de lumière se déplace pendant les passages : la baisse vient d\'une source à environ '+n1(off,1)+' pixel ('+n1(off*21,0)+'") de l\'étoile visée':'le centre de lumière ne bouge pas pendant les passages ('+n1(s*1000,2)+' millième de pixel)');}
      else add('centre','La baisse vient bien de cette étoile',null,'positions inexploitables');}else add('centre','La baisse vient bien de cette étoile',null,'positions inexploitables');}
  else add('centre','La baisse vient bien de cette étoile',null,'ce fichier ne contient pas la position de la source');
  if(full&&lc.bkg){const tt=[],bb=[];for(let i=0;i<lc.t.length;i++)if(p.st[i]===1&&isFinite(lc.bkg[i])){tt.push(lc.t[i]);bb.push(lc.bkg[i]);}
    if(tt.length>200){const T=Float64Array.from(tt),db=vetInOut(T,vetTrend(T,bb,1),r),ms=isFinite(p.medS)&&p.medS>0?p.medS:p.med;
      if(db&&ms>0){const fr=Math.abs(db.delta)/ms,sg=db.err>0?Math.abs(db.delta)/db.err:0;M.bkgSig=+sg.toFixed(1);M.bkgFr=+(fr/Math.max(1e-9,depth)).toFixed(2);bkgBad=sg>6&&fr>depth;add('fond','Fond du ciel calme',!bkgBad,bkgBad?'le fond du ciel varie en même temps que les passages : sans doute un effet instrumental':'le fond du ciel reste stable pendant les passages');}
      else add('fond','Fond du ciel calme',null,'mesures de fond inexploitables');}else add('fond','Fond du ciel calme',null,'mesures de fond inexploitables');}
  else add('fond','Fond du ciel calme',null,'ce fichier ne contient pas le fond du ciel');
  /* indices faibles : chacun ne suffit pas à rejeter, mais ensemble ils dessinent le profil d'un faux positif (poids réglés sur 443 étoiles, vérifiés sur une moitié mise de côté) */
  const soft=[];let sc=0;const rh=typeof rhoStar==='function'&&lc&&lc.meta?rhoStar(lc.meta):null,durR=rh&&typeof transitDur==='function'?r.dur/transitDur(r.P,rh.rho,k,0):null;M.durR=durR!=null?+durR.toFixed(2):null;
  if(M.vPref!=null&&M.vPref>-6){sc+=1;soft.push('le fond du creux n\'est pas nettement plat');}
  if(M.q!=null&&M.q<0.4){sc+=1;soft.push('l\'entrée et la sortie du creux sont longues');}
  if(M.cenSig>2.5&&M.cenOff>0.15){sc+=2;soft.push('le centre de lumière bouge légèrement pendant les passages');}
  if(M.secSig>2&&M.secRatio>0.05){sc+=1;soft.push('une petite baisse apparaît à mi-tour');}
  if(durR!=null&&durR>1.05){sc+=2;soft.push('le passage dure trop longtemps pour une planète autour de cette étoile');}
  if(M.snrRed!=null&&M.snrRed<10){sc+=2;soft.push('le signal dépasse à peine les ondulations de l\'étoile');}
  M.soft=sc;const V={checks:C,m:M,depth:depth,etoiles:oeBad||secBig||vBad||sizeBad,ailleurs:cenBad,douteux:bkgBad||redBad,soft:soft,softScore:sc};return vetSum(V);}
function vetSum(V){const C=V.checks;V.faux=V.etoiles||V.ailleurs||V.douteux;V.code=V.etoiles?'etoiles':V.ailleurs?'ailleurs':V.douteux?'douteux':'candidat';V.nOk=C.filter(x=>x.ok===true).length;V.nBad=C.filter(x=>x.ok===false).length;V.nNa=C.filter(x=>x.ok==null).length;V.thin=V.nOk<3;if(V.thin&&!V.faux){V.soft=V.soft||[];V.soft.push('trop peu de contrôles ont pu être mesurés ('+V.nOk+' sur '+C.length+')');}V.fragile=!V.faux&&((V.softScore||0)>=2||V.thin);V.tier=V.faux?'rejete':V.fragile?'aconfirmer':'serieux';return V;}
function rhoStar(m){const R=m&&m.rstar;if(!R)return null;if(m.logg!=null&&m.logg>2.5&&m.logg<5.6)return{rho:Math.pow(10,m.logg-4.438)/R,sur:true};return{rho:Math.pow(R,-1.75),sur:false};}
function transitDur(P,rho,k,b){const aR=4.2064*Math.cbrt(rho)*Math.pow(P,2/3),x=Math.sqrt(Math.max(0,(1+k)*(1+k)-b*b))/aR;return P/Math.PI*Math.asin(Math.min(1,x));}
const MASKS={standard:{bits:175,txt:'Standard : drapeaux graves de la mission (masque binaire 175)'},strict:{bits:-1,txt:'Strict : toute mesure portant un drapeau non nul'},none:{bits:0,txt:'Aucun : tous les points mesurés sont gardés'}};
const CORE=coreFactory();
function coreFactory(){
  function median(arr){const a=Float64Array.from(arr).sort();const n=a.length;return n?(n%2?a[(n-1)/2]:(a[n/2-1]+a[n/2])/2):NaN;}
  function lb(a,x){let lo=0,hi=a.length;while(lo<hi){const m=(lo+hi)>>1;if(a[m]<x)lo=m+1;else hi=m;}return lo;}
  function countIn(a,x0,x1){return a&&a.length?lb(a,x1)-lb(a,x0):0;}

  /* Recherche de transits uniques : boîte glissante comparée au flux local avant/après. */
  function detect(d,P,prog){
    const t=d.t,n=t.length,tBad=d.tBad||[];
    if(n<50)throw new Error('Trop peu de mesures valides pour chercher un transit (moins de 50).');
    const dts=new Float64Array(n-1);for(let i=1;i<n;i++)dts[i-1]=t[i]-t[i-1];
    const cad=median(dts);
    const w=Math.max(cad,P.binMin/1440),tA=t[0],tZ=t[n-1],nb=Math.floor((tZ-tA)/w)+1;
    const bs=new Float64Array(nb),bc=new Uint32Array(nb);
    for(let i=0;i<n;i++){const k=Math.min(nb-1,Math.floor((t[i]-tA)/w));bs[k]+=d.f[i]-1;bc[k]++;}
    const fb=new Float64Array(nb);
    const C=new Float64Array(nb+1),F=new Float64Array(nb+1),X=new Float64Array(nb+1),XX=new Float64Array(nb+1),XF=new Float64Array(nb+1),FF=new Float64Array(nb+1);
    for(let k=0;k<nb;k++){const has=bc[k]>0,v=has?bs[k]/bc[k]:0;fb[k]=has?v:NaN;C[k+1]=C[k]+(has?1:0);F[k+1]=F[k]+v;X[k+1]=X[k]+(has?k:0);XX[k+1]=XX[k]+(has?k*k:0);XF[k+1]=XF[k]+k*v;FF[k+1]=FF[k]+v*v;}
    const gapThr=Math.max(4*cad,0.5/24),gaps=[];
    for(let i=1;i<n;i++)if(dts[i-1]>gapThr)gaps.push([t[i-1],t[i]]);
    const S=(A,i,j)=>{i=i<0?0:i>nb?nb:i;j=j<0?0:j>nb?nb:j;return j>i?A[j]-A[i]:0;};
    function stat(a,b,s){
      const nin=S(C,a,b),nB=S(C,a-s,a),nA=S(C,b,b+s);
      const r={a:a,b:b,s:s,nin:nin,nB:nB,nA:nA,covIn:nin/(b-a),covB:nB/s,covA:nA/s,kind:0};
      if(nin<3||r.covIn<P.covIn)return r;
      const mIn=S(F,a,b)/nin;r.mIn=mIn;
      const okB=r.covB>=P.covSide&&nB>=3,okA=r.covA>=P.covSide&&nA>=3;
      if(okB)r.dB=S(F,a-s,a)/nB-mIn;if(okA)r.dA=S(F,b,b+s)/nA-mIn;
      if(okB&&okA){
        const c=(a+b-1)/2,N=nB+nA,sf=S(F,a-s,a)+S(F,b,b+s),sxr=S(X,a-s,a)+S(X,b,b+s),sxxr=S(XX,a-s,a)+S(XX,b,b+s),sxfr=S(XF,a-s,a)+S(XF,b,b+s),sff=S(FF,a-s,a)+S(FF,b,b+s);
        const sx=sxr-c*N,sxx=sxxr-2*c*sxr+c*c*N,sxf=sxfr-c*sf,den=N*sxx-sx*sx;
        const slope=den>1e-9?(N*sxf-sx*sf)/den:0,icpt=(sf-slope*sx)/N,xin=S(X,a,b)/nin-c;
        const rss=Math.max(0,sff-icpt*sf-slope*sxf),sig=Math.sqrt(rss/Math.max(1,N-2));
        r.kind=2;r.delta=icpt+slope*xin-mIn;r.slope=slope;r.icpt=icpt;r.c=c;r.sig=sig;r.sw=sig*Math.sqrt(1/nin+1/N);
      }else if(okB||okA){
        const i0=okB?a-s:b,i1=okB?a:b+s,ns=okB?nB:nA,sf=S(F,i0,i1),sff=S(FF,i0,i1);
        const va=Math.max(0,(sff-sf*sf/ns)/Math.max(1,ns-1));
        r.kind=1;r.side=okB?'avant':'apres';r.delta=okB?r.dB:r.dA;r.sig=Math.sqrt(va);r.sw=r.sig*Math.sqrt(1/nin+1/ns);
      }
      return r;
    }
    const sMin=Math.max(3,Math.round(P.sideMinH/24/w));
    const hbs=[];
    for(let k=0;k<P.nDur;k++){const D=P.dMin*Math.pow(P.dMax/P.dMin,P.nDur>1?k/(P.nDur-1):0);const hb=Math.max(3,Math.round(D/24/w));if(hbs.indexOf(hb)<0&&hb<nb/2)hbs.push(hb);}
    if(!hbs.length)throw new Error('La série est trop courte pour les durées demandées.');
    const two=[],one=[],bumps=[],noise=[];let nEval=0;
    for(let q=0;q<hbs.length;q++){
      const hb=hbs[q],s=Math.max(sMin,Math.round(P.sideFrac*hb)),step=Math.max(1,Math.floor(hb/12));
      const rs=[],vals=[];
      for(let a=0;a+hb<=nb;a+=step){const r=stat(a,a+hb,s);if(r.kind){rs.push(r);nEval++;if(r.kind===2)vals.push(r.delta);}}
      let sEmp=0;
      if(vals.length>=20){const med=median(vals);sEmp=1.4826*median(vals.map(v=>Math.abs(v-med)));}
      noise.push({durH:hb*w*24,sigEmp:sEmp,nWin:vals.length});
      for(let i=0;i<rs.length;i++){const r=rs[i],sg=Math.max(r.sw,sEmp,1e-9);r.sEmp=sEmp;r.noise=sg;
        if(r.kind===2){r.eff=Math.min(r.delta,2*Math.min(r.dB,r.dA));r.score=r.eff/sg;const up=Math.min(-r.delta,2*Math.min(-r.dB,-r.dA))/sg;if(r.score>=P.thr)two.push(r);else if(up>=3)bumps.push({c:(r.a+r.b)/2,hb:hb,score:up});}
        else{r.eff=r.delta;r.score=r.delta/sg;if(r.score>=P.thr*1.5)one.push(r);}}
      if(prog)prog((q+1)/hbs.length,'Durée testée : '+(hb*w*24).toFixed(1)+' h');
    }
    const ctr=r=>(r.a+r.b)/2,ov=(x,y,pad)=>Math.abs(ctr(x)-ctr(y))<0.5*((x.b-x.a)+(y.b-y.a))+(pad||0);
    function group(list,blockers,max,pad){list.sort((x,y)=>y.score-x.score);const acc=[];for(let i=0;i<list.length&&acc.length<max;i++){const r=list[i];let ok=true;for(let j=0;j<acc.length&&ok;j++)if(ov(r,acc[j]))ok=false;for(let j=0;j<blockers.length&&ok;j++)if(ov(r,blockers[j],pad))ok=false;if(ok){r.nMerged=1;acc.push(r);}else{for(let j=0;j<acc.length;j++)if(ov(r,acc[j])){acc[j].nMerged++;break;}}}return acc;}
    const ev2=group(two,[],25,0),ev1=group(one,ev2,10,sMin);
    const T=e=>tA+e*w;
    function resid(st,j){return fb[j]-(st.icpt+st.slope*(j-st.c));}
    function cross(st,a,b,level){
      const hb=b-a,m=Math.max(1,Math.round(hb/10)),lo=Math.max(0,a-hb),hi=Math.min(nb,b+hb);
      const sm=i=>{let su=0,c=0;for(let j=Math.max(lo,i-m);j<=Math.min(hi-1,i+m);j++)if(bc[j]){su+=resid(st,j);c++;}return c?su/c:NaN;};
      const c0=Math.round((a+b-1)/2);let L=null,R=null,miss=0;
      for(let i=c0;i>=lo;i--){const v=sm(i);if(isNaN(v)){if(++miss>2*m+2)break;continue;}miss=0;if(v>level){L=i+1;break;}}
      miss=0;for(let i=c0;i<hi;i++){const v=sm(i);if(isNaN(v)){if(++miss>2*m+2)break;continue;}miss=0;if(v>level){R=i;break;}}
      return(L!=null&&R!=null&&R-L>=2)?[L,R]:null;
    }
    function central(st,L,R){const q=(R-L)/4,v=[];for(let j=Math.ceil(L+q);j<Math.floor(R-q)+1&&j<nb;j++)if(j>=0&&bc[j])v.push(resid(st,j));return v.length>=2?-median(v):NaN;}
    function describe(r){
      const e={score:r.score,nMerged:r.nMerged,kind:r.kind,side:r.side||null,flags:[]};
      e.search={tStart:T(r.a),tEnd:T(r.b),durH:(r.b-r.a)*w*24,sideH:r.s*w*24,depth:r.delta,depthUsed:r.eff,noiseWhite:r.sw,noiseEmp:r.sEmp,noise:r.noise,score:r.score,nBinsIn:r.nin,nBinsBefore:r.nB,nBinsAfter:r.nA,covIn:r.covIn,covBefore:r.covB,covAfter:r.covA,depthVsBefore:r.dB==null?null:r.dB,depthVsAfter:r.dA==null?null:r.dA};
      if(r.kind===2)e.search.base={tRef:T(r.c+0.5),level:1+r.icpt,slopePerDay:r.slope/w};
      else e.search.base={tRef:T(r.c||ctr(r)),level:1+r.mIn+r.delta,slopePerDay:0};
      let tL=T(r.a),tR=T(r.b),depth=r.delta,refined=false;
      if(r.kind===2){
        let st=r,lr=cross(st,r.a,r.b,-r.delta/2);
        if(lr){
          const dur=lr[1]-lr[0],na=Math.max(0,Math.floor(lr[0]-0.15*dur)),nz=Math.min(nb,Math.ceil(lr[1]+0.15*dur)),s2=Math.max(sMin,Math.round(P.sideFrac*(nz-na)));
          const st2=stat(na,nz,s2);if(st2.kind===2&&st2.delta>0)st=st2;
          let dc=central(st,lr[0],lr[1]);
          if(dc>0){const lr2=cross(st,st.a,st.b,-dc/2);if(lr2){lr=lr2;const d2=central(st,lr[0],lr[1]);if(d2>0)dc=d2;}depth=dc;}
          tL=T(lr[0]);tR=T(lr[1]);refined=true;
          if(dc>0){const q1=cross(st,st.a,st.b,-dc*0.25),q3=cross(st,st.a,st.b,-dc*0.75);e.w25H=q1?(q1[1]-q1[0])*w*24:null;e.w75H=q3?(q3[1]-q3[0])*w*24:null;}
          e.fit={tStart:T(st.a),tEnd:T(st.b),sideH:st.s*w*24,base:{tRef:T(st.c+0.5),level:1+st.icpt,slopePerDay:st.slope/w}};
        }
      }
      e.refined=refined;e.tIn=tL;e.tOut=tR;e.tCenter=(tL+tR)/2;e.durationH=(tR-tL)*24;e.depth=depth;
      e.nPoints=countIn(t,tL,tR);e.nMasked=countIn(tBad,tL,tR);
      const Ls=e.search.sideH/24,dur=tR-tL;
      if(tL-tA<Ls||tZ-tR<Ls)e.flags.push('bord');
      const adj=Math.max(0.25*dur,1/24);let near=false,touch=false;
      for(let g=0;g<gaps.length;g++){const g0=gaps[g][0],g1=gaps[g][1];if(g1>tL-Ls&&g0<tR+Ls)near=true;if(g1>tL-adj&&g0<tR+adj)touch=true;}
      if(touch)e.flags.push('trou_adjacent');else if(near)e.flags.push('trou_proche');
      if(r.covIn<0.9)e.flags.push('couverture_partielle');
      if(e.nMasked>0.2*(e.nPoints+e.nMasked))e.flags.push('qualite_douteuse');else if(e.nMasked>0)e.flags.push('points_exclus');
      if(r.kind===2&&Math.min(r.dB,r.dA)<0.5*r.delta)e.flags.push('niveaux_differents');
      if(e.nPoints<10)e.flags.push('peu_de_points');
      if(!refined&&r.kind===2)e.flags.push('forme_floue');
      if(r.kind===1)e.flags.push(r.side==='avant'?'manque_apres':'manque_avant');
      let bm=0;for(let i=0;i<bumps.length;i++){const b=bumps[i],hb=r.b-r.a;if(b.hb>=hb/2&&b.hb<=hb*2&&Math.abs(b.c-ctr(r))>1.5*hb+b.hb&&b.score>bm)bm=b.score;}
      e.bumpScore=bm;e.bumpRatio=r.score>0?bm/r.score:0;
      if(r.kind===2&&e.bumpRatio>=P.bumpRatio)e.flags.push('variabilite');
      return e;
    }
    const events=ev2.map(describe),rejected=ev1.map(describe);
    events.forEach((e,i)=>e.rank=i+1);
    return{events:events,rejected:rejected,gaps:gaps,info:{cadenceMin:cad*1440,binMin:w*1440,nBins:nb,nGood:n,tStart:tA,tEnd:tZ,durationsH:hbs.map(h=>h*w*24),noiseByDuration:noise,nWindows:nEval,gapThresholdH:gapThr*24}};
  }

  /* Analyse de variabilité : périodogramme de Lomb-Scargle sur la courbe regroupée. */
  function periodogram(d,P,prog){
    const t=d.t,n=t.length;if(n<100)throw new Error('Trop peu de mesures valides pour analyser la variabilité.');
    const dts=new Float64Array(n-1);for(let i=1;i<n;i++)dts[i-1]=t[i]-t[i-1];
    const cad=median(dts),w=Math.max(cad,30/1440),tA=t[0],span=t[n-1]-tA,nb=Math.floor(span/w)+1;
    const bs=new Float64Array(nb),bc=new Uint32Array(nb);
    for(let i=0;i<n;i++){const k=Math.min(nb-1,Math.floor((t[i]-tA)/w));bs[k]+=d.f[i];bc[k]++;}
    const tb=[],yb=[];for(let k=0;k<nb;k++)if(bc[k]){tb.push((k+0.5)*w);yb.push(bs[k]/bc[k]);}
    const m=tb.length;let mean=0;for(let i=0;i<m;i++)mean+=yb[i];mean/=m;let YY=0;for(let i=0;i<m;i++){yb[i]-=mean;YY+=yb[i]*yb[i];}
    const df=[];for(let i=1;i<m;i++)df.push(yb[i]-yb[i-1]);const mdf=median(df),sig=1.4826*median(df.map(v=>Math.abs(v-mdf)))/Math.SQRT2;
    const pMin=Math.max(4*w,0.05),pMax=span/3;if(!(pMax>pMin*1.5))throw new Error('La série est trop courte pour chercher un rythme régulier.');
    const f0=1/pMax,f1=1/pMin,nf=Math.max(50,Math.min(4000,Math.ceil(6*span*(f1-f0))));
    const per=new Float64Array(nf),pow=new Float64Array(nf);let best={power:0};
    for(let q=0;q<nf;q++){
      const f=f0+(f1-f0)*q/(nf-1),om=2*Math.PI*f;let s2=0,c2=0;
      for(let i=0;i<m;i++){s2+=Math.sin(2*om*tb[i]);c2+=Math.cos(2*om*tb[i]);}
      const tau=Math.atan2(s2,c2)/(2*om);let yc=0,ys=0,cc=0,ss=0;
      for(let i=0;i<m;i++){const a=om*(tb[i]-tau),c=Math.cos(a),s=Math.sin(a);yc+=yb[i]*c;ys+=yb[i]*s;cc+=c*c;ss+=s*s;}
      const p=(yc*yc/cc+ys*ys/ss)/YY;per[q]=1/f;pow[q]=p;
      if(p>best.power)best={power:p,period:1/f,amp:Math.sqrt(Math.pow(yc/cc,2)+Math.pow(ys/ss,2))};
      if(prog&&q%200===0)prog(q/nf,'Recherche d\'un rythme régulier');
    }
    best.cycles=span/best.period;
    return{periods:Array.from(per),power:Array.from(pow),best:best,sigma:sig,nBins:m,spanDays:span,binMin:w*1440,pMin:pMin,pMax:pMax};
  }
  return{detect:detect,periodogram:periodogram,median:median,lb:lb};
}
export {parseFits,prepare,blsRun,blsVet,vetSum};
