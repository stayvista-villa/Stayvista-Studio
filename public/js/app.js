let selectedProperty = null
let selectedFormat = null
let selectedPhotos = []
let allProperties = []
let selectedCampaign = 'Luxury Stay'

let dbClient = null

async function initSupabase() {
  try {
    const res = await fetch('/api/config')
    if (!res.ok) throw new Error('Failed to fetch app configuration')
    const { supabaseUrl, supabaseAnonKey } = await res.json()
    
    if (supabaseUrl && supabaseAnonKey) {
      dbClient = window.supabase.createClient(supabaseUrl, supabaseAnonKey)
      window.supabaseClient = dbClient
    }
  } catch (err) {
    console.warn('[Supabase Init] Warning: could not initialize Supabase client:', err.message)
  }

  // Restore local email session
  const storedEmail = sessionStorage.getItem('user_email')
  if (storedEmail && storedEmail.includes('stayvista')) {
    showDashboard()
  } else {
    showLogin()
  }
}

function showDashboard() {
  document.getElementById('login-container').classList.add('hidden')
  document.getElementById('app-container').classList.remove('hidden')
  document.getElementById('app-container').classList.add('flex')
  loadProperties()
  loadUsage()
}

function showLogin() {
  document.getElementById('app-container').classList.add('hidden')
  document.getElementById('app-container').classList.remove('flex')
  document.getElementById('login-container').classList.remove('hidden')
}

async function signInWithEmail() {
  const emailInput = document.getElementById('login-email')
  const email = emailInput ? emailInput.value.trim() : ''
  const errEl = document.getElementById('login-error')

  if (errEl) errEl.classList.add('hidden')

  if (!email) {
    if (errEl) {
      errEl.textContent = 'Please enter your email.'
      errEl.classList.remove('hidden')
    }
    return
  }

  if (!email.includes('stayvista') && !email.includes('jesinsaji05')) {
    if (errEl) {
      errEl.textContent = 'Unauthorized. Only StayVista accounts are allowed.'
      errEl.classList.remove('hidden')
    }
    return
  }

  // Store email in session storage to act as session
  sessionStorage.setItem('user_email', email)
  showDashboard()
}

async function signOut() {
  sessionStorage.removeItem('user_email')
  showLogin()
}

window.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('user-prompt').addEventListener('input', checkGenerateReady)
  await initSupabase()
})

async function loadProperties() {
  const loadingEl = document.getElementById('property-loading')
  if (loadingEl) loadingEl.classList.remove('hidden')

  try {
    const properties = await fetchProperties()
    allProperties = properties
    renderPropertyList(allProperties)
  } catch (error) {
    console.error('Failed to load properties:', error)
  } finally {
    if (loadingEl) loadingEl.classList.add('hidden')
  }
}

async function loadUsage() {
  document.getElementById('usage-count').textContent = '0'
}

function renderPropertyList(properties) {
  const list = document.getElementById('property-list')
  list.innerHTML = ''
  if (properties.length === 0) {
    list.innerHTML = '<div class="px-5 py-4 text-sm text-zinc-500">No properties found</div>'
    return
  }
  properties.forEach(p => {
    const item = document.createElement('div')
    item.className = 'px-5 py-3.5 hover:bg-zinc-900/80 cursor-pointer border-b border-zinc-900 last:border-0 transition duration-150'
    const brandColors = { stayvista: '#C8A96E', vieda: '#C8A96E', vaana: '#C8A96E', grams: '#C8A96E' }
    const brandColor = brandColors[p.brand] || '#C8A96E'
    item.innerHTML = `
      <div class="flex items-center justify-between">
        <p class="text-sm font-semibold text-zinc-100">${p.name}</p>
        <div class="flex items-center gap-2">
          <span class="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full" style="color:${brandColor};border:1px solid ${brandColor}30;background:${brandColor}10">${p.brand}</span>
          <span class="text-xs text-zinc-650">#${p.id}</span>
        </div>
      </div>
      <p class="text-xs text-zinc-500 mt-1"> ${p.location}</p>
    `
    item.onclick = () => selectProperty(p)
    list.appendChild(item)
  })
}

function filterProperties(query) {
  const filtered = allProperties.filter(p =>
    p.name.toLowerCase().includes(query.toLowerCase()) ||
    String(p.id).includes(query) ||
    p.location.toLowerCase().includes(query.toLowerCase())
  )
  renderPropertyList(filtered)
  showDropdown()
}

function showDropdown() {
  document.getElementById('property-dropdown').classList.remove('hidden')
}

function hideDropdown() {
  document.getElementById('property-dropdown').classList.add('hidden')
}

