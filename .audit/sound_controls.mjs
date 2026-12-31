// Exercise the actual Pulso control mapping and AudioWorklet processor with the
// distributed WASM. The only mocked browser boundary is MessagePort/clock.
// A deterministic synthetic signal avoids subjective judgments and sample rights.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const code = fs.readFileSync(join(root, "pulso.js"), "utf8");
const mapping = code.slice(code.indexOf("function params()"), code.indexOf("function processInfo("));
assert.ok(mapping.includes("function syncSound()"));
const processor = fs.readFileSync(join(root, "processor.js"), "utf8");
const wasmBytes = fs.readFileSync(join(root, "raydrone.wasm"));
const win = Float32Array.from({length: 2048}, (_, i) => .5 - .5 * Math.cos(2*Math.PI*i/2047));
const block = 128;
function harness(sr) {
  let Worklet;
  const messages = [], reports = [];
  let lastRayPacket = null;
  const context = vm.createContext({
    WebAssembly, Float32Array, Uint8Array, Math, performance, sampleRate: sr,
    AudioWorkletProcessor: class { constructor() { this.port = {postMessage: d => reports.push(structuredClone(d))}; } },
    registerProcessor: (name, ctor) => { assert.equal(name, "raydrone"); Worklet = ctor; },
  });
  vm.runInContext(processor, context);
  const p = new Worklet({processorOptions:{wasmBytes}});
  const send = (type, props) => { messages.push({type, ...props}); p.port.onmessage({data:{type,...props}}); };
  const n = sr*3;
  const data = Float32Array.from({length:n}, (_, i) => {
    const t=i/sr;
    return (.27*Math.sin(2*Math.PI*180*t)+.18*Math.sin(2*Math.PI*433*t)+.10*Math.sin(2*Math.PI*1971*t)+.04*Math.sin(2*Math.PI*4903*t))*(.7+.3*Math.cos(2*Math.PI*.7*t));
  });
  send("window",{data:win});
  send("mode",{value:1});
  send("top36inertia",{value:.25});
  send("sample",{data,sampleRate:sr});
  send("keys",{data:Float32Array.from([2**(-10/12),2**(-7/12),2**(-3/12)])});
  const state={knobs:[68,42,76,58],focus:.485,bpm:96,material:0,fx:5,recursion:0};
  const ui=vm.createContext({state,node:{},duration:3,playing:true,post:send,Math});
  vm.runInContext(mapping,ui);
  function apply(material,fx,knobs=state.knobs,bpm=state.bpm,focus=state.focus,recursion=state.recursion){
    Object.assign(state,{material,fx,knobs,bpm,focus,recursion});
    messages.length=0;
    vm.runInContext("syncSound()", ui);
    assert.deepEqual(messages.map(x=>x.type),["material","fx","space","reverb","modulation","effects","advancedfx","params"]);
    assert.equal(messages[0].kind,material);
    const [, optic, space, reverb, mod, effects, advanced]=messages;
    assert.equal(optic.bounces,recursion ? 1 : 0);
    assert.equal(optic.feedback,[0,.04,.08,.12][recursion]);
    assert.equal(optic.refl,[0,.04,.08,.12][recursion]);
    const controls = messages.at(-1), t = knobs[0] / 100;
    const originalGain = Math.min(.5, 1.5 / Math.sqrt((140 + t * 260) * (80 + t * 120) / 1000));
    assert.ok(Math.abs(controls.gain - originalGain) < 1e-12, "Studio B gain curve must not be overdriven");
    assert.equal(controls.master, knobs[3] / 100);
    assert.equal(mod.depth, knobs[1]*.0045);
    assert.equal(effects.delayTime,30/bpm);
    for(const [enabled,id] of [[space.oct,0],[effects.delayWet,1],[effects.chorusWet,2],[advanced.phaserWet,3],[advanced.flangerWet,4]]) assert.equal(enabled>0,fx===id,"only selected FX is active");
    assert.ok(reverb.wet>=0 && reverb.wet<=.55);
    assert.ok(!reports.some(d=>d.type==="enginemismatch"));
  }
  function render(seconds, allowSilent=false) {
    const n=Math.floor(sr*seconds/block)*block, out=new Float32Array(n*2);
    const left=new Float32Array(block),right=new Float32Array(block);
    for(let i=0;i<n;i+=block){
      assert.ok(p.process([],[[left,right]]));
      for(let j=0;j<block;j++){out[(i+j)*2]=left[j];out[(i+j)*2+1]=right[j];}
      for(const r of reports) if(r.type==="rays" && r.offsets.length) lastRayPacket={offsets:[...r.offsets],bands:[...r.bands],ratios:[...r.ratios]};
      reports.length=0; // Don't retain visual telemetry in the test.
    }
    assert.ok(out.every(Number.isFinite));
    const rms=Math.sqrt(out.reduce((s,v)=>s+v*v,0)/out.length);
    assert.ok((allowSilent || rms>.001) && rms<.6, "bounded output");
    assert.ok(p.ex.simulated_rays()<=p.ex.ray_population());
    assert.ok(p.ex.active_voices()<=36);
    return out;
  }
  return {apply,render,state,lastRayPacket:()=>lastRayPacket,pause:()=>{ui.playing=false;vm.runInContext("params()",ui);}};
}
const difference=(a,b)=>Math.sqrt(a.reduce((s,v,i)=>s+(v-b[i])**2,0)/a.reduce((s,v)=>s+v*v,0));
for(const sr of [44100,48000]){
  // Start all renders in the same state and live-switch only one selector.
  function run(material,fx,knobs,bpm,focus,recursion){
    const h=harness(sr);h.apply(0,5);h.render(.35);h.apply(material,fx,knobs,bpm,focus,recursion);return h.render(2);
  }
  const base=run(0,5);
  assert.equal(difference(base,run(0,5)),0,"same seed/state is deterministic");
  for(let m=1;m<6;m++){
    const d=difference(base,run(m,5));
    assert.ok(d>.08,`Material ${m} delta too small ${d}`);
    console.log(`${sr} Hz | material ${m} | delta ${(d*100).toFixed(1)}%`);
  }
  for(let fx=0;fx<5;fx++){
    const d=difference(base,run(0,fx));
    assert.ok(d>.10,`FX ${fx} delta too small ${d}`);
    console.log(`${sr} Hz | FX ${fx} | delta ${(d*100).toFixed(1)}%`);
  }
  for(let rec=1;rec<=3;rec++){
    const d=difference(base,run(0,5,undefined,96,.485,rec));
    assert.ok(d>.01,`recursion level ${rec} does not alter audio`);
    console.log(`${sr} Hz | recursion ${rec*4}% | delta ${(d*100).toFixed(1)}%`);
  }
  // Individually audition each continuous control while playback is active.
  for(const [id,knobs] of [[0,[10,42,76,58]],[1,[68,95,76,58]],[2,[68,42,5,58]],[3,[68,42,76,20]]]){
    assert.ok(difference(base,run(0,5,knobs))>.03,`dial ${id} does not alter audio`);
  }
  assert.ok(difference(base,run(0,5,undefined,96,.15))>.03,"focus");
  assert.ok(difference(run(0,1,undefined,96),run(0,1,undefined,180))>.03,"tempo/delay");
}
// Full-strength recurrence must remain bounded and transport can stop it.
const long=harness(48000);
long.apply(3,0,undefined,96,.485,3);
const evolving=long.render(30);
const half=evolving.length/2;
assert.ok(difference(evolving.subarray(0,half),evolving.subarray(half))>.1);
long.apply(3,0,undefined,96,.485,0);
long.render(1);
long.apply(3,0,undefined,96,.485,3);
long.render(1);
long.pause();
long.render(.2,true);
assert.ok(long.render(.1,true).every(v=>v===0),"stop silences recursive tails");
console.log("30-second recurrence, live disable/re-enable, ray limits, and silence after stop verified");
console.log("Material, FX isolation, recursive evolution, live control changes, 4 dials, focus and tempo verified at 44.1/48 kHz");

