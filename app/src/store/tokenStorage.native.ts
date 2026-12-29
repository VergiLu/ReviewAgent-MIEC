import * as SecureStore from 'expo-secure-store';

// The pair rotates together. One SecureStore entry avoids mixed generations
// when the OS terminates the app between writes.
const key = 'review-agent.session.v1';

export const tokenStorage = {
  read: () => SecureStore.getItemAsync(key),
  write: (value: string) =>
    SecureStore.setItemAsync(key, value, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    }),
  clear: () => SecureStore.deleteItemAsync(key),
};
