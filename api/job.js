const { getQueue, getGenerationQueue, isRedisAvailable } = require('../services/videoQueue');

module.exports = async function (req, res) {
  // Support both /api/job?id=xxx and /api/job/:id
  const jobId = req.params.id || req.query.id;
  if (!jobId) {
    return res.status(400).json({ error: 'Job ID is required' });
  }

  if (!isRedisAvailable()) {
    return res.status(503).json({ error: 'Queue service is offline' });
  }

  try {
    // Determine which queue to look in based on job ID prefix
    const isGenJob = jobId.startsWith('gen_');
    const queue = isGenJob ? getGenerationQueue() : getQueue();

    if (!queue) {
      return res.status(503).json({ error: 'Queue is not initialized' });
    }

    const job = await queue.getJob(jobId);
    if (!job) {
      return res.status(404).json({ status: 'not_found', error: 'Job not found' });
    }

    const state = await job.getState(); // 'waiting' | 'active' | 'completed' | 'failed'
    
    let position = 0;
    if (state === 'waiting') {
      const waitingJobs = await queue.getWaiting();
      position = waitingJobs.findIndex(j => j.id === jobId) + 1;
    }

    const result = {
      id: jobId,
      status: state,
      progress: job.progress || 0
    };

    if (state === 'waiting') {
      result.position = position;
    }

    if (state === 'completed') {
      if (isGenJob) {
        // For generation jobs, return the full generation result payload
        result.result = job.returnvalue;
      } else {
        result.url = `/outputs/${jobId}.mp4`;
      }
    }

    if (state === 'failed') {
      result.error = job.failedReason || 'Job failed execution';
    }

    return res.status(200).json(result);

  } catch (err) {
    console.error(`[api/job] Error fetching job ${jobId}:`, err);
    return res.status(500).json({ error: 'Failed to query job status', message: err.message });
  }
};