function selectProperty(property) {
  selectedProperty = property
  selectedPhotos = []
  document.getElementById('property-search').value = property.name
  hideDropdown()

  // Fill step 1 card
  document.getElementById('property-name').textContent = property.name
  document.getElementById('property-loc-text').textContent = property.location
  document.getElementById('property-type').textContent = property.property_type || 'Entire Place'
  document.getElementById('property-size').textContent = `${property.rooms} rooms · ${property.maxOccupancy} guests max`
  document.getElementById('property-description').textContent = property.description || ''
  document.getElementById('property-brand').textContent = property.brand

  // Amenities
  const amenitiesContainer = document.getElementById('property-amenities')
  amenitiesContainer.innerHTML = ''
  property.amenities.slice(0, 8).forEach(name => {
    const tag = document.createElement('span')
    tag.className = 'text-xs px-3 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-300 font-medium'
    tag.textContent = name
    amenitiesContainer.appendChild(tag)
  })

  // Photos in step 1 (scrollable strip)
  const photosContainer = document.getElementById('property-photos')
  photosContainer.innerHTML = ''
  property.photos.forEach(photo => {
    const img = document.createElement('img')
    img.src = photo.url
    img.alt = photo.tag || 'Property photo'
    img.className = 'h-24 w-36 object-cover rounded-xl flex-shrink-0 border border-zinc-900 shadow-md'
    img.onerror = () => img.style.display = 'none'
    photosContainer.appendChild(img)
  })

  applyBrandConfig(property.brand)
  document.getElementById('property-card').classList.remove('hidden')
  checkStep1Ready()
}

function checkStep1Ready() {
  document.getElementById('step1-next').disabled = !selectedProperty
}

function goToStep(step) {
  document.querySelectorAll('.step').forEach(s => s.classList.add('hidden'))
  document.getElementById(`step-${step}`).classList.remove('hidden')

  // Timeline Progress UI Updates
  for (let i = 1; i <= 4; i++) {
    const stepEl = document.getElementById(`timeline-step-${i}`)
    if (!stepEl) continue
    const dot = stepEl.querySelector('span')
    if (i <= step) {
      stepEl.classList.remove('text-zinc-500')
      stepEl.classList.add('text-gold-500')
      if (dot) {
        dot.classList.remove('border-zinc-800', 'text-zinc-500')
        dot.classList.add('border-gold-500', 'bg-gold-500/10', 'text-gold-400')
      }
    } else {
      stepEl.classList.add('text-zinc-500')
      stepEl.classList.remove('text-gold-500')
      if (dot) {
        dot.classList.add('border-zinc-800', 'text-zinc-500')
        dot.classList.remove('border-gold-500', 'bg-gold-500/10', 'text-gold-400')
      }
    }

    const line = document.getElementById(`timeline-line-${i}`)
    if (line) {
      if (i < step) {
        line.classList.remove('bg-zinc-800/80')
        line.classList.add('bg-gold-500/40')
      } else {
        line.classList.add('bg-zinc-800/80')
        line.classList.remove('bg-gold-500/40')
      }
    }
  }

  if (step === 2 && selectedProperty) {
    // Fill step 2 summary
    document.getElementById('step2-property-name').textContent = selectedProperty.name
    document.getElementById('step2-property-location').textContent = selectedProperty.location
    document.getElementById('step2-property-brand').textContent = selectedProperty.brand

    // Default select reel format if none chosen yet
    if (!selectedFormat) {
      selectFormat('reel')
    }

    // Build photo selection grid
    buildPhotoGrid()
  }
}

function buildPhotoGrid() {
  const grid = document.getElementById('photo-selection-grid')
  grid.innerHTML = ''
  selectedPhotos = []
  updatePhotoCount()

  selectedProperty.photos.forEach((photo, index) => {
    const wrapper = document.createElement('div')
    wrapper.className = 'relative cursor-pointer rounded-xl overflow-hidden border-2 border-transparent transition hover:scale-[1.02] duration-300'
    wrapper.id = `photo-wrapper-${index}`

    const img = document.createElement('img')
    img.src = photo.url
    img.alt = photo.tag || 'Photo'
    img.className = 'w-full h-28 object-cover'
    img.onerror = () => wrapper.style.display = 'none'

    // Tag label
    if (photo.tag) {
      const tagEl = document.createElement('div')
      tagEl.className = 'absolute bottom-0 left-0 right-0 bg-black/60 text-[#F5EFE4] text-[10px] px-2.5 py-1.5 truncate backdrop-blur-sm'
      tagEl.textContent = photo.tag
      wrapper.appendChild(tagEl)
    }

    // Checkmark overlay
    const check = document.createElement('div')
    check.className = 'absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-gold-500 text-black text-xs font-bold items-center justify-center hidden shadow-lg shadow-black/40'
    check.id = `check-${index}`
    check.textContent = '✓'

    wrapper.appendChild(img)
    wrapper.appendChild(check)

    wrapper.onclick = () => togglePhoto(photo, index)
    grid.appendChild(wrapper)
  })
}

function updatePhotoCount() {
  document.getElementById('selected-photos-count').textContent = `${selectedPhotos.length} selected`
}

