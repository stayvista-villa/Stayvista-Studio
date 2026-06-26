const fs = require('fs')
const path = require('path')
const os = require('os')
const multer = require('multer')
const { execFile, execFileSync } = require('child_process')

const upload = multer({ dest: os.tmpdir() })

const W = 1080, H = 1920

// Custom font path routing - utilizing uploaded production assets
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

function handler(req, res) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-'))

  try {
    const clipCount = parseInt(req.body.clipCount) || 0
    const brand = req.body.brand || 'stayvista'
    const campaign = req.body.campaign || 'Luxury Stay'
    const propertyName = req.body.propertyName || 'Villa'
    const propertyLocation = req.body.propertyLocation || ''

    for (let i = 0; i < clipCount; i++) {
      const file = req.files.find(f => f.fieldname === 'clip' + i)
      if (!file) throw new Error('Missing clip ' + i)
      fs.renameSync(file.path, path.join(tmp, 'clip_raw' + i + '.mp4'))
    }

    const tracksDir = path.join(__dirname, '..', 'custom_tracks')
    const logosDir = path.join(__dirname, '..', 'logos')
    const assetsDir = path.join(__dirname, '..', 'assets')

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

    const clips = []
    const startOffsets = []
    for (let i = 0; i < clipCount; i++) {
      const file = req.files.find(f => f.fieldname === 'clip' + i)
      const isVeo = file && (
        (file.originalname && file.originalname.includes('veo')) ||
        (file.path && file.path.includes('veo'))
      )
      startOffsets.push(isVeo ? '0.0' : '0.0') // Default to 0.0 for user uploads and Veo

      clips.push({
        headline: req.body['headline' + i] || req.body[`clips[${i}][headline]`] || ('Scene ' + (i + 1)),
        sub: req.body['sub' + i] || req.body[`clips[${i}][sub]`] || '',
        hasPeople: req.body['hasPeople' + i] === 'true' || req.body['hasPeople' + i] === true || req.body[`clips[${i}][has_people]`] === 'true'
      })
    }

    runAssembly(tmp, clips, brand, campaign, brandId, logoExists, propertyName, propertyLocation, startOffsets)
      .then(() => {
        const finalPath = path.join(tmp, 'reel_final.mp4')
        const stat = fs.statSync(finalPath)
        res.setHeader('Content-Type', 'video/mp4')
        res.setHeader('Content-Length', stat.size)
        res.setHeader('Content-Disposition', 'attachment; filename="reel.mp4"')
        const stream = fs.createReadStream(finalPath)
        stream.pipe(res)
        stream.on('finish', () => cleanup(tmp))
      })
      .catch(err => {
        cleanup(tmp)
        console.error('Assembly error:', err.message)
        res.status(500).json({ error: err.message })
      })

  } catch (err) {
    cleanup(tmp)
    res.status(500).json({ error: err.message })
  }
}

