"""Run python .audit/midi_pulso.py [URL] with a local server and Playwright Chromium installed."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os,sys,io,wave,math,array
url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8328/'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_BIN") or None)
 page=b.new_page(viewport={'width':1160,'height':845})
 errs=[]
 requests=set()
 page.on('request',lambda r:requests.add(r.url.rsplit('/',1)[-1]))
 page.on('pageerror',lambda e: (print('ERROR',e),errs.append(e)))
 page.on('console',lambda msg:print(msg.type,msg.text[:150]) if msg.type in ['error','warning'] else None)
 page.add_init_script('''window.mp={type:'input',name:'MPD218 MIDI 1',manufacturer:'Akai',id:'id-1',state:'connected'}
 window.kb={type:'input',name:'Piano',manufacturer:'Other',id:'id-2',state:'connected'}
 window.io={inputs:new Map([[kb.id,kb],[mp.id,mp]])}
 Object.defineProperty(navigator,'requestMIDIAccess',{value:async()=>io,configurable:true})
 window.msg=(s,n,v,p=mp)=>p.onmidimessage({data:new Uint8Array([s,n,v])})
 window.hit=(n,p=mp)=>{msg(153,n,110,p);msg(137,n,0,p)}
 // Chromium can load AudioWorklet modules outside the page's request events.
 const addModule=AudioWorklet.prototype.addModule
 AudioWorklet.prototype.addModule=function(url,...args){
   window.moduleURL=new URL(url,location.href).href
   return addModule.call(this,url,...args)
 }
 ''')
 # Deterministic original test signal, not the bundled listening sample.
 fixture=io.BytesIO()
 with wave.open(fixture,'wb') as f:
  f.setparams((1,2,48000,0,'NONE','not compressed'))
  f.writeframes(array.array('h',(int(32767*(.27*math.sin(2*math.pi*180*i/48000)+.18*math.sin(2*math.pi*433*i/48000)+.10*math.sin(2*math.pi*1971*i/48000))*(.7+.3*math.cos(2*math.pi*.7*i/48000))) for i in range(48000*6))).tobytes())
 page.route('**/data/default.mp3',lambda route:route.fulfill(status=200,content_type='audio/wav',body=fixture.getvalue()))
 page.goto(url,timeout=50000)
 page.wait_for_function('loaded',timeout=30000)
 version=page.evaluate('pulsoVersion')
 requests.add(page.evaluate('window.moduleURL').rsplit('/',1)[-1])
 assert version and all(f'{name}?v={version}' in requests for name in ('pulso.js','processor.js','raydrone.wasm')),requests
 ev=page.evaluate
 assert ev('state.name==="Drone · Neon" && state.neon && latched===null && $("notes").textContent==="Libre"')
 assert ev('state.material===0 && state.fx===5 && state.recursion===0 && state.knobs[0]===35 && state.knobs[1]===0')
 ev('selectPreset(0)')
 page.click('#midi')
 page.wait_for_selector('#map-notes-0',timeout=3000)
 assert page.locator('.midi-grid button').count()==22
 page.wait_for_function("ctx.state==='running'",timeout=3000)
 for i in range(8):
  ev(f'hit({36+i})')
  assert ev('latched')==i and ev('playing')
 for idx,n in enumerate([3,9,12,13]):
  ev(f'msg(185,{n},80)')
  assert ev('state.knobs')[idx]==63
 ev('msg(185,14,127);msg(185,15,0)')
 assert ev('state.focus===1&&state.bpm===40')
 ev('hit(44)');assert ev('current===presets.length-1')
 ev('hit(45)');assert ev('current===0')
 ev('hit(46);hit(47)');assert ev('!hold&&loop')
 ev('hit(48)');assert ev('state.oct===2')
 ev('hit(49)');assert ev('state.oct===3')
 ev('hit(50)');assert ev('playing')
 ev('hit(51)');assert ev('!playing')
 ev('msg(153,36,110)');assert ev("playing&&$('notes').textContent==='Dm'")
 ev('msg(153,36,0)');assert ev('!playing')
 ev('msg(144,36,90,kb)');assert ev("playing&&$('notes').textContent==='C'")
 ev('msg(128,36,10,kb)');assert not ev('playing')
 print('16 pads, 6 CC, note-off and concurrent MIDI keyboard OK')
 # Momentary notes must survive changes of layout until their own Note Off.
 ev('hit(51); selectPreset(0); seek(.45)')
 ev('''window.meter=ctx.createAnalyser();meter.fftSize=2048;node.connect(meter);
 window.rms=()=>{const v=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(v);
 return Math.sqrt(v.reduce((s,x)=>s+x*x,0)/v.length)}''')
 for change in ['hit(49)', 'hit(45)', "$('scale').selectedIndex=0;$('scale').dispatchEvent(new Event('change'))"]:
  ev('selectPreset(0); msg(153,36,110)')
  page.wait_for_function('rms()>.001',timeout=6000)
  ev(change)
  assert ev('playing && held.size===1 && !hold')
  ev('msg(137,36,0)')
  assert ev('!playing && !held.size && latched===null')
  page.wait_for_function('rms()===0',timeout=2500)
  page.wait_for_timeout(450)  # No echo after releasing the Fusta preset.
  assert ev('rms()===0')
 ev('msg(153,36,110);msg(144,67,90,kb);hit(48);msg(153,36,0)')
 assert ev('playing && held.size===1')
 ev('msg(128,67,0,kb)')
 assert ev('!playing && !held.size')
 ev('hit(50);msg(153,36,110);hit(45);msg(137,36,0)')
 assert ev('playing && !held.size')
 ev('hit(51);selectPreset(0)')
 print('Momentary note release, sound level, held chords and manual Play OK')
 page.click('#map-notes-0');ev('hit(70)')
 assert not ev('playing')
 ev('msg(144,70,111)');assert ev("playing&&$('notes').textContent==='Dm'")
 ev('msg(128,70,0)')
 page.click('#map-cc-0');ev('msg(176,9,42);msg(176,9,127);msg(176,3,0)')
 assert ev('state.knobs[0]===100&&state.knobs[1]===0')
 page.set_viewport_size({'width':390,'height':844})
 page.wait_for_timeout(300)
 assert ev('dialog.scrollWidth<=dialog.clientWidth')
 page.reload();page.wait_for_function('loaded',timeout=30000)
 page.click('#menu')
 assert page.locator('dialog h2').text_content()==f'Pulso 2027 · v{version}'
 page.click('text=MIDI · Akai MPD218')
 page.wait_for_selector('#map-notes-0',timeout=3000)
 assert '70' in page.inner_text('#map-notes-0')
 ev('hit(70)');assert ev('latched===0&&playing')
 ev('mp.state="disconnected";io.onstatechange({port:mp})');assert not ev('playing')
 ev('mp.state="connected";io.onstatechange({port:mp});hit(70)');assert ev('playing&&latched===0')
 ev('msg(176,123,0)');assert not ev('playing')
 print('Learn, swap, persistence, panic and hot plug OK')
 page.click('#close')
 ev('Object.defineProperty(navigator,"requestMIDIAccess",{value:undefined})')
 page.click('#menu');page.click('text=MIDI · Akai MPD218')
 assert 'Web MIDI' in page.inner_text('dialog')
 assert not errs
 print('Unsupported browser OK')
