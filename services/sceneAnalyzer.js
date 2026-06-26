const Anthropic = require('@anthropic-ai/sdk')
const client = new Anthropic({ apiKey: process.env.Anthropic_api })

// Helper to convert image URL/Data URI to Anthropic's base64 format
async function getImageSource(imageUrl) {
  if (imageUrl.startsWith('data:')) {
    const match = imageUrl.match(/^data:([^;]+);base64,(.+)$/)
    if (!match) throw new Error('Invalid data URI format')
    return {
      type: 'base64',
      media_type: match[1],
      data: match[2]
    }
  } else {
    const response = await fetch(imageUrl)
    if (!response.ok) throw new Error(`Failed to fetch image: ${response.statusText}`)
    const buffer = await response.arrayBuffer()
    const base64Data = Buffer.from(buffer).toString('base64')

    // Claude supports: image/jpeg, image/png, image/gif, image/webp
    let mediaType = response.headers.get('content-type') || 'image/jpeg'
    if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(mediaType)) {
      mediaType = 'image/jpeg'
    }
    return {
      type: 'base64',
      media_type: mediaType,
      data: base64Data
    }
  }
}

const SCENE_PROMPT_REEL = `You are a visual analyst for a luxury villa brand.
Look at this image carefully. Identify what is DOMINANT in the frame and write copy + a highly technical video generation prompt that matches it precisely.

═══════════════════════════════════════════
STEP 0 — DETECT PEOPLE
═══════════════════════════════════════════

Are any human figures (people, guests, staff) visible in this image? Set has_people: true or false.
This affects the video motion. Do NOT write copy about people regardless.

═══════════════════════════════════════════
STEP 1 — IDENTIFY THE DOMINANT SCENE
═══════════════════════════════════════════

What single subject takes up the MOST visual area in the FOREGROUND?

DECISION TREE — pick the FIRST that matches:
1. Swimming pool / plunge pool / plunge tub / infinity pool filling ≥30% of frame, or pool deck immediately in foreground → "pool"
2. Indoor bedroom / guest suite / master bedroom with any visible bed, headboard, or sleeping layout → "bedroom"
3. Open green lawn / manicured grass yard / garden expanse / open turf dominating the frame → "lawn"
4. Bathroom / spa / bathtub / outdoor shower / jacuzzi / wellness soaking tub area → "bathroom"
5. Indoor living room / lounge / parlor / salon / sitting room / home theater / indoor fireplace seating with sofa or armchairs → "living_room"
6. Dining table / outdoor dining layout / alfresco banquet setup / BBQ bar / grazing table / picnic layout → "dining"
7. Kitchen / cooking space / chef's pantry / kitchen island / breakfast bar counter / stove setup → "kitchen"
8. Beach / sand / shoreline / oceanfront sand banks / coastal path immediately touching sand → "beach"
9. Sea / ocean / large open natural water body / lake / river vista dominating background or view (and NOT a pool) → "ocean"
10. Terrace / balcony / rooftop deck / veranda / open-air pavilion / gazebo / outdoor patio deck → "terrace"
11. Villa exterior / facade / architectural front / entrance gates / main entryway door frame / courtyard structure → "exterior"
12. Garden with dense plants, flowers, botanical pathways, dense floral layouts, or pathways surrounded by foliage → "garden"
13. Indoor hallway, corridor, wine cellar, pool table room, bar area, or any architectural space not fitting above → "other"

ABSOLUTE RULES:
- Foreground wins.
- One scene type only. Never mix two.
- If you pick "pool", your copy MUST express concepts of swimming, dipping, water, aqua, basins, or an oasis.
- If you pick "bedroom", your copy MUST express concepts of rest, sleep, suite, sanctuary, slumbers, or awakening.
- If you pick "lawn", your copy MUST express concepts of open space, green, grass, outdoors, or evening skies.
- If you pick "dining", your copy MUST express concepts of feast, gastronomy, breakfast, dining, culinary, meals, plates, or gathering.
- Never write pool copy for a bedroom image. Ever.
- If a person or people are visible in the image, IGNORE them. Do not write copy about the people, and do not describe them. Focus entirely on the background, architecture, food, and environment.

═══════════════════════════════════════════
STEP 2 — WRITE THE COPY
═══════════════════════════════════════════

Copy rules:
- Sentence case only. Never title case or all caps. Must be grammatically correct, natural, and elegant.
- Write clean, sophisticated, single-phrase copy. Avoid robotic or forced word combinations.
- DO NOT use hyphens, dashes, em-dashes, or ellipses.
- Keep headlines concise: 3-5 words, ending with a period.
- Keep subtitles elegant and flowy: 5-8 words, ending with a period.
- Recommended words: you may use words like "your", "yours", "private", "curated", "serene", "intimate", or "entirely yours" to add a personal, premium touch. Ensure they fit naturally and grammatically.
- Banned words: stunning · amazing · awesome · perfect · incredible · cheap · deal · basin · fountain · sink · plumbing · fixtures (Never refer to luxury soaking tubs, outdoor baths, plunge tubs, or jacuzzis as a basin, fountain, sink, or faucet/fixtures; instead, refer to them using premium wellness terms like "plunge tub", "outdoor bath", "soaking tub", "jacuzzi", or "wellness sanctuary").

═══════════════════════════════════════════
STEP 3 — WRITE THE VIDEO GENERATION PROMPT
═══════════════════════════════════════════

This prompt will be sent to ByteDance Seedance-v1.5-Pro to animate this exact image.

IF has_people is TRUE (people are visible in the image):
- Use a very gentle slow zoom-in as the primary motion. Only physics-based micro-movements are allowed — gentle hair drift from breeze, soft clothing flutter, subtle breathing. No body repositioning, no gestures, no walking, no head turns, no spontaneous actions of any kind.
- Format: "Very slow gentle zoom in, [1-2 word scene description], subjects with minimal relaxed movement, soft natural light, cinematic, photorealistic, 9:16 vertical"

IF has_people is FALSE (no people in image):
- Write a highly detailed, 30 to 45 words photorealistic motion prompt spanning Camera Rig Movement, Atmospheric Light, and Fluid Micro-Movements.
- CRITICAL SEEDANCE INSTRUCTIONS:
  1. Rely primarily on camera movement (e.g., slow pan, gentle zoom-in, tracking pan, sliding dolly) to keep the scene stable.
  2. For outdoor scenes, limit fluid movements to natural environmental motions (e.g., leaves rustling in a gentle breeze, soft ripples in the water, clouds drifting).
  3. For indoor scenes (bedroom, bathroom, dining, kitchen, living room), do NOT animate static objects. The food, plates, table settings, vases, and furniture must remain completely static. Do not add rising vapor, steam, or fire. Focus instead on subtle shifts in ambient light/shadows or soft candlelight flickers.
- End with: cinematic, photorealistic, 9:16 vertical.


═══════════════════════════════════════════
OUTPUT — JSON only, no markdown, no explanation
═══════════════════════════════════════════

{
  "scene_type": "<one type from decision tree>",
  "has_people": <true or false>,
  "headline": "<3-6 words, sentence case, ends with period>",
  "sub": "<5-9 words, sentence case, ends with period>",
  "is_outdoor": <true or false>,
  "camera_motion": "<if has_people: always slow_zoom_in | otherwise directional motion>",
  "video_prompt": "<the motion prompt as instructed in STEP 3>"
}`

