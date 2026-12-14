import test from 'node:test'
import assert from 'node:assert/strict'
import {access, readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'
import {build} from 'esbuild'

const guide=await readFile('public/show-guide.html','utf8')
const notes=await readFile('public/START HERE.txt','utf8')
const {outputFiles}=await build({entryPoints:['src/performances.ts'],format:'esm',write:false})
const {performances}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))

test('Guide shortcuts, covers, project files and laptop instructions agree with the live set list',async()=>{
 const covers=[...guide.matchAll(/<a href="\.\/index\.html(#[a-z]+)"><figure><img src="\.\/art\/(.*?)\.webp"[^>]*><kbd>(.*?)<\/kbd><figcaption>([^<]+)/g)]
 assert.deepEqual(covers.map(m=>m.slice(1)),performances.map(s=>[s.hash,s.art,s.key,s.name]))
 for(const {name,art,hash} of performances){
  await access('public/examples/'+name+'.pfensemble')
  await access('public/art/'+art+'.webp')
  assert.ok(notes.split(/\r?\n/).some(line=>line.startsWith(name)&&line.endsWith('/'+hash)))
 }
 await access('public/Ensemble-Panel-Trio.zip')
})

for(const protocol of ['file:','https:'])test('The '+protocol+' guide switches languages without losing set destinations',()=>{
 const nav=['en','ko'].map(hreflang=>({hreflang,setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]}}))
 const links=[...guide.matchAll(/href="(\.\/index\.html(#[a-z]+))"/g)].map(([,href,hash])=>({href,hash}))
 const kit={hidden:false},location={protocol,hash:'#ko'},events={}
 const document={documentElement:{},getElementById:id=>id==='kit'?kit:null,
  querySelectorAll:selector=>selector==='nav a'?nav:selector==='a[href^="./index.html#"]'?links:[]}
 runInNewContext(guide.match(/<script>([\s\S]*?)<\/script>/)[1],{
  document,location,addEventListener:(event,fn)=>{events[event]=fn}
 })
 assert.equal(document.documentElement.lang,'ko')
 assert.equal(nav[1]['aria-current'],'true')
 location.hash='#en'
 events.hashchange()
 assert.equal(document.documentElement.lang,'en')
 assert.equal(nav[0]['aria-current'],'true')
 assert.equal(nav[1]['aria-current'],undefined)
 assert.equal(kit.hidden,protocol==='file:')
 assert.ok(links.length>=performances.length)
 for(const link of links)assert.equal(link.href,(protocol==='file:'?'./Open%20Ensemble.html':'./index.html')+link.hash)
})