async function runAssembly(tmp, clips, brand, campaign, brandId, logoExists, propertyName, propertyLocation, startOffsets) {
  const n = clips.length
  const brandLabel = getBrandName(brandId)
  const titleText = propertyName
  const locationText = propertyLocation
  const ctaUrl = esc('stayvista.com')

  const assetsDir = path.resolve(__dirname, '..', 'assets')
  const gradientFile = path.join(assetsDir, 'Frame 1686559249.png')
  const gradientExists = fs.existsSync(gradientFile)

  // Normalise clips to W×H, 24fps, pristine 3.5s golden window
  for (let i = 0; i < n; i++) {
    const startOffset = startOffsets[i] || '0.0'
    await ff(tmp, [
      '-ss', startOffset,
      '-i', 'clip_raw' + i + '.mp4',
      '-t', '3.5',
      '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`,
      '-r', '24',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23',
      '-pix_fmt', 'yuv420p', '-an',
      'clip' + i + '.mp4'
    ])
  }

  // FIXED STEP: Programmatically compile a premium vector canvas background intro card
  const titleFilters = getTitleCardFilters(
    brandLabel,
    titleText,
    locationText,
    'min(1,t/0.5)',
    'min(1,(t-0.2)/0.5)',
    'min(1,(t-0.4)/0.5)'
  )
  await ff(tmp, [
    '-f', 'lavfi',
    '-i', `color=c=black:s=${W}x${H}:r=24:d=3`, // Automatically generates a 3-second black luxury canvas
    '-vf', titleFilters.join(','),
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23',
    '-pix_fmt', 'yuv420p', '-an',
    'title.mp4'
  ])

  // 4-type overlays
  for (let i = 0; i < n; i++) {
    const headline = cap(clips[i].headline || '')
    const sub = cap(clips[i].sub || '')
    const hasPeople = clips[i].hasPeople === true
    const isFirst = i === 0
    const isLast = i === n - 1
    const isPreLast = i === n - 2 && n > 2

    // Dynamic clean timeline fades preventing crossfade overlap
    const alphaHl = `min(min(1,max(0,(t-0.2)/0.4)),max(0,1-(t-2.8)/0.3))`
    const alphaLoc = `min(min(1,max(0,(t-0.35)/0.4)),max(0,1-(t-2.8)/0.3))`
    const alphaSub = `min(min(1,max(0,(t-0.5)/0.4)),max(0,1-(t-2.8)/0.3))`

    let vfParts = []
    if (isFirst) {
      const titleLines = wrapText(titleText, 20)
      const locLines = locationText ? wrapText(locationText, 24) : []
      const subLines = sub ? wrapText(sub, 26) : []

      const N_title = titleLines.length
      const N_loc = locLines.length
      const N_sub = subLines.length

      const titleLH = 62
      const locLH = 38
      const subLH = 34
      const spacer1 = 16
      const spacer2 = 16

      let totalH = N_title * titleLH
      if (N_loc > 0) totalH += spacer1 + N_loc * locLH
      if (N_sub > 0) totalH += spacer2 + N_sub * subLH

      const startY = hasPeople ? (H - totalH - 120) : Math.round(H * 0.45 - totalH / 2)

      // Main Heading (Place Name) -> Larken Bold
      for (let idx = 0; idx < N_title; idx++) {
        const yVal = startY + idx * titleLH
        vfParts.push(`drawtext=fontfile='${FONT_PRIMARY_ESC}':text='${esc(titleLines[idx])}':fontsize=54:fontcolor=white@1.0:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.85:shadowx=2:shadowy=2:alpha='${alphaHl}'`)
      }

      let locStart = startY + N_title * titleLH
      if (N_loc > 0) {
        locStart += spacer1
        for (let idx = 0; idx < N_loc; idx++) {
          const yVal = locStart + idx * locLH
          const trackedLoc = locLines[idx].toUpperCase().split('').join(' ')
          // Location details -> Inter Variable
          vfParts.push(`drawtext=fontfile='${FONT_SECONDARY_ESC}':text='${esc(trackedLoc)}':fontsize=26:fontcolor=white@0.70:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.6:shadowx=1:shadowy=1:alpha='${alphaLoc}'`)
        }
      }

      if (N_sub > 0) {
        const subStart = locStart + N_loc * locLH + spacer2
        for (let idx = 0; idx < N_sub; idx++) {
          const yVal = subStart + idx * subLH
          // Sub scripts / descriptions -> Inter Variable
          vfParts.push(`drawtext=fontfile='${FONT_SECONDARY_ESC}':text='${esc(subLines[idx])}':fontsize=28:fontcolor=0xC8A96E@0.95:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.8:shadowx=1:shadowy=1:alpha='${alphaSub}'`)
        }
      }
    } else if (isLast) {
      const hlLines = wrapText(headline, 20)
      const subLines = sub ? wrapText(sub, 24) : []

      const N_hl = hlLines.length
      const N_sub = subLines.length

      const hlLH = 66
      const subLH = 44
      const urlLH = 38
      const spacer1 = 20
      const spacer2 = 70

      const totalH = N_hl * hlLH + spacer1 + N_sub * subLH + spacer2 + urlLH
      const startY = Math.round(H / 2 - totalH / 2)

      // Main Heading / Call to action -> Larken Bold
      for (let idx = 0; idx < N_hl; idx++) {
        const yVal = startY + idx * hlLH
        vfParts.push(`drawtext=fontfile='${FONT_PRIMARY_ESC}':text='${esc(hlLines[idx])}':fontsize=56:fontcolor=white@1.0:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.9:shadowx=2:shadowy=2:alpha='min(1,max(0,(t-0.15)/0.45))'`)
      }

      const subStart = startY + N_hl * hlLH + spacer1
      for (let idx = 0; idx < N_sub; idx++) {
        const yVal = subStart + idx * subLH
        // Sub scripts -> Inter Variable
        vfParts.push(`drawtext=fontfile='${FONT_SECONDARY_ESC}':text='${esc(subLines[idx])}':fontsize=34:fontcolor=white@0.80:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.8:shadowx=1:shadowy=1:alpha='min(1,max(0,(t-0.3)/0.45))'`)
      }

      const urlY = subStart + N_sub * subLH + spacer2
      const trackedUrl = ctaUrl.toUpperCase().split('').join(' ')
      // URL badge metadata -> Inter Variable
      vfParts.push(`drawtext=fontfile='${FONT_SECONDARY_ESC}':text='${esc(trackedUrl)}':fontsize=28:fontcolor=0xC8A96E@1.0:x=(w-text_w)/2:y=${urlY}:shadowcolor=black@0.7:shadowx=1:shadowy=1:alpha='min(1,max(0,(t-0.5)/0.35))'`)
    } else {
      const hlLines = wrapText(headline, 24)
      const subLines = sub ? wrapText(sub, 30) : []

      const N_hl = hlLines.length
      const N_sub = subLines.length

      const hlLH = 56
      const subLH = 38
      const spacer = 18

      const startY = hasPeople ? (H - (N_hl * hlLH + N_sub * subLH) - 140) : 240

      // Main Feature Heading -> Larken Bold
      for (let idx = 0; idx < N_hl; idx++) {
        const yVal = startY + idx * hlLH
        vfParts.push(`drawtext=fontfile='${FONT_PRIMARY_ESC}':text='${esc(hlLines[idx])}':fontsize=48:fontcolor=white@1.0:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.9:shadowx=2:shadowy=2:alpha='${alphaHl}'`)
      }

      let subStart = startY + N_hl * hlLH
      subStart += spacer

      for (let idx = 0; idx < N_sub; idx++) {
        const yVal = subStart + idx * subLH
        // Sub script details -> Inter Variable
        vfParts.push(`drawtext=fontfile='${FONT_SECONDARY_ESC}':text='${esc(subLines[idx])}':fontsize=32:fontcolor=white@0.85:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.8:shadowx=1:shadowy=1:alpha='${alphaSub}'`)
      }
    }

    // Overlay gradient, logo, and text
    const inputs = ['-i', 'clip' + i + '.mp4']
    let filterComplex = ''

    if (gradientExists && logoExists) {
      inputs.push('-i', 'logo.png', '-i', 'gradient.png')
      filterComplex = [
        `[2:v]scale=${W}:${H}[grad]`,
        `[1:v]scale=110:-1[logo]`,
        `[0:v][grad]overlay=0:0:alpha=straight[bg_grad]`,
        `[bg_grad][logo]overlay=W-w-44:52:alpha=straight[base]`,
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
        `[1:v]scale=110:-1[logo]`,
        `[0:v][logo]overlay=W-w-44:52:alpha=straight[base]`,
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

  // Normalise end card
  await ff(tmp, [
    '-i', 'end_card_src.mp4',
    '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`,
    '-r', '24',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23',
    '-pix_fmt', 'yuv420p', '-an',
    'end_card_norm.mp4'
  ])

  // Concat
  const parts = ['title.mp4']
  for (let i = 0; i < n; i++) parts.push('clip' + i + '_text.mp4')
  parts.push('end_card_norm.mp4')
  fs.writeFileSync(path.join(tmp, 'concat.txt'), parts.map(f => `file '${f}'`).join('\n'))
  await ff(tmp, [
    '-f', 'concat', '-safe', '0', '-i', 'concat.txt',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23',
    '-pix_fmt', 'yuv420p', '-an',
    'video_only.mp4'
  ])

  // Mix music using actual duration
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
}

function ff(cwd, args) {
  const finalArgs = [...args];
  const outFile = finalArgs.pop();
  const execArgs = ['-y', ...finalArgs, '-threads', '1', outFile];
  return new Promise((resolve, reject) => {
    execFile('ffmpeg', execArgs, { cwd, timeout: 120000 }, (err, stdout, stderr) => {
      if (err) reject(new Error('FFmpeg: ' + stderr.slice(-300)))
      else resolve()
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

// Unchanged helper mapping elements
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
  const locLines = locationText ? wrapText(locationText, 26) : []

  const N_brand = brandLines.length || 1
  const N_title = titleLines.length
  const N_loc = locLines.length

  const brandLH = 54
  const titleLH = 62
  const locLH = 40
  const spacer1 = 24
  const spacer2 = 24

  let totalH = N_brand * brandLH + spacer1 + N_title * titleLH
  if (N_loc > 0) {
    totalH += spacer2 + N_loc * locLH
  }

  const startY = Math.round(H / 2 - totalH / 2)
  const filters = [] // Box transparent canvas removal overlay tracking

  // Brand Name Title Header -> Larken Bold
  for (let i = 0; i < N_brand; i++) {
    const yVal = startY + i * brandLH
    const trackedBrand = (brandLines[i] || brandLabel).toUpperCase().split('').join(' ')
    filters.push(`drawtext=fontfile='${FONT_PRIMARY_ESC}':text='${esc(trackedBrand)}':fontsize=36:fontcolor=0xC8A96E@1.0:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.8:shadowx=2:shadowy=2:alpha='${brandAlpha}'`)
  }

  // Property Place Name -> Larken Bold
  const titleStart = startY + N_brand * brandLH + spacer1
  for (let i = 0; i < N_title; i++) {
    const yVal = titleStart + i * titleLH
    filters.push(`drawtext=fontfile='${FONT_PRIMARY_ESC}':text='${esc(titleLines[i])}':fontsize=54:fontcolor=white@1.0:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.9:shadowx=2:shadowy=2:alpha='${titleAlpha}'`)
  }

  // Location / Geographical Metadata Sub Scripts -> Inter Variable
  if (N_loc > 0) {
    const locStart = titleStart + N_title * titleLH + spacer2
    for (let i = 0; i < N_loc; i++) {
      const yVal = locStart + i * locLH
      const trackedTitleLoc = locLines[i].toUpperCase().split('').join(' ')
      filters.push(`drawtext=fontfile='${FONT_SECONDARY_ESC}':text='${esc(trackedTitleLoc)}':fontsize=26:fontcolor=white@0.70:x=(w-text_w)/2:y=${yVal}:shadowcolor=black@0.7:shadowx=1:shadowy=1:alpha='${locationAlpha}'`)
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

function cap(s) {
  if (!s) return s
  return s.charAt(0).toUpperCase() + s.slice(1)
}

module.exports = function (req, res) {
  upload.any()(req, res, function (err) {
    if (err) return res.status(500).json({ error: err.message })
    handler(req, res)
  })
}