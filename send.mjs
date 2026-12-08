// Daily Telegram reminders for the Student Manager. Runs on GitHub Actions (free, no card needed).
import crypto from 'node:crypto';
import fs from 'node:fs';
const {TELEGRAM_BOT_TOKEN:TOK,TELEGRAM_CHAT_ID:CHAT,FIREBASE_PROJECT_ID:PID,VAULT_PASSWORD:PW,TZ_NAME='Asia/Karachi',DRY_RUN,DATA_FILE,SEND_EMPTY}=process.env;
const need=(n,v)=>{if(!v){console.error('Missing setting: '+n);process.exit(1)}};
if(!DATA_FILE){need('FIREBASE_PROJECT_ID',PID);need('VAULT_PASSWORD',PW)}
if(!DRY_RUN){need('TELEGRAM_BOT_TOKEN',TOK);need('TELEGRAM_CHAT_ID',CHAT)}

async function load(){
  if(DATA_FILE)return JSON.parse(fs.readFileSync(DATA_FILE,'utf8'));
  // Same recipe the app uses to turn the password into the private data address.
  const id=crypto.pbkdf2Sync(PW,'sqwm-vault-v1|'+PID,150000,32,'sha256').toString('hex');
  const r=await fetch(`https://firestore.googleapis.com/v1/projects/${PID}/databases/(default)/documents/vaults/${id}`);
  if(!r.ok){console.error('Could not read your data:',r.status,await r.text());process.exit(1)}
  const j=await r.json();
  return JSON.parse(j.fields.data.stringValue);
}
const today=new Date().toLocaleDateString('en-CA',{timeZone:TZ_NAME});
const u=s=>{const[y,m,d]=s.split('-').map(Number);return Date.UTC(y,m-1,d)};
const days=s=>Math.round((u(s)-u(today))/864e5);
const fmtT=t=>{const[h,m]=t.split(':').map(Number);return(h%12||12)+':'+String(m).padStart(2,'0')+' '+(h<12?'AM':'PM')};
const DONE={a:'Uploaded',q:'Completed',w:'Attended'},TN={a:'Assignment',q:'Quiz',w:'Workshop'};

const d=await load();
const S=Object.fromEntries((d.students||[]).map(s=>[s.id,s]));
const G={today:[],soon:[],over:[]};
for(const i of d.items||[]){
  if(!i.date||i.status===DONE[i.type])continue;
  const n=days(i.date);let g=null,tag='';
  if(n===0)g='today';
  else if(n<0&&n>=-7){g='over';tag=`overdue by ${-n} day${n<-1?'s':''}`}
  else if(n>0&&(i.type==='a'?n===1:(n===1||(i.remind||[]).includes(n)))){g='soon';tag=`in ${n} day${n>1?'s':''}`}
  if(!g)continue;
  const s=S[i.sid]||{name:'?',code:'?'};
  G[g].push({k:i.date+(i.time||''),t:`• ${TN[i.type]}: ${i.title||'(no title)'}\n  ${s.name} (${s.code}), ${i.course}${i.time?', '+fmtT(i.time):''}${i.venue?', '+i.venue:''}${tag?'  ['+tag+']':''}`});
}
const sec=(h,a)=>a.length?h+'\n'+a.sort((x,y)=>x.k<y.k?-1:1).map(x=>x.t).join('\n'):'';
const text=[sec('🚨 TODAY',G.today),sec('⏰ COMING UP',G.soon),sec('⚠️ OVERDUE',G.over)].filter(Boolean).join('\n\n');
if(!text&&!SEND_EMPTY){console.log('Nothing to remind today.');process.exit(0)}
const msg=`📚 Reminders for ${today}\n\n`+(text||'Nothing due today.');
if(DRY_RUN){console.log(msg);process.exit(0)}
for(let p=0;p<msg.length;p+=4000){
  const r=await fetch(`https://api.telegram.org/bot${TOK}/sendMessage`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:CHAT,text:msg.slice(p,p+4000)})});
  if(!r.ok){console.error('Telegram error:',r.status,await r.text());process.exit(1)}
}
console.log('Sent.');
