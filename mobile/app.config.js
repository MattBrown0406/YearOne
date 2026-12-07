// The Apple Watch app is built only with the "watch" EAS profile (YEARONE_WATCH=1), so regular builds stay exactly
// as they are until a watch build has compiled and been tried. Everything else comes from app.json.
module.exports = ({ config }) => {
  if (process.env.YEARONE_WATCH === '1') {
    config.plugins = [...(config.plugins || []), '@bacons/apple-targets'];
  }
  return config;
};
