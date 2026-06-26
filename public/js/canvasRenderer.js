// Canvas renderer — replicates the original PIL carousel and static post designs
// Carousel: 1080x1350  |  Static post: 1080x1080
// Layouts: EDITORIAL_CARD, BADGE_EDITORIAL, GLASS_FLOAT, MAGAZINE_DARK,
//          LIGHT_PANEL, AWARD_HEADER, INFO_GRID, GOLD_FRAME

let FONT_PRIMARY, FONT_SECONDARY
if (typeof require !== 'undefined') {
  const path = require('path')
  FONT_PRIMARY = path.join(__dirname, '..', 'assets', 'fonts', 'larken-bold-1781231615-0', 'Larken-Bold.ttf')
  FONT_SECONDARY = path.join(__dirname, '..', 'assets', 'fonts', 'Inter-VariableFont_opsz,wght.ttf')
}

const GOLD = '#C8A96E'
const IVORY = '#F5F0E4'
const CREAM = '#EDE7DA'
const DARK = '#0E2316'
const WHITE = '#FFFFFF'

function getWordTokens(text) {
  const tokens = []
  let i = 0
  while (i < text.length) {
    if (text[i] === '_' || text[i] === '*') {
      const char = text[i]
      i++
      let word = ''
      while (i < text.length && text[i] !== char) {
        word += text[i]
        i++
      }
      i++ // skip closing char
      if (word) {
        const parts = word.split(/(\s+)/)
        parts.forEach(p => {
          if (p) tokens.push({ text: p, isItalic: true })
        })
      }
    } else {
      let word = ''
      while (i < text.length && text[i] !== '_' && text[i] !== '*') {
        word += text[i]
        i++
      }
      if (word) {
        const parts = word.split(/(\s+)/)
        parts.forEach(p => {
          if (p) tokens.push({ text: p, isItalic: false })
        })
      }
    }
  }
  return tokens
}

function wrapMixedText(ctx, text, maxWidth, fontReg, fontItal) {
  const wordTokens = getWordTokens(text)
  const lines = []
  let currentLine = []
  let currentWidth = 0

  for (const token of wordTokens) {
    if (token.text.trim() === '') {
      if (currentLine.length > 0) {
        ctx.font = fontReg
        const spaceWidth = ctx.measureText(token.text).width
        currentLine.push(token)
        currentWidth += spaceWidth
      }
      continue
    }

    ctx.font = token.isItalic ? fontItal : fontReg
    const wordWidth = ctx.measureText(token.text).width

    if (currentWidth + wordWidth <= maxWidth) {
      currentLine.push(token)
      currentWidth += wordWidth
    } else {
      if (currentLine.length > 0) {
        lines.push(currentLine)
      }
      currentLine = [token]
      currentWidth = wordWidth
    }
  }
  if (currentLine.length > 0) {
    lines.push(currentLine)
  }
  return lines
}

function drawCenteredMixedLine(ctx, lineTokens, y, fontReg, fontItal, colorReg, colorItal, shadowColor = null) {
  let totalWidth = 0
  for (const token of lineTokens) {
    ctx.font = token.isItalic ? fontItal : fontReg
    totalWidth += ctx.measureText(token.text).width
  }

  const startX = (ctx.canvas.width - totalWidth) / 2

  if (shadowColor) {
    let curX = startX
    ctx.fillStyle = shadowColor
    for (const token of lineTokens) {
      ctx.font = token.isItalic ? fontItal : fontReg
      ctx.fillText(token.text, curX + 2, y + 2)
      curX += ctx.measureText(token.text).width
    }
  }

  let curX = startX
  for (const token of lineTokens) {
    ctx.font = token.isItalic ? fontItal : fontReg
    ctx.fillStyle = token.isItalic ? colorItal : colorReg
    ctx.fillText(token.text, curX, y)
    curX += ctx.measureText(token.text).width
  }
}

