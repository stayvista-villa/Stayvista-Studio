// reelAssembler.js — browser-side FFmpeg.wasm reel builder
// Flow: title card → clips (with headline+sub overlay) → end_card.mp4 → mixed music
// Uses @ffmpeg/ffmpeg v0.12 (ESM, loaded from CDN)

const CAMPAIGN_MUSIC = {
  'Luxury Stay': 'cinematic_1.mp3',
  'Weekend Escape': 'acoustic_spring.mp3',
  'Monsoon Getaway': 'cinematic_mountain.mp3',
  'Family Retreat': 'joyful_funk.mp3',
  'Anniversary Special': 'cinematic_1.mp3',
  'Corporate Offsite': 'dramatic_trailer.mp3',
  'Summer Holiday': 'afro_pop.mp3',
  'New Year': 'dramatic_trailer.mp3',
  'New Year Celebration': 'dramatic_trailer.mp3'
}

// ── Public entry point ────────────────────────────────────────────────────────

async function assembleReel(result, onProgress) {
  const { FFmpeg } = await import('https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm/index.js')
  const { fetchFile, toBlobURL } = await import('https://cdn.jsdelivr.net/npm/@ffmpeg/util@0.12.1/dist/esm/index.js')

  onProgress?.('Loading video engine...')

  const ffmpeg = new FFmpeg()
  ffmpeg.on('log', ({ message }) => console.log('[ffmpeg]', message))
  ffmpeg.on('progress', ({ progress }) => {
    onProgress?.(`Encoding reel... ${Math.round(progress * 100)}%`)
  })

  const coreURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm'
  const ffpkgURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm'
  await ffmpeg.load({
    coreURL: await toBlobURL(`${coreURL}/ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURL(`${coreURL}/ffmpeg-core.wasm`, 'application/wasm'),
    workerURL: await toBlobURL(`${ffpkgURL}/worker.js`, 'text/javascript'),
  })

  onProgress?.('Fetching clips...')

  const brand = result.brand || 'stayvista'
  const campaign = result.campaign || 'Luxury Stay'
  const clips = result.clips || []

  // ── 1. Fetch all clip videos via server proxy (avoids CORS on WaveSpeed CDN)
  for (let i = 0; i < clips.length; i++) {
    onProgress?.(`Fetching clip ${i + 1} of ${clips.length}...`)
    const proxyUrl = clips[i].clipSrc.startsWith('/') 
      ? clips[i].clipSrc 
      : `/api/proxy-video?url=${encodeURIComponent(clips[i].clipSrc)}`
    const data = await fetchFile(proxyUrl)
    await ffmpeg.writeFile(`clip${i}.mp4`, data)
  }

  // ── 2. Fetch end card ─────────────────────────────────────────────────────
  onProgress?.('Fetching end card...')
  const endCardData = await fetchFile('/assets/end_card.mp4')
  await ffmpeg.writeFile('end_card.mp4', endCardData)

  // ── 3. Fetch music ────────────────────────────────────────────────────────
  const musicFile = CAMPAIGN_MUSIC[campaign] || 'cinematic_1.mp3'
  onProgress?.('Fetching music...')
  const musicData = await fetchFile(`/custom_tracks/${musicFile}`)
  await ffmpeg.writeFile('music.mp3', musicData)

  // ── 4. Fetch logo ─────────────────────────────────────────────────────────
  const logoData = await fetchFile(`/logos/${brand}_white.png`)
  await ffmpeg.writeFile('logo.png', logoData)

  return _processReel(ffmpeg, result, clips, brand, onProgress)
}

async function _processReel(ffmpeg, result, clips, brand, onProgress) {
  // ── Title card + text overlays + end card + concat + music ───────────────

  // ── 5. Property text variables (used in first-clip overlay) ──────────────
  const titleText = escapeFFmpeg(result.propertyName || 'Villa')
  const locationText = escapeFFmpeg(result.propertyLocation || '')

  // ── 6. Add text overlays + logo watermark to each clip ───────────────────
  for (let i = 0; i < clips.length; i++) {
    onProgress?.(`Burning text on clip ${i + 1}...`)
    const clip = clips[i]
    const headline = escapeFFmpeg(clip.headline || '')
    const sub = escapeFFmpeg(clip.sub || '')
    const isFirst = i === 0
    const isLast = i === clips.length - 1
    const isPreLast = i === clips.length - 2 && clips.length > 2

    let filterStr = ''
    if (isFirst) {
      // safe zone calculation for first clip
      const titleLines = wrapTextLocal(titleText, 20)
      const locLines = locationText ? wrapTextLocal(locationText, 26) : []
      const subLines = sub ? wrapTextLocal(sub, 26) : []
      const N_title = titleLines.length
      const N_loc = locLines.length
      const N_sub = subLines.length
      const titleLH = 64, locLH = 42, subLH = 36, spacer1 = 18, spacer2 = 18
      const totalH = N_title * titleLH + (N_loc > 0 ? spacer1 + N_loc * locLH : 0) + (N_sub > 0 ? spacer2 + N_sub * subLH : 0)
      const startY = 1920 - 340 - totalH - 20

      let vfParts = []
      for (let idx = 0; idx < N_title; idx++) {
        const yVal = startY + idx * titleLH
        vfParts.push(`drawtext=text='${escapeFFmpeg(titleLines[idx])}':fontsize=56:fontcolor=white:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.9:shadowx=2:shadowy=2:alpha='min(1,max(0,(t-0.2)/0.4))'`)
      }
      let locStart = startY + N_title * titleLH
      if (N_loc > 0) {
        locStart += spacer1
        for (let idx = 0; idx < N_loc; idx++) {
          const yVal = locStart + idx * locLH
          vfParts.push(`drawtext=text='${escapeFFmpeg(locLines[idx])}':fontsize=38:fontcolor=white@0.80:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.7:shadowx=1:shadowy=1:alpha='min(1,max(0,(t-0.35)/0.4))'`)
        }
      }
      if (N_sub > 0) {
        const subStart = locStart + N_loc * locLH + spacer2
        for (let idx = 0; idx < N_sub; idx++) {
          const yVal = subStart + idx * subLH
          vfParts.push(`drawtext=text='${escapeFFmpeg(subLines[idx])}':fontsize=32:fontcolor=#C8A96E:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.8:shadowx=1:shadowy=1:alpha='min(1,max(0,(t-0.5)/0.4))'`)
        }
      }
      filterStr = vfParts.join(',')
    } else if (isLast) {
      // CTA layout for last clip
      const hlLines = wrapTextLocal(headline, 20)
      const subLines = sub ? wrapTextLocal(sub, 26) : []
      const N_hl = hlLines.length
      const N_sub = subLines.length
      const hlLH = 82, subLH = 54, urlLH = 48, spacer1 = 20, spacer2 = 70
      const totalH = N_hl * hlLH + (N_sub > 0 ? spacer1 + N_sub * subLH : 0) + spacer2 + urlLH
      const startY = Math.round(1920 / 2 - totalH / 2)

      let vfParts = []
      for (let idx = 0; idx < N_hl; idx++) {
        const yVal = startY + idx * hlLH
        vfParts.push(`drawtext=text='${escapeFFmpeg(hlLines[idx])}':fontsize=72:fontcolor=white:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.9:shadowx=2:shadowy=2:alpha='min(1,max(0,(t-0.15)/0.45))'`)
      }
      let subStart = startY + N_hl * hlLH
      if (N_sub > 0) {
        subStart += spacer1
        for (let idx = 0; idx < N_sub; idx++) {
          const yVal = subStart + idx * subLH
          vfParts.push(`drawtext=text='${escapeFFmpeg(subLines[idx])}':fontsize=42:fontcolor=white@0.85:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.8:shadowx=1:shadowy=1:alpha='min(1,max(0,(t-0.3)/0.45))'`)
        }
        subStart += N_sub * subLH
      }
      const urlY = subStart + spacer2
      const ctaUrlEsc = escapeFFmpeg('stayvista.com')
      vfParts.push(`drawtext=text='${ctaUrlEsc}':fontsize=38:fontcolor=#C8A96E:x=(w-text_w)/2:y=${urlY}:shadowcolor=black@0.7:shadowx=1:shadowy=1:alpha='min(1,max(0,(t-0.5)/0.35))'`)
      filterStr = vfParts.join(',')
    } else {
      // feature layout for middle clips
      const hlLines = wrapTextLocal(headline, 20)
      const subLines = sub ? wrapTextLocal(sub, 26) : []
      const N_hl = hlLines.length
      const N_sub = subLines.length
      const headlineSize = N_hl <= 2 ? 60 : 52
      const headlineLH = headlineSize + 10
      const subLH = 42, spacer = 18
      const startY = 210 + 80 // 290
      const totalH = N_hl * headlineLH + (N_sub > 0 ? spacer + N_sub * subLH : 0)
      const scrimH = startY + totalH + 40

      let vfParts = []
      for (let idx = 0; idx < N_hl; idx++) {
        const yVal = startY + idx * headlineLH
        vfParts.push(`drawtext=text='${escapeFFmpeg(hlLines[idx])}':fontsize=${headlineSize}:fontcolor=white:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.9:shadowx=2:shadowy=2:alpha='min(1,max(0,(t-0.18)/0.4))'`)
      }
      let subStart = startY + N_hl * headlineLH
      if (isPreLast) {
        const goldY = subStart + 6
        vfParts.push(`drawbox=x=(w-60)/2:y=${goldY}:w=60:h=2:color=#C8A96E@0.9:t=fill`)
        subStart += spacer + 4
      } else {
        subStart += spacer
      }
      for (let idx = 0; idx < N_sub; idx++) {
        const yVal = subStart + idx * subLH
        vfParts.push(`drawtext=text='${escapeFFmpeg(subLines[idx])}':fontsize=40:fontcolor=white@0.88:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.8:shadowx=1:shadowy=1:alpha='min(1,max(0,(t-0.35)/0.4))'`)
      }
      filterStr = vfParts.join(',')
    }

    // Overlay logo (top-right, 52px margin) if available
    await ffmpeg.exec([
      '-i', `clip${i}.mp4`,
      '-i', 'logo.png',
      '-filter_complex',
      [
        `[1:v]scale=160:-1[logo]`,
        `[0:v][logo]overlay=W-w-52:72:alpha=straight[base]`,
        `[base]${filterStr}[out]`
      ].join(';'),
      '-map', '[out]',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an',
      `clip${i}_text.mp4`
    ])
  }

  // ── 7. Normalize end card — blur-fill so no subject gets cropped ──────────
  onProgress?.('Preparing end card...')
  await ffmpeg.exec([
    '-i', 'end_card.mp4',
    '-filter_complex',
    [
      // Background: scale to fill, heavy blur (updated to 1080x1920)
      `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=25:25[bg]`,
      // Foreground: scale to fit inside frame (letterbox, no crop)
      `[0:v]scale=1080:1920:force_original_aspect_ratio=decrease[fg]`,
      // Overlay fg centered on blurred bg
      `[bg][fg]overlay=(W-w)/2:(H-h)/2[out]`
    ].join(';'),
    '-map', '[out]',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an',
    'end_card_norm.mp4'
  ])

  // ── 8. Crossfade and Concatenate: title + clips + end card using xfade ──
  onProgress?.('Concatenating clips...')
  const ffArgs = []
  for (let i = 0; i < clips.length; i++) {
    ffArgs.push('-i', `clip${i}_text.mp4`)
  }
  ffArgs.push('-i', 'end_card_norm.mp4')

  const endCardDur = 5.0
  const xfadeDur = 0.3
  let filterGraph = ''
  let runningDur = 5.0 // start with first clip (5s)
  let lastOut = '0:v'
  const totalInputs = clips.length + 1

  for (let i = 1; i < totalInputs; i++) {
    const clipDur = (i === totalInputs - 1) ? endCardDur : 5.0
    const offset = (runningDur - xfadeDur).toFixed(2)
    const nextOut = `v${i}`
    filterGraph += `${filterGraph ? ';' : ''}[${lastOut}][${i}:v]xfade=transition=fade:duration=${xfadeDur}:offset=${offset}[${nextOut}]`
    runningDur = runningDur + clipDur - xfadeDur
    lastOut = nextOut
  }

  ffArgs.push(
    '-filter_complex', filterGraph,
    '-map', `[v${totalInputs - 1}]`,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an',
    'video_only.mp4'
  )
  await ffmpeg.exec(ffArgs)

  // ── 9. Mix music under entire reel ────────────────────────────────────────
  onProgress?.('Mixing music...')
  await ffmpeg.exec([
    '-i', 'video_only.mp4',
    '-i', 'music.mp3',
    '-filter_complex',
    // Loop music, trim to video length, fade out last 1.5s, set volume to 25%
    `[1:a]aloop=loop=-1:size=2000000000,atrim=0:${getTotalDuration(clips)},afade=t=out:st=${getTotalDuration(clips) - 1.5}:d=1.5,volume=0.25[aout]`,
    '-map', '0:v', '-map', '[aout]',
    '-c:v', 'copy', '-c:a', 'aac', '-shortest',
    'reel_final.mp4'
  ])

  // ── 10. Read output and return blob ──────────────────────────────────────
  onProgress?.('Finalizing...')
  const output = await ffmpeg.readFile('reel_final.mp4')
  const blob = new Blob([output.buffer], { type: 'video/mp4' })

  return blob
}

