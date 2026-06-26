process.on('uncaughtException', (err) => {
  console.error('Critical Uncaught Error:', err)
})

require('dotenv').config()
const express = require('express')
const cors = require('cors')
const path = require('path')
const fs = require('fs')

const app = express()

// Ensure public/outputs directory exists for saving compiled reels
const outputsDir = path.join(__dirname, 'public', 'outputs')
if (!fs.existsSync(outputsDir)) {
  fs.mkdirSync(outputsDir, { recursive: true })
}

app.use(cors())
app.use(express.json({ limit: '50mb' }))
app.use(express.static(path.join(__dirname, 'public')))
app.use('/custom_tracks', express.static(path.join(__dirname, 'custom_tracks')))
app.use('/assets', express.static(path.join(__dirname, 'assets')))
app.use('/logos', express.static(path.join(__dirname, 'logos')))
app.use('/outputs', express.static(outputsDir))

// ── Standard API Routing Channels ───────────────────────────────────────────
const authMiddleware = require('./middleware/auth')
app.all('/api/properties', require('./api/properties'))
app.all('/api/generate', authMiddleware, require('./api/generateAsync'))
app.all('/api/generate-async', authMiddleware, require('./api/generateAsync'))
app.all('/api/usage', require('./api/usage'))
app.get('/api/proxy-video', require('./api/proxyVideo'))
app.get('/api/proxy-image', require('./api/proxyImage'))



// ── Advanced Reel Assembly Routing Channels ─────────────────────────────────

// Track A: URL JSON payload (Safely unpacks object properties from assembly handler file)
const assembleModule = require('./api/assemble')
const assembleHandler = typeof assembleModule === 'function'
  ? assembleModule
  : (assembleModule.assembleHandler || assembleModule.default || assembleModule)

app.post('/api/assemble', assembleHandler)

// Track B: Multipart Form-Data upload processing wrapper
const assembleUploadHandler = require('./api/assembleUpload')
app.post('/api/assemble-upload', assembleUploadHandler)

// Job Polling status channels
app.all('/api/job/:id', require('./api/job'))
app.all('/api/job', require('./api/job'))

const PORT = process.env.PORT || 3000
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`)
})