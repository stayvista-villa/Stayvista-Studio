// test-intent-to-caption.js
// Tests the FULL pipeline from user prompt → intent parsing → scene analysis → caption
// WITHOUT video generation (WaveSpeed is never called).
//
// Run: node test-intent-to-caption.js
//
// This is the exact path the backend takes, just without the final clip generation step.

require('dotenv').config()
const { parseIntent } = require('./services/intentParser')
const { analyzeScene } = require('./services/sceneAnalyzer')
const { generateReelCaption } = require('./services/captionGenerator')

// ─────────────────────────────────────────────────────────────────────────────
// CONFIG — paste any 5 real photo URLs from a StayVista property here
// These should be the 5 photos the user has selected in the UI
// ─────────────────────────────────────────────────────────────────────────────

// Fetch 5 real photos from the Vistarooms API for a quick test
async function fetchSamplePhotos() {
  const res = await fetch('https://api.vistarooms.com/api/v2/property-list?page=1', {
    headers: {
      'Accept': 'application/json',
      'apikey': process.env.PROPERTY_API_KEY,
      'secretKey': process.env.PROPERTY_API_SECRET
    }
  })
  if (!res.ok) throw new Error(`Property API returned ${res.status}`)
  const data = await res.json()
  const properties = data.response.data

  // Pick first property that has at least 5 photos
  for (const prop of properties) {
    if (prop.photos && prop.photos.length >= 5) {
      console.log(`\n📍 Using property: "${prop.vista_name}"`)
      return prop.photos.slice(0, 5).map(ph => ({ url: ph.source, tag: ph.tag || '' }))
    }
  }
  throw new Error('No property with 5+ photos found')
}

// ─────────────────────────────────────────────────────────────────────────────
// THE USER PROMPT TO TEST
// ─────────────────────────────────────────────────────────────────────────────

const USER_PROMPT = 'create a monsoon themed reel with zooming on the pool, drone shot on the exterior building, zoom in to out on the food'
const BRAND_ID = 'stayvista'
const CAMPAIGN = 'Luxury Stay'
const FORMAT = 'reel'

const SEP = '═'.repeat(60)

  ; (async () => {
    console.log(`\n${SEP}`)
    console.log('FULL PIPELINE TEST — Intent → Scene Analysis → Caption')
    console.log(`User prompt: "${USER_PROMPT}"`)
    console.log(SEP)

    // ── Step 1: Fetch real photos ─────────────────────────────────────────────
    console.log('\n[Step 0] Fetching real property photos...')
    let photos
    try {
      photos = await fetchSamplePhotos()
      console.log(`         Loaded ${photos.length} photos:`)
      photos.forEach((p, i) => console.log(`         [${i + 1}] tag="${p.tag}" | ${p.url.slice(0, 70)}...`))
    } catch (err) {
      console.error('[Step 0] Failed to fetch photos:', err.message)
      process.exit(1)
    }

    // ── Step 1: Intent Parser ─────────────────────────────────────────────────
    console.log(`\n${SEP}`)
    console.log('STAGE 1 — Intent Parser')
    console.log('Claude looks at all 5 images + your prompt and maps motion hints to each.')
    console.log(SEP)

    let hints = []
    try {
      const parsedIntent = await parseIntent(photos, USER_PROMPT)
      hints = parsedIntent.resolved_hints || []
      console.log(`\n✓ Case resolved: ${parsedIntent.case}`)
      console.log('\nPer-image motion hints resolved:')
      hints.forEach(h => {
        console.log(`  [Image ${h.image_index}] → "${h.motionHint}"`)
      })
    } catch (err) {
      console.error('Intent parser failed:', err.message)
      hints = photos.map((_, i) => ({ image_index: i + 1, motionHint: '(none)' }))
    }

    // ── Step 2: Scene Analysis ────────────────────────────────────────────────
    console.log(`\n${SEP}`)
    console.log('STAGE 2 — Scene Analysis (5 parallel Claude calls with motion hints)')
    console.log(SEP)

    let scenes = []
    try {
      const sceneResults = await Promise.all(
        photos.map((photo, i) => {
          const theme = i === 0 ? USER_PROMPT : ''
          const hintObj = hints.find(h => h.image_index === (i + 1))
          const motionHint = hintObj ? hintObj.motionHint : ''
          console.log(`\n  → Analyzing image ${i + 1} | hint: "${motionHint}"`)
          return analyzeScene(photo.url, CAMPAIGN, theme, FORMAT, motionHint)
        })
      )

      scenes = sceneResults.map((scene, i) => ({
        imageUrl: photos[i].url,
        tag: photos[i].tag || '',
        ...scene
      }))

      console.log('\nScene analysis results:')
      scenes.forEach((s, i) => {
        console.log(`  [${i + 1}] scene_type="${s.scene_type}" | camera_motion="${s.camera_motion}"`)
        console.log(`       headline: "${s.headline}"`)
        console.log(`       sub: "${s.sub}"`)
        console.log(`       video_prompt: ${s.video_prompt?.slice(0, 80)}...`)
      })
    } catch (err) {
      console.error('Scene analysis failed:', err.message)
      process.exit(1)
    }

    // ── Step 3a: Caption Generation ───────────────────────────────────────────
    console.log(`\n${SEP}`)
    console.log('STAGE 3a — Caption Generation')
    console.log('One Claude call using all 5 scene results + brand + campaign + user theme.')
    console.log(SEP)

    try {
      const captionResult = await generateReelCaption(scenes, BRAND_ID, CAMPAIGN, USER_PROMPT)

      console.log('\n📝 CAPTION:\n')
      console.log(captionResult.caption)
      console.log('\n🏷️  HASHTAGS:\n')
      console.log(captionResult.hashtags)
      console.log(`\n(${captionResult.hashtags.split(' ').filter(Boolean).length} hashtags)`)
    } catch (err) {
      console.error('Caption generation failed:', err.message)
    }

    console.log(`\n${SEP}`)
    console.log('Done. (WaveSpeed video generation was NOT called — this is caption-only mode.)')
    console.log(SEP)
  })()
