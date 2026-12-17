import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { CalText } from '../../components/CalText';
import { HelixaText } from '../../components/HelixaText';
import { PressableScale, Reveal, RevealList } from '../../components/motion';
import {
  BookIllustration,
  JournalIllustration,
  SkeletonRow,
  hasSeenJournalIntro,
  isNewEntry,
  listDate,
  markJournalIntroSeen,
} from '../../components/journal/JournalParts';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../hooks/useAuth';
import { useJournal } from '../../hooks/useMaternal';
import { experienceOf, journeyNoun } from '../../lib/experience';
import { BRAND } from '../../lib/theme';
import type { JournalSummary } from '../../api/maternal';

type Sort = 'newest' | 'oldest';

export default function JournalScreen() {
  const [introSeen, setIntroSeen] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    hasSeenJournalIntro().then((seen) => alive && setIntroSeen(seen));
    return () => {
      alive = false;
    };
  }, []);

  if (introSeen === null) return <Blank />;
  if (!introSeen)
    return (
      <JournalIntro
        onStart={() => {
          markJournalIntroSeen();
          setIntroSeen(true);
        }}
      />
    );
  return <JournalList />;
}

function Blank() {
  const { colors } = useTheme();
  return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
}

function BackButton() {
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      onPress={() => router.back()}
      accessibilityRole="button"
      accessibilityLabel="Go back"
      style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}
    >
      <Feather name="arrow-left" size={24} color={colors.text} />
    </TouchableOpacity>
  );
}

// ---- intro (first visit only) --------------------------------------------------------------------------------

function JournalIntro({ onStart }: { onStart: () => void }) {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { user } = useAuth();
  const exp = experienceOf(user);
  const isGirl = exp === 'girl';

  const icons: React.ComponentProps<typeof MaterialCommunityIcons>['name'][] = [
    'format-text',
    'pen',
    'camera-outline',
    'translate',
    'format-list-bulleted',
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <Reveal index={0}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 10 }}>
          <HelixaText weight="bold" style={{ fontSize: 20 }}>My Journal</HelixaText>
          <TouchableOpacity
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={12}
            style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}
          >
            <Feather name="x" size={20} color={colors.text} />
          </TouchableOpacity>
        </View>
      </Reveal>

      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 }}>
        <Reveal index={1}>
          <JournalIllustration size={240} />
        </Reveal>
        <Reveal index={2}>
          <CalText style={{ fontSize: 28, lineHeight: 36, textAlign: 'center', marginTop: 32 }}>
            {isGirl ? 'Start your Just a Girl journey and document every ' : `Start documenting your ${journeyNoun(exp)} from `}
            <CalText style={{ color: BRAND.pink }}>{isGirl ? 'moment!' : 'day one!'}</CalText>
          </CalText>
        </Reveal>
        <Reveal index={3}>
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 28 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {icons.map((name) => (
              <View key={name} style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                <MaterialCommunityIcons name={name} size={22} color={colors.text} />
              </View>
            ))}
          </View>
        </Reveal>
      </View>

      <Reveal index={4}>
        <View style={{ paddingHorizontal: 20, paddingBottom: 12 }}>
          <PressableScale
            onPress={onStart}
            accessibilityRole="button"
            style={{ backgroundColor: isDark ? '#FFFFFF' : '#000000', borderRadius: 999, paddingVertical: 18, alignItems: 'center' }}
          >
            <HelixaText weight="bold" style={{ fontSize: 16, color: isDark ? '#000000' : '#FFFFFF' }}>Get Started</HelixaText>
          </PressableScale>
        </View>
      </Reveal>
    </SafeAreaView>
  );
}

