import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { newProfile, roll, type Profile } from '../engine/progression';
import { uuid } from '../engine/rng';
import type { TopicChoice } from '../engine/topics';
import type { BotTier } from '../engine/types';

export interface Settings {
  tier: BotTier;
  serverUrl: string;
  /** Players per match: 2 is "1 vs 1", 3 "1 vs 2", 4 "1 vs 3". */
  size?: 2 | 3 | 4;
  /** What the host of a custom party chose last time. */
  party?: { topic: TopicChoice; rounds: number; open: boolean };
  /** The moving world-map video behind the home screen. On unless switched off. */
  motion?: boolean;
}

export interface Saved {
  profile: Profile;
  settings: Settings;
}

const KEY = 'saraa.save.v1';

/** In development the match server usually runs on the same computer as the Expo dev server. */
function defaultServerUrl(): string {
  const set = process.env.EXPO_PUBLIC_SERVER_URL;
  if (set && set !== 'auto') return set;
  // A web build that is not the dev server's page was served by the match server itself, so use the same address.
  if (Platform.OS === 'web' && (set === 'auto' || !__DEV__) && typeof location !== 'undefined') return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
  // The address baked into the app: "extra.serverUrl" in app.json (set it once your server is online).
  const baked = Constants.expoConfig?.extra?.serverUrl;
  if (typeof baked === 'string' && baked.trim()) return baked.trim();
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `ws://${host || 'localhost'}:8787`;
}

const fresh = (): Saved => ({
  profile: { ...newProfile(uuid(), uuid(), Date.now()), name: `محارب ${1000 + Math.floor(Math.random() * 9000)}` },
  settings: { tier: 'medium', serverUrl: defaultServerUrl(), size: 3 },
});

interface Store extends Saved {
  setProfile: (fn: (p: Profile) => Profile) => void;
  setSettings: (patch: Partial<Settings>) => void;
}

const Context = createContext<Store | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!raw) return fresh();
        const base = fresh();
        const stored = JSON.parse(raw) as Partial<Saved>;
        return { profile: { ...base.profile, ...stored.profile }, settings: { ...base.settings, ...stored.settings } };
      })
      .catch(fresh) // unreadable storage: start over rather than hang on the splash screen
      .then((s) => {
        loaded.current = true;
        setSaved({ ...s, profile: roll(s.profile, Date.now()) });
      });
  }, []);

  useEffect(() => {
    if (saved && loaded.current) AsyncStorage.setItem(KEY, JSON.stringify(saved)).catch(() => {});
  }, [saved]);

  // Refresh adventures and the weekly window while the app stays open.
  useEffect(() => {
    const timer = setInterval(() => setSaved((s) => s && { ...s, profile: roll(s.profile, Date.now()) }), 30_000);
    return () => clearInterval(timer);
  }, []);

  const setProfile = useCallback((fn: (p: Profile) => Profile) => {
    setSaved((s) => {
      if (!s) return s;
      const profile = fn(s.profile);
      return profile === s.profile ? s : { ...s, profile };
    });
  }, []);
  const setSettings = useCallback((patch: Partial<Settings>) => setSaved((s) => s && { ...s, settings: { ...s.settings, ...patch } }), []);

  if (!saved) return null;
  return <Context.Provider value={{ ...saved, setProfile, setSettings }}>{children}</Context.Provider>;
}

export const useStore = (): Store => useContext(Context)!;
