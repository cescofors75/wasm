import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {bytes} from './helpers.mjs';

test('live A/B follows the same source and controls, matches level and can return to one engine',()=>{
  let Processor;
  const messages = [];
  vm.runInNewContext(readFileSync(new URL('../processor.js',import.meta.url),'utf8'),{
    AudioWorkletProcessor:class { port={postMessage:msg=>messages.push(msg)}; },
    registerProcessor:(_,cls)=>{Processor=cls;}, sampleRate:48000
  });
  const p=new Processor({processorOptions:{wasmBytes:bytes}});
  const ab=(after,match)=>p.onMsg({type:'liveAB',after,match});
  ab(false,true);
  const input=Float32Array.from({length:48000},(_,i)=>0.18*Math.sin(i*.057)+.11*Math.cos(i*.033));
  const win=Float32Array.from({length:2048},(_,i)=>.5*(1-Math.cos(i*2*Math.PI/2047)));
  p.onMsg({type:'sample',data:input,sampleRate:48000});
  p.onMsg({type:'window',data:win});
  p.onMsg({type:'params',focus:.3,aperture:.1,grainMs:122,grainRate:231,gain:.28,master:1});
  const out=[new Float32Array(128),new Float32Array(128)];
  function run(n) {
    for(let i=0;i<n;i++) {
      p.process([], [out]);
      assert(out[0].every(Number.isFinite));
    }
  }
  run(750); ab(true,true); run(750);
  assert.equal(p.blend,1);
  assert(p.powerA>0 && p.powerB>0);
  const ratio=p.trimA**2*p.powerA/(p.trimB**2*p.powerB);
  assert(Math.abs(10*Math.log10(ratio))<1);
  assert(p.pair[1].ex.top36_mean_retention()>p.pair[0].ex.top36_mean_retention());
  ab(false,true);run(40);assert.equal(p.blend,0);
  ab(false,false);assert(!p.pair);run(40);
  ab(true,false);run(40);ab(true,true);run(40);
  p.onMsg({type:'sample',data:new Float32Array(3),sampleRate:44100});run(40);
  assert(!messages.some(m=>m.type==='enginemismatch'));
});
