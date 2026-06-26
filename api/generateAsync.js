const { getGenerationQueue, isRedisAvailable } = require('../services/videoQueue')
const { analyzeScene } = require('../services/sceneAnalyzer')
const { generateClips } = require('../services/generationRouter')
const { generateReelCaption } = require('../services/captionGenerator')
const { supabase } = require('../services/supabase')
const path = require('path')
const fs = require('fs')

function logCreditUsage(tracker, jobId) {
  const claudeIn = tracker.claude?.inputTokens || 0;
  const claudeOut = tracker.claude?.outputTokens || 0;
  console.log(`[Claude Usage] Tokens — in: ${claudeIn}, out: ${claudeOut}`);
}

module.exports = async function (req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const { brandId, format, propertyDetails, photos, campaignType, userPrompt } = req.body

    if (!brandId || !format || !propertyDetails || !photos || photos.length === 0) {
      return res.status(400).json({
        error: 'Missing required fields',
        required: ['brandId', 'format', 'propertyDetails', 'photos']
      })
    }

    const jobId = 'gen_' + Math.random().toString(36).substring(2, 11)

    // If Redis is available, run as a background job so the browser doesn't time out
    if (isRedisAvailable()) {
      try {
        const queue = getGenerationQueue()
        
        // Insert initial ReelJob record in Supabase (if auth user exists)
        if (req.user) {
          const { error: dbError } = await supabase.from('reel_jobs').insert({
            id: jobId,
            userId: req.user.id,
            brandId,
            status: 'pending',
            format,
            campaignType,
            userPrompt,
            photos
          })
          if (dbError) {
            console.error('[generateAsync] Supabase insert failed:', dbError)
            return res.status(500).json({ error: 'Failed to create job in database', message: dbError.message })
          }
        }

        await queue.add('generate', { ...req.body, userId: req.user ? req.user.id : null }, {
          jobId,
          removeOnComplete: { age: 3600, count: 100 },
          removeOnFail: { age: 3600, count: 100 }
        })
        console.log(`[generateAsync] Enqueued generation job: ${jobId}`)
        return res.status(202).json({ success: true, jobId })
      } catch (queueErr) {
        console.warn('[generateAsync] Failed to enqueue, falling back to sync:', queueErr.message)
      }
    }

    // Synchronous fallback (local dev / Redis offline)
    const campaign = campaignType || 'Luxury Stay'
    const imageUrls = photos.map(p => p.url)

    const usageTracker = {
      claude: { inputTokens: 0, outputTokens: 0 },
      gemini: { inputTokens: 0, outputTokens: 0 },
      wavespeed: { clips: 0, seconds: 0 }
    };

    // Create initial sync DB record
    let hasDbRecord = false
    if (req.user) {
      try {
        await supabase.from('reel_jobs').insert({
          id: jobId,
          userId: req.user.id,
          brandId,
          status: 'pending',
          format,
          campaignType,
          userPrompt,
          photos
        })
        hasDbRecord = true
      } catch (dbErr) {
        console.warn('[generateAsync] Failed to insert initial job in DB for sync:', dbErr.message)
      }
    }

    // Run intent parser pre-pass to resolve per-image motion hints
    const { parseIntent } = require('../services/intentParser')
    const parsedIntent = await parseIntent(photos, userPrompt || '', usageTracker)
    const hints = parsedIntent?.resolved_hints || []

    // Step 1: Claude analyzes every selected image in parallel
    console.log(`[generateAsync] Sync fallback: Analyzing ${imageUrls.length} images...`)
    const sceneResults = await Promise.all(
      imageUrls.map((url, i) => {
        // Send the user prompt only to the first photo as the main hook/theme
        const theme = (i === 0) ? (userPrompt || '') : '';
        const hintObj = hints.find(h => h.image_index === (i + 1))
        const motionHint = hintObj ? hintObj.motionHint : ''
        return analyzeScene(url, campaign, theme, format, motionHint, usageTracker)
      })
    )

    const scenes = sceneResults.map((scene, i) => ({
      imageUrl: imageUrls[i],
      tag: photos[i].tag || '',
      ...scene
    }))

    if (format === 'carousel' || format === 'static') {
      const captionResult = await generateReelCaption(scenes, brandId, campaign, userPrompt || '', propertyDetails, usageTracker)
      const responsePayload = {
        success: true,
        format,
        brand: brandId,
        campaign,
        userPrompt: userPrompt || '',
        caption: captionResult.caption,
        hashtags: captionResult.hashtags,
        propertyName: propertyDetails.name,
        propertyLocation: propertyDetails.location,
        slides: scenes.map(s => ({
          imageUrl: s.imageUrl,
          tag: s.tag,
          headline: s.headline,
          sub: s.sub,
          scene_type: s.scene_type
        }))
      }

      if (hasDbRecord) {
        await supabase.from('reel_jobs').update({
          status: 'done',
          result: responsePayload,
          completedAt: new Date().toISOString()
        }).eq('id', jobId)

        // No email for carousel/static
      }

      logCreditUsage(usageTracker, jobId)
      return res.status(200).json(responsePayload)
    }

    console.log(`[generateAsync] Sync fallback: Submitting ${scenes.length} clips to WaveSpeed...`)
    const [captionResult, clipResults] = await Promise.all([
      generateReelCaption(scenes, brandId, campaign, userPrompt || '', propertyDetails, usageTracker),
      generateClips(scenes, usageTracker)
    ])

    const responsePayload = {
      success: true,
      format: 'reel',
      brand: brandId,
      campaign,
      caption: captionResult.caption,
      hashtags: captionResult.hashtags,
      propertyName: propertyDetails.name,
      propertyLocation: propertyDetails.location,
      clips: clipResults.map((url, i) => ({
        clipSrc: url,
        imageUrl: scenes[i].imageUrl,
        headline: scenes[i].headline,
        sub: scenes[i].sub,
        scene_type: scenes[i].scene_type,
        camera_motion: scenes[i].camera_motion
      }))
    }

    if (hasDbRecord) {
      try {
        const outputPath = path.join(__dirname, '..', 'public', 'outputs', `${jobId}.mp4`)
        const { compileReel } = require('./assemble')
        console.log(`[generateAsync] Sync fallback: Auto-assembling completed reel...`)
        await compileReel(outputPath, {
          clips: responsePayload.clips,
          brand: brandId,
          campaign,
          propertyName: propertyDetails.name,
          propertyLocation: propertyDetails.location
        })
        responsePayload.reelUrl = `/outputs/${jobId}.mp4`
      } catch (assembleErr) {
        console.error('[generateAsync] Sync fallback assembly failed:', assembleErr.message)
      }

      await supabase.from('reel_jobs').update({
        status: 'done',
        result: responsePayload,
        completedAt: new Date().toISOString()
      }).eq('id', jobId)

      // Send email notification for reel
      try {
        const { sendJobEmail } = require('../services/mailer')
        await sendJobEmail(req.user.id, propertyDetails.name, responsePayload)
        await supabase.from('reel_jobs').update({ emailSent: true }).eq('id', jobId)
      } catch (mailErr) {
        console.error('[generateAsync] Failed to send email for sync reel:', mailErr)
      }
    }

    logCreditUsage(usageTracker, jobId)
    return res.status(200).json(responsePayload)

  } catch (error) {
    console.error('[generateAsync] Error:', error)
    return res.status(500).json({ error: 'Something went wrong', message: error.message })
  }
}

