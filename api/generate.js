const { analyzeScene } = require('../services/sceneAnalyzer')
const { generateClips } = require('../services/generationRouter')
const { generateReelCaption } = require('../services/captionGenerator')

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

    const validFormats = ['reel', 'carousel', 'static']
    if (!validFormats.includes(format)) {
      return res.status(400).json({ error: 'Invalid format', valid: validFormats })
    }

    const campaign = campaignType || 'Luxury Stay'
    const imageUrls = photos.map(p => p.url)

    // Step 1: Claude analyzes every selected image in parallel
    console.log(`Analyzing ${imageUrls.length} images with Claude...`)
    const sceneResults = await Promise.all(
      imageUrls.map((url, i) => {
        // Send the user prompt only to the first photo as the main hook/theme
        const theme = (i === 0) ? (userPrompt || '') : '';
        return analyzeScene(url, campaign, theme, format)
      })
    )

    // Build unified scene list
    const scenes = sceneResults.map((scene, i) => ({
      imageUrl: imageUrls[i],
      tag: photos[i].tag || '',
      ...scene
    }))

    // Carousel and static — return copy + images, no video generation needed
    if (format === 'carousel' || format === 'static') {
      const captionResult = await generateReelCaption(scenes, brandId, campaign, userPrompt || '', propertyDetails)
      return res.status(200).json({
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
      })
    }

    // Reel — caption + WaveSpeed in parallel
    console.log(`Submitting ${scenes.length} clips to WaveSpeed...`)
    const [captionResult, clipResults] = await Promise.all([
      generateReelCaption(scenes, brandId, campaign, userPrompt || '', propertyDetails),
      generateClips(scenes)
    ])

    return res.status(200).json({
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
    })

  } catch (error) {
    console.error('Generation error:', error)
    return res.status(500).json({
      error: 'Something went wrong',
      message: error.message
    })
  }
}
