const Anthropic = require('@anthropic-ai/sdk')
const path = require('path')
const fs = require('fs')
const { getImageSource } = require('./sceneAnalyzer')

const client = new Anthropic({ apiKey: process.env.Anthropic_api })

// Brand hashtag seeds — always included (1-2 per brand)
const BRAND_HASHTAGS = {
  stayvista: ['#StayVista', '#StayVistaVillas'],
  vieda: ['#Vieda', '#ViedaHomes'],
  vaana: ['#Vaana', '#VaanaStay'],
  grams: ['#Grams', '#GramsStay'],
}

// Scene → representative hashtags (pick 1-2 that best fit the detected scenes)
const SCENE_HASHTAGS = {
  pool: ['#PrivatePool', '#InfinityPool', '#PoolVibes'],
  bedroom: ['#LuxurySuite', '#VillaBedroom', '#PrivateSuite'],
  lawn: ['#VillaLawn', '#OpenAir', '#GardenView'],
  bathroom: ['#LuxurySpa', '#SoakingTub', '#WellnessRetreat'],
  living_room: ['#LuxuryLiving', '#VillaLounge', '#InteriorGoals'],
  dining: ['#AlFresco', '#PrivateDining', '#VillaDining'],
  kitchen: ['#VillaKitchen', '#LuxuryKitchen'],
  beach: ['#BeachVilla', '#BeachfrontLuxury', '#CoastalLiving'],
  ocean: ['#OceanView', '#SeaView', '#CoastalEscape'],
  terrace: ['#TerraceLiving', '#RooftopVibes', '#OutdoorLuxury'],
  exterior: ['#VillaExterior', '#LuxuryVilla', '#VillaLife'],
  garden: ['#GardenVilla', '#BotanicalLuxury', '#NatureRetreat'],
  other: ['#LuxuryStay', '#VillaLife'],
}

function loadBrands() {
  try {
    const brandsPath = path.join(__dirname, '..', 'brands.json')
    return JSON.parse(fs.readFileSync(brandsPath, 'utf8'))
  } catch (_) {
    return {}
  }
}

// Camera/motion terms — user is directing shots, not giving a theme
const MOTION_TERMS = [
  'zoom', 'zooming', 'pan', 'panning', 'drone', 'aerial', 'dolly', 'tilt', 'tilting',
  'tracking', 'track', 'slow motion', 'slowmo', 'timelapse', 'time lapse', 'fast motion',
  'handheld', 'wide shot', 'close up', 'closeup', 'pull focus', 'push in', 'push out',
  'zoom in', 'zoom out', 'crane', 'gimbal', 'shot', 'shots', 'angle',
  'frame', 'framing', 'focus', 'blur', 'bokeh', 'rack focus', 'cutaway', 'slow'
]

// Production/request words — never a theme
const PRODUCTION_TERMS = [
  'create', 'make', 'generate', 'build', 'produce', 'give me', 'show me', 'can you',
  'reel', 'video', 'film', 'ad', 'campaign', 'carousel', 'static', 'post', 'clip', 'clips'
]

// Scene/property nouns — describe what to shoot, not a creative theme
const SCENE_NOUNS = [
  'pool', 'pools', 'exterior', 'building', 'bedroom', 'bed', 'bathroom', 'bath',
  'living room', 'lounge', 'kitchen', 'dining', 'terrace', 'balcony', 'lawn', 'garden',
  'rooftop', 'beach', 'ocean', 'sea', 'food', 'meal', 'plate', 'table', 'room', 'villa',
  'property', 'estate', 'space', 'area', 'view', 'window', 'door', 'entrance', 'facade'
]


/**
 * Strips camera/motion/production language and returns the real creative theme.
 * Returns '' if the prompt was purely technical (motion instructions only).
 *
 * "zoom on pool, drone on exterior"    → '' (no theme)
 * "monsoon rainy weekend"              → 'monsoon rainy weekend'
 * "slow zoom, christmassy vibes"       → 'christmassy vibes'
 */
function extractCreativeTheme(rawPrompt) {
  if (!rawPrompt || rawPrompt.trim().length === 0) return ''

  let cleaned = rawPrompt.toLowerCase()

  for (const term of MOTION_TERMS) {
    cleaned = cleaned.replace(new RegExp(`\\b${term.replace(/\s+/g, '\\s+')}\\b`, 'gi'), ' ')
  }
  for (const term of PRODUCTION_TERMS) {
    cleaned = cleaned.replace(new RegExp(`\\b${term.replace(/\s+/g, '\\s+')}\\b`, 'gi'), ' ')
  }
  for (const term of SCENE_NOUNS) {
    cleaned = cleaned.replace(new RegExp(`\\b${term.replace(/\s+/g, '\\s+')}\\b`, 'gi'), ' ')
  }

  cleaned = cleaned.replace(/[,.\-_\/\\|]/g, ' ').replace(/\s+/g, ' ').trim()

  const FILLER = new Set(['a', 'an', 'the', 'to', 'in', 'out', 'up', 'and', 'or', 'is', 'it', 'on', 'at', 'by', 'be', 'with', 'for', 'of'])
  const words = cleaned.split(' ').filter(w => w.length > 1 && !FILLER.has(w))

  return words.length === 0 ? '' : words.join(' ')
}

/**
 * Generates one Instagram-ready caption + 6-7 hashtags for the whole reel.
 *
 * @param {Array}  scenes       - Full scene results array from analyzeScene()
 * @param {string} brandId      - e.g. 'stayvista'
 * @param {string} campaignType - e.g. 'Luxury Stay'
 * @param {string} userPrompt   - Raw user input (may contain motion instructions or a theme)
 * @returns {{ caption: string, hashtags: string }}
 */
/**
 * Generate a luxury social media caption and hashtags using Claude.
 * @param {Array} scenes        - Array of analyzed scene objects
 * @param {string} brandId      - e.g. 'stayvista'
 * @param {string} campaignType - e.g. 'Luxury Stay'
 * @param {string} userPrompt   - Raw user input
 * @param {Object} propertyDetails - Property metadata (name, location, description)
 * @returns {{ caption: string, hashtags: string }}
 */
