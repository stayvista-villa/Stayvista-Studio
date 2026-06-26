const brandConfigs = {
  stayvista: { accent: '#C8A96E', primary: '#0E2316' },
  vieda: { accent: '#C8A96E', primary: '#0E2316' },
  vaana: { accent: '#C8A96E', primary: '#0E2316' },
  grams: { accent: '#C8A96E', primary: '#0E2316' }
}

function applyBrandConfig(brandId) {
  const config = brandConfigs[brandId]
  if (!config) return
  document.documentElement.style.setProperty('--accent', config.accent)
  document.documentElement.style.setProperty('--primary', config.primary)
}