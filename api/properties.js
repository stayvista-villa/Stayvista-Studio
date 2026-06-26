const CACHE_TTL = 15 * 60 * 1000; // 15 minutes in milliseconds

let allPropertiesCached = null;
let lastCacheTime = null;
let isWarming = false;
let activeWarmPromise = null;

// Background crawler to update cache (returns promise so it can be awaited if needed)
async function warmPropertiesCache() {
  if (isWarming) return activeWarmPromise;
  isWarming = true;

  activeWarmPromise = (async () => {
    try {
      console.log('[properties] Starting background cache crawl...');
      const page1Res = await fetchPageFromApi(1);
      const totalPages = page1Res.response.pagination.total_pages;
      console.log(`[properties] Total pages to fetch: ${totalPages}`);

      let compiledProperties = mapProperties(page1Res.response.data);

      // Fetch pages in batches of 15 for faster server-side parallel fetching
      const batchSize = 15;
      for (let i = 2; i <= totalPages; i += batchSize) {
        const promises = [];
        for (let j = i; j < i + batchSize && j <= totalPages; j++) {
          promises.push(fetchPageFromApi(j));
        }

        console.log(`[properties] Fetching pages ${i} to ${Math.min(i + batchSize - 1, totalPages)}...`);
        const results = await Promise.all(promises);
        results.forEach(data => {
          compiledProperties.push(...mapProperties(data.response.data));
        });

        // Small delay between batches to be polite to the Vistarooms API
        await new Promise(r => setTimeout(r, 100));
      }

      allPropertiesCached = compiledProperties;
      lastCacheTime = Date.now();
      console.log(`[properties] Cache updated successfully! Saved ${compiledProperties.length} properties to memory.`);
      return compiledProperties;
    } catch (err) {
      console.error('[properties] Cache warming failed:', err.message);
      throw err;
    } finally {
      isWarming = false;
      activeWarmPromise = null;
    }
  })();

  return activeWarmPromise;
}

// Helper to fetch a single page from Vistarooms API
async function fetchPageFromApi(page) {
  if (!process.env.PROPERTY_API_KEY || !process.env.PROPERTY_API_SECRET) {
    throw new Error('Missing PROPERTY_API_KEY or PROPERTY_API_SECRET env variables');
  }

  const response = await fetch(
    `https://api.vistarooms.com/api/v2/property-list?page=${page}`,
    {
      headers: {
        'Accept': 'application/json',
        'apikey': process.env.PROPERTY_API_KEY,
        'secretKey': process.env.PROPERTY_API_SECRET
      }
    }
  );

  if (!response.ok) {
    throw new Error(`Vistarooms API returned status ${response.status}`);
  }

  return await response.json();
}

// Helper to map Vistarooms data schema to our standard studio schema
function mapProperties(dataList) {
  if (!Array.isArray(dataList)) return [];
  return dataList.map(p => ({
    id: p.id,
    name: p.vista_name,
    location: [p.city, p.state].filter(Boolean).join(', '),
    description: p.short_description || stripHtml(p.description),
    property_type: p.property_type,
    rooms: p.rooms,
    maxOccupancy: p.max_occupancy,
    amenities: p.amenities ? p.amenities.map(a => a.name) : [],
    photos: p.photos ? p.photos.map(ph => ({
      url: ph.source,
      tag: ph.tag
    })) : [],
    brand: detectBrand(p)
  }));
}

function detectBrand(property) {
  const name = property.vista_name?.toLowerCase() || '';
  const brochure = property.brouchure_url?.toLowerCase() || '';
  const brandField = property.property_brand?.toLowerCase() || '';

  if (brandField.includes('vieda') || brochure.includes('vieda') || name.includes('vieda')) return 'vieda';
  if (brandField.includes('vaana') || brochure.includes('vaana') || name.includes('vaana')) return 'vaana';
  if (brandField.includes('grams') || brochure.includes('grams') || name.includes('grams')) return 'grams';
  return 'stayvista';
}

function stripHtml(html) {
  if (!html) return '';
  return html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);
}

// Trigger background updates on startup if cache is empty or expired
const cacheExpired = !lastCacheTime || (Date.now() - lastCacheTime > CACHE_TTL);
if (!allPropertiesCached || cacheExpired) {
  warmPropertiesCache();
}

// Express Endpoint Handler
module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const page = req.query.page;
    const allRequested = req.query.all === 'true';

    // Serve from memory cache if populated
    if (allPropertiesCached && allPropertiesCached.length > 0) {
      // If cache is expired, trigger background revalidation without blocking this request
      const now = Date.now();
      if (lastCacheTime && (now - lastCacheTime > CACHE_TTL)) {
        console.log('[properties] Cache expired. Refreshing in background...');
        warmPropertiesCache();
      }

      if (allRequested || !page) {
        return res.status(200).json({
          success: true,
          total: allPropertiesCached.length,
          properties: allPropertiesCached
        });
      } else {
        const pNum = parseInt(page) || 1;
        const limit = 10;
        const start = (pNum - 1) * limit;
        const sliced = allPropertiesCached.slice(start, start + limit);
        const lastPage = Math.ceil(allPropertiesCached.length / limit);

        return res.status(200).json({
          success: true,
          page: pNum,
          lastPage: lastPage,
          total: allPropertiesCached.length,
          properties: sliced
        });
      }
    }

    // Fallback: If cache is building on first startup, wait for the background build to complete!
    console.log(`[properties] Cache is empty... Awaiting full compiled database.`);
    try {
      const compiled = await warmPropertiesCache();
      if (compiled && compiled.length > 0) {
        if (allRequested || !page) {
          return res.status(200).json({
            success: true,
            total: compiled.length,
            properties: compiled
          });
        } else {
          const pNum = parseInt(page) || 1;
          const limit = 10;
          const start = (pNum - 1) * limit;
          const sliced = compiled.slice(start, start + limit);
          const lastPage = Math.ceil(compiled.length / limit);

          return res.status(200).json({
            success: true,
            page: pNum,
            lastPage: lastPage,
            total: compiled.length,
            properties: sliced
          });
        }
      }
    } catch (crawlErr) {
      console.error('[properties] Fallback to live page due to crawl error:', crawlErr.message);
    }

    // Secondary fallback (in case the crawl failed completely)
    console.log(`[properties] Crawl failed. Serving page ${page || 1} live.`);
    const pNum = parseInt(page) || 1;
    const data = await fetchPageFromApi(pNum);
    const properties = mapProperties(data.response.data);

    // Re-trigger warmer in case it hasn't started
    warmPropertiesCache();

    return res.status(200).json({
      success: true,
      page: pNum,
      lastPage: data.response.pagination.total_pages,
      total: data.response.pagination.total,
      properties: properties
    });

  } catch (error) {
    console.error('Property API error:', error);
    return res.status(500).json({
      error: 'Failed to fetch properties',
      message: error.message
    });
  }
};
