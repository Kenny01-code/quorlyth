// Local AI server for development. Run:  npm run dev:ai   (needs Node 20.6 or newer)
import http from 'node:http'
import fs from 'node:fs'
import { chat, json, realtimeSession, speak, speakElevenLabs, speakElevenLabsStream, speakStream } from './openai.mjs'
import { linkPreview } from './link-preview.mjs'

// load .env without any extra package
if (fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}

const routes = { '/api/chat': chat, '/api/json': json, '/api/link-preview': linkPreview, '/api/realtime-session': realtimeSession, '/api/speak': speak, '/api/speak-eleven': speakElevenLabs, '/api/speak-eleven-stream': speakElevenLabsStream, '/api/speak-stream': speakStream }
http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end() }
  const path = (req.url || '').split('?')[0]
  const h = routes[path]
  if ((req.method === 'POST' && path !== '/api/link-preview' && h) || (req.method === 'GET' && path === '/api/link-preview')) return h(req, res)
  res.statusCode = 404
  res.end('Not found')
}).listen(8787, () => console.log('Quorlyth AI server on http://localhost:8787' + (process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY ? '' : '  (add GEMINI_API_KEY or OPENAI_API_KEY)')))
