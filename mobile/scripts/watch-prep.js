// EAS runs this before installing dependencies (eas-build-pre-install). For the "watch" profile only, it adds the
// small phone-side bridge that talks to the watch (WatchConnectivity) as a local native module.
const fs = require('fs');
const path = require('path');
if (process.env.YEARONE_WATCH === '1') {
  const from = path.join(__dirname, '..', 'watch', 'bridge');
  const to = path.join(__dirname, '..', 'modules', 'watch-bridge');
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
  console.log('watch-prep: added the watch bridge module');
} else {
  console.log('watch-prep: not a watch build, nothing to do');
}
