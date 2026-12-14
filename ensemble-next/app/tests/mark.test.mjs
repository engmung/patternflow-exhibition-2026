import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {markPixels,marks} from '../scripts/mark.mjs'

test('The dev server and offline build use matching Ensemble marks',async()=>{
 for(const [file,svg] of Object.entries(marks)){
  const source=await readFile(new URL('../public/'+file,import.meta.url),'utf8')
  assert.equal(source.replaceAll('\r\n','\n'),svg,'Run node scripts/mark.mjs to refresh '+file)
  assert.equal(svg.match(/<circle /g)?.length,4)
 }
})

test('Both install icon sizes show a front panel, two offset panels and one knob bank',()=>{
 for(const n of [192,512]){
  const bytes=markPixels(n)
  const pixel=(x,y)=>{
   const i=Math.floor((y+66)*n/416),j=Math.floor((x+34)*n/416)
   const p=i*(4*n+1)+1+j*4
   return bytes.subarray(p,p+4).toString('hex')
  }
  for(const x of [18,72])assert.equal(pixel(x,150),'f4efe6ff')
  for(const x of [48,104])assert.equal(pixel(x,150),'101012ff')
  assert.equal(pixel(150,150),'e8552eff')
  for(const x of [276,330])for(const y of [88,142])assert.equal(pixel(x,y),'f4efe6ff')
 }
})
