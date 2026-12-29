import { create } from 'zustand';

// UI feedback only. Authentication data belongs to the session client.
export const useUi = create<{
  signedOutOffline: boolean;
  setSignedOutOffline: (value: boolean) => void;
}>((set) => ({
  signedOutOffline: false,
  setSignedOutOffline: (value) => set({ signedOutOffline: value }),
}));