function togglePhoto(photo, index) {
  const wrapper = document.getElementById(`photo-wrapper-${index}`)
  const check = document.getElementById(`check-${index}`)
  const isSelected = selectedPhotos.find(p => p.url === photo.url)

  if (isSelected) {
    selectedPhotos = selectedPhotos.filter(p => p.url !== photo.url)
    wrapper.classList.remove('border-gold-500', 'shadow-2xl')
    check.classList.add('hidden')
    check.classList.remove('flex')
  } else {
    let limit = 10
    if (selectedFormat === 'reel') limit = 5
    else if (selectedFormat === 'static') limit = 1

    if (selectedPhotos.length >= limit) {
      alert(`Max ${limit} photo(s) for ${selectedFormat === 'reel' ? 'reels' : selectedFormat === 'static' ? 'static post' : 'carousel'}.`)
      return
    }
    selectedPhotos.push(photo)
    wrapper.classList.add('border-gold-500', 'shadow-2xl')
    check.classList.remove('hidden')
    check.classList.add('flex')
  }

  updatePhotoCount()
  updateSelectedPreview()
  checkGenerateReady()
}

function updateSelectedPreview() {
  const section = document.getElementById('selected-preview-section')
  const strip = document.getElementById('selected-preview-strip')
  strip.innerHTML = ''

  if (selectedPhotos.length === 0) {
    section.classList.add('hidden')
    return
  }

  section.classList.remove('hidden')
  selectedPhotos.forEach((photo, index) => {
    const wrapper = document.createElement('div')
    wrapper.className = 'relative flex-shrink-0 cursor-move border-2 border-transparent rounded-xl transition-all duration-200'
    wrapper.setAttribute('draggable', 'true')
    wrapper.dataset.index = index

    const img = document.createElement('img')
    img.src = photo.url
    img.alt = photo.tag || 'Selected photo'
    img.className = 'h-16 w-24 object-cover rounded-xl border border-zinc-900 shadow-md pointer-events-none'

    if (photo.tag) {
      const tag = document.createElement('div')
      tag.className = 'absolute bottom-0 left-0 right-0 bg-black/60 text-[#F5EFE4] text-[9px] px-2 py-0.5 truncate rounded-b-xl backdrop-blur-sm pointer-events-none'
      tag.textContent = photo.tag
      wrapper.appendChild(tag)
    }

    // HTML5 Drag & Drop Event Listeners
    wrapper.addEventListener('dragstart', handleDragStart)
    wrapper.addEventListener('dragover', handleDragOver)
    wrapper.addEventListener('dragenter', handleDragEnter)
    wrapper.addEventListener('dragleave', handleDragLeave)
    wrapper.addEventListener('drop', handleDrop)
    wrapper.addEventListener('dragend', handleDragEnd)

    wrapper.appendChild(img)
    strip.appendChild(wrapper)
  })
}

let dragSrcIndex = null

function handleDragStart(e) {
  dragSrcIndex = this.dataset.index
  e.dataTransfer.effectAllowed = 'move'
  e.dataTransfer.setData('text/plain', dragSrcIndex)
  this.classList.add('opacity-40')
}

function handleDragOver(e) {
  e.preventDefault()
  e.dataTransfer.dropEffect = 'move'
  return false
}

function handleDragEnter(e) {
  this.classList.add('scale-105', 'border-gold-500/80')
}

function handleDragLeave(e) {
  this.classList.remove('scale-105', 'border-gold-500/80')
}

function handleDrop(e) {
  e.preventDefault()
  e.stopPropagation()

  const targetIndex = parseInt(this.dataset.index)
  const sourceIndex = parseInt(dragSrcIndex)

  if (sourceIndex !== null && sourceIndex !== targetIndex) {
    const draggedPhoto = selectedPhotos[sourceIndex]
    selectedPhotos.splice(sourceIndex, 1)
    selectedPhotos.splice(targetIndex, 0, draggedPhoto)
    updateSelectedPreview()
    checkGenerateReady()
  }
  return false
}

function handleDragEnd(e) {
  this.classList.remove('opacity-40')
  document.querySelectorAll('#selected-preview-strip > div').forEach(el => {
    el.classList.remove('scale-105', 'border-gold-500/80')
  })
  dragSrcIndex = null
}

function selectCampaign(campaign) {
  selectedCampaign = campaign
  document.querySelectorAll('.campaign-btn').forEach(btn => {
    btn.classList.remove('border-gold-500', 'bg-gold-500/10', 'text-gold-400')
    btn.classList.add('border-zinc-850', 'text-zinc-350')
  })
  const id = 'campaign-' + campaign.toLowerCase().replace(/ /g, '-')
  const btn = document.getElementById(id)
  if (btn) {
    btn.classList.add('border-gold-500', 'bg-gold-500/10', 'text-gold-400')
    btn.classList.remove('border-zinc-850', 'text-zinc-350')
  }
}

