const { Queue, Worker } = require('bullmq');
const Redis = require('ioredis');
const path = require('path');
const fs = require('fs');
const { supabase } = require('./supabase');

let redisAvailable = false;
let videoQueue = null;
let generationQueue = null;
let worker = null;
let generationWorker = null;

const HAS_REDIS_URL = !!process.env.REDIS_URL;
const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

// Setup Redis connection
let connection;
try {
  const redisOptions = {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    connectTimeout: 2000,
    retryStrategy: HAS_REDIS_URL 
      ? (times) => Math.min(times * 100, 3000) // Automatically reconnect in production/deployed environment
      : () => null // Stop retrying immediately in local dev if no Redis server is running
  };

  if (REDIS_URL.startsWith('rediss://')) {
    redisOptions.tls = {
      rejectUnauthorized: false
    };
  }

  connection = new Redis(REDIS_URL, redisOptions);

  connection.on('error', (err) => {
    if (redisAvailable) {
      console.error(`[Queue] Redis connection error: "${err.message}"`);
    } else {
      console.log(`[Queue] Redis connection offline (running in sync fallback mode)`);
    }
  });

  connection.on('connect', () => {
    redisAvailable = true;
    console.log('[Queue] Connected to Redis successfully.');
    
    // Lazy-initialize BullMQ Queues only after Redis connection is active
    try {
      videoQueue = new Queue('reel-assembly', { connection });
      generationQueue = new Queue('reel-generation', { connection });
      initWorker();
      initGenerationWorker();
    } catch (err) {
      console.error('[Queue] Failed to initialize BullMQ Queue:', err.message);
    }
  });
} catch (err) {
  console.warn(`[Queue] Failed to initialize Redis: "${err.message}". Falling back to synchronous rendering.`);
}

// ── Assembly Worker ────────────────────────────────────────────────────────────

function initWorker() {
  if (!redisAvailable || worker) return;

  const { compileReel } = require('../api/assemble');

  worker = new Worker('reel-assembly', async (job) => {
    console.log(`[Queue] Starting video assembly job: ${job.id}`);
    const outputPath = path.join(__dirname, '..', 'public', 'outputs', `${job.id}.mp4`);
    
    // Ensure outputs directory exists
    const outputsDir = path.dirname(outputPath);
    if (!fs.existsSync(outputsDir)) {
      fs.mkdirSync(outputsDir, { recursive: true });
    }

    try {
      await compileReel(outputPath, job.data);
      console.log(`[Queue] Completed video assembly job: ${job.id}`);
      return { url: `/outputs/${job.id}.mp4` };
    } catch (err) {
      console.error(`[Queue] Job ${job.id} failed:`, err);
      throw err;
    }
  }, { connection });
}

// ── Generation Worker ──────────────────────────────────────────────────────────

function logCreditUsage(tracker, jobId) {
  const claudeIn = tracker.claude?.inputTokens || 0;
  const claudeOut = tracker.claude?.outputTokens || 0;
  console.log(`[Claude Usage] Tokens — in: ${claudeIn}, out: ${claudeOut}`);
}

