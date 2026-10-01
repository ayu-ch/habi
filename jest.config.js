module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/jest.setup.js'],
  // worker/ and firestore-tests/ are separate packages with their own tests.
  modulePathIgnorePatterns: ['<rootDir>/worker/', '<rootDir>/firestore-tests/'],
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/worker/', '<rootDir>/firestore-tests/'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg|react-native-reanimated|react-native-gesture-handler|zustand|@react-native-async-storage/.*|firebase|@firebase/.*))',
  ],
};
