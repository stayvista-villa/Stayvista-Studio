// test-caption.js — run with: node test-caption.js
// Tests captionGenerator in isolation. No video generation, no WaveSpeed, no image analysis.
// Edit the TEST CASES below and run to see what Claude writes.

require('dotenv').config()
const { generateReelCaption } = require('./services/captionGenerator')

// ─────────────────────────────────────────────────────────────────────────────
// EDIT THESE TO TEST DIFFERENT SCENARIOS
// ─────────────────────────────────────────────────────────────────────────────

const TEST_CASES = [
  {
    label: 'Pool + Terrace reel — no theme',
    brandId: 'stayvista',
    campaignType: 'Luxury Stay',
    userPrompt: '',
    propertyDetails: {
      name: 'Aria by the Hills',
      location: 'Igatpuri, Maharashtra',
      rooms: '6 bedrooms',
      amenities: ['Infinity Pool', 'Lawn', 'Mountain View'],
      description: 'Semi-luxury serenity meets quiet style'
    },
    scenes: [
      { scene_type: 'pool' },
      { scene_type: 'terrace' },
      { scene_type: 'pool' },
      { scene_type: 'lawn' },
      { scene_type: 'terrace' },
    ]
  },
  {
    label: 'Bedroom + Living room reel — no theme',
    brandId: 'stayvista',
    campaignType: 'Luxury Stay',
    userPrompt: '',
    propertyDetails: {
      name: 'The Wooden Chalet',
      location: 'Manali, Himachal Pradesh',
      rooms: '4 bedrooms',
      amenities: ['Fireplace', 'Mountain View', 'Jacuzzi'],
      description: 'Cosy wooden design in the mountains'
    },
    scenes: [
      { scene_type: 'exterior' },
      { scene_type: 'bedroom' },
      { scene_type: 'living_room' },
      { scene_type: 'bathroom' },
      { scene_type: 'bedroom' },
    ]
  },
  {
    label: 'Mixed reel — monsoon/rainy theme',
    brandId: 'stayvista',
    campaignType: 'Monsoon Getaway',
    userPrompt: 'rainy monsoon weekend',
    propertyDetails: {
      name: 'Sol de Goa',
      location: 'Nerul, Goa',
      rooms: '5 bedrooms',
      amenities: ['Poolside Bar', 'Lounge', 'Scenic Deck'],
      description: 'Tropical paradise near the backwaters'
    },
    scenes: [
      { scene_type: 'terrace' },
      { scene_type: 'pool' },
      { scene_type: 'living_room' },
      { scene_type: 'lawn' },
      { scene_type: 'bedroom' },
    ]
  },
  {
    label: 'Dining + Pool reel — wedding theme',
    brandId: 'stayvista',
    campaignType: 'Anniversary Special',
    userPrompt: 'wedding celebration',
    propertyDetails: {
      name: 'Whispering Palms',
      location: 'Alibaug, Maharashtra',
      rooms: '7 bedrooms',
      amenities: ['Private Beach Access', 'Swimming Pool', 'Palm Lawn'],
      description: 'Grand luxury estate by the sea'
    },
    scenes: [
      { scene_type: 'exterior' },
      { scene_type: 'dining' },
      { scene_type: 'pool' },
      { scene_type: 'lawn' },
      { scene_type: 'terrace' },
    ]
  },
]

// ─────────────────────────────────────────────────────────────────────────────

const SEP = '═'.repeat(56)

;(async () => {
  // Run only specific case index, or all if not specified
  const runIndex = process.argv[2] !== undefined ? parseInt(process.argv[2]) : null

  const cases = runIndex !== null ? [TEST_CASES[runIndex]] : TEST_CASES

  for (const tc of cases) {
    console.log(`\n${SEP}`)
    console.log(`TEST: ${tc.label}`)
    console.log(`Brand: ${tc.brandId} | Campaign: ${tc.campaignType}`)
    console.log(`Theme: ${tc.userPrompt || '(none)'}`)
    console.log(`Property: ${tc.propertyDetails.name} in ${tc.propertyDetails.location}`)
    console.log(`Scenes: ${tc.scenes.map(s => s.scene_type).join(' → ')}`)
    console.log(SEP)

    try {
      const result = await generateReelCaption(
        tc.scenes,
        tc.brandId,
        tc.campaignType,
        tc.userPrompt,
        tc.propertyDetails
      )

      console.log('\n📝 CAPTION:\n')
      console.log(result.caption)
      console.log('\n🏷️  HASHTAGS:\n')
      console.log(result.hashtags)
      console.log(`\n(${result.hashtags.split(' ').filter(Boolean).length} hashtags)`)
    } catch (err) {
      console.error('ERROR:', err.message)
    }

    console.log()
  }

  console.log(`\n${SEP}`)
  console.log('Done. Tip: run a single case with: node test-caption.js <index 0-3>')
  console.log(SEP)
})()
