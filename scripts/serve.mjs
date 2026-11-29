// Local development preview only; production is static GitHub Pages.
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.wasm':'application/wasm','.json':'application/json','.gz':'application/octet-stream'};
const server=createServer(async(req,res)=>{
  try {
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const relative=pathname==='/'?'index.html':pathname.slice(1);
    if(!/^(?:index\.html|style\.css|src\/[^/]+\.mjs|vendor\/[^?]+)$/.test(relative))throw Error();
    const path=resolve(root,relative);if(!path.startsWith(root+sep))throw Error();
    const info=await stat(path);if(!info.isFile())throw Error();
    res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream','Cache-Control':'no-store'});
    res.end(req.method==='HEAD'?undefined:await readFile(path));
  }catch {res.writeHead(404);res.end('Not found');}
});
server.listen(Number(process.env.PORT||4178),'127.0.0.1',()=>console.log(`Local: http://127.0.0.1:${server.address().port}`));
