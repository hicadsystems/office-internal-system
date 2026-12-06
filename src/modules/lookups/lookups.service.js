'use strict';

const lookupsRepo = require('./lookups.repo');

async function getAllLookups() {
  return lookupsRepo.fetchAllLookups();
}

module.exports = { getAllLookups };
