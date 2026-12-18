import { Cairo_600SemiBold } from '@expo-google-fonts/cairo/600SemiBold';
import { Cairo_700Bold } from '@expo-google-fonts/cairo/700Bold';
import { Cairo_800ExtraBold } from '@expo-google-fonts/cairo/800ExtraBold';
import { Lalezar_400Regular } from '@expo-google-fonts/lalezar/400Regular';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { BackHandler, I18nManager, Linking, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FriendsScreen } from './src/screens/FriendsScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { parseInvite } from './src/game/invite';
import { BadgesScreen, HelpScreen, SettingsScreen } from './src/screens/InfoScreens';
import { LeaderboardScreen } from './src/screens/LeaderboardScreen';
import { MatchScreen } from './src/screens/MatchScreen';
import { PartyScreen } from './src/screens/PartyScreen';
import type { Route } from './src/screens/routes';
import { ShopScreen } from './src/screens/ShopScreen';
import { WeeklyScreen } from './src/screens/WeeklyScreen';
import { ProfileProvider } from './src/state/profile';
import { Enter } from './src/ui/motion';
import { C } from './src/ui/theme';

// Arabic game: mirror the native layout. Takes effect from the next launch; the UI reads correctly either way.
I18nManager.allowRTL(true);
I18nManager.forceRTL(true);

function Router() {
  const [route, go] = useState<Route>({ name: 'home' });

  // An invitation link opened on this phone lands on the friends screen with the room filled in.
  useEffect(() => {
    const open = (url?: string | null) => {
      const invite = url ? parseInvite(url) : null;
      if (invite) go({ name: 'friends', invite });
    };
    Linking.getInitialURL().then(open).catch(() => {});
    const sub = Linking.addEventListener('url', (e) => open(e.url));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    // The match screen handles back itself (it asks before forfeiting).
    if (route.name === 'home' || route.name === 'match') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      go({ name: 'home' });
      return true;
    });
    return () => sub.remove();
  }, [route.name]);

  const screen = (() => {
    switch (route.name) {
      case 'match': return <MatchScreen key={route.key} source={route.source} go={go} />;
      case 'friends': return <FriendsScreen key={route.invite?.code ?? 'f'} go={go} invite={route.invite} />;
      case 'party': return <PartyScreen go={go} />;
      case 'weekly': return <WeeklyScreen go={go} />;
      case 'leaderboard': return <LeaderboardScreen go={go} />;
      case 'badges': return <BadgesScreen go={go} />;
      case 'shop': return <ShopScreen go={go} />;
      case 'settings': return <SettingsScreen go={go} />;
      case 'help': return <HelpScreen go={go} />;
      default: return <HomeScreen go={go} />;
    }
  })();
  // Each page fades in, so moving around feels like one app rather than a set of cuts.
  return (
    <Enter key={route.name === 'match' ? `match-${route.key}` : route.name} rise={0} ms={200} style={{ flex: 1 }}>
      {screen}
    </Enter>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({ Cairo_600SemiBold, Cairo_700Bold, Cairo_800ExtraBold, Lalezar_400Regular });
  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <ProfileProvider>
          <Router />
        </ProfileProvider>
      </View>
    </SafeAreaProvider>
  );
}
