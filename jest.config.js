module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/jest.setup.js'],
  // functions/ and worker/ are separate server packages.
  modulePathIgnorePatterns: ['<rootDir>/functions/', '<rootDir>/worker/'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg|react-native-reanimated|react-native-gesture-handler|zustand|@react-native-async-storage/.*|firebase|@firebase/.*))',
  ],
};
