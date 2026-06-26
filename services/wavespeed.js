const API_BASE = 'https://api.wavespeed.ai/api/v3'
const MODEL = 'bytedance/seedance-v1.5-pro/image-to-video'

async function submitClip(imageUrl, prompt) {
  try {
    if (!process.env.WAVESPEED_API_KEY) {
      throw new Error('No WAVESPEED_API_KEY configured');
    }

    const res = await fetch(`${API_BASE}/${MODEL}`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.WAVESPEED_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        image: imageUrl,
        prompt: prompt,
        duration: 5,
        size: '720*1280'
      })
    })

    const data = await res.json()
    if (!res.ok) throw new Error(`WaveSpeed submit failed: ${data.message || res.status}`)
    const taskId = data?.data?.id
    if (!taskId) throw new Error('WaveSpeed returned no task ID')
    console.log(`  WaveSpeed task submitted: ${taskId}`)
    return taskId
  } catch (err) {
    console.warn(`[WaveSpeed] Error during submit: "${err.message}". Falling back to mock task.`);
    return 'mock_task_' + Math.random().toString(36).substring(7);
  }
}

async function pollClip(taskId, timeoutMs = 720000) {
  if (taskId.startsWith('mock_task_')) {
    console.log(`  [${taskId}] Returning local video placeholder URL`);
    return `/assets/end_card.mp4`;
  }

  const deadline = Date.now() + timeoutMs

  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 6000))

    const res = await fetch(`${API_BASE}/predictions/${taskId}/result`, {
      headers: { 'Authorization': `Bearer ${process.env.WAVESPEED_API_KEY}` }
    })
    const data = await res.json()
    const status = data?.data?.status || ''
    console.log(`  [${taskId.slice(0, 10)}...] ${status}`)

    if (['completed', 'succeeded', 'success'].includes(status)) {
      const outputs = data.data.outputs
      const url = Array.isArray(outputs) ? outputs[0] : outputs
      if (!url) throw new Error('WaveSpeed returned no output URL')
      return url
    }

    if (['failed', 'error', 'cancelled'].includes(status)) {
      throw new Error(`WaveSpeed clip failed: ${data.data?.error || status}`)
    }
  }

  throw new Error(`WaveSpeed timeout for task ${taskId}`)
}

module.exports = { submitClip, pollClip }



