const { createHash } = require('node:crypto');

function shopCapability(supportedIds, previousClients = {}) {
  const ids = [...supportedIds].sort();
  const serialized = JSON.stringify(ids);
  const digest = createHash('sha256').update(serialized).digest('hex');
  // Keep the first existing key for an identical set. Already distributed
  // clients may still send any of the historical aliases for that set.
  const registeredKey = Object.keys(previousClients).find(key =>
    JSON.stringify([...previousClients[key]].sort()) === serialized);
  return { release: registeredKey ?? digest, digest };
}

module.exports = { shopCapability };
