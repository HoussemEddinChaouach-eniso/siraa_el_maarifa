import { createElement, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStore } from '../state/profile';
import { C } from './theme';

const VIDEO = require('../../assets/video/backdrop.mp4');
const POSTER = require('../../assets/video/backdrop-poster.jpg');

/** Metro hands back a URL string, or an object holding one, depending on the build. */
const url = (asset: unknown): string => (typeof asset === 'string' ? asset : (asset as { uri?: string; default?: string })?.uri ?? (asset as { default?: string })?.default ?? '');

const cover = { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'cover' } as const;

/** The home screen's moving background (see Backdrop.tsx). On the web it is a plain muted, looping <video>. */
export function Backdrop({ veil = 0.55 }: { veil?: number }) {
  const { settings } = useStore();
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const q = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    const saver = (navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData === true;
    setReduce(!!q?.matches || saver);
    if (!q) return;
    const on = (e: MediaQueryListEvent) => setReduce(e.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  const play = settings.motion !== false && !reduce;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {createElement('img', { src: url(POSTER), alt: '', 'aria-hidden': true, style: cover })}
      {play &&
        createElement('video', {
          src: url(VIDEO),
          poster: url(POSTER),
          loop: true,
          muted: true,
          playsInline: true,
          preload: 'auto',
          'aria-hidden': true,
          'data-testid': 'backdrop-video',
          style: cover,
          // React does not always set `muted` before autoplay is judged, so set it by hand and start playing.
          ref: (v: HTMLVideoElement | null) => {
            if (!v) return;
            v.muted = true;
            v.defaultMuted = true;
            v.play().catch(() => {});
          },
        })}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg, opacity: veil }]} />
    </View>
  );
}