function initGenerationWorker() {
  if (!redisAvailable || generationWorker) return;

  const { analyzeScene } = require('../services/sceneAnalyzer');
  const { generateClips } = require('../services/generationRouter');
  const { generateReelCaption } = require('../services/captionGenerator');

  generationWorker = new Worker('reel-generation', async (job) => {
    const { brandId, format, propertyDetails, photos, campaignType, userPrompt, userId } = job.data;
    const campaign = campaignType || 'Luxury Stay';
    const imageUrls = photos.map(p => p.url);

    console.log(`[Queue] Starting generation job: ${job.id} (${imageUrls.length} images, format: ${format})`);

    const usageTracker = {
      claude: { inputTokens: 0, outputTokens: 0 },
      gemini: { inputTokens: 0, outputTokens: 0 },
      wavespeed: { clips: 0, seconds: 0 }
    };

    try {
      // Transition status to processing in DB
      await supabase.from('reel_jobs').update({ status: 'processing' }).eq('id', job.id);

      // Step 1: Run intent parser pre-pass to resolve per-image motion hints
      const { parseIntent } = require('../services/intentParser');
      const parsedIntent = await parseIntent(photos, userPrompt || '', usageTracker);
      const hints = parsedIntent?.resolved_hints || [];

      // Step 2: Analyze scenes
      const sceneResults = await Promise.all(
        imageUrls.map((url, i) => {
          // Send the user prompt only to the first photo as the main hook/theme
          const theme = (i === 0) ? (userPrompt || '') : '';
          const hintObj = hints.find(h => h.image_index === (i + 1));
          const motionHint = hintObj ? hintObj.motionHint : '';
          return analyzeScene(url, campaign, theme, format, motionHint, usageTracker);
        })
      );

      const scenes = sceneResults.map((scene, i) => ({
        imageUrl: imageUrls[i],
        tag: photos[i].tag || '',
        ...scene
      }));

      // Carousel / static — no video needed
      if (format === 'carousel' || format === 'static') {
        const captionResult = await generateReelCaption(scenes, brandId, campaign, userPrompt || '', propertyDetails, usageTracker)
        console.log(`[Queue] Completed generation job: ${job.id} (${format})`);
        
        const result = {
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
        };

        // Update database to done
        await supabase.from('reel_jobs').update({
          status: 'done',
          result,
          completedAt: new Date().toISOString()
        }).eq('id', job.id);

        // No email for carousel/static
        logCreditUsage(usageTracker, job.id);
        return result;
      }

      // Step 3: Caption + WaveSpeed in parallel for reel
      console.log(`[Queue] Submitting ${scenes.length} clips to WaveSpeed for job: ${job.id}`);
      const [captionResult, clipResults] = await Promise.all([
        generateReelCaption(scenes, brandId, campaign, userPrompt || '', propertyDetails, usageTracker),
        generateClips(scenes, usageTracker)
      ]);

      const result = {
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
      };

      // Auto-assemble completed reel
      try {
        const { compileReel } = require('../api/assemble');
        const outputPath = path.join(__dirname, '..', 'public', 'outputs', `${job.id}.mp4`);
        console.log(`[Queue] Auto-assembling completed reel for job ${job.id}...`);
        await compileReel(outputPath, {
          clips: result.clips,
          brand: brandId,
          campaign,
          propertyName: propertyDetails.name,
          propertyLocation: propertyDetails.location
        });
        result.reelUrl = `/outputs/${job.id}.mp4`;
      } catch (assembleErr) {
        console.error(`[Queue] Auto-assembly failed for job ${job.id}:`, assembleErr.message);
      }

      // Update database to done
      await supabase.from('reel_jobs').update({
        status: 'done',
        result,
        completedAt: new Date().toISOString()
      }).eq('id', job.id);

      // Send email
      console.log(`[Queue] Email check — userId: ${userId}`);
      if (userId) {
        try {
          const { sendJobEmail } = require('./mailer');
          await sendJobEmail(userId, propertyDetails.name, result);
          await supabase.from('reel_jobs').update({ emailSent: true }).eq('id', job.id);
        } catch (mailErr) {
          console.error(`[Queue] Failed to send email for job ${job.id}:`, mailErr);
        }
      } else {
        console.warn(`[Queue] Skipping email — no userId found in job data`);
      }

      logCreditUsage(usageTracker, job.id);
      console.log(`[Queue] Completed generation job: ${job.id}`);
      return result;

    } catch (err) {
      console.error(`[Queue] Job ${job.id} failed:`, err);
      try {
        await supabase.from('reel_jobs').update({
          status: 'failed',
          result: { error: err.message || 'Job failed execution' }
        }).eq('id', job.id);
      } catch (dbErr) {
        console.error(`[Queue] Failed to save failed state for job ${job.id}:`, dbErr.message);
      }
      throw err;
    }
  }, { 
    connection,
    // Generation can take up to 10 minutes (WaveSpeed queue)
    settings: { lockDuration: 600000 }
  });
}

// Fallback timeout: if connection takes longer than 2.2 seconds, assume Redis not running
if (connection) {
  setTimeout(() => {
    if (!redisAvailable) {
      console.log('[Queue] Redis is unavailable. Falling back to synchronous mode.');
      try {
        connection.disconnect();
      } catch (_) {}
    }
  }, 2200);
}

module.exports = {
  getQueue: () => videoQueue,
  getGenerationQueue: () => generationQueue,
  isRedisAvailable: () => redisAvailable,
  initWorker,
  initGenerationWorker
};
