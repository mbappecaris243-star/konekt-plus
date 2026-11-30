import {createServer} from 'node:http'
import {createReadStream} from 'node:fs'
import {stat} from 'node:fs/promises'
import {extname,relative,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'

const host = '127.0.0.1'
const port = Number(process.env.KONEKT_DEMO_PORT || 4173)
const dist = fileURLToPath(new URL('../dist/',import.meta.url))
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.txt':'text/plain; charset=utf-8','.webp':'image/webp'}

try {
  await stat(resolve(dist,'index.html'))
} catch {
  console.error('Build de démonstration absent. Exécutez pnpm build.')
  process.exit(1)
}
const server = createServer(async (request,response) => {
  if (!['GET','HEAD'].includes(request.method)) {
    response.writeHead(405,{Allow:'GET, HEAD'}).end()
    return
  }
  try {
    const {pathname} = new URL(request.url,'http://' + host)
    const path = resolve(dist,'.' + decodeURIComponent(pathname === '/' ? '/index.html' : pathname))
    const remainder = relative(dist,path)
    if (remainder === '..' || remainder.startsWith('..' + sep) || !remainder || resolve(dist,remainder) !== path) {
      response.writeHead(404).end()
      return
    }
    const file = await stat(path)
    if (!file.isFile()) {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200,{'Content-Type':types[extname(path)] || 'application/octet-stream','Content-Length':file.size})
    if (request.method === 'HEAD') response.end()
    else createReadStream(path).on('error',()=>response.destroy()).pipe(response)
  } catch {
    response.writeHead(404).end()
  }
})
server.listen(port,host,()=>console.log('Konekt+ · http://' + host + ':' + server.address().port))

