import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const source=(await readFile('frontend/src/lib/audio/capture.js','utf8')).replace("'./wav'",JSON.stringify(pathToFileURL(resolve('frontend/src/lib/audio/wav.js')).href));
const {startCapture}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
let node,stopped=0;
const track={stop(){stopped++;}};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[track]})}}});
globalThis.AudioContext=class{
  sampleRate=16000;audioWorklet={addModule:async()=>{}};
  createMediaStreamSource(){return {connect(){},disconnect(){}};}
  destination={};async resume(){}async close(){}
};
globalThis.AudioWorkletNode=class{
  constructor(){node=this;this.port={onmessage:null,postMessage:()=>this.port.onmessage({data:'flushed'})};}
  connect(){}disconnect(){}
};
const chunks=[];let limits=0;
const capture=await startCapture(blob=>chunks.push(blob),250,()=>limits++);
node.port.onmessage({data:new Float32Array(5000).fill(.02)});
node.port.onmessage({data:new Float32Array(5000).fill(.02)});
await capture.stop();
assert.equal(limits,1);assert.equal(stopped,1);
const total=chunks.reduce((n,c)=>n+c.size-44,0);
assert.equal(total,8000); // exact quarter second at 16 kHz PCM16
console.log('Browser capture sample budget, single limit callback and microphone cleanup passed.');
