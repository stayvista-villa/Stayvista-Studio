const { submitClip, pollClip } = require('./wavespeed')
const fs = require('fs')
const path = require('path')

const CLIP_DURATION = 5  // seconds per clip — used to estimate cost before submitting

async function downloadClip(url, outputPath) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to download clip: ${res.statusText}`)
  const arrayBuffer = await res.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)
  fs.writeFileSync(outputPath, buffer)
}

async function generateClips(scenes, usageTracker) {
  if (usageTracker) {
    usageTracker.wavespeed = usageTracker.wavespeed || { clips: 0, seconds: 0 };
    usageTracker.wavespeed.clips += scenes.length;
    usageTracker.wavespeed.seconds += scenes.length * CLIP_DURATION;
  }
  // Submit all at once
  const taskIds = await Promise.all(
    scenes.map(scene => submitClip(scene.imageUrl, scene.video_prompt))
  )

  console.log(`  ${taskIds.length} clips submitted to WaveSpeed, polling for results...`)

  // Poll all in parallel
  const videos = await Promise.all(
    taskIds.map(id => pollClip(id))
  )

  // Download and write each video stream to outputs directory to make it server-accessible
  const clipUrls = await Promise.all(
    videos.map(async (videoUrl) => {
      if (videoUrl && (videoUrl.isMock || videoUrl.startsWith('/assets/'))) {
        return videoUrl.url || videoUrl
      }
      
      const filename = `wavespeed_${Math.random().toString(36).substring(2, 11)}.mp4`
      const outputPath = path.join(__dirname, '..', 'public', 'outputs', filename)
      
      fs.mkdirSync(path.dirname(outputPath), { recursive: true })
      await downloadClip(videoUrl, outputPath)
      return `/outputs/${filename}`
    })
  )

  return clipUrls
}

module.exports = { generateClips }


