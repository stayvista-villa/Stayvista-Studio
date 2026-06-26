const Anthropic = require('@anthropic-ai/sdk');
const client = new Anthropic({ apiKey: process.env.Anthropic_api });

// Helper to convert image URL/Data URI to Anthropic's base64 format (same as in sceneAnalyzer)
async function getImageSource(imageUrl) {
  if (imageUrl.startsWith('data:')) {
    const match = imageUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) throw new Error('Invalid data URI format');
    return {
      type: 'base64',
      media_type: match[1],
      data: match[2]
    };
  } else {
    const response = await fetch(imageUrl);
    if (!response.ok) throw new Error(`Failed to fetch image: ${response.statusText}`);
    const buffer = await response.arrayBuffer();
    const base64Data = Buffer.from(buffer).toString('base64');
    let mediaType = response.headers.get('content-type') || 'image/jpeg';
    if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(mediaType)) {
      mediaType = 'image/jpeg';
    }
    return {
      type: 'base64',
      media_type: mediaType,
      data: base64Data
    };
  }
}

// Fallback logic in case the AI call fails or is bypassed
function buildFallbackHints(imageCount) {
  const resolved = [];
  for (let i = 1; i <= imageCount; i++) {
    resolved.push({
      image_index: i,
      motionHint: '(none)'
    });
  }
  return resolved;
}

// Main parser function
async function parseIntent(photos, userInstruction, usageTracker) {
  if (!userInstruction || userInstruction.trim().length === 0) {
    return { resolved_hints: buildFallbackHints(photos.length), case: 'D' };
  }

  try {
    console.log(`[intentParser] Parsing user instruction for ${photos.length} photos: "${userInstruction}"`);

    // Fetch and format all images in parallel
    const imageSources = await Promise.all(photos.map(p => getImageSource(p.url)));

    // Construct the prompt for Claude
    const prompt = `You are an expert director and assistant. The user has provided ${photos.length} sequential photos (image 1, image 2, etc.) for a luxury video reel, and a single string of instructions: "${userInstruction}".

Your task is to analyze the images and the instructions together to figure out which instruction belongs to which image index.

Categorize the instruction style into one of these cases:
- Case A (Positional/Indexed): The user specifies positional cues like "first", "second", "third", "last", "clip 1", "image 3", etc. Map them to the corresponding indices.
- Case B (Visual matching): The user describes a specific scene type or visual element (e.g. "pool", "bedroom", "lawn", "orange juice", "candles"). Look at the images, figure out which image(s) match that description, and assign the instruction to those matching indices.
- Case C (Global instructions): The user gives a general directive for the whole video (e.g. "make it slow zoom in", "keep it dark and moody", "fast cuts"). If it applies globally, apply it to all images, or assign it globally if it matches everything.
- Case D (Unrelated/Empty): No specific instructions can be matched. Return "(none)" for all.

Your output must be a valid JSON object with the following structure, and nothing else (no explanation, no markdown formatting):
{
  "case": "A" | "B" | "C" | "D",
  "resolved_hints": [
    { "image_index": 1, "motionHint": "<specific motion or mood hint resolved for image 1, or '(none)'>" },
    { "image_index": 2, "motionHint": "<specific motion or mood hint resolved for image 2, or '(none)'>" },
    ...
  ]
}

Ensure all ${photos.length} images are represented in the resolved_hints array in order.`;

    const content = [];
    imageSources.forEach((src, idx) => {
      content.push({ type: 'text', text: `[Image ${idx + 1}]` });
      content.push({ type: 'image', source: src });
    });
    content.push({ type: 'text', text: prompt });

    console.log(`[Claude API] intentParser — parsing user prompt for motion hints`)
    const response = await client.messages.create({
      model: 'claude-sonnet-4-5-20250929',
      max_tokens: 600,
      temperature: 0.2,
      messages: [{ role: 'user', content }]
    });

    if (usageTracker && response.usage) {
      usageTracker.claude = usageTracker.claude || { inputTokens: 0, outputTokens: 0 };
      usageTracker.claude.inputTokens += response.usage.input_tokens || 0;
      usageTracker.claude.outputTokens += response.usage.output_tokens || 0;
    }
    console.log(`[Claude API] intentParser — tokens in: ${response.usage?.input_tokens}, out: ${response.usage?.output_tokens}`)

    const text = response.content[0].text.trim();
    let clean = text.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/, '').trim();
    if (clean.toLowerCase().startsWith('json')) {
      clean = clean.replace(/^json\s*/i, '').trim();
    }

    const jsonMatch = clean.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No valid JSON structure found in intent parser output');

    const result = JSON.parse(jsonMatch[0]);
    console.log('[intentParser] Successfully resolved hints:', JSON.stringify(result));
    return result;

  } catch (err) {
    console.error('[intentParser] Failed to parse intent:', err.message);
    return { resolved_hints: buildFallbackHints(photos.length), case: 'D' };
  }
}

module.exports = { parseIntent };
