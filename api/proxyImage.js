module.exports = async function (req, res) {
  const { url } = req.query
  console.log('[proxy-image] request for:', url)
  if (!url) return res.status(400).json({ error: 'Missing url' })

  try {
    const r = await fetch(url)
    console.log('[proxy-image] upstream status:', r.status, url)
    if (!r.ok) return res.status(502).json({ error: 'Upstream fetch failed: ' + r.status })

    const contentType = r.headers.get('content-type') || 'image/jpeg'
    const buf = Buffer.from(await r.arrayBuffer())

    res.setHeader('Content-Type', contentType)
    res.setHeader('Cache-Control', 'public, max-age=3600')
    res.send(buf)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
}