function selectFormat(format) {
  selectedFormat = format
  document.querySelectorAll('.format-btn').forEach(btn => {
    btn.classList.remove('border-gold-500', 'bg-gold-500/10', 'text-gold-400', 'ring-1', 'ring-gold-500/20')
    btn.classList.add('border-zinc-850')
    btn.style.opacity = '0.55'
    
    // Reset title color
    const title = btn.querySelector('.text-sm')
    if (title) {
      title.classList.remove('text-gold-500')
      title.classList.add('text-zinc-200')
    }

    // Reset radio indicator
    const ring = btn.querySelector('.indicator-ring')
    const dot = btn.querySelector('.indicator-dot')
    if (ring && dot) {
      ring.classList.remove('border-gold-500')
      ring.classList.add('border-zinc-700')
      dot.classList.remove('bg-gold-500')
      dot.classList.add('bg-transparent')
    }
  })
  const btn = document.getElementById(`format-${format}`)
  if (btn) {
    btn.classList.add('border-gold-500', 'bg-gold-500/10', 'text-gold-400', 'ring-1', 'ring-gold-500/20')
    btn.classList.remove('border-zinc-850')
    btn.style.opacity = '1'
    
    // Highlight title color
    const title = btn.querySelector('.text-sm')
    if (title) {
      title.classList.remove('text-zinc-200')
      title.classList.add('text-gold-500')
    }

    // Highlight radio indicator
    const ring = btn.querySelector('.indicator-ring')
    const dot = btn.querySelector('.indicator-dot')
    if (ring && dot) {
      ring.classList.remove('border-zinc-700')
      ring.classList.add('border-gold-500')
      dot.classList.remove('bg-transparent')
      dot.classList.add('bg-gold-500')
    }
  }

  // Adjust photo selection limits when switching formats
  let limit = 8
  if (format === 'reel') limit = 5
  else if (format === 'static') limit = 1

  if (selectedPhotos.length > limit) {
    const toKeep = selectedPhotos.slice(0, limit)

    if (selectedProperty && selectedProperty.photos) {
      selectedProperty.photos.forEach((photo, index) => {
        const wrapper = document.getElementById(`photo-wrapper-${index}`)
        const check = document.getElementById(`check-${index}`)
        if (wrapper && check) {
          const keeps = toKeep.find(p => p.url === photo.url)
          if (!keeps) {
            wrapper.classList.remove('border-gold-500', 'shadow-2xl')
            check.classList.add('hidden')
            check.classList.remove('flex')
          }
        }
      })
    }

    selectedPhotos = toKeep
    updatePhotoCount()
    updateSelectedPreview()
  }

  checkGenerateReady()
}

function checkGenerateReady() {
  const btn = document.getElementById('generate-btn')
  btn.disabled = !(selectedFormat && selectedPhotos.length > 0)
}

function updateProgress(percentage, title, subtitle, activeLogsCount = 0) {
  const prgBar = document.getElementById('progress-bar')
  const prgPercentage = document.getElementById('progress-percentage')
  const prgTitle = document.getElementById('progress-title')
  const prgSub = document.getElementById('progress-subtitle')

  if (prgBar) prgBar.style.width = `${percentage}%`
  if (prgPercentage) prgPercentage.textContent = `${percentage}%`
  if (prgTitle) prgTitle.textContent = title
  if (prgSub) prgSub.textContent = subtitle

  for (let i = 1; i <= 4; i++) {
    const dot = document.getElementById(`log-dot-${i}`)
    const text = document.getElementById(`log-text-${i}`)

    if (i < activeLogsCount) {
      if (dot) {
        dot.classList.remove('bg-zinc-800', 'bg-gold-500', 'animate-pulse')
        dot.classList.add('bg-green-500')
      }
      if (text) {
        text.classList.remove('text-zinc-500', 'text-gold-450')
        text.classList.add('text-green-500/90')
      }
    } else if (i === activeLogsCount) {
      if (dot) {
        dot.classList.remove('bg-zinc-800', 'bg-green-500')
        dot.classList.add('bg-gold-500', 'animate-pulse')
      }
      if (text) {
        text.classList.remove('text-zinc-500', 'text-green-500/90')
        text.classList.add('text-gold-450')
      }
    } else {
      if (dot) {
        dot.classList.remove('bg-gold-500', 'bg-green-500', 'animate-pulse')
        dot.classList.add('bg-zinc-800')
      }
      if (text) {
        text.classList.remove('text-gold-450', 'text-green-500/90')
        text.classList.add('text-zinc-500')
      }
    }
  }
}

async function generate() {
  if (!selectedProperty || !selectedFormat || selectedPhotos.length === 0) return
  const userPrompt = document.getElementById('user-prompt').value.trim()

  goToStep(3)
  updateProgress(12, 'Analyzing Scene Details', 'Evaluating photo assets & checking composition rules...', 1)

  const emailBanner = document.getElementById('email-notice-banner')
  if (emailBanner) emailBanner.classList.toggle('hidden', selectedFormat !== 'reel')

  try {
    // Stage 2 simulation (while backend processing resolves Anthropic Claude analysis)
    setTimeout(() => {
      updateProgress(45, 'Creating Campaign Slogans', 'Generating luxury subtitles and matching soundtracks...', 2)
    }, 2500)

    const result = await callGenerateAPI({
      brandId: selectedProperty.brand,
      format: selectedFormat,
      campaignType: selectedCampaign,
      userPrompt,
      propertyDetails: {
        name: selectedProperty.name,
        location: selectedProperty.location,
        rooms: selectedProperty.rooms,
        maxOccupancy: selectedProperty.maxOccupancy,
        description: selectedProperty.description,
        amenities: selectedProperty.amenities,
        propertyType: selectedProperty.property_type
      },
      photos: selectedPhotos
    })

    let finalResult = result
    if (result.jobId) {
      console.log(`[app.js] Generation job enqueued: ${result.jobId}, starting status polling...`)
      while (true) {
        await new Promise(resolve => setTimeout(resolve, 2000))
        const jobRes = await fetchWithAuth(`/api/job/${result.jobId}`)
        if (!jobRes.ok) throw new Error('Failed to query generation job status')
        const jobData = await jobRes.json()

        if (jobData.status === 'waiting') {
          const pos = jobData.position || 1
          updateProgress(15, 'Waiting in Queue', `Queue Position #${pos} · Once ready, we'll email it to your StayVista address!`, 1)
        } else if (jobData.status === 'active' || jobData.status === 'processing') {
          updateProgress(35, 'Analyzing Scenes & Video Prompts', 'AI is composing your reel. We\'ll email the final video when complete!', 2)
        } else if (jobData.status === 'completed') {
          finalResult = jobData.result
          break
        } else if (jobData.status === 'failed') {
          throw new Error(jobData.error || 'Background generation failed')
        }
      }
    }

    if (finalResult.format === 'reel') {
      updateProgress(65, 'Queuing Render Job', 'Transmitting compilation instructions to queue...', 3)
    } else {
      updateProgress(90, 'Rendering Graphics', 'Calculating canvas vector alignments...', 4)
    }

    await showResult(finalResult)
  } catch (error) {
    console.error('Generation error:', error)
    alert('Something went wrong. Please try again.')
    goToStep(2)
  }
}

let _renderedCanvases = []
let _lastResult = null
let _finalReelBlob = null

