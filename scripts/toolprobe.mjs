import { chromium } from 'playwright';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const root = 'dist';
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.mp3':'audio/mpeg','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json','.xml':'application/xml','.txt':'text/plain','.ico':'image/x-icon','.wav':'audio/wav'};
const server = http.createServer(async (req,res)=>{
  try {
    let p = decodeURIComponent(new URL(req.url,'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const data = await readFile(join(root,p));
    res.writeHead(200,{'content-type':types[extname(p)]||'application/octet-stream'});
    res.end(data);
  } catch { res.writeHead(404); res.end('no'); }
});
await new Promise(r=>server.listen(4613,'127.0.0.1',r));
const browser = await chromium.launch();
const page = await browser.newPage({viewport:{width:1440,height:900}});
const errors=[];
page.on('console',m=>{ if(m.type()==='error') errors.push('CONSOLE '+m.text().slice(0,220)); });
page.on('pageerror',e=>errors.push('PAGEERROR '+e.message.slice(0,220)));
await page.goto('http://127.0.0.1:4613/',{waitUntil:'load'});

const outState = () => page.evaluate(()=>{
  const o=document.querySelector('[data-tool-output]');
  const seek=document.querySelector('label.seek output');
  const aud=document.querySelector('audio');
  return {state:o?.getAttribute('data-state')||null,text:o?(o.textContent||'').replace(/\s+/g,' ').slice(0,220):null,seek:seek?seek.textContent:null,audDur:aud&&!Number.isNaN(aud.duration)?aud.duration:null};
});

// 1. press start with no files
await page.click('#go');
await page.waitForTimeout(800);
console.log('EMPTY-PRESS:',JSON.stringify(await outState()));

// 2. load example
await page.click('[data-shipsite-example]');
await page.waitForTimeout(4000);
const wells = await page.evaluate(()=>[...document.querySelectorAll('.drop')].map(d=>(d.innerText||'').replace(/\s+/g,' ').trim()));
console.log('WELLS after example:',JSON.stringify(wells));
console.log('STATE after example load:',JSON.stringify(await outState()));

// 3. start the mix, poll every 250ms for up to 45s
await page.click('#go');
let states=[]; let readySeen=false;
for(let i=0;i<180;i++){
  const s=await outState();
  const key=s.state+'|'+(s.seek||'');
  const prev=states[states.length-1];
  if(!prev||prev.key!==key){ states.push({key,...s,t:i*250}); }
  if(s.state==='ready'){ readySeen=true; }
  if(s.state==='error') break;
  if(readySeen && i*250>8000) break;
  await page.waitForTimeout(250);
}
console.log('STATE TIMELINE:',JSON.stringify(states));
const s2=await outState();
console.log('FINAL:',JSON.stringify(s2));

// 4. play/pause
if(s2.state==='ready'){
  await page.getByRole('button',{name:/Play/i}).first().click();
  await page.waitForTimeout(1500);
  console.log('AFTER PLAY 1.5s:',JSON.stringify(await page.evaluate(()=>({out:document.querySelector('label.seek output')?.textContent,cur:document.querySelector('audio')?.currentTime}))));
  await page.getByRole('button',{name:/Pause/i}).first().click();
  await page.waitForTimeout(300);
  console.log('AFTER PAUSE:',JSON.stringify(await page.evaluate(()=>({cur:document.querySelector('audio')?.currentTime,out:document.querySelector('label.seek output')?.textContent}))));

  // 5. pitch to 200 on the visible result slider
  await page.evaluate(()=>{
    const el=document.querySelector('.result [data-tool-input="pitch"]');
    const setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;
    setter.call(el,200);
    el.dispatchEvent(new Event('input',{bubbles:true}));
    el.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForTimeout(400);
  console.log('STATUS after pitch=200:',JSON.stringify(await page.evaluate(()=>document.querySelector('.result > p')?.textContent)));
  console.log('key word in result:',await page.evaluate(()=>/key/i.test(document.querySelector('.result')?.textContent||'')));

  // 6. download WAV if such a button exists
  const wavBtn = page.getByRole('button',{name:/WAV/i});
  if(await wavBtn.count()){
    const [dl] = await Promise.all([page.waitForEvent('download',{timeout:8000}).catch(()=>null), wavBtn.first().click()]);
    if(dl){ await dl.saveAs('/tmp/probe.wav'); const b=await readFile('/tmp/probe.wav');
      const byteRate=b.readUInt32LE(28);
      console.log('WAV bytes:',b.length,'rate:',b.readUInt32LE(24),'seconds:',(b.length-44)/byteRate); }
    else console.log('WAV: no download event');
    console.log('WAV button area now:',JSON.stringify(await page.evaluate(()=>{const el=[...document.querySelectorAll('.result button, .result a')].find(b=>/WAV/i.test(b.textContent||''));return el?el.closest('p,div')?.textContent?.replace(/\s+/g,' ').slice(0,160):null;})));
  } else console.log('WAV button: none');
}

console.log('ERRORS:',JSON.stringify(errors.slice(0,10)));
await browser.close(); server.close();