// Exercise the standalone demonstration's exact synthetic scene and worker.
// No sample downloads, no AudioContext, no dependency on the live instrument.
const labDefs=code.slice(code.indexOf("const labNs = ["),code.indexOf("let mathWorker = null"));
const labFn=code.slice(code.indexOf("function labFixture()"),code.indexOf("function labResults("));
const labOut=[];
const labContext=vm.createContext({Float32Array,Float64Array,Math,WebAssembly,postMessage:d=>labOut.push(d)});
vm.runInContext(labDefs+labFn,labContext);
const fixture=vm.runInContext("labFixture()",labContext);
vm.runInContext(fs.readFileSync(join(root,"lab-worker.js"),"utf8"),labContext);
labContext.onmessage({data:{type:"run",wasmBytes,...fixture}});
const result=labOut.find(d=>d.type==="done");
assert.ok(result,JSON.stringify(labOut.find(d=>d.type==="error")));
for(const m of fixture.methods){
  const ys=result.curves[m.k];
  assert.ok(ys.length===fixture.Ns.length && ys.every(v=>Number.isFinite(v)&&v>=0));
  assert.ok(ys.at(-1)<ys[0],`synthetic convergence failed for ${m.k}`);
  console.log("Lab",m.k,ys.map(v=>v.toExponential(3)).join(", "));
}
console.log("Convergence Lab: actual worker, 12 trials, 4 methods, 5 ray counts verified");

// The visual overlay consumes the real processor's sampled offsets.
const visual=vm.createContext({ArrayBuffer,Math,Number,Array});
vm.runInContext(code.slice(code.indexOf("function visualRayBatch("),code.indexOf("function drawRayOverlay(")),visual);
const h=harness(48000); h.apply(3,0,[74,10,64,54],84,.485,1);const serene=h.render(3);
assert.ok(serene.every(Number.isFinite));
const packet=h.lastRayPacket();assert.ok(packet?.offsets.length>0,"real telemetry missing");
const rays=visual.visualRayBatch(packet,3,42);assert.ok(rays.length>0&&rays.length<=42);
for(const r of rays){assert.ok(r.x>=0&&r.x<=1);assert.ok(packet.offsets.some(x=>Math.abs(x/3-r.x)<1e-8));}
assert.equal(visual.visualRayBatch({offsets:[NaN,-.3,4],bands:[],ratios:[]},3).length,0);
assert.equal(visual.visualRayBatch({offsets:packet.offsets},0).length,0);
const neon = harness(48000);
neon.state.neon = true;
neon.apply(0,5,[35,0,45,80],96,.3,0);
const neonOut = neon.render(2);
assert.ok(neonOut.every(Number.isFinite));
console.log("Live ray telemetry, bounded display, malformed data rejection, Llum serena and reference Drone level verified");