function drawLeftMixedLine(ctx, lineTokens, x, y, fontReg, fontItal, colorReg, colorItal, shadowColor = null) {
  if (shadowColor) {
    let curX = x
    ctx.fillStyle = shadowColor
    for (const token of lineTokens) {
      ctx.font = token.isItalic ? fontItal : fontReg
      ctx.fillText(token.text, curX + 2, y + 2)
      curX += ctx.measureText(token.text).width
    }
  }

  let curX = x
  for (const token of lineTokens) {
    ctx.font = token.isItalic ? fontItal : fontReg
    ctx.fillStyle = token.isItalic ? colorItal : colorReg
    ctx.fillText(token.text, curX, y)
    curX += ctx.measureText(token.text).width
  }
}

function hexToRgba(hex, alpha = 1) {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

function wrapText(ctx, text, maxWidth) {
  // Replace hyphens used as joining characters with spaces so words wrap naturally
  const cleaned = (text || '').replace(/\s*-\s*/g, ' ').trim()
  const words = cleaned.split(/\s+/).filter(Boolean)
  const lines = []
  let current = ''
  for (const word of words) {
    const test = current ? `${current} ${word}` : word
    if (ctx.measureText(test).width <= maxWidth) {
      current = test
    } else {
      if (current) lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines
}

function drawTextBlock(ctx, text, x, y, maxWidth, font, color, shadowColor = null) {
  ctx.font = font
  const lines = wrapText(ctx, text, maxWidth)
  const lineH = parseInt(font) * 1.15
  for (const line of lines) {
    if (shadowColor) {
      ctx.fillStyle = shadowColor
      ctx.fillText(line, x + 2, y + 2)
    }
    ctx.fillStyle = color
    ctx.fillText(line, x, y)
    y += lineH
  }
  return y
}

function drawTextBlockCentered(ctx, text, canvasW, y, maxWidth, font, color) {
  ctx.font = font
  const lines = wrapText(ctx, text, maxWidth)
  const lineH = parseInt(font) * 1.15
  for (const line of lines) {
    const tw = ctx.measureText(line).width
    ctx.fillStyle = color
    ctx.fillText(line, (canvasW - tw) / 2, y)
    y += lineH
  }
  return y
}

function bottomGradient(ctx, W, H, startFrac, maxAlpha, power = 1.3) {
  const startY = H * startFrac
  const grad = ctx.createLinearGradient(0, startY, 0, H)
  grad.addColorStop(0, 'rgba(0,0,0,0)')
  grad.addColorStop(1, `rgba(0,0,0,${maxAlpha / 255})`)
  ctx.fillStyle = grad
  ctx.fillRect(0, startY, W, H - startY)
}

function topGradient(ctx, W, H, endFrac, maxAlpha) {
  const endY = H * endFrac
  const grad = ctx.createLinearGradient(0, 0, 0, endY)
  grad.addColorStop(0, `rgba(0,0,0,${maxAlpha / 255})`)
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, endY)
}

function drawGoldRule(ctx, x1, x2, y, alpha = 0.7) {
  ctx.strokeStyle = hexToRgba(GOLD, alpha)
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x1, y)
  ctx.lineTo(x2, y)
  ctx.stroke()
}

function drawDoubleRule(ctx, x1, x2, y) {
  drawGoldRule(ctx, x1, x2, y, 0.9)
  ctx.strokeStyle = hexToRgba(GOLD, 0.35)
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x1 + 8, y + 6)
  ctx.lineTo(x2 - 8, y + 6)
  ctx.stroke()
}

function drawLocationPill(ctx, x, y, text, font) {
  ctx.font = font
  const tw = ctx.measureText(text).width
  const ph = 20, pv = 10
  const w = tw + ph * 2, h = parseInt(font) + pv * 2
  const r = h / 2
  ctx.strokeStyle = hexToRgba(GOLD, 0.55)
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.stroke()
  ctx.fillStyle = hexToRgba(GOLD, 0.12)
  ctx.fill()
  ctx.fillStyle = hexToRgba(WHITE, 0.8)
  ctx.fillText(text, x + ph, y + pv + parseInt(font) * 0.8)
}