// ── Local test version — accepts blob: URLs directly, no proxy needed ────────

async function assembleReelLocal(result, onProgress) {
  const { FFmpeg } = await import('https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm/index.js')
  const { fetchFile, toBlobURL } = await import('https://cdn.jsdelivr.net/npm/@ffmpeg/util@0.12.1/dist/esm/index.js')

  onProgress?.('Loading video engine...')
  const ffmpeg = new FFmpeg()
  ffmpeg.on('log', ({ message }) => console.log('[ffmpeg]', message))
  ffmpeg.on('progress', ({ progress }) => {
    onProgress?.(`Encoding... ${Math.round(progress * 100)}%`)
  })

  const coreURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm'
  const ffpkgURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm'
  await ffmpeg.load({
    coreURL: await toBlobURL(`${coreURL}/ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURL(`${coreURL}/ffmpeg-core.wasm`, 'application/wasm'),
    workerURL: await toBlobURL(`${ffpkgURL}/worker.js`, 'text/javascript'),
  })

  const brand = result.brand || 'stayvista'
  const campaign = result.campaign || 'Luxury Stay'
  const clips = result.clips || []

  // Fetch clips from blob URLs directly
  for (let i = 0; i < clips.length; i++) {
    onProgress?.(`Loading clip ${i + 1} of ${clips.length}...`)
    await ffmpeg.writeFile(`clip${i}.mp4`, await fetchFile(clips[i].clipSrc))
  }

  onProgress?.('Fetching end card...')
  await ffmpeg.writeFile('end_card.mp4', await fetchFile('/assets/end_card.mp4'))

  onProgress?.('Fetching music...')
  const musicFile = CAMPAIGN_MUSIC[campaign] || 'cinematic_1.mp3'
  await ffmpeg.writeFile('music.mp3', await fetchFile(`/custom_tracks/${musicFile}`))

  onProgress?.('Fetching logo...')
  await ffmpeg.writeFile('logo.png', await fetchFile(`/logos/${brand}_white.png`))

  // Reuse all the same processing steps
  return _processReel(ffmpeg, result, clips, brand, onProgress)
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function escapeFFmpeg(str) {
  return String(str)
    .replace(/\\/g, ‘\\\\’)
    .replace(/[‘‘’]/g, ‘’)
    .replace(/:/g, ‘\\:’)
}

function getBrandName(brandId) {
  const map = { stayvista: 'StayVista', vieda: 'Vieda', vaana: 'Vaana', grams: 'Grams' }
  return map[brandId] || 'StayVista'
}

function getTotalDuration(clips) {
  // each clip(5s) + end card estimate(5s) - crossfade duration overlaps
  const rawDur = clips.length * 5 + 5
  const transitionsCount = clips.length
  return rawDur - (transitionsCount * 0.3)
}

function wrapTextLocal(text, maxChars) {
  if (!text) return []
  const words = text.split(/\s+/)
  const lines = []
  let currentLine = ''
  for (const word of words) {
    if ((currentLine + (currentLine ? ' ' : '') + word).length <= maxChars) {
      currentLine += (currentLine ? ' ' : '') + word
    } else {
      if (currentLine) {
        lines.push(currentLine)
      }
      currentLine = word
      while (currentLine.length > maxChars) {
        lines.push(currentLine.substring(0, maxChars))
        currentLine = currentLine.substring(maxChars)
      }
    }
  }
  if (currentLine) {
    lines.push(currentLine)
  }
  return lines
}

window.assembleReel = assembleReel
window.assembleReelLocal = assembleReelLocal
