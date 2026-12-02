import React from 'react';
import {Pressable,Text,View} from 'react-native';
import type {MobileApp} from '../mobile-view-model';
import {styles} from './styles';

type IconName = 'file' | 'video' | 'map' | 'study' | 'tool';
function iconKind(app: MobileApp): IconName {
  if (app.category.includes('파일')) return 'file';
  if (app.category.includes('영상')) return 'video';
  if (app.category.includes('지도')) return 'map';
  if (app.category.includes('학습') || app.category.includes('문서')) return 'study';
  return 'tool';
}
const glyphs: Record<IconName, string> = {file:'↔', video:'▶', map:'⌖', study:'▤', tool:'◇'};
export function AppIcon({app, large = false}:{app:MobileApp;large?:boolean}) {
  const icon = iconKind(app);
  return <View style={[styles.appIcon, large && styles.appIconLarge, icon==='file' && styles.appIconGreen]}>
    <Text style={[styles.appGlyph, large && styles.appGlyphLarge, icon==='file' && styles.appGlyphGreen]}>{glyphs[icon]}</Text>
  </View>;
}

export function Badge({children, soft = false}:{children:React.ReactNode;soft?:boolean}) {
  return <View style={[styles.badge,soft&&styles.badgeSoft]}><Text style={[styles.badgeText,soft&&styles.badgeTextSoft]}>{children}</Text></View>;
}

type AppRowProps = {app: MobileApp; requiresServer?: boolean; connected?: boolean; onOpen: () => void};

export function AppRow({app, requiresServer = false, connected = false, onOpen}: AppRowProps) {
  const usage = requiresServer ? (connected ? '서버 주소 저장됨' : '서버 연결 필요') : 'EasyOpen에서 열기';
  const action = requiresServer ? '상세 보기' : '열기';
  return <Pressable accessibilityRole="button" accessibilityLabel={`${app.name} ${action}`} accessibilityHint={usage}
    onPress={onOpen} style={({pressed}) => [styles.appRow, pressed && styles.pressed]}>
    <AppIcon app={app}/>
    <View style={styles.rowBody}>
      <Text style={styles.rowTitle}>{app.name}</Text>
      <Text style={styles.rowSummary}>{app.summary}</Text>
      <Text style={styles.rowUsage}>{usage}</Text>
    </View>
    <Text accessible={false} importantForAccessibility="no" style={styles.chevron}>›</Text>
  </Pressable>;
}
