import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useStore } from '../state/profile';

/** False when the phone asks to reduce motion or the player switched animation off in Settings. */
export function useMotion(): boolean {
  const { settings } = useStore();
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return settings.motion !== false && !reduce;
}