// ---- list / empty ---------------------------------------------------------------------------------------

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function JournalList() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>('newest');
  const q = useDebounced(search.trim(), 350);
  const { data, isLoading, isError, error, refetch, isRefetching } = useJournal(q, sort);

  const openNew = useCallback(() => router.push('/journal/new'), [router]);
  const entries = data?.entries ?? [];

  // No notes at all (not a search that matched nothing): the "Start Journaling" empty state.
  if (data && !q && data.total === 0) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
        <Reveal index={0}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingTop: 10 }}>
            <BackButton />
            <HelixaText weight="bold" style={{ fontSize: 20 }}>Journal</HelixaText>
          </View>
        </Reveal>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 36, paddingBottom: 80 }}>
          <Reveal index={1}>
            <BookIllustration size={170} />
          </Reveal>
          <Reveal index={2}>
            <CalText style={{ fontSize: 24, textAlign: 'center', marginTop: 28 }}>Start Journaling</CalText>
            <HelixaText style={{ fontSize: 15, lineHeight: 22, textAlign: 'center', color: colors.textSecondary, marginTop: 10 }}>
              Create your personal journal. Tap the plus button to get started
            </HelixaText>
          </Reveal>
        </View>
        <PressableScale
          onPress={openNew}
          accessibilityRole="button"
          accessibilityLabel="Add note"
          style={{
            position: 'absolute',
            right: 24,
            bottom: insets.bottom + 24,
            width: 60,
            height: 60,
            borderRadius: 30,
            backgroundColor: BRAND.pink,
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: BRAND.pink,
            shadowOpacity: 0.35,
            shadowRadius: 12,
            shadowOffset: { width: 0, height: 6 },
            elevation: 6,
          }}
        >
          <Feather name="plus" size={28} color="#FFFFFF" />
        </PressableScale>
      </SafeAreaView>
    );
  }

  const header = (
    <View>
      <HelixaText weight="bold" style={{ fontSize: 22, marginTop: 20 }}>My notes</HelixaText>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 }}>
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            height: 48,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.bgSoft,
            paddingHorizontal: 14,
          }}
        >
          <Feather name="search" size={18} color={colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search"
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            autoCorrect={false}
            maxLength={100}
            style={{ flex: 1, fontFamily: 'Helixa-Regular', fontSize: 15, color: colors.text }}
            accessibilityLabel="Search notes"
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')} hitSlop={10} accessibilityLabel="Clear search">
              <Feather name="x-circle" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
        <TouchableOpacity
          onPress={() => setSort((s) => (s === 'newest' ? 'oldest' : 'newest'))}
          accessibilityRole="button"
          accessibilityLabel={`Sort: ${sort === 'newest' ? 'newest first' : 'oldest first'}. Tap to change`}
          style={{ width: 48, height: 48, borderRadius: 14, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}
        >
          <Feather name="sliders" size={18} color={colors.text} />
        </TouchableOpacity>
      </View>
      <HelixaText style={{ fontSize: 12, color: colors.textMuted, marginTop: 8, marginBottom: 14 }}>
        {sort === 'newest' ? 'Newest first' : 'Oldest first'}
      </HelixaText>
    </View>
  );

  const renderEmpty = () => {
    if (isLoading)
      return (
        <View style={{ gap: 12 }}>
          {[0, 1, 2, 3].map((i) => (
            <SkeletonRow key={i} />
          ))}
        </View>
      );
    if (isError)
      return (
        <View style={{ alignItems: 'center', paddingVertical: 48, gap: 12 }}>
          <Feather name="cloud-off" size={32} color={colors.textMuted} />
          <HelixaText style={{ textAlign: 'center', color: colors.textSecondary }}>
            {(error as Error | null)?.message || "We couldn't load your notes."}
          </HelixaText>
          <TouchableOpacity
            onPress={() => refetch()}
            style={{ paddingHorizontal: 22, paddingVertical: 10, borderRadius: 999, backgroundColor: BRAND.pink }}
          >
            <HelixaText weight="bold" style={{ color: '#FFFFFF' }}>Try again</HelixaText>
          </TouchableOpacity>
        </View>
      );
    return (
      <View style={{ alignItems: 'center', paddingVertical: 48, gap: 8 }}>
        <Feather name="search" size={28} color={colors.textMuted} />
        <HelixaText style={{ color: colors.textSecondary, textAlign: 'center' }}>No notes match &quot;{q}&quot;</HelixaText>
      </View>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <Reveal index={0}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 10 }}>
          <BackButton />
          <PressableScale
            onPress={openNew}
            accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: BRAND.pink, borderRadius: 999, paddingHorizontal: 18, height: 44 }}
          >
            <Feather name="plus" size={18} color="#FFFFFF" />
            <HelixaText weight="bold" style={{ color: '#FFFFFF', fontSize: 14 }}>Add Note</HelixaText>
          </PressableScale>
        </View>
      </Reveal>
      <FlatList
        data={isLoading || isError ? [] : entries}
        keyExtractor={(e) => String(e.id)}
        ListHeaderComponent={header}
        ListEmptyComponent={renderEmpty}
        renderItem={({ item, index }) => (
          <RevealList index={Math.min(index, 8)}>
            <NoteRow entry={item} onPress={() => router.push(`/journal/${item.id}`)} />
          </RevealList>
        )}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={BRAND.pink} colors={[BRAND.pink]} />}
      />
    </SafeAreaView>
  );
}

function NoteRow({ entry, onPress }: { entry: JournalSummary; onPress: () => void }) {
  const { colors } = useTheme();
  const fresh = isNewEntry(entry.created_at);
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={`${entry.title}, ${listDate(entry.created_at)}${fresh ? ', new' : ''}. Open`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.divider, backgroundColor: colors.card }}
    >
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Feather name="edit-2" size={18} color={BRAND.pink} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <HelixaText weight="bold" numberOfLines={1} style={{ fontSize: 15, flexShrink: 1 }}>{entry.title}</HelixaText>
          {fresh && (
            <View style={{ backgroundColor: BRAND.pink, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
              <HelixaText weight="bold" style={{ fontSize: 10, color: '#FFFFFF' }}>NEW</HelixaText>
            </View>
          )}
        </View>
        <HelixaText style={{ fontSize: 13, color: colors.textSecondary, marginTop: 4 }}>{listDate(entry.created_at)}</HelixaText>
      </View>
      <View style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.surface }}>
        <HelixaText style={{ fontSize: 13 }}>Open</HelixaText>
      </View>
    </TouchableOpacity>
  );
}