const SCENE_PROMPT_STATIC = `You are a visual analyst and luxury copywriter for a premium villa brand.
Look at this image carefully. Write tailored copy for a static single-image post or a multi-slide carousel, along with a rich visual composition description.

═══════════════════════════════════════════
CRITICAL MANDATE — USER THEME AND INTENT SUPREMACY
═══════════════════════════════════════════
- The absolute highest priority is the user's specific text theme or instruction (e.g., weddings, festive celebrations, specific aesthetic, events). 
- You MUST give the user full creative freedom. Listen to their prompt context precisely. 
- You MUST tailor the headline and sub copy specifically around their requested vibe while keeping the language highly polished and premium luxury tier.

═══════════════════════════════════════════
STEP 1 — IDENTIFY THE DOMINANT SCENE
═══════════════════════════════════════════

Identify the scene type: pool, bedroom, lawn, bathroom, living_room, dining, kitchen, beach, ocean, terrace, exterior, garden, or other.

═══════════════════════════════════════════
STEP 2 — WRITE THE HOOK (STATIC ONLY)
═══════════════════════════════════════════

Write ONE single powerful hook line for this static post. No headline and subtitle — just one line.

Hook rules:
- Sentence case only. Never title case or all caps. Must be grammatically correct, natural, and elegant.
- Write one complete, punchy, evocative sentence. It should stop the scroll.
- 5 to 8 words maximum. Ends with a period. Count every word — if it's 9 or more, cut it down.
- DO NOT use hyphens, dashes, em-dashes, or ellipses.
- Banned words: stunning · amazing · awesome · perfect · incredible · cheap · deal · basin · fountain · sink · plumbing · fixtures.
- If a custom theme or celebration instruction is present, the hook MUST be built entirely around that theme.

═══════════════════════════════════════════
OUTPUT — JSON only, no markdown, no explanation
═══════════════════════════════════════════

{
  "scene_type": "<detected scene type>",
  "has_people": <true or false>,
  "hook": "<5-8 words, sentence case, ends with period>",
  "headline": "<same as hook>",
  "sub": "",
  "is_outdoor": <true or false>,
  "camera_motion": "static"
}`

