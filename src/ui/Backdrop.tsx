import { VideoView, useVideoPlayer } from 'expo-video';
import { Image, StyleSheet, View } from 'react-native';
import { C } from './theme';
import { useMotion } from './useMotion';

const VIDEO = require('../../assets/video/backdrop.mp4');
const POSTER = require('../../assets/video/backdrop-poster.jpg');

/**
 * The home screen's moving background: a looping, silent world-conquest clip under a pale veil.
 * Stays a still picture when the phone asks to reduce motion or the player switched the video off.
 * Replace assets/video/backdrop.mp4 (and the poster) to change the clip; see assets/video/README.md.
 */
export function Backdrop({ veil = 0.55 }: { veil?: number }) {
  const play = useMotion();

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={POSTER} resizeMode="cover" style={StyleSheet.absoluteFill} />
      {play && <Clip />}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg, opacity: veil }]} />
    </View>
  );
}

function Clip() {
  const player = useVideoPlayer(VIDEO, (p) => {
    p.loop = true;
    p.muted = true;
    // A silent background must never interrupt the player's own music or podcast.
    p.audioMixingMode = 'mixWithOthers';
    p.play();
  });
  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
      fullscreenOptions={{ enable: false }}
      allowsPictureInPicture={false}
      surfaceType="textureView"
    />
  );
}