async function showResult(result) {
  _lastResult = result
  _renderedCanvases = []
  _finalReelBlob = null

  const container = document.getElementById('result-content')
  const downloadBtn = document.getElementById('download-btn')
  const header = `
    <div class="text-xs font-semibold text-zinc-500 mb-6 flex items-center gap-1.5">
      <span class="text-gold-400 font-bold">${result.propertyName || selectedProperty.name}</span>
      <span>·</span>
      <span>${result.campaign}</span>
      <span>·</span>
      <span class="uppercase font-extrabold tracking-widest text-[9px] border border-zinc-800 px-1.5 py-0.5 rounded-md bg-zinc-900/60">${result.format}</span>
    </div>
  `

  if (result.format === 'reel' && result.clips) {
    downloadBtn.classList.add('hidden')

    // Show clip previews + assembling progress
    const clipsHtml = `<div class="flex gap-3 overflow-x-auto pb-3 mb-6 scrollable-strip">` + result.clips.map((clip, i) => `
      <div class="flex-shrink-0 border border-zinc-900 bg-black rounded-xl overflow-hidden shadow-lg" style="width:120px;">
        <div style="position:relative;width:120px;padding-top:213%;">
          <video src="${clip.clipSrc}" autoplay loop muted playsinline
            style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;"></video>
        </div>
        <p class="text-[10px] text-zinc-400 px-2.5 py-2 truncate font-medium border-t border-zinc-950">${clip.headline}</p>
      </div>
    `).join('') + `</div>`

    container.innerHTML = header + clipsHtml + `
      <div id="assemble-status" class="mt-4 flex items-center gap-3 bg-zinc-900/50 border border-zinc-850 rounded-xl px-5 py-4">
        <div id="assemble-spinner" class="w-5 h-5 border-2 border-gold-500 border-t-transparent rounded-full animate-spin flex-shrink-0"></div>
        <p id="assemble-msg" class="text-sm text-zinc-400">Initiating server assembly flow...</p>
      </div>
    `

    // If reel is already assembled by the background worker
    if (result.reelUrl) {
      try {
        updateProgress(98, 'Finalizing Render', 'Downloading finished MP4 asset from server storage...', 4)
        const blobRes = await fetchWithAuth(result.reelUrl)
        if (!blobRes.ok) throw new Error('Failed to download final video asset')
        _finalReelBlob = await blobRes.blob()

        updateProgress(100, 'Production Complete', 'Campaign video loaded successfully!', 4)
        await new Promise(resolve => setTimeout(resolve, 600))

        goToStep(4)

        const statusEl = document.getElementById('assemble-status')
        if (statusEl) {
          const blobUrl = URL.createObjectURL(_finalReelBlob)
          statusEl.outerHTML = `
            <div class="mt-4 border border-zinc-900 rounded-2xl overflow-hidden shadow-2xl" style="max-width:320px;margin:0 auto;">
              <div style="position:relative;width:100%;padding-top:177.78%;background:#000;">
                <video src="${blobUrl}" controls playsinline
                  style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;"></video>
              </div>
              <p class="text-xs text-center text-gold-400 py-3 font-semibold border-t border-zinc-950 bg-black/40">Campaign Reel Ready · ${result.clips.length} clips</p>
            </div>
          `
        }

        downloadBtn.textContent = 'Download Campaign Reel'
        downloadBtn.classList.remove('hidden')
        renderCaptionPanel(result, 'assemble-status')
        return
      } catch (err) {
        console.error('Failed to load pre-assembled reel, falling back to manual assembly:', err)
      }
    }

    // Auto-assemble immediately via server
    try {
      const el = document.getElementById('assemble-msg')
      updateProgress(75, 'Submitting Assets', 'Initiating video compilation pipeline on server...', 3)

      const assembleRes = await fetchWithAuth('/api/assemble', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clips: result.clips,
          brand: result.brand,
          campaign: result.campaign,
          propertyName: result.propertyName,
          propertyLocation: result.propertyLocation
        })
      })
      if (!assembleRes.ok) {
        const err = await assembleRes.json()
        throw new Error(err.error || 'Assembly failed')
      }

      let finalVideoUrl = null
      let isQueued = assembleRes.status === 202

      if (isQueued) {
        const { jobId } = await assembleRes.json()
        console.log(`[app.js] Job enqueued: ${jobId}, starting status polling...`)

        while (true) {
          await new Promise(resolve => setTimeout(resolve, 2000))
          const jobRes = await fetchWithAuth(`/api/job/${jobId}`)
          if (!jobRes.ok) throw new Error('Failed to query assembly job status')
          const jobData = await jobRes.json()

          if (jobData.status === 'waiting') {
            const pos = jobData.position || 1
            if (el) el.innerHTML = `Queue Position: #${pos} · Waiting for worker slot...`
            updateProgress(80, 'Waiting in Queue', `Queue Position #${pos} · Waiting for a free background worker...`, 3)
          } else if (jobData.status === 'active' || jobData.status === 'processing') {
            if (el) el.innerHTML = `Compiling video overlays and audio channels...`
            updateProgress(90, 'Compiling Campaign Video', 'Blending brand overlays, title sequences & soundtrack...', 4)
          } else if (jobData.status === 'completed') {
            finalVideoUrl = jobData.url
            break
          } else if (jobData.status === 'failed') {
            throw new Error(jobData.error || 'Background compilation failed')
          }
        }

        if (el) el.textContent = 'Downloading completed video file...'
        updateProgress(98, 'Finalizing Render', 'Downloading finished MP4 asset from server storage...', 4)
        const blobRes = await fetchWithAuth(finalVideoUrl)
        if (!blobRes.ok) throw new Error('Failed to download final video asset')
        _finalReelBlob = await blobRes.blob()

      } else {
        _finalReelBlob = await assembleRes.blob()
      }

      updateProgress(100, 'Production Complete', 'Campaign video compiled successfully!', 4)
      await new Promise(resolve => setTimeout(resolve, 600))

      goToStep(4)

      // Replace status with final video preview
      const statusEl = document.getElementById('assemble-status')
      if (statusEl) {
        const blobUrl = URL.createObjectURL(_finalReelBlob)
        statusEl.outerHTML = `
          <div class="mt-4 border border-zinc-900 rounded-2xl overflow-hidden shadow-2xl" style="max-width:320px;margin:0 auto;">
            <div style="position:relative;width:100%;padding-top:177.78%;background:#000;">
              <video src="${blobUrl}" controls playsinline
                style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;"></video>
            </div>
            <p class="text-xs text-center text-gold-400 py-3 font-semibold border-t border-zinc-950 bg-black/40">Campaign Reel Ready · ${result.clips.length} clips</p>
          </div>
        `
      }

      downloadBtn.textContent = 'Download Campaign Reel'
      downloadBtn.classList.remove('hidden')

      // Individual clip download buttons
      const clipsStatusEl = document.getElementById('assemble-status')
      if (clipsStatusEl && result.clips) {
        const clipsPanel = document.createElement('div')
        clipsPanel.style.cssText = 'margin-top:12px;display:flex;flex-wrap:wrap;gap:8px;justify-content:center;'
        result.clips.forEach((clip, i) => {
          const btn = document.createElement('a')
          btn.href = clip.clipSrc
          btn.target = '_blank'
          btn.textContent = `Clip ${i + 1}`
          btn.style.cssText = 'font-size:11px;font-weight:600;color:#C8A96E;background:rgba(200,169,110,0.08);border:1px solid rgba(200,169,110,0.25);border-radius:8px;padding:6px 14px;cursor:pointer;text-decoration:none;'
          clipsPanel.appendChild(btn)
        })
        clipsStatusEl.appendChild(clipsPanel)
      }

      // Inject caption panel after reel preview
      renderCaptionPanel(result, 'assemble-status')

    } catch (err) {
      console.error('Assembly error:', err)
      goToStep(4)
      const statusEl = document.getElementById('assemble-status')
      if (statusEl) {
        statusEl.className = 'mt-4 bg-red-950/20 border border-red-900/30 rounded-xl px-5 py-4'
        statusEl.innerHTML = `<p class="text-sm text-red-400">Assembly failed: ${err.message}. You can still download individual clips below.</p>`
      }
      downloadBtn.textContent = 'Download Individual Clips'
      downloadBtn.classList.remove('hidden')
    }

  } else if (result.format === 'carousel' && result.slides) {
    goToStep(4)
    container.innerHTML = header + `
      <div id="rendering-status" class="text-xs text-zinc-500 mb-4 animate-pulse">Rendering slides...</div>
      <div id="canvas-preview" class="flex gap-3 overflow-x-auto pb-3 scrollable-strip"></div>
    `
    // Store selected property on window for canvas renderer to access
    window._selectedProperty = selectedProperty

    const canvases = await renderCarousel(result)
    _renderedCanvases = canvases

    const previewEl = document.getElementById('canvas-preview')
    previewEl.innerHTML = ''
    canvases.forEach((canvas, i) => {
      const wrapper = document.createElement('div')
      wrapper.className = 'flex-shrink-0 shadow-lg'
      canvas.style.cssText = 'height:260px;width:auto;border-radius:12px;border:1px solid #1a1a1a'
      wrapper.appendChild(canvas)
      previewEl.appendChild(wrapper)
    })

    const countEl = document.getElementById('rendering-status')
    if (countEl) {
      countEl.className = 'text-xs text-gold-400 font-semibold mb-4 bg-gold-500/10 px-2.5 py-1 rounded-md inline-block border border-gold-500/25'
      countEl.textContent = `${canvases.length} slides ready`
    }
    downloadBtn.textContent = 'Download Slides'
    downloadBtn.classList.remove('hidden')
    renderCaptionPanel(result, 'canvas-preview')

  } else if (result.format === 'static' && result.slides) {
    goToStep(4)
    container.innerHTML = header + `
      <div id="rendering-status" class="text-xs text-zinc-500 mb-4 animate-pulse">Rendering post...</div>
      <div id="canvas-preview" class="flex justify-center"></div>
    `
    window._selectedProperty = selectedProperty

    const canvas = await renderStaticPost(result)
    _renderedCanvases = [canvas]

    const previewEl = document.getElementById('canvas-preview')
    canvas.style.cssText = 'max-width:100%;max-height:450px;border-radius:12px;border:1px solid #1a1a1a;box-shadow:0 10px 30px rgba(0,0,0,0.5)'
    previewEl.innerHTML = ''
    previewEl.appendChild(canvas)

    const countEl = document.getElementById('rendering-status')
    if (countEl) {
      countEl.className = 'text-xs text-gold-400 font-semibold mb-4 bg-gold-500/10 px-2.5 py-1 rounded-md inline-block border border-gold-500/25'
      countEl.textContent = 'Post ready'
    }
    downloadBtn.textContent = 'Download Post'
    downloadBtn.classList.remove('hidden')
    renderCaptionPanel(result, 'canvas-preview')

  } else {
    container.innerHTML = header + `<pre class="text-xs text-zinc-400 whitespace-pre-wrap">${JSON.stringify(result, null, 2)}</pre>`
  }
}

