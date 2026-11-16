/** Local QA preview only. Builds are served without modifying the running QA app. */
import {preview} from '../frontend/node_modules/vite/dist/node/index.js';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../frontend/',import.meta.url));
if(!existsSync(new URL('../frontend/dist/index.html',import.meta.url))){throw new Error('Build frontend first: npm --prefix frontend run build');}
const localOrigins=new Set(['http://localhost:5179','http://127.0.0.1:5179']);
const server=await preview({
 configFile:false,root,
 plugins:[{name:'ui8-local-qa-origin',configurePreviewServer(server){
  server.middlewares.use((req,res,next)=>{
   if(!req.url?.startsWith('/api/'))return next();
   const origin=req.headers.origin;
   if((origin&&!localOrigins.has(origin))||(!origin&&!['GET','HEAD','OPTIONS'].includes(req.method??'GET'))){
    res.statusCode=403;res.setHeader('Content-Type','application/json');res.end(JSON.stringify({error:{code:'PREVIEW_ORIGIN_REJECTED',message:'Use the local UI-8 preview origin.'}}));return;
   }
   next();
  });
 }}],
 preview:{host:'127.0.0.1',port:5179,strictPort:true,proxy:{'/api':{
  target:'http://127.0.0.1:5178',changeOrigin:true,
  // QA backend trusts its existing origin. Cookie, CSRF and role checks remain enabled.
  headers:{Origin:'http://localhost:5178'},
 }}},
});
console.log('UI-8 preview: http://localhost:5179/');
console.log('API chain: 5179 -> QA proxy 5178 -> QA backend 8018; production 8000 unused.');
server.printUrls();