async function loadImage(url) {
  return new Promise((resolve, reject) => {
    if (!url) { reject(new Error('loadImage: url is empty/undefined')); return }
    const img = new Image()
    const src = url.startsWith('http')
      ? `/api/proxy-image?url=${encodeURIComponent(url)}`
      : url
    console.log('[canvas] loadImage src:', src)
    img.onload = () => resolve(img)
    img.onerror = (e) => {
      console.error('[canvas] img load error for:', src, e)
      reject(new Error('Image load failed: ' + src))
    }
    img.src = src
  })
}

function fitCrop(ctx, img, W, H) {
  const scale = Math.max(W / img.width, H / img.height)
  const sw = img.width * scale
  const sh = img.height * scale
  const ox = (W - sw) / 2
  const oy = (H - sh) / 2
  ctx.drawImage(img, ox, oy, sw, sh)
}

// ── Logo loader ───────────────────────────────────────────────────────────────

function regionLuminance(ctx, x, y, w, h) {
  try {
    const px = ctx.getImageData(Math.max(0, x), Math.max(0, y), w, h).data
    let sum = 0
    for (let i = 0; i < px.length; i += 4) {
      sum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]
    }
    return sum / (px.length / 4)
  } catch (_) {
    return 0 // canvas tainted fallback → assume dark bg → white logo
  }
}

async function drawLogo(ctx, brand, x, y, width, variant = 'white') {
  try {
    const logoUrl = `/logos/${brand}_${variant}.png`
    const logoImg = await loadImage(logoUrl)
    const h = width * (logoImg.height / logoImg.width)
    if (variant === 'dark') {
      // dark logos have white backgrounds — multiply blends white away, keeps dark ink
      ctx.globalCompositeOperation = 'multiply'
    }
    ctx.drawImage(logoImg, x, y, width, h)
    ctx.globalCompositeOperation = 'source-over'
  } catch (e) {
    ctx.globalCompositeOperation = 'source-over'
    ctx.font = `bold 22px sans-serif`
    ctx.fillStyle = variant === 'white' ? WHITE : DARK
    ctx.fillText(brand.toUpperCase(), x, y + 22)
  }
}

// ── Carousel slide builder ────────────────────────────────────────────────────

