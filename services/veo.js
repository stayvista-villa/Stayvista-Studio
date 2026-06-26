const { GoogleGenAI } = require('@google/genai')

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })

async function submitClip(imageUrl, prompt) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('No GEMINI_API_KEY configured');
    }

    // Fetch image and convert to base64
    const imageResponse = await fetch(imageUrl)
    if (!imageResponse.ok) throw new Error(`Failed to fetch image: ${imageUrl}`)
    const imageBuffer = await imageResponse.arrayBuffer()
    const base64Image = Buffer.from(imageBuffer).toString('base64')

    const ext = imageUrl.split('?')[0].split('.').pop().toLowerCase()
    const mimeType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'

    let operation = await ai.models.generateVideos({
      model: 'veo-2.0-generate-001',
      prompt: prompt,
      image: {
        imageBytes: base64Image,
        mimeType: mimeType
      },
      config: {
        aspectRatio: '9:16',
        durationSeconds: 5,
        numberOfVideos: 1
      }
    })

    return operation
  } catch (err) {
    console.warn(`[Veo] Error during submit: "${err.message}". Falling back to mock task.`);
    return { isMock: true, id: 'mock_task_' + Math.random().toString(36).substring(7) };
  }
}

async function pollClip(operation, timeoutMs = 600000) {
  if (operation.isMock) {
    console.log(`  [${operation.id}] Returning local video placeholder URL`);
    return { isMock: true, url: `/assets/end_card.mp4` };
  }

  const deadline = Date.now() + timeoutMs

  while (!operation.done) {
    if (Date.now() > deadline) throw new Error('Veo timed out')

    console.log('Waiting for Veo clip...')
    await new Promise(r => setTimeout(r, 10000))

    operation = await ai.operations.getVideosOperation({ operation })
  }

  const video = operation.response?.generatedVideos?.[0]?.video
  if (!video) throw new Error('Veo returned no video')

  return video
}

async function downloadClip(video, downloadPath) {
  if (video.isMock) {
    return;
  }
  // Downloads the video file directly to the target path
  await ai.files.download({ file: video, downloadPath })
}

module.exports = { submitClip, pollClip, downloadClip }
