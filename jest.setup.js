// Fake timers so the store's toast setTimeout doesn't leak the worker.
// Keep real Date so the clock module resolves the actual current date.
jest.useFakeTimers({ doNotFake: ['Date'] });

// Mock AsyncStorage so the persisted store can be exercised in tests.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// NetInfo isn't used in the units under test, but stub it defensively.
jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn(() => Promise.resolve({ isConnected: true })),
}));
