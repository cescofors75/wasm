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
  const context = vm.createContext({
    WebAssembly, Float32Array, Uint8Array, Math, performance, sampleRate: sr,
    AudioWorkletProcessor: class { constructor() { this.port = {postMessage: d => reports.push(d)}; } },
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
  const state={knobs:[68,42,76,58],focus:.485,bpm:96,material:0,fx:5};
  const ui=vm.createContext({state,node:{},duration:3,playing:true,post:send,Math});
  vm.runInContext(mapping,ui);
  function apply(material,fx,knobs=state.knobs,bpm=state.bpm,focus=state.focus){
    Object.assign(state,{material,fx,knobs,bpm,focus});
    messages.length=0;
    vm.runInContext("syncSound()", ui);
    assert.deepEqual(messages.map(x=>x.type),["material","space","reverb","modulation","effects","advancedfx","params"]);
    assert.equal(messages[0].kind,material);
    const [, space, reverb, mod, effects, advanced]=messages;
    assert.equal(mod.depth, knobs[1]*.0045);
    assert.equal(effects.delayTime,30/bpm);
    for(const [enabled,id] of [[space.oct,0],[effects.delayWet,1],[effects.chorusWet,2],[advanced.phaserWet,3],[advanced.flangerWet,4]]) assert.equal(enabled>0,fx===id,"only selected FX is active");
    assert.ok(reverb.wet>=0 && reverb.wet<=.55);
    assert.ok(!reports.some(d=>d.type==="enginemismatch"));
  }
  function render(seconds) {
    const n=Math.floor(sr*seconds/block)*block, out=new Float32Array(n*2);
    const left=new Float32Array(block),right=new Float32Array(block);
    for(let i=0;i<n;i+=block){
      assert.ok(p.process([],[[left,right]]));
      for(let j=0;j<block;j++){out[(i+j)*2]=left[j];out[(i+j)*2+1]=right[j];}
      reports.length=0; // Don't retain visual telemetry in the test.
    }
    assert.ok(out.every(Number.isFinite));
    const rms=Math.sqrt(out.reduce((s,v)=>s+v*v,0)/out.length);
    assert.ok(rms>.001 && rms<.6, "non-silent, bounded output");
    return out;
  }
  return {apply,render,state};
}
const difference=(a,b)=>Math.sqrt(a.reduce((s,v,i)=>s+(v-b[i])**2,0)/a.reduce((s,v)=>s+v*v,0));
for(const sr of [44100,48000]){
  // Start all renders in the same state and live-switch only one selector.
  function run(material,fx,knobs,bpm,focus){
    const h=harness(sr);h.apply(0,5);h.render(.35);h.apply(material,fx,knobs,bpm,focus);return h.render(2);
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
  // Individually audition each continuous control while playback is active.
  for(const [id,knobs] of [[0,[10,42,76,58]],[1,[68,95,76,58]],[2,[68,42,5,58]],[3,[68,42,76,20]]]){
    assert.ok(difference(base,run(0,5,knobs))>.03,`dial ${id} does not alter audio`);
  }
  assert.ok(difference(base,run(0,5,undefined,96,.15))>.03,"focus");
  assert.ok(difference(run(0,1,undefined,96),run(0,1,undefined,180))>.03,"tempo/delay");
}
console.log("Material, FX isolation, live control changes, 4 dials, focus and tempo verified at 44.1/48 kHz");