async function generateReelCaption(scenes, brandId, campaignType, userPrompt, propertyDetails = {}, usageTracker) {
  const brands = loadBrands()
  const brand = brands[brandId] || { name: brandId, tone: 'quiet luxury, curated, exclusive' }
  const brandName = brand.name || brandId
  const brandTone = brand.tone || 'quiet luxury, curated, exclusive'

  const sceneTypes = scenes.map(s => s.scene_type || 'other')
  const dominantScenes = [...new Set(sceneTypes)] // unique scene types

  // Strip camera/motion language
  const effectiveTheme = extractCreativeTheme(userPrompt)
  const hasTheme = effectiveTheme.length > 0

  console.log(`[captionGenerator] Raw: "${userPrompt}" → theme: "${effectiveTheme}" → hasTheme: ${hasTheme}`)

  // Extract location details for hashtags and POV hooks
  const propName = propertyDetails.name || 'this luxury villa'
  const propLoc = propertyDetails.location || ''
  const propRooms = propertyDetails.rooms || ''
  const propAmenities = (propertyDetails.amenities || []).join(', ')
  const propDesc = propertyDetails.description || ''

  const prompt = `You are the lead social media copywriter for ${brandName}, a premium luxury villa brand. Your captions are what separates this brand from every generic "luxury" account on Instagram.

The images above are the actual photos used in this reel/post. Look at them carefully — use the real lighting, time of day, mood, and atmosphere you see in the images to write the caption. Do NOT assume evening or golden hour unless you can see it in the images.

═══════════════════════════════════════════
THE BRAND VOICE & LAYOUT TEMPLATE
═══════════════════════════════════════════
Tone: ${brandTone}.
Campaign: ${campaignType}.

You must format the caption EXACTLY using the following structure:

POV: <a creative, custom hook statement tailored specifically to this property name, campaign, location, or scene sequence. NEVER copy template examples literally. Make it fresh and alluring.> <one relevant emoji, e.g., 🤌, ✨, or 🌿>

<Blank line>
<descriptive line 1 about landscape, scenery, views, or mountains based on property context> <one emoji>
<descriptive line 2 about the specific property style or name: "${propName}"> <one emoji>
<descriptive line 3 about specific room details, design, or stillness> <one emoji>
<descriptive line 4 — IMPORTANT: look at the actual images above. If the images are indoor scenes (bedroom, bathroom, living room, dining), write about the interior experience, craftsmanship, or design details visible in the images. Only write about pool, lawn, or outdoor amenities if those scenes are actually visible in the images or in the scene sequence.> <one emoji>
<descriptive line 5 about the mood, light, or atmosphere that matches the actual scene copy above — do NOT default to evening or sunset unless the scene copy indicates it> <one emoji>
<Blank line>
Book now — link in bio 🔗
Tag who you're bringing here 👇

═══════════════════════════════════════════
PROPERTY DETAILS
═══════════════════════════════════════════
Name: ${propName}
Location: ${propLoc}
Amenities: ${propAmenities}
Description: ${propDesc}

═══════════════════════════════════════════
WHAT THE REEL CONTAINS
═══════════════════════════════════════════
Scene sequence: ${sceneTypes.join(' → ')}.
Scene copy (use these to understand the exact mood, time of day, and feeling of each image — do NOT contradict them):
${scenes.map((s, i) => `  Scene ${i + 1}: "${s.headline || ''}"`).join('\n')}
${hasTheme ? `User theme / mood: "${effectiveTheme}"` : `No explicit user theme — read the scene copy above carefully and write a caption that matches the exact mood and time of day shown.`}

═══════════════════════════════════════════
CAPTION CRAFT RULES (READ EVERY ONE)
═══════════════════════════════════════════

1. NEVER narrate the scene. The caption adds feeling and luxury context.
2. Each bullet line must end with EXACTLY ONE relevant emoji. Keep the lines short, punchy, and atmospheric.
3. Sentence case for each line. No em-dashes, no exclamation marks.
4. DO NOT use these words: stunning, breathtaking, amazing, perfect, incredible, luxurious, beautiful, ultimate, unwind, recharge, rejuvenate.
5. Make the POV hook specific. For example, if location is Igatpuri, a hook might be "POV: waking up to mountain fog in Igatpuri 🌿". If Goa, "POV: your private poolside sanctuary in North Goa 💦".
6. DO NOT mention room counts, number of bedrooms, suite counts, or number of keys anywhere in the caption. Do not reuse these numbers even if they appear in the description or details (e.g. do not say "five private suites", "six bedrooms", "4 suites", etc.). Focus strictly on design details, nature, scenery, and experience.

═══════════════════════════════════════════
HASHTAG RULES
═══════════════════════════════════════════

Generate between 10 and 14 hashtags (always keep it under 15).
Include:
- CamelCase format (e.g., #LuxuryVilla)
- Brand tags: always #${brandName.replace(/\s/g, '')} and #${brandName.replace(/\s/g, '')}Villas
- Specific property name tag: e.g., #${propName.replace(/[^a-zA-Z0-9]/g, '')}
- Specific location, city, and state tags based on: "${propLoc}" (e.g., if location is "Igatpuri, Maharashtra", include #Igatpuri, #MaharashtraTourism, #IgatpuriVillas)
- Curated luxury/travel tags

═══════════════════════════════════════════
OUTPUT — JSON only, no markdown, no explanation
═══════════════════════════════════════════

{
  "caption": "<the full formatted caption with the exact line breaks as shown in the layout>",
  "hashtags": "<space-separated hashtags, between 10 and 14 tags>"
}`

  try {
    console.log(`[captionGenerator] Generating reel caption for brand="${brandId}", campaign="${campaignType}", hasTheme=${hasTheme}`)

    // Build content array with images first, then the prompt
    const contentBlocks = []

    for (const scene of scenes) {
      if (scene.imageUrl) {
        try {
          const imageSource = await getImageSource(scene.imageUrl)
          contentBlocks.push({ type: 'image', source: imageSource })
        } catch (imgErr) {
          console.warn(`[captionGenerator] Could not load image ${scene.imageUrl}: ${imgErr.message}`)
        }
      }
    }

    contentBlocks.push({ type: 'text', text: prompt })

    console.log(`[Claude API] captionGenerator — brand: ${brandId}, scenes: ${scenes.length}, hasTheme: ${hasTheme}`)
    const response = await client.messages.create({
      model: 'claude-sonnet-4-5-20250929',
      max_tokens: 600,
      temperature: 0.75,
      messages: [{
        role: 'user',
        content: contentBlocks
      }]
    })

    if (usageTracker && response.usage) {
      usageTracker.claude = usageTracker.claude || { inputTokens: 0, outputTokens: 0 };
      usageTracker.claude.inputTokens += response.usage.input_tokens || 0;
      usageTracker.claude.outputTokens += response.usage.output_tokens || 0;
    }
    console.log(`[Claude API] captionGenerator — tokens in: ${response.usage?.input_tokens}, out: ${response.usage?.output_tokens}`)

    const text = response.content[0].text.trim()
    let clean = text.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/, '').trim()
    if (clean.toLowerCase().startsWith('json')) {
      clean = clean.replace(/^json\s*/i, '').trim()
    }

    const jsonMatch = clean.match(/\{[\s\S]*\}/)
    if (!jsonMatch) throw new Error('No valid JSON in caption response')

    const result = JSON.parse(jsonMatch[0])
    console.log('[captionGenerator] Caption generated successfully')

    return {
      caption: result.caption || '',
      hashtags: result.hashtags || ''
    }

  } catch (err) {
    console.error('[captionGenerator] Failed, using fallback caption:', err.message)
    return buildFallbackCaption(brandName, brandId, dominantScenes, hasTheme ? effectiveTheme : '', propertyDetails)
  }
}

