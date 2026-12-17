// This Android-only patch expires when the shared app version advances.
// Only the Android production profile supplies the override. EAS manages versionCode.
module.exports = ({ config }) => {
  const androidVersion = process.env.BURROW_ANDROID_VERSION_NAME;
  if (!androidVersion || config.version !== '1.0.38' || process.env.EAS_BUILD_PLATFORM === 'ios') return config;
  return { ...config, version: androidVersion };
};
