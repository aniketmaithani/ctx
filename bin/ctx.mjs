#!/usr/bin/env node
// No static import, and nothing newer than a dynamic import() below: a Node that can parse this file at all
// prints the message instead of failing on syntax somewhere inside.
if (Number(process.versions.node.split('.')[0]) < 18) {
  process.stderr.write('ctx needs Node 18 or later; this is ' + process.version + '.\n');
  process.exit(1);
}

// Output piped into `head` and the like: a closed pipe ends the program quietly instead of with a stack trace.
process.stdout.on('error', function (err) { if (err && err.code === 'EPIPE') process.exit(0); throw err; });

import('../src/cli.mjs').then(function (cli) { return cli.main(process.argv.slice(2)); }).then(
  function (code) { process.exitCode = code == null ? 0 : code; },
  function (err) {
    const debug = process.env.CTX_DEBUG;
    process.stderr.write('ctx: ' + (debug && err && err.stack ? err.stack : (err && err.message) || err) + '\n');
    process.exitCode = 1;
  }
);