/**
 * Safe fallback if Claude call fails — never blocks the reel result.
 */
function buildFallbackCaption(brandName, brandId, sceneTypes, userPrompt, propertyDetails = {}) {
  const propertyTag = brandName.replace(/\s/g, '')
  const propName = propertyDetails.name || 'this luxury villa'
  const propLoc = propertyDetails.location || ''
  const locationTag = propLoc ? propLoc.split(',')[0].trim().replace(/\s/g, '') : ''
  const stateTag = propLoc && propLoc.split(',')[1] ? propLoc.split(',')[1].trim().replace(/\s/g, '') + 'Tourism' : ''

  const caption = `POV: you checked into ${propName} ${propLoc ? `in ${propLoc.split(',')[0].trim()}` : ''} 🤌

Waking up to slow mornings and golden skies. ✨
Serenity meets quiet style at this premium retreat. 🌿
Spacious rooms, sun-kissed spaces for slow, happy days. ☀️
Laughter on the lawn, pool dips under open horizons. 🏞️
Meals stretching into golden hour magic. 🥂

Book now — link in bio 🔗
Tag who you're bringing here 👇`

  // Pick brand tags
  const brandTags = [`#${propertyTag}`, `#${propertyTag}Villas`, '#LuxuryVilla', '#PrivateVilla']

  // Pick scene tags
  const sceneTags = []
  for (const sceneType of sceneTypes) {
    const pool = SCENE_HASHTAGS[sceneType] || []
    if (pool[0] && !sceneTags.includes(pool[0])) sceneTags.push(pool[0])
  }

  // Fill up to 12 tags total
  const general = ['#LuxuryTravel', '#VillaLife', '#TravelIndia', '#WeekendGetaway', '#NatureEscape', '#ScenicViews', '#PeacefulRetreat', '#TravelGoals']
  const allTags = [...brandTags, ...sceneTags]
  for (const tag of general) {
    if (allTags.length >= 12) break
    if (!allTags.includes(tag)) allTags.push(tag)
  }

  return {
    caption,
    hashtags: allTags.join(' ')
  }
}

module.exports = { generateReelCaption }
