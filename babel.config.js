module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      'babel-preset-expo',
      'nativewind/babel',
    ],
    plugins: [
      ['inline-import', { extensions: ['.sql', '.gs', '.webjs', '/pdf.min.mjs', '/pdf.worker.min.mjs'] }],
      // Required by victory-native (uses Reanimated SharedValues internally). Must be last.
      'react-native-reanimated/plugin',
    ],
  };
};
