'use strict';
// Some hosting managers require a startup file as a module.
// The importable server library has no side effects, so start it explicitly.
module.exports = require('./server.js').launch();