function renderCaptionPanel(result, afterElementId) {
  if (!result.caption && !result.hashtags) return

  // Remove any previously rendered caption panel
  const existing = document.getElementById('caption-panel')
  if (existing) existing.remove()

  const panel = document.createElement('div')
  panel.id = 'caption-panel'
  panel.style.cssText = 'margin-top:20px;background:rgba(20,20,20,0.8);border:1px solid rgba(200,169,110,0.2);border-radius:16px;padding:20px 20px 16px;backdrop-filter:blur(8px);'

  const label = document.createElement('p')
  label.style.cssText = 'font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#C8A96E;margin-bottom:12px;opacity:0.9;'
  label.textContent = 'Reel Caption'
  panel.appendChild(label)

  if (result.caption) {
    const captionBox = document.createElement('div')
    captionBox.style.cssText = 'position:relative;margin-bottom:10px;'

    const captionText = document.createElement('p')
    captionText.id = 'caption-text'
    captionText.style.cssText = 'font-size:13px;line-height:1.65;color:#e4e4e7;background:rgba(9,9,11,0.6);border:1px solid rgba(63,63,70,0.5);border-radius:10px;padding:12px 14px;margin:0;white-space:pre-line;user-select:text;'
    captionText.textContent = result.caption
    captionBox.appendChild(captionText)

    const copyCapBtn = document.createElement('button')
    copyCapBtn.style.cssText = 'margin-top:8px;font-size:11px;font-weight:600;color:#C8A96E;background:rgba(200,169,110,0.08);border:1px solid rgba(200,169,110,0.25);border-radius:8px;padding:6px 14px;cursor:pointer;transition:all 0.2s;'
    copyCapBtn.textContent = 'Copy caption'
    copyCapBtn.onmouseenter = () => { copyCapBtn.style.background = 'rgba(200,169,110,0.18)' }
    copyCapBtn.onmouseleave = () => { copyCapBtn.style.background = 'rgba(200,169,110,0.08)' }
    copyCapBtn.onclick = () => {
      navigator.clipboard.writeText(result.caption).then(() => {
        copyCapBtn.textContent = 'Copied!'
        setTimeout(() => { copyCapBtn.textContent = 'Copy caption' }, 2000)
      })
    }
    captionBox.appendChild(copyCapBtn)
    panel.appendChild(captionBox)
  }

  if (result.hashtags) {
    const divider = document.createElement('div')
    divider.style.cssText = 'height:1px;background:rgba(63,63,70,0.4);margin:12px 0;'
    panel.appendChild(divider)

    const hashLabel = document.createElement('p')
    hashLabel.style.cssText = 'font-size:10px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;color:#71717a;margin-bottom:8px;'
    hashLabel.textContent = 'Hashtags'
    panel.appendChild(hashLabel)

    const hashText = document.createElement('p')
    hashText.style.cssText = 'font-size:12px;color:#C8A96E;opacity:0.85;letter-spacing:0.01em;line-height:1.7;background:rgba(9,9,11,0.6);border:1px solid rgba(63,63,70,0.5);border-radius:10px;padding:10px 14px;margin:0;user-select:text;'
    hashText.textContent = result.hashtags
    panel.appendChild(hashText)

    const copyHashBtn = document.createElement('button')
    copyHashBtn.style.cssText = 'margin-top:8px;font-size:11px;font-weight:600;color:#71717a;background:rgba(39,39,42,0.6);border:1px solid rgba(63,63,70,0.5);border-radius:8px;padding:6px 14px;cursor:pointer;transition:all 0.2s;'
    copyHashBtn.textContent = 'Copy hashtags'
    copyHashBtn.onmouseenter = () => { copyHashBtn.style.background = 'rgba(63,63,70,0.6)' }
    copyHashBtn.onmouseleave = () => { copyHashBtn.style.background = 'rgba(39,39,42,0.6)' }
    copyHashBtn.onclick = () => {
      navigator.clipboard.writeText(result.hashtags).then(() => {
        copyHashBtn.textContent = 'Copied!'
        setTimeout(() => { copyHashBtn.textContent = 'Copy hashtags' }, 2000)
      })
    }
    panel.appendChild(copyHashBtn)
  }

  // Insert after the reference element, or append to result-content if not found
  const refEl = document.getElementById(afterElementId)
  if (refEl && refEl.parentNode) {
    refEl.parentNode.insertBefore(panel, refEl.nextSibling)
  } else {
    const container = document.getElementById('result-content')
    if (container) container.appendChild(panel)
  }
}

