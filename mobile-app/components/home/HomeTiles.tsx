import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image, type ImageSource } from 'expo-image';
import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { HelixaText } from '../HelixaText';
import { PressableScale } from '../motion';
import { BRAND } from '../../lib/theme';

const LILAC = '#A98BF2';

const Arrow = ({ color }: { color: string }) => (
  <View style={styles.arrow}><Feather name="arrow-right" size={16} color={color} /></View>
);

/** A "What do you need?" card: colour block, illustration, title bottom-left, arrow bottom-right. */
export function Tile({ title, color, art, icon, onPress, height = 200 }: {
  title: string; color: string; art?: ImageSource | number; icon?: React.ReactNode; onPress: () => void; height?: number;
}) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={title}
      style={[styles.tile, { backgroundColor: color, height }]}>
      {art != null && <Image source={art} style={styles.art} contentFit="contain" />}
      {icon}
      <View style={styles.row}>
        <HelixaText weight="bold" style={styles.title}>{title}</HelixaText>
        <Arrow color={color} />
      </View>
    </PressableScale>
  );
}

export function JournalTile({ onPress }: { onPress: () => void }) {
  return (
    <Tile title="My Journal" color={LILAC} onPress={onPress}
      icon={
        <View style={styles.journalArt} pointerEvents="none">
          <MaterialCommunityIcons name="book-open-page-variant" size={84} color="rgba(255,255,255,0.9)" />
        </View>
      } />
  );
}

/** Talk to a Nurse, tagged LONI PLUS. `tall` spans both rows of the pregnancy grid. */
export function NurseTile({ onPress, tall }: { onPress: () => void; tall?: boolean }) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel="Talk to a Nurse, LONI Plus"
      style={[styles.tile, { backgroundColor: BRAND.nurseBlue, height: tall ? 416 : 200, justifyContent: 'flex-start' }]}>
      <View style={[styles.row, { alignItems: 'flex-start', zIndex: 1 }]}>
        <View style={{ flex: 1 }}>
          <HelixaText weight="bold" style={[styles.title, { width: '90%' }]}>Talk to a Nurse</HelixaText>
          <View style={styles.plus}><HelixaText weight="bold" style={{ color: BRAND.nurseBlue, fontSize: 10 }}>LONI PLUS</HelixaText></View>
        </View>
        <Arrow color={BRAND.nurseBlue} />
      </View>
      <Image source={require('../../assets/images/nurse.svg')} contentFit="contain"
        style={tall ? { width: 180, height: 280, position: 'absolute', bottom: 0, right: -15 }
          : { width: 110, height: 130, position: 'absolute', bottom: 0, right: -8 }} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  tile: { borderRadius: 20, padding: 16, overflow: 'hidden', justifyContent: 'flex-end' },
  art: { width: 130, height: 100, position: 'absolute', top: 10, right: -10 },
  journalArt: { position: 'absolute', top: 14, right: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  title: { color: '#FFF', fontSize: 17, width: '70%', lineHeight: 22 },
  arrow: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center' },
  plus: { alignSelf: 'flex-start', backgroundColor: '#FFF', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, marginTop: 8 },
});