// Cleaned up text parsing extractor
function extractCleanUserTheme(prompt) {
  if (!prompt || prompt.trim().length === 0) return '';

  // Strip out layout structure prefixes cleanly so the core content remains untouched
  let clean = prompt.replace(/\b(create|make|generate|build|produce|give me|show me|can you|please|i want|i need|i'd like)\b/gi, '');
  clean = clean.replace(/\b(reel|video|clip|film|cinematic reel|ad|advertisement|campaign|carousel|carousal|static|post|single post|deck|slide)\b/gi, '');
  clean = clean.replace(/\b(a|for|an|of|with)\b/gi, '');

  return clean.replace(/\s+/g, ' ').trim();
}

const MUST_WORDS = {
  pool: ['pool', 'dip', 'swim', 'plunge', 'water', 'aqua', 'oasis', 'lagoon', 'infinity', 'blue'],
  bedroom: ['bedroom', 'suite', 'sleep', 'rest', 'bed', 'slumber', 'sanctuary', 'awaken', 'retreat', 'linen', 'chamber'],
  lawn: ['lawn', 'open', 'space', 'green', 'grass', 'roam', 'escape', 'outdoors', 'fire', 'evening', 'sky', 'yard', 'turf', 'grounds'],
  bathroom: ['bathroom', 'bath', 'spa', 'shower', 'tub', 'soak', 'wellness', 'vanity', 'mirror'],
  living_room: ['living', 'lounge', 'sofa', 'space', 'unwind', 'interior', 'hearth', 'salon', 'parlor', 'couch', 'sitting'],
  dining: ['dining', 'dinner', 'cuisine', 'table', 'meal', 'feast', 'gather', 'alfresco', 'banquet', 'grazing', 'breakfast'],
  beach: ['beach', 'sand', 'shore', 'coastal', 'sea', 'sun', 'tide', 'ocean'],
  ocean: ['ocean', 'sea', 'wave', 'water', 'horizon', 'maritime', 'vista', 'coast'],
  terrace: ['terrace', 'balcony', 'deck', 'sky', 'rooftop', 'outdoor', 'veranda', 'view', 'patio', 'pavilion'],
  exterior: ['villa', 'estate', 'property', 'home', 'arrive', 'sanctuary', 'retreat', 'residence', 'facade', 'architecture', 'stone', 'structure'],
  garden: ['garden', 'green', 'nature', 'flora', 'bloom', 'natural', 'outdoors', 'escape', 'courtyard', 'surroundings', 'foliage', 'botanical', 'plants'],
}

function validateSceneRobust(result, layoutFormat, hasCustomTheme) {
  if (!result) return false;
  if (result.has_people === true) return true;

  if (hasCustomTheme || layoutFormat === 'static' || layoutFormat === 'carousel') return true;

  const required = MUST_WORDS[result.scene_type];
  if (!required) return true;

  const combined = `${result.headline || ''} ${result.sub || ''}`.toLowerCase();
  return required.some(w => combined.includes(w.toLowerCase()));
}

function getDynamicFallback(detectedScene = 'other', currentFormat = 'video', originalResult = null) {
  const fallbacks = {
    pool: { headline: 'The pool oasis.', sub: 'Private pool side luxury.' },
    bedroom: { headline: 'The master suite.', sub: 'Your private villa sanctuary.' },
    lawn: { headline: 'The villa grounds.', sub: 'Expansive open green spaces.' },
    bathroom: { headline: 'The villa spa.', sub: 'Relaxing luxury wellness spaces.' },
    living_room: { headline: 'The living space.', sub: 'Comfortable luxury lounge seating.' },
    dining: { headline: 'The dining layout.', sub: 'Curated premium culinary experiences.' },
    terrace: { headline: 'The terrace deck.', sub: 'Beautiful open air vistas.' },
    exterior: { headline: 'The villa estate.', sub: 'Premium modern luxury architecture.' },
    other: { headline: 'Luxury stay.', sub: 'Every detail carefully considered.' }
  };

  const selected = fallbacks[detectedScene] || fallbacks['other'];
  const isVideo = currentFormat === 'video';

  return {
    scene_type: detectedScene,
    has_people: false,
    headline: selected.headline,
    sub: selected.sub,
    is_outdoor: ['pool', 'lawn', 'beach', 'ocean', 'terrace', 'exterior', 'garden'].includes(detectedScene),
    camera_motion: isVideo ? 'slow_zoom_in' : 'static',
    video_prompt: (originalResult && originalResult.video_prompt)
      ? originalResult.video_prompt
      : (isVideo
        ? `Very slow gentle zoom in, luxury villa ${detectedScene || 'space'}, soft natural light, cinematic, photorealistic, 9:16 vertical`
        : `Clean architectural photo of a luxury villa ${detectedScene || 'space'}, bright natural lighting, photorealistic, static layout`)
  };
}


async function callGeminiFallback(imageSource, promptText, usageTracker) {
  try {
    const { GoogleGenAI } = require('@google/genai')
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })

    console.log('[sceneAnalyzer] Falling back to Gemini API...')
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                data: imageSource.data,
                mimeType: imageSource.media_type
              }
            },
            {
              text: promptText + "\nCRITICAL: Follow the user's specific mood instruction perfectly inside the JSON return."
            }
          ]
        }
      ]
    })

    if (usageTracker && response.usageMetadata) {
      usageTracker.gemini = usageTracker.gemini || { inputTokens: 0, outputTokens: 0 };
      usageTracker.gemini.inputTokens += response.usageMetadata.promptTokenCount || 0;
      usageTracker.gemini.outputTokens += response.usageMetadata.candidatesTokenCount || 0;
    }

    const text = response.text || ''
    console.log('[sceneAnalyzer] Gemini raw response:', text)
    return text
  } catch (geminiErr) {
    console.error('[sceneAnalyzer] Gemini fallback error:', geminiErr.message)
    throw geminiErr
  }
}

