module.exports = async function (req, res) {
  if (req.method !== 'GET') return res.status(405).end()

  const { url } = req.query
  if (!url) return res.status(400).json({ error: 'Missing url param' })

  try {
    const upstream = await fetch(url)
    if (!upstream.ok) return res.status(502).json({ error: 'Upstream fetch failed' })

    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'video/mp4')
    const buf = await upstream.arrayBuffer()
    res.end(Buffer.from(buf))
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
}
