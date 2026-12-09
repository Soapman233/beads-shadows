import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {MessageChannel} from 'node:worker_threads';
import {isGenerationCancelled, useGeneration} from '../frontend/src/useGeneration';
import {STANDARD_CANDIDATES} from '../frontend/src/engine';
import {getPalette} from '../frontend/src/palettes/catalog';

const {ref,createRenderer}=createRequire(new URL('../frontend/package.json',import.meta.url))('vue');

function mountGenerators() {
 const renderer=createRenderer({insert(){},remove(){},createElement(){return {}},createText(){return {}},createComment(){return {}},setText(){},setElementText(){},parentNode(){return null},nextSibling(){return null},patchProp(){}});
 let generation!:ReturnType<typeof useGeneration>, preview!:ReturnType<typeof useGeneration>;
 const app=renderer.createApp({setup(){generation=useGeneration();preview=useGeneration();return ()=>null}});
 app.mount({});
 return {app, generation, preview};
}

test('Vue reactive constraints cross a native structured-clone message boundary',async()=>{
 const observed:any[]=[];
 // Transport adapter only: actual MessagePort serialization/receipt, no algorithm.
 class TransportWorker {
  onmessage?: (event:any)=>void;
  onerror?:()=>void;
  private channel=new MessageChannel();
  constructor(){
   this.channel.port2.on('message',data=>{
    observed.push(data);
    this.onmessage?.({data:{id:data.id,result:[]}});
   });
  }
  postMessage(data:any,transfer:ArrayBuffer[]){this.channel.port1.postMessage(data,transfer)}
  terminate(){this.channel.port1.close();this.channel.port2.close()}
 }
 const original=Object.getOwnPropertyDescriptor(globalThis,'Worker');
 Object.defineProperty(globalThis,'Worker',{value:TransportWorker,configurable:true,writable:true});
 const {app, generation}=mountGenerators();
 try{
  for(const input of [{required:ref([]).value,weight:3},{required:ref(['H7']).value,roi:ref([0,0,.5,1]).value,weight:3}]){
   const pixels=new Uint8ClampedArray([255,255,255,255]),mask=new Uint8Array([1]);
   const result=await generation.run(pixels,mask,1,1,true,32,8,input);
   assert.deepEqual(result,[]);
   assert.equal(generation.busy.value,false);
   const received=observed.at(-1);
   assert.deepEqual(received.constraints.required,Array.from(input.required));
   assert.deepEqual(received.constraints.roi,input.roi?Array.from(input.roi):undefined);
   assert.equal(received.constraints.weight,3);
   assert.deepEqual(Array.from(new Uint8ClampedArray(received.pixels)),[255,255,255,255]);
   assert.deepEqual(Array.from(new Uint8Array(received.mask)),[1]);
   assert.equal(pixels.byteLength,4);assert.equal(mask.byteLength,1);
  }
  assert.equal(observed.length,2);
 }finally{
  app.unmount();
  if(original)Object.defineProperty(globalThis,'Worker',original);else delete (globalThis as any).Worker;
 }
});

test('preview matches each formal preset and board with the selected palette and stock', async (t) => {
 const workerScope = {onmessage: (_event: any) => {}, postMessage: (_data: any) => {}};
 const originalSelf = Object.getOwnPropertyDescriptor(globalThis, 'self');
 const originalWorker = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
 Object.defineProperty(globalThis, 'self', {configurable: true, value: workerScope});
 t.after(() => {
  if (originalSelf) Object.defineProperty(globalThis, 'self', originalSelf); else Reflect.deleteProperty(globalThis, 'self');
  if (originalWorker) Object.defineProperty(globalThis, 'Worker', originalWorker); else Reflect.deleteProperty(globalThis, 'Worker');
 });
 await import('../frontend/src/generation.worker');
 const previewCounts: number[] = [];
 class LocalWorker {
  onmessage?: (event: any) => void;
  private terminated = false;
  terminate() { this.terminated = true; }
  postMessage(data: any, transfer: ArrayBuffer[]) {
   const input = structuredClone(data, {transfer});
   queueMicrotask(() => {
    if (this.terminated) return;
    workerScope.postMessage = result => {
     if (input.mode === 'preview') previewCounts.push(result.result.length);
     this.onmessage?.({data: result});
    };
    workerScope.onmessage({data: input});
   });
  }
 }
 Object.defineProperty(globalThis, 'Worker', {configurable: true, value: LocalWorker});
 const {app, generation, preview} = mountGenerators();
 t.after(() => app.unmount());
 const paletteId = 'pixel-perler';
 const palette = getPalette(paletteId)!;
 const allowed = palette.colors.slice(0,3).map(color => color.code);
 for (const [width,height] of [[10,6], [1,250]]) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  const mask = new Uint8Array(width * height).fill(1);
  for (let i = 0; i < mask.length; i++) {
   pixels.set([i % 255, 255 - i % 255, 128, i % 5 ? 255 : 0], i * 4);
   if (i % 7 === 0) mask[i] = 0;
  }
  const candidates = generation.run(pixels,mask,width,height,false,48,12,undefined,paletteId,allowed);
  const cancelled = preview.runPreview(pixels,mask,width,height,32,8,paletteId,allowed);
  preview.cancel();
  await assert.rejects(cancelled, isGenerationCancelled);
  const formal = await candidates;
  for (const [index, preset] of STANDARD_CANDIDATES.entries()) {
   const pattern = await preview.runPreview(pixels,mask,width,height,preset.n,preset.k,paletteId,allowed);
   assert.deepEqual(pattern, formal[index].pattern);
   assert.equal(pattern.paletteId, paletteId);
   assert.ok(pattern.cells.some(Boolean));
   assert.ok(pattern.cells.every(code => code === null || allowed.includes(code)));
   if (width === 1) assert.equal(formal[index].board, index === 0 ? '29x29' : '58x58');
  }
  const [smooth] = await generation.run(pixels,mask,width,height,true,'58x29',16,undefined,paletteId,allowed);
  assert.deepEqual(await preview.runPreview(pixels,mask,width,height,'58x29',16,paletteId,allowed), smooth.pattern);
  await assert.rejects(preview.runPreview(pixels,mask,width,height,48,12,paletteId,[]), /没有可用库存/);
  assert.equal(preview.busy.value, false);
  assert.equal(pixels.byteLength, width * height * 4);
  assert.equal(mask.byteLength, width * height);
 }
 assert.deepEqual(previewCounts, Array(8).fill(1));
});