async function buildCarouselSlide(opts) {
  const {
    imgUrl, role, slideNum, total,
    villaName = '', location = '', headline = '', subtext = '',
    brand = 'stayvista', campaign = '', layout = 'EDITORIAL_CARD',
    rooms = '', maxOccupancy = ''
  } = opts

  const W = 1080, H = 1350, PAD = 64
  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d')

  // Draw base image
  if (imgUrl) {
    try {
      const img = await loadImage(imgUrl)
      fitCrop(ctx, img, W, H)
    } catch (e) {
      ctx.fillStyle = '#1a1a1a'
      ctx.fillRect(0, 0, W, H)
    }
  }

  const locParts = location.split(',')
  let city = locParts[0] ? locParts[0].trim() : ''
  if (city) {
    city = city.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ')
  }

  // ── HERO SLIDE ──────────────────────────────────────────────────────────────
  if (role === 'hero') {
    // Lift back gradient bounds slightly so middle canvas image stays bright and crisp
    bottomGradient(ctx, W, H, 0.60, 220, 0.85)

    const villaClean = villaName.split(',')[0].trim()
    const _lp = location ? location.split(',').map(s => s.trim()) : []
    const locClean = _lp.length >= 3 ? `${_lp[1]}, ${_lp[2]}` : _lp.length === 2 ? `${_lp[0]}, ${_lp[1]}` : (_lp[0] || '')
    let displayPlace = villaClean
    if (locClean && !villaClean.toLowerCase().includes(locClean.toLowerCase())) {
      displayPlace = `${villaClean}, ${locClean}`
    }

    let rawHeadline = headline || ''
    if (city) {
      const caseRegex = new RegExp(`\\b${city}\\b`, 'gi')
      rawHeadline = rawHeadline.replace(caseRegex, city)
    }

    if (rawHeadline) {
      // Auto-size headline font so it safely fits within 1-2 lines max
      let hlFs = 60, hlLines
      for (const size of [60, 52, 44]) {
        ctx.font = `bold ${size}px Larken`
        hlLines = wrapText(ctx, rawHeadline, W - PAD * 2)
        if (hlLines.length <= 2) { hlFs = size; break }
      }
      const hlLineH = hlFs * 1.15

      // Wrap subtext
      let subLines = []
      const subFs = 24
      if (subtext) {
        ctx.font = `${subFs}px Inter`
        subLines = wrapText(ctx, subtext, W - PAD * 2)
      }
      const subLineH = subFs * 1.3

      // Split metadata string into separate stacked blocks to eliminate clutter
      const locationLine = locClean ? locClean.toUpperCase() : villaClean.toUpperCase()
      const specsLine = [
        rooms && `${rooms} Bedrooms`,
        maxOccupancy && `Up to ${maxOccupancy} Guests`
      ].filter(Boolean).join('  •  ').toUpperCase()

      // FIX CLUTTER & HOVER DRIFT: Solidify absolute coordinates calculated up from the lower frame bounds
      const ySpecs = H - 75
      const yLocation = ySpecs - 28

      // Compute the baseline offsets working backwards from the location metadata anchor (yLocation)
      let tySubtext = 0
      let tyHeadline = 0

      if (subLines.length > 0) {
        // Last line of subtext is placed 40px above the location line baseline
        const lastSubBaseline = yLocation - 40
        tySubtext = lastSubBaseline - (subLines.length - 1) * subLineH

        // Headline ends 24px above the first line of subtext
        const lastHlBaseline = tySubtext - 24
        tyHeadline = lastHlBaseline - (hlLines.length - 1) * hlLineH
      } else {
        // No subtext: headline ends 40px above the location line baseline
        const lastHlBaseline = yLocation - 40
        tyHeadline = lastHlBaseline - (hlLines.length - 1) * hlLineH
      }

      // Render headline
      ctx.font = `bold ${hlFs}px Larken`
      let currY = tyHeadline
      for (const ln of hlLines) {
        ctx.fillStyle = 'rgba(0,0,0,0.45)'
        ctx.fillText(ln, PAD + 1, currY + 1)
        ctx.fillStyle = WHITE
        ctx.fillText(ln, PAD, currY)
        currY += hlLineH
      }

      // Render subtext
      if (subLines.length > 0) {
        ctx.font = `${subFs}px Inter`
        let currSubY = tySubtext
        for (const ln of subLines) {
          ctx.fillStyle = 'rgba(0,0,0,0.3)'
          ctx.fillText(ln, PAD + 1, currSubY + 1)
          ctx.fillStyle = 'rgba(245,240,235,0.9)'
          ctx.fillText(ln, PAD, currSubY)
          currSubY += subLineH
        }
      }

      // Render Dedicated Location Track at fixed baseline coordinates
      if (locationLine) {
        ctx.font = 'bold 16px Inter'
        ctx.fillStyle = GOLD
        if (typeof ctx.letterSpacing !== 'undefined') {
          ctx.letterSpacing = '3px'
          ctx.fillText(locationLine, PAD, yLocation)
          ctx.letterSpacing = '0px'
        } else {
          ctx.fillText(locationLine.split('').join(' '), PAD, yLocation)
        }
      }

      // Render Property Specs Row at fixed baseline coordinates
      if (specsLine) {
        ctx.font = '500 15px Inter'
        ctx.fillStyle = 'rgba(255,255,255,0.55)'
        if (typeof ctx.letterSpacing !== 'undefined') {
          ctx.letterSpacing = '2px'
          ctx.fillText(specsLine, PAD, ySpecs)
          ctx.letterSpacing = '0px'
        } else {
          ctx.fillText(specsLine.split('').join(' '), PAD, ySpecs)
        }
      }
    } else {
      // Auto-size fallback villa name layout
      let vnFontSize = 76
      let vnLines
      for (const fs of [76, 64, 52]) {
        ctx.font = `bold ${fs}px Larken`
        vnLines = wrapText(ctx, villaClean, W - PAD * 2)
        if (vnLines.length <= 2) { vnFontSize = fs; break }
      }
      const vnLineH = vnFontSize * 1.1

      const specsText = [
        locClean,
        rooms && `${rooms} Bedrooms`,
        maxOccupancy && `Up to ${maxOccupancy} Guests`
      ].filter(Boolean).join(' • ')

      const vnH = vnLines.length * vnLineH + 16
      const spH = specsText ? 36 : 0
      let ty = H - (vnH + spH) - 90

      ctx.font = `bold ${vnFontSize}px Larken`
      for (const ln of vnLines) {
        ctx.fillStyle = 'rgba(0,0,0,0.4)'
        ctx.fillText(ln, PAD + 2, ty + 2)
        ctx.fillStyle = WHITE
        ctx.fillText(ln, PAD, ty)
        ty += vnLineH
      }
      ty += 16

      if (specsText) {
        ctx.font = '26px Inter'
        ctx.fillStyle = 'rgba(240,235,230,0.8)'
        ctx.fillText(specsText, PAD, ty)
      }
    }

    // Slide number tracking indicator top-left
    ctx.font = 'bold 22px Inter'
    ctx.fillStyle = 'rgba(255,255,255,0.4)'
    ctx.fillText(String(slideNum), PAD, 76)

    // Logo top-right
    const heroLogoX = W - 160 - PAD, heroLogoY = 48
    const heroVariant = regionLuminance(ctx, heroLogoX, heroLogoY, 160, 50) > 135 ? 'dark' : 'white'
    await drawLogo(ctx, brand, heroLogoX, heroLogoY, 160, heroVariant)
  }

  // ── FEATURE SLIDES ──────────────────────────────────────────────────────────
  else if (role === 'feature') {
    // Logo top-right, auto white/dark
    const fLogoX = W - 160 - 40, fLogoY = 44
    const fVariant = regionLuminance(ctx, fLogoX, fLogoY, 160, 50) > 140 ? 'dark' : 'white'
    await drawLogo(ctx, brand, fLogoX, fLogoY, 160, fVariant)

    // Villa name (bold Larken) + location (light Inter) on separate lines
    const villaClean = villaName.split(',')[0].trim()
    const _lp = location ? location.split(',').map(s => s.trim()) : []
    const locClean = _lp.length >= 3 ? `${_lp[1]}, ${_lp[2]}` : _lp.length === 2 ? `${_lp[0]}, ${_lp[1]}` : (_lp[0] || '')

    let ty = H * 0.14

    // Line 1: villa name — bold Larken
    ctx.font = 'bold 34px Larken'
    ctx.fillStyle = 'rgba(0,0,0,0.4)'
    const nw = ctx.measureText(villaClean).width
    ctx.fillText(villaClean, (W - nw) / 2 + 1, ty + 1)
    ctx.fillStyle = WHITE
    ctx.fillText(villaClean, (W - nw) / 2, ty)

    // Line 2: location — lighter Inter
    if (locClean && !villaClean.toLowerCase().includes(locClean.toLowerCase())) {
      ty += 38
      ctx.font = '22px Inter'
      ctx.fillStyle = 'rgba(245,240,228,0.7)'
      const locDisplay = locClean.split(', ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(', ')
      const lw = ctx.measureText(locDisplay).width
      ctx.fillText(locDisplay, (W - lw) / 2, ty)
    }
  }

  // ── CTA SLIDE ───────────────────────────────────────────────────────────────
  else if (role === 'cta') {
    ctx.fillStyle = 'rgba(0,0,0,0.45)'
    ctx.fillRect(0, 0, W, H)
    bottomGradient(ctx, W, H, 0.0, 120, 0.6)
    topGradient(ctx, W, H, 0.3, 80)

    const ctaLogoX = W - 160 - 40, ctaLogoY = 44
    const ctaVariant = regionLuminance(ctx, ctaLogoX, ctaLogoY, 160, 50) > 140 ? 'dark' : 'white'
    await drawLogo(ctx, brand, ctaLogoX, ctaLogoY, 160, ctaVariant)

    const bookH = 36, urlH = 62
    const totalH = bookH + 12 + urlH
    let ty = H / 2 - totalH / 2

    ctx.font = '30px Inter'
    ctx.fillStyle = 'rgba(195,191,185,0.63)'
    const bookText = 'Book your stay at'
    const bookW = ctx.measureText(bookText).width
    ctx.fillText(bookText, (W - bookW) / 2, ty)
    ty += bookH + 28

    ctx.font = 'bold 52px Larken'
    ctx.fillStyle = 'rgba(0,0,0,0.27)'
    const urlText = 'www.stayvista.com'
    const urlW = ctx.measureText(urlText).width
    ctx.fillText(urlText, (W - urlW) / 2 + 2, ty + 2)
    ctx.fillStyle = WHITE
    ctx.fillText(urlText, (W - urlW) / 2, ty)
  }

  return canvas
}

// ── Static post builder (1080×1080) ──────────────────────────────────────────

async function buildStaticPost(opts) {
  const {
    imgUrl, villaName = '', location = '',
    headlineRegular = '', headlineItalic = '',
    subInfo = '',
    cta = 'Discover · stayvista.com',
    brand = 'stayvista', campaign = ''
  } = opts

  const W = 1080, H = 1080, PAD = 72
  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d')

  // Base image
  if (imgUrl) {
    try {
      const img = await loadImage(imgUrl)
      fitCrop(ctx, img, W, H)
    } catch (e) {
      ctx.fillStyle = '#1a1a1a'
      ctx.fillRect(0, 0, W, H)
    }
  }

  ctx.fillStyle = 'rgba(0,0,0,0.15)'
  ctx.fillRect(0, 0, W, H)

  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.8)
  vig.addColorStop(0, 'rgba(0,0,0,0)')
  vig.addColorStop(1, 'rgba(0,0,0,0.38)')
  ctx.fillStyle = vig
  ctx.fillRect(0, 0, W, H)

  const scrim = ctx.createLinearGradient(0, H * 0.40, 0, H)
  scrim.addColorStop(0,    'rgba(0,0,0,0)')
  scrim.addColorStop(0.35, 'rgba(0,0,0,0.62)')
  scrim.addColorStop(1,    'rgba(0,0,0,0.90)')
  ctx.fillStyle = scrim
  ctx.fillRect(0, H * 0.40, W, H * 0.60)

  const maxW = W - PAD * 2

  let regFs = 54
  if (headlineRegular.length > 60) regFs = 36
  else if (headlineRegular.length > 40) regFs = 42
  else if (headlineRegular.length > 25) regFs = 48
  const regLineH = regFs + 8

  const fontReg = `bold ${regFs}px Larken`
  const fontItal = `italic bold ${regFs}px Larken`
  const regLines = wrapMixedText(ctx, headlineRegular, maxW, fontReg, fontItal)
  const regH = regLines.length * regLineH

  const totalTextH = regH + 24 + 30 + 36 + 22
  let y = H - totalTextH - 80

  for (const lineTokens of regLines) {
    drawCenteredMixedLine(ctx, lineTokens, y, fontReg, fontItal, WHITE, WHITE, 'rgba(0,0,0,0.60)')
    y += regLineH
  }

  // Villa name — centered
  y += 24
  ctx.font = 'bold 30px Larken'
  const vnw = ctx.measureText(villaName).width
  ctx.fillStyle = 'rgba(0,0,0,0.4)'
  ctx.fillText(villaName, (W - vnw) / 2 + 1, y + 1)
  ctx.fillStyle = WHITE
  ctx.fillText(villaName, (W - vnw) / 2, y)

  // Location — centered
  const _lp2 = (location || '').split(',').map(s => s.trim())
  const locLine = _lp2.length >= 2 ? `${_lp2[0]}, ${_lp2[_lp2.length - 1]}` : (_lp2[0] || '')
  if (locLine) {
    y += 36
    ctx.font = '22px Inter'
    ctx.fillStyle = 'rgba(245,240,228,0.60)'
    const locDisplay = locLine.replace(/\b\w/g, c => c.toUpperCase())
    const llw = ctx.measureText(locDisplay).width
    ctx.fillText(locDisplay, (W - llw) / 2, y)
  }

  // Draw Logo top-right
  await drawLogo(ctx, brand, W - 160 - 40, 40, 160, 'white')

  return canvas
}

// ── Export helpers ────────────────────────────────────────────────────────────

function canvasToBlob(canvas) {
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95))
}

function downloadCanvas(canvas, filename) {
  const link = document.createElement('a')
  link.href = canvas.toDataURL('image/jpeg', 0.95)
  link.download = filename
  link.click()
}

// ── Main render functions called from app.js ──────────────────────────────────

function cap(s) {
  if (!s) return s
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// Fixed minor syntax artifact in capitalization map
function capLocation(s) {
  if (!s) return s
  return s.split(',').map(part => part.trim().replace(/\b\w/g, c => c.toUpperCase())).join(', ')
}

async function renderCarousel(result) {
  await document.fonts.ready
  const slides = result.slides
  const villaName = result.propertyName || ''
  const location = result.propertyLocation || ''
  const brand = result.brand || 'stayvista'
  const campaign = result.campaign || 'Luxury Stay'
  const featureSlides = slides.slice(1, -1)
  const total = 1 + featureSlides.length + 1

  const canvases = []

  // Slide 1: Hero
  canvases.push(await buildCarouselSlide({
    imgUrl: slides[0]?.imageUrl,
    role: 'hero', slideNum: 1, total,
    villaName, location, brand, campaign,
    rooms: window._selectedProperty?.rooms,
    maxOccupancy: window._selectedProperty?.maxOccupancy,
    headline: cap(slides[0]?.headline),
    subtext: ''
  }))

  // Middle slides: feature
  for (let i = 0; i < featureSlides.length; i++) {
    const slide = featureSlides[i]
    canvases.push(await buildCarouselSlide({
      imgUrl: slide.imageUrl,
      role: 'feature', slideNum: i + 2, total,
      villaName, location,
      headline: cap(slide.headline),
      subtext: '',
      brand, campaign
    }))
  }

  // Last slide: CTA
  canvases.push(await buildCarouselSlide({
    imgUrl: slides[slides.length - 1]?.imageUrl,
    role: 'cta', slideNum: total, total,
    villaName, location,
    headline: cap(slides[slides.length - 1]?.headline),
    brand, campaign
  }))

  return canvases
}

async function renderStaticPost(result) {
  await document.fonts.ready
  const slide = result.slides[0]

  const headlineRegular = cap(slide.hook || slide.headline)
  const headlineItalic = ''

  const rawVilla = (result.propertyName || '').split(',')[0].trim()
  const villaName = rawVilla.replace(/\b\w/g, c => c.toUpperCase())
  const locClean = capLocation(result.propertyLocation || '')
  const subInfo = [villaName, locClean].filter(Boolean).join(' · ')
  const canvas = await buildStaticPost({
    imgUrl: slide.imageUrl,
    villaName: result.propertyName || '',
    location: result.propertyLocation || '',
    headlineRegular,
    headlineItalic,
    subInfo,
    cta: 'Discover · stayvista.com',
    brand: result.brand || 'stayvista',
    campaign: result.campaign || 'Luxury Stay'
  })
  return canvas
}