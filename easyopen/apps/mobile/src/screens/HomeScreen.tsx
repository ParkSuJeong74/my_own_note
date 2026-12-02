import React from 'react';
import {Pressable, Text, View} from 'react-native';
import {mobileLaunchMode, type MobileApp, type MobilePage, type MobilePlatform} from '../mobile-view-model';
import {AppRow} from '../ui/ProgramRow';
import {styles} from '../ui/styles';

type HomeScreenProps = {
  apps: MobileApp[];
  managedApps: MobileApp[];
  platform: MobilePlatform;
  onNavigate: (page: MobilePage) => void;
  onOpen: (app: MobileApp) => void;
};

export function HomeScreen({apps, managedApps, platform, onNavigate, onOpen}: HomeScreenProps) {
  const phoneApps = apps.filter(app => {
    const mode = mobileLaunchMode(app, platform);
    return mode !== null && mode !== 'jellyfin';
  });
  const serverApps = apps.filter(app => mobileLaunchMode(app, platform) === 'jellyfin');

  return <View style={styles.page}>
    <View style={styles.homeHeading}>
      <Text accessibilityRole="header" style={styles.pageTitle}>프로그램</Text>
      <Pressable accessibilityRole="button" onPress={() => onNavigate('discover')} style={styles.sectionAction}>
        <Text style={styles.textAction}>전체 보기</Text>
      </Pressable>
    </View>

    {phoneApps.length > 0 && <View style={styles.homeSection}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>이 휴대폰에서 바로 사용</Text>
      <View style={styles.listCard}>
        {phoneApps.map(app => <AppRow key={app.id} app={app} onOpen={() => onOpen(app)}/>)}
      </View>
    </View>}

    {serverApps.length > 0 && <View style={styles.homeSection}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>서버에 연결하는 앱</Text>
      <View style={styles.listCard}>
        {serverApps.map(app => <AppRow key={app.id} app={app} requiresServer
          connected={managedApps.some(item => item.id === app.id)} onOpen={() => onOpen(app)}/>)}
      </View>
      {managedApps.length > 0 && <Pressable accessibilityRole="button" onPress={() => onNavigate('saved')} style={styles.sectionAction}>
        <Text style={styles.textAction}>연결한 프로그램 보기</Text>
      </Pressable>}
    </View>}

    {apps.length === 0 && <View style={styles.emptyCard}>
      <Text style={styles.emptyTitle}>이 기기에서 살펴볼 프로그램을 준비하고 있어요.</Text>
    </View>}
  </View>;
}