function downloadResult() {
  const propertySlug = (selectedProperty?.name || 'villa').toLowerCase().replace(/\s+/g, '-')
  const format = _lastResult?.format || 'content'

  if (format === 'reel') {
    // Assembled reel blob available — download as single MP4
    if (_finalReelBlob) {
      const url = URL.createObjectURL(_finalReelBlob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${propertySlug}-reel.mp4`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 5000)
    } else {
      // Fallback: individual WaveSpeed clips
      _lastResult.clips.forEach((clip, i) => {
        const a = document.createElement('a')
        a.href = clip.clipSrc
        a.download = `${propertySlug}-clip-${String(i + 1).padStart(2, '0')}.mp4`
        a.target = '_blank'
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
      })
    }
    return
  }

  // Carousel / static — download rendered canvas images
  if (_renderedCanvases.length === 0) return

  if (_renderedCanvases.length === 1) {
    downloadCanvas(_renderedCanvases[0], `${propertySlug}-${format}.jpg`)
  } else {
    _renderedCanvases.forEach((canvas, i) => {
      setTimeout(() => {
        downloadCanvas(canvas, `${propertySlug}-${format}-${String(i + 1).padStart(2, '0')}.jpg`)
      }, i * 200)
    })
  }
}

function downloadCanvas(canvas, filename) {
  const url = canvas.toDataURL('image/jpeg', 0.95)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('#property-search') && !e.target.closest('#property-dropdown')) {
    hideDropdown()
  }
})