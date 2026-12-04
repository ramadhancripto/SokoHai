#!/usr/bin/env node
/* [MASTER CHAT-01 2026-11-27] A REAL signed-in user opens a REAL conversation (emulator data) from the inbox.
 * Regression for CHAT-01: on phones attachConversation() called closeModals() after the opener had already hidden the
 * inbox; the Back stack's reveal() then re-showed the inbox ON TOP of the chat (messages rendered, input unreachable).
 * Checks, 5 runs per viewport: messages render, the chat (not the inbox) is the top layer, the input is reachable,
 * and Back returns to the inbox.
 * Run: emulators + functions/local-server.js on SKH_URL (default http://localhost:8080/) + SKH_FIREBASE_SDK_DIR. */
import { chromium } from 'playwright';
const BASE=process.env.SKH_URL||'http://localhost:8080/', AUTH=process.env.FIREBASE_AUTH_EMULATOR_HOST, FS=process.env.FIRESTORE_EMULATOR_HOST, P='demo-sokohai';
const T=Date.now().toString(36), PW='Siri-'+T+'-9';
const su=async(t)=>{const j=await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:t+'-'+T+'@example.test',password:PW,returnSecureToken:true})})).json();return {uid:j.localId,email:t+'-'+T+'@example.test'}};
const me=await su('me'), other=await su('other');
const conv='conv_'+[me.uid,other.uid].sort().join('_');
const put=(p,f)=>fetch(`http://${FS}/v1/projects/${P}/databases/(default)/documents/${p}`,{method:'PATCH',headers:{'content-type':'application/json',Authorization:'Bearer owner'},body:JSON.stringify({fields:f})});
const now=Date.now();
await put('conversations/'+conv,{participants:{arrayValue:{values:[{stringValue:me.uid},{stringValue:other.uid}]}},type:{stringValue:'direct'},lastMessage:{mapValue:{fields:{type:{stringValue:'text'},text:{stringValue:'Habari'}}}},lastMessageAt:{stringValue:new Date().toISOString()}});
for(let i=1;i<=6;i++) await put(`conversations/${conv}/messages/m${i}`,{senderId:{stringValue:i%2?other.uid:me.uid},type:{stringValue:'text'},text:{stringValue:'Ujumbe '+i},createdAt:{stringValue:new Date(now-(10-i)*60000).toISOString()}});
await put('userCards/'+other.uid,{displayName:{stringValue:'Dr Kapama'}});
if(!AUTH||!FS){console.error('BLOCKED: emulators required');process.exit(2);}
const b=await chromium.launch(); let pass=0, fail=0; const ok=(c,m,v)=>{ if(c){pass++;console.log('  PASS '+m);} else {fail++;console.log('  FAIL '+m+(v!==undefined?' -> '+JSON.stringify(v):''));} };
for (const [tag, vp, mob] of [['phone',{width:390,height:844},true],['desktop',{width:1366,height:900},false]]) {
for (let run=1; run<=5; run++){
 const ctx=await b.newContext({viewport:vp,isMobile:mob,hasTouch:mob}); const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message.slice(0,120)));
 await p.addInitScript(()=>{try{localStorage.setItem('skh_welcomed_v1','1')}catch(e){}});
 await p.goto(BASE); await p.waitForFunction(()=>window.skh&&window.skh.__authResolved,null,{timeout:60000});
 await p.evaluate(async([e,w])=>{await window.skh.signInWithEmailAndPassword(window.skh.auth,e,w)},[me.email,PW]); await p.waitForTimeout(2500);
 await p.evaluate(()=>window.openChatList()); await p.waitForSelector(`#inboxList [data-uid="${other.uid}"]`,{timeout:20000});
 if (mob) await p.tap(`#inboxList [data-uid="${other.uid}"]`); else await p.click(`#inboxList [data-uid="${other.uid}"]`); await p.waitForTimeout(3500);
 const st=await p.evaluate(()=>{const cm=document.getElementById('chatMessages');const r=cm?cm.getBoundingClientRect():{x:0,y:0,width:0,height:0};const el=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {msgs:document.querySelectorAll('#chatMessages .ch-msg').length, top:el&&(el.closest('#chatModal')?'chatModal':el.closest('#chatListModal')?'chatListModal':(el.id||el.className+'').slice(0,40)), input:(()=>{const i=document.getElementById('chatInput');if(!i)return null;const r=i.getBoundingClientRect();const h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!h&&(h===i||i.contains(h))})()}});
 ok(st.msgs===6, `${tag} run ${run}: the 6 real messages render`, st.msgs);
 ok(st.top==='chatModal', `${tag} run ${run}: the chat is the top layer (not the inbox)`, st.top);
 ok(st.input===true, `${tag} run ${run}: the message input is reachable`, st.input);
 if (run===1) { await p.evaluate(()=>window.skhBack&&window.skhBack()); await p.waitForTimeout(1500);
   const back=await p.evaluate(()=>{const l=document.getElementById('chatListModal');return !!l&&getComputedStyle(l).display!=='none'});
   ok(back, `${tag}: Back returns to the inbox`); }
 ok(errs.length===0, `${tag} run ${run}: no page errors`, errs);
 await ctx.close(); }
}
console.log(`\nCHAT OPEN (real user, real conversation): ${pass} passed, ${fail} failed`); await b.close(); process.exit(fail?1:0);