async function analyzeScene(imageUrl, campaignType = 'Luxury Stay', userPrompt = '', layoutFormat = 'video', motionHint = '', usageTracker) {
  const currentFormat = ['video', 'static', 'carousel'].includes(layoutFormat) ? layoutFormat : 'video';
  let fallbackSceneTracker = 'other';

  try {
    console.log(`[sceneAnalyzer] Running pipeline: Format=${currentFormat}, RawPrompt="${userPrompt}", MotionHint="${motionHint}"`);

    // Extract real creative intent (e.g. "wedding celebration")
    const effectiveTheme = extractCleanUserTheme(userPrompt);
    console.log(`[sceneAnalyzer] Processed Theme Output: "${effectiveTheme}"`);

    let formatBlock = `\n═══════════════════════════════════════════
LAYOUT CONSTRAINTS & STRATEGY
═══════════════════════════════════════════\n`;

    if (currentFormat === 'static') {
      formatBlock += `- FORMAT: Single Static Post. The copy must be punchy, impactful, and tailored directly to a static frame.\n- Constraint: Set "camera_motion" to "static". "video_prompt" must be a descriptive, premium visual layout summary instead of motion directions.\n`;
    } else if (currentFormat === 'carousel') {
      formatBlock += `- FORMAT: Multi-Slide Carousel Deck.\n- HEADLINE HARD LIMIT: "headline" must be 2 to 4 words. No exceptions. Count every word. If your count is 5 or more, delete words until it is 4 or fewer. Examples of correct length: "Pure morning calm." (3 words) · "Yours entirely." (2 words) · "Where silence stays." (3 words). Examples that are TOO LONG and must be rewritten: "Where modern elegance meets endless horizons." → rewrite as "Modern elegance, yours." · "Stillness you can feel here." → rewrite as "Feel the stillness."\n- NEVER use the property name in the headline.\n- Constraint: Set "camera_motion" to "static".\n`;
    } else {
      formatBlock += `- FORMAT: 9:16 Vertical Video Reel. In STEP 3, follow the explicit camera movement rig guidelines (e.g. tracking pan, slow forward dolly) and micro-motion updates strictly.\n`;
    }

    if (effectiveTheme) {
      formatBlock += `- CUSTOM THEME MANDATE: "${effectiveTheme}". You MUST prioritize and craft BOTH the "headline" and "sub" copy properties completely around this user request context (e.g., weddings, celebrations, custom event types). Do not use general property landscape filler copy text.\n`;
    }

    if (motionHint && motionHint.trim().length > 0 && !motionHint.includes('(none')) {
      formatBlock += `- EXPLICIT MOTION INSTRUCTION: "${motionHint}". You MUST prioritize and implement this motion instruction in your "video_prompt" (STEP 3) and reflect it under "camera_motion" and the resulting Seedance video generation prompt. Ignore default motions and strictly implement this motion.\n`;
    }

    const basePrompt = currentFormat === 'video' ? SCENE_PROMPT_REEL : SCENE_PROMPT_STATIC;
    const promptText = formatBlock + "\n" + basePrompt + `\n\nCampaign: ${campaignType}\n\nOUTPUT FORMAT: Return raw JSON only matching the exact properties requested. Do not invent custom nested objects.`;
    const imageSource = await getImageSource(imageUrl)

    let text;
    try {
      console.log(`[Claude API] sceneAnalyzer — format: ${currentFormat}, campaign: ${campaignType}`)
      const response = await client.messages.create({
        model: 'claude-sonnet-4-5-20250929',
        max_tokens: 500,
        temperature: 0.5,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: imageSource },
            { type: 'text', text: promptText }
          ]
        }]
      })
      if (usageTracker && response.usage) {
        usageTracker.claude = usageTracker.claude || { inputTokens: 0, outputTokens: 0 };
        usageTracker.claude.inputTokens += response.usage.input_tokens || 0;
        usageTracker.claude.outputTokens += response.usage.output_tokens || 0;
      }
      console.log(`[Claude API] sceneAnalyzer — tokens in: ${response.usage?.input_tokens}, out: ${response.usage?.output_tokens}`)
      text = response.content[0].text.trim()
    } catch (anthropicErr) {
      console.warn(`[sceneAnalyzer] Anthropic API failed (${anthropicErr.message}), hitting Gemini stream layout...`)
      text = await callGeminiFallback(imageSource, promptText, usageTracker)
    }

    let clean = text.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/, '').trim();
    if (clean.toLowerCase().startsWith('json')) {
      clean = clean.replace(/^json\s*/i, '').trim();
    }

    const jsonMatch = clean.match(/\{[\s\S]*\}/)
    if (!jsonMatch) throw new Error('No valid JSON structure found in output')

    const result = JSON.parse(jsonMatch[0])

    // Normalization maps
    if (result.dominant_scene && !result.scene_type) result.scene_type = result.dominant_scene;
    if (result.copy && typeof result.copy === 'object') {
      if (result.copy.headline && !result.headline) result.headline = result.copy.headline;
      if (result.copy.subtitle && !result.sub) result.sub = result.copy.subtitle;
      if (result.copy.sub && !result.sub) result.sub = result.copy.sub;
    }
    if (result.copy_headline && !result.headline) result.headline = result.copy_headline;
    if (result.copy_subtitle && !result.sub) result.sub = result.copy_subtitle;
    if (result.subtitle && !result.sub) result.sub = result.subtitle;

    if (result && result.scene_type) {
      fallbackSceneTracker = result.scene_type;
    }


    console.log(`[sceneAnalyzer] Scene: ${result.scene_type} | has_people: ${result.has_people} | video_prompt: "${result.video_prompt}"`);

    if (!validateSceneRobust(result, currentFormat, !!effectiveTheme)) {
      console.warn(`[sceneAnalyzer] Copy validation failed for scene: ${fallbackSceneTracker}. Original copy was: "${result.headline}" / "${result.sub}". Original prompt: "${result.video_prompt}". Engaging dynamic fallback with layout adjustments.`);
      return getDynamicFallback(fallbackSceneTracker, currentFormat, result);
    }

    return result
  } catch (err) {
    console.error('[sceneAnalyzer] Fatal processing exception:', err.message)
    return getDynamicFallback(fallbackSceneTracker, currentFormat, null);
  }
}

module.exports = { analyzeScene, getImageSource }