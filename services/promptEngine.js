const brands = require('../brands.json')

function buildPropertyDetails(property) {
  return `
Name: ${property.name}
Location: ${property.location}
Type: ${property.propertyType || 'Villa'}
Bedrooms: ${property.rooms}
Max guests: ${property.maxOccupancy}
Description: ${property.description || ''}
Amenities: ${(property.amenities || []).slice(0, 10).join(', ')}
  `.trim()
}

module.exports = { buildPropertyDetails }