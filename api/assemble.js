const fs = require('fs')
const path = require('path')
const os = require('os')
const { execFile, execFileSync } = require('child_process')

// Target resolution — all clips normalised to this before concat
const W = 1080, H = 1920

const FONT_PRIMARY = path.resolve(__dirname, '..', 'assets', 'fonts', 'larken-bold-1781231615-0', 'Larken-Bold.ttf')
const FONT_SECONDARY = path.resolve(__dirname, '..', 'assets', 'fonts', 'static', 'Inter_18pt-Medium.ttf')

const FONT_PRIMARY_ESC = FONT_PRIMARY.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/ /g, '\\ ').replace(/,/g, '\\,')
const FONT_SECONDARY_ESC = FONT_SECONDARY.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/ /g, '\\ ').replace(/,/g, '\\,')

const CAMPAIGN_MUSIC = {
  'Luxury Stay': 'cinematic_1.mp3',
  'Weekend Escape': 'acoustic_spring.mp3',
  'Monsoon Getaway': 'cinematic_mountain.mp3',
  'Family Retreat': 'joyful_funk.mp3',
  'Anniversary Special': 'cinematic_1.mp3',
  'Corporate Offsite': 'dramatic_trailer.mp3',
  'Summer Holiday': 'afro_pop.mp3',
  'New Year Celebration': 'dramatic_trailer.mp3'
}

const { getQueue, isRedisAvailable } = require('../services/videoQueue')

async function assembleHandler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()

  console.log('[assemble] v3 handler running')
  const { clips } = req.body
  if (!clips || clips.length === 0) return res.status(400).json({ error: 'No clips provided' })

  // Check if background queue is available
  if (isRedisAvailable()) {
    try {
      const queue = getQueue()
      const jobId = 'reel_' + Math.random().toString(36).substring(2, 11)
      await queue.add('assemble', req.body, {
        jobId,
        removeOnComplete: { age: 1800, count: 100 },
        removeOnFail: { age: 3600, count: 100 }
      })
      console.log(`[assemble] Enqueued job: ${jobId}`)
      return res.status(202).json({ success: true, jobId })
    } catch (queueErr) {
      console.warn('[assemble] Failed to enqueue job, falling back to sync:', queueErr.message)
    }
  }

  // Fallback: synchronous rendering
  console.log('[assemble] Running in synchronous fallback mode...')
  const tempOutput = path.join(os.tmpdir(), `sync_reel_${Date.now()}.mp4`)
  try {
    await compileReel(tempOutput, req.body)
    const stat = fs.statSync(tempOutput)
    res.setHeader('Content-Type', 'video/mp4')
    res.setHeader('Content-Length', stat.size)
    res.setHeader('Content-Disposition', 'attachment; filename="reel.mp4"')
    const stream = fs.createReadStream(tempOutput)
    stream.pipe(res)
    stream.on('end', () => {
      try { fs.unlinkSync(tempOutput) } catch (_) { }
    })
  } catch (err) {
    console.error('Sync assemble error:', err)
    res.status(500).json({ error: err.message })
  }
}

async function compileReel(outputPath, data) {
  const { clips, brand, campaign, propertyName, propertyLocation } = data
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-'))

  try {
    // ── 1. Download clips ─────────────────────────────────────────────────────
    for (let i = 0; i < clips.length; i++) {
      let url = clips[i].clipSrc
      if (url.startsWith('/')) {
        const port = process.env.PORT || 3000
        url = `http://127.0.0.1:${port}${url}`
      }
      const r = await fetch(url)
      if (!r.ok) throw new Error('Failed to fetch clip ' + i + ' from ' + url)
      const buf = Buffer.from(await r.arrayBuffer())
      fs.writeFileSync(path.join(tmp, 'clip_raw' + i + '.mp4'), buf)
    }

    // ── 2. Copy assets ────────────────────────────────────────────────────────
    const assetsDir = path.join(__dirname, '..', 'assets')
    const tracksDir = path.join(__dirname, '..', 'custom_tracks')
    const logosDir = path.join(__dirname, '..', 'logos')

    fs.copyFileSync(path.join(assetsDir, 'end_card.mp4'), path.join(tmp, 'end_card_src.mp4'))

    const musicFile = CAMPAIGN_MUSIC[campaign] || 'cinematic_1.mp3'
    fs.copyFileSync(path.join(tracksDir, musicFile), path.join(tmp, 'music.mp3'))

    const brandId = (brand || 'stayvista').toLowerCase()
    const logoFile = path.join(logosDir, brandId + '_white.png')
    const logoExists = fs.existsSync(logoFile)
    if (logoExists) fs.copyFileSync(logoFile, path.join(tmp, 'logo.png'))

    const gradientFile = path.join(assetsDir, 'Frame 1686559249.png')
    const gradientExists = fs.existsSync(gradientFile)
    if (gradientExists) fs.copyFileSync(gradientFile, path.join(tmp, 'gradient.png'))

    // ── 3. Normalise every clip to W×H, trim to punchy 3.5s golden window ─────
    for (let i = 0; i < clips.length; i++) {
      const isVeo = clips[i].clipSrc && clips[i].clipSrc.includes('veo')
      const startOffset = isVeo ? '0.0' : '0.5'
      const isLastClip = i === clips.length - 1

      const args = [
        '-ss', startOffset,                 // Skip acceleration delay for Wan, start immediately for Veo
        '-i', 'clip_raw' + i + '.mp4'
      ]

      if (!isLastClip) {
        const clipDuration = (i === 0) ? '2.5' : '3.5'  // First clip shorter for hook pacing
        args.push('-t', clipDuration)
      }

      args.push(
        '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`,
        '-r', '24',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23',
        '-pix_fmt', 'yuv420p', '-an',
        'clip' + i + '.mp4'
      )

      await ff(tmp, args)
    }

    // ── 4. Property text variables (used in first-clip overlay) ──────────────
    const titleText = propertyName || 'Villa'
    const locationText = propertyLocation || ''

    // ── 5. Text overlays per clip — 4-type system ────────────────────────────
    const n = clips.length
    const ctaUrl = esc('stayvista.com')

    for (let i = 0; i < n; i++) {
      const clip = clips[i]
      const headline = cap(clip.headline || '')
      const sub = cap(clip.sub || '')

      const hasPeople = clip.has_people === true || clip.has_people === 'true'

      const isFirst = i === 0
      const isLast = i === n - 1
      const isPreLast = i === n - 2 && n > 2

      let vfParts = []

      if (isFirst) {
        const titleLines = wrapText(titleText, 20)
        const locLines = locationText ? wrapText(locationText, 30) : []

        const N_title = titleLines.length
        const N_loc = locLines.length

        const titleLH = 76
        const locLH = 46
        const spacer1 = 20

        const totalH = N_title * titleLH + (N_loc > 0 ? spacer1 + N_loc * locLH : 0)

        // Relocate first text layout down to lower third safely if people populate the focal plane
        const startY = hasPeople ? (H - totalH - 140) : 340

        for (let idx = 0; idx < N_title; idx++) {
          const yVal = startY + idx * titleLH
          vfParts.push(`drawtext=fontfile='${FONT_PRIMARY_ESC}':text='${esc(titleLines[idx])}':fontsize=64:fontcolor=white@1.0:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.30:shadowx=1:shadowy=1:alpha='min(1,max(0,(t-0.2)/0.4))'`)
        }

        let locStart = startY + N_title * titleLH
        if (N_loc > 0) {
          locStart += spacer1
          for (let idx = 0; idx < N_loc; idx++) {
            const yVal = locStart + idx * locLH
            const trackedLoc = locLines[idx].toUpperCase().split('').join(' ')
            vfParts.push(`drawtext=fontfile='${FONT_SECONDARY_ESC}':text='${esc(trackedLoc)}':fontsize=30:fontcolor=white@0.75:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.20:shadowx=1:shadowy=1:alpha='min(1,max(0,(t-0.35)/0.4))'`)
          }
        }
      } else if (isLast) {
        const hlLines = wrapText(headline, 22)
        const subLines = sub ? wrapText(sub, 28) : []

        const N_hl = hlLines.length
        const N_sub = subLines.length

        const hlLH = 86
        const subLH = 56
        const spacer1 = 22

        const totalH = N_hl * hlLH + (N_sub > 0 ? spacer1 + N_sub * subLH : 0)
        const startY = Math.round(H / 2 - totalH / 2)

        for (let idx = 0; idx < N_hl; idx++) {
          const yVal = startY + idx * hlLH
          vfParts.push(`drawtext=fontfile='${FONT_PRIMARY_ESC}':text='${esc(hlLines[idx])}':fontsize=72:fontcolor=white@1.0:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.30:shadowx=1:shadowy=1:alpha='min(1,max(0,(t-0.15)/0.45))'`)
        }

        let subStart = startY + N_hl * hlLH
        if (N_sub > 0) {
          subStart += spacer1
          for (let idx = 0; idx < N_sub; idx++) {
            const yVal = subStart + idx * subLH
            vfParts.push(`drawtext=fontfile='${FONT_SECONDARY_ESC}':text='${esc(subLines[idx])}':fontsize=38:fontcolor=white@0.80:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.25:shadowx=1:shadowy=1:alpha='min(1,max(0,(t-0.3)/0.45))'`)
          }
        }
      } else {
        const hlLines = wrapText(headline, 22)

        const N_hl = hlLines.length
        const headlineSize = N_hl <= 2 ? 64 : 54
        const headlineLH = headlineSize + 12

        // Safety layout relocation across general structural internal clips if people exist
        const startY = hasPeople ? (H - (N_hl * headlineLH) - 160) : 340

        for (let idx = 0; idx < N_hl; idx++) {
          const yVal = startY + idx * headlineLH
          vfParts.push(`drawtext=fontfile='${FONT_PRIMARY_ESC}':text='${esc(hlLines[idx])}':fontsize=${headlineSize}:fontcolor=white@1.0:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.30:shadowx=1:shadowy=1:alpha='min(1,max(0,(t-0.18)/0.4))'`)
        }
      }

      // Overlay gradient, logo, and text
      const inputs = ['-i', 'clip' + i + '.mp4']
      let filterComplex = ''
      
      if (gradientExists && logoExists) {
        inputs.push('-i', 'logo.png', '-i', 'gradient.png')
        filterComplex = [
          `[2:v]scale=${W}:${H}[grad]`,
          `[1:v]scale=160:-1[logo]`,
          `[0:v][grad]overlay=0:0:alpha=straight[bg_grad]`,
          `[bg_grad][logo]overlay=W-w-52:72:alpha=straight[base]`,
          `[base]${vfParts.join(',')}[out]`
        ].join(';')
      } else if (gradientExists) {
        inputs.push('-i', 'gradient.png')
        filterComplex = [
          `[1:v]scale=${W}:${H}[grad]`,
          `[0:v][grad]overlay=0:0:alpha=straight[base]`,
          `[base]${vfParts.join(',')}[out]`
        ].join(';')
      } else if (logoExists) {
        inputs.push('-i', 'logo.png')
        filterComplex = [
          `[1:v]scale=160:-1[logo]`,
          `[0:v][logo]overlay=W-w-52:72:alpha=straight[base]`,
          `[base]${vfParts.join(',')}[out]`
        ].join(';')
      } else {
        filterComplex = vfParts.join(',')
      }

      await ff(tmp, [
        ...inputs,
        gradientExists || logoExists ? '-filter_complex' : '-vf', filterComplex,
        ...(gradientExists || logoExists ? ['-map', '[out]'] : []),
        '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23',
        '-pix_fmt', 'yuv420p', '-an',
        'clip' + i + '_text.mp4'
      ])
    }

    // ── 6. Normalise end card to same W×H ─────────────────────────────────────
    await ff(tmp, [
      '-i', 'end_card_src.mp4',
      '-vf', [
        `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`
      ].join(','),
      '-r', '24',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23',
      '-pix_fmt', 'yuv420p', '-an',
      'end_card_norm.mp4'
    ])

    // ── 7. Crossfade and Concatenate: clips + end card using xfade ──────────
    const endCardDur = getVideoDuration(path.join(tmp, 'end_card_norm.mp4'))
    const ffArgs = []
    for (let i = 0; i < n; i++) {
      ffArgs.push('-i', `clip${i}_text.mp4`)
    }
    ffArgs.push('-i', 'end_card_norm.mp4')

    const xfadeDur = 0.3
    let filterGraph = ''
    let runningDur = 2.5            // First clip is 2.5s
    let lastOut = '0:v'
    const totalInputs = n + 1

    for (let i = 1; i < totalInputs; i++) {
      const clipDur = (i === totalInputs - 1) ? endCardDur : 3.5 // All clips after first are 3.5s
      const offset = (runningDur - xfadeDur).toFixed(2)
      const nextOut = `v${i}`
      filterGraph += `${filterGraph ? ';' : ''}[${lastOut}][${i}:v]xfade=transition=fade:duration=${xfadeDur}:offset=${offset}[${nextOut}]`
      runningDur = runningDur + clipDur - xfadeDur
      lastOut = nextOut
    }

    ffArgs.push(
      '-filter_complex', filterGraph,
      '-map', `[v${totalInputs - 1}]`,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23',
      '-pix_fmt', 'yuv420p', '-an',
      'video_only.mp4'
    )
    await ff(tmp, ffArgs)

    // ── 8. Mix music ──────────────────────────────────────────────────────────
    const videoDur = getVideoDuration(path.join(tmp, 'video_only.mp4'))
    const fadeSt = Math.max(0, videoDur - 2)

    await ff(tmp, [
      '-i', 'video_only.mp4',
      '-i', 'music.mp3',
      '-filter_complex',
      `[1:a]aloop=loop=-1:size=2000000000,afade=t=out:st=${fadeSt}:d=2,volume=0.28[aout]`,
      '-map', '0:v', '-map', '[aout]',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
      '-t', String(videoDur),
      'reel_final.mp4'
    ])

    // Copy to output
    fs.copyFileSync(path.join(tmp, 'reel_final.mp4'), outputPath)

  } finally {
    cleanup(tmp)
  }
}

function cap(s) {
  if (!s) return s
  return s.charAt(0).toUpperCase() + s.slice(1)
}

module.exports = assembleHandler
module.exports.compileReel = compileReel


// ── Helpers ───────────────────────────────────────────────────────────────────

function ff(cwd, args) {
  const finalArgs = [...args];
  const outFile = finalArgs.pop();
  const execArgs = ['-y', ...finalArgs, '-threads', '1', outFile];
  console.log('[ffmpeg command] running: ffmpeg ' + execArgs.join(' '))
  return new Promise((resolve, reject) => {
    execFile('ffmpeg', execArgs, { cwd, timeout: 120000 }, (err, stdout, stderr) => {
      if (err) {
        console.error('[ffmpeg failed] error:', err.message)
        console.error('[ffmpeg stderr]:', stderr)
        reject(new Error('FFmpeg failed: ' + (stderr || err.message).slice(-200)))
      } else {
        resolve()
      }
    })
  })
}

function getVideoDuration(filePath) {
  try {
    const out = execFileSync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath
    ], { encoding: 'utf8' })
    return parseFloat(out.trim()) || 30
  } catch {
    return 30
  }
}

function esc(str) {
  if (!str) return ''
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "’")
    .replace(/:/g, '\\:')
    .replace(/,/g, '\\,')
}

function wrapText(text, maxChars) {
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

function getTitleCardFilters(brandLabel, titleText, locationText, brandAlpha, titleAlpha, locationAlpha) {
  const brandLines = wrapText(brandLabel, 24)
  const titleLines = wrapText(titleText, 20)
  const locLines = locationText ? wrapText(locationText, 30) : []

  const N_brand = brandLines.length || 1
  const N_title = titleLines.length
  const N_loc = locLines.length

  const brandLH = 72
  const titleLH = 84
  const locLH = 54
  const spacer1 = 30
  const spacer2 = 30

  let totalH = N_brand * brandLH + spacer1 + N_title * titleLH
  if (N_loc > 0) {
    totalH += spacer2 + N_loc * locLH
  }

  const startY = Math.round(H / 2 - totalH / 2)
  const filters = []

  for (let i = 0; i < N_brand; i++) {
    const yVal = startY + i * brandLH
    const trackedBrand = (brandLines[i] || brandLabel).toUpperCase().split('').join(' ')
    filters.push(`drawtext=fontfile='${FONT_PRIMARY_ESC}':text='${esc(trackedBrand)}':fontsize=48:fontcolor=0xC8A96E@1.0:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.8:shadowx=2:shadowy=2:alpha='${brandAlpha}'`)
  }

  const titleStart = startY + N_brand * brandLH + spacer1
  for (let i = 0; i < N_title; i++) {
    const yVal = titleStart + i * titleLH
    filters.push(`drawtext=fontfile='${FONT_PRIMARY_ESC}':text='${esc(titleLines[i])}':fontsize=72:fontcolor=white@1.0:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.9:shadowx=2:shadowy=2:alpha='${titleAlpha}'`)
  }

  const lineY = titleStart + N_title * titleLH + 12
  filters.push(`drawbox=x=(w-160)/2:y=${lineY}:w=160:h=2:color=0xC8A96E@0.7:t=fill`)

  if (N_loc > 0) {
    const locStart = titleStart + N_title * titleLH + spacer2 + 10
    for (let i = 0; i < N_loc; i++) {
      const yVal = locStart + i * locLH
      const trackedTitleLoc = locLines[i].toUpperCase().split('').join(' ')
      filters.push(`drawtext=fontfile='${FONT_SECONDARY_ESC}':text='${esc(trackedTitleLoc)}':fontsize=30:fontcolor=white@0.70:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.7:shadowx=1:shadowy=1:alpha='${locationAlpha}'`)
    }
  }

  return filters
}

function getBrandName(id) {
  return { stayvista: 'StayVista', vieda: 'Vieda', vaana: 'Vaana', grams: 'Grams' }[id] || 'StayVista'
}

function cleanup(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }) } catch (_) { }
}