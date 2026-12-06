/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 */

/*
 * orthography.js: CommonJS compatibility facade delegating to ES modules in ./src/.
 */

'use strict';

module.exports = require('./src/index.js').Orthography;
