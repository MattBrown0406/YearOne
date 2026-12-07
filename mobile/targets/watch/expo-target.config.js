/** @type {import('@bacons/apple-targets/app.plugin').Config} */
module.exports = {
  type: 'watch',
  name: 'YearOneWatch',
  displayName: 'Year One',
  icon: '../../assets/icon.png',
  deploymentTarget: '10.0',
  bundleIdentifier: '.watchkitapp',
  frameworks: ['SwiftUI', 'WatchConnectivity', 'WatchKit'],
  colors: { $accent: '#d9a441' },
};
