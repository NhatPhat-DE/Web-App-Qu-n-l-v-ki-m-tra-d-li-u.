import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {stripTypeScriptTypes} from 'node:module'
const read=p=>fs.readFileSync(p,'utf8')
const model=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('src/theme/themeModel.ts'))).toString('base64'))
const css=read('src/theme/themes.css'),html=read('index.html')
const bootstrap=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1]
const declarations=s=>Object.fromEntries([...s.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(m=>[m[1],m[2].trim()]))
const shared=declarations(css.match(/:root\s*\{([^}]+)\}/)[1])
const tokens=theme=>({...shared,...declarations(css.match(new RegExp('\\[data-theme="'+theme+'"\\]\\s*\\{([^}]+)\\}'))[1])})
function luminance(hex){const a=hex.slice(1).match(/../g).map(n=>parseInt(n,16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);return a[0]*.2126+a[1]*.7152+a[2]*.0722}
function ratio(a,b){a=luminance(a);b=luminance(b);return(Math.max(a,b)+.05)/(Math.min(a,b)+.05)}
function early(saved,blocked=false){const attrs={},meta={},root={style:{},setAttribute:(k,v)=>attrs[k]=v};vm.runInNewContext(bootstrap,{localStorage:{getItem(){if(blocked)throw Error();return saved}},document:{documentElement:root,querySelector:()=>({setAttribute:(k,v)=>meta[k]=v})},window:{matchMedia(){throw Error('Do not consult device preference')}}});return{attrs,meta,scheme:root.style.colorScheme}}
test('Supported themes are exactly light, dark and galaxy',()=>{assert.deepEqual([...model.SUPPORTED_THEMES],['light','dark','galaxy']);for(const theme of model.SUPPORTED_THEMES)assert.equal(model.normalizeTheme(theme),theme)})
test('Legacy and corrupt preferences fall back to default; dark is preserved',()=>{for(const old of ['system','warm','soft','default','DARK','',null,undefined,{},42])assert.equal(model.normalizeTheme(old),'light');assert.equal(model.normalizeTheme('dark'),'dark')})
test('Native controls use dark color scheme in both dark palettes',()=>{assert.equal(model.themeColorScheme('light'),'light');assert.equal(model.themeColorScheme('dark'),'dark');assert.equal(model.themeColorScheme('galaxy'),'dark')})
test('Actual before-paint script agrees with theme model, independently of device preference',()=>{for(const saved of ['light','dark','galaxy','system','soft','warm','invalid','',null]){const theme=model.normalizeTheme(saved),e=early(saved);assert.equal(e.attrs['data-theme'],theme);assert.equal(e.attrs['data-theme-preference'],theme);assert.equal(e.scheme,model.themeColorScheme(theme))}})
test('Blocked localStorage still initializes default before paint',()=>{const e=early(null,true);assert.equal(e.attrs['data-theme'],'light');assert.equal(e.scheme,'light');assert.equal(e.meta.content,'#f8fafc')})
for(const theme of model.SUPPORTED_THEMES){
 test(`${theme}: real palette covers text, controls, borders, navigation and statuses`,()=>{const t=tokens(theme);for(const key of ['bg-app','bg-surface','bg-surface-elevated','bg-input','text-primary','text-secondary','text-muted','border-default','border-input','border-focus','dg-nav','primary','primary-contrast','success','warning','danger'])assert.match(t['--'+key],/^#[\da-f]{6}$/i,key)})
 test(`${theme}: actual normal-text and badge tokens meet WCAG AA`,()=>{const t=tokens(theme);for(const fg of ['text-primary','text-secondary','text-muted'])for(const bg of ['bg-app','bg-surface','bg-surface-elevated','bg-surface-muted','bg-input'])assert.ok(ratio(t['--'+fg],t['--'+bg])>=4.5,`${fg} on ${bg}: ${ratio(t['--'+fg],t['--'+bg]).toFixed(2)}`);for(const status of ['primary','success','warning','danger','info'])assert.ok(ratio(t['--'+status],t['--'+status+'-subtle'])>=4.5,status)})
 test(`${theme}: login introduction remains legible on dark surfaces`,()=>{const t=tokens(theme);for(const fg of ['auth-story-text','auth-story-secondary','auth-story-muted','auth-story-accent'])for(const bg of ['auth-story-bg','auth-story-card'])assert.ok(ratio(t['--'+fg],t['--'+bg])>=4.5,fg+' on '+bg)})
}
test('Primary labels meet AA including Galaxy gradient and hover endpoints',()=>{for(const theme of ['light','dark']){const t=tokens(theme);for(const bg of ['primary','primary-hover'])assert.ok(ratio(t['--primary-contrast'],t['--'+bg])>=4.5)}for(const bg of ['#7c3aed','#4f46e5','#8250e5','#5750df'])assert.ok(ratio('#ffffff',bg)>=4.5)})
test('Three concise options preserve keyboard menu semantics and Lucide icons',()=>{const s=read('src/workspace/ThemeSwitcher.tsx');assert.deepEqual([...s.matchAll(/key: '(light|dark|galaxy)', label: '([^']+)'/g)].map(m=>[m[1],m[2]]),[['light','Mặc định'],['dark','Tối'],['galaxy','Galaxy']]);for(const piece of ['role="menu"','role="menuitemradio"','aria-checked','handleKeyDown','Escape','pointerdown','ChevronDown','<Check'])assert.ok(s.includes(piece),piece)})
test('Autofill and chart gradients inherit semantic theme tokens',()=>{for(const piece of ['input:-webkit-autofill','-webkit-text-fill-color: var(--text-primary)','caret-color: var(--text-primary)'])assert.ok(css.includes(piece),piece);const s=read('src/workspace/QualityTrendChart.tsx');assert.ok(s.includes("'var(--chart-success)'"));assert.ok(s.includes("'var(--chart-danger)'"))})