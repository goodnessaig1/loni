import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import Toast from 'react-native-toast-message';
import { HelixaText } from '../../components/HelixaText';
import { KeyboardAvoid } from '../../components/KeyboardAvoid';
import { PressableScale } from '../../components/motion';
import { BODY_MAX, DEFAULT_STYLE, SWATCHES, TITLE_MAX, editorDate, noteTextStyle } from '../../components/journal/JournalParts';
import { useTheme } from '../../context/ThemeContext';
import { useDeleteJournalEntry, useJournalEntry, useSaveJournalEntry } from '../../hooks/useMaternal';
import { useConnectivity } from '../../lib/connectivity';
import { BRAND } from '../../lib/theme';
import type { JournalStyle } from '../../api/maternal';

const SAVE_GREEN = '#15B300';

const sameStyle = (a: JournalStyle, b: JournalStyle) =>
  a.color === b.color && a.font === b.font && a.weight === b.weight && a.size === b.size && a.align === b.align;

const errMsg = (e: unknown) => (e as Error | null)?.message || 'Something went wrong. Please try again.';

export default function JournalEditorScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const isNew = rawId === 'new';
  const parsedId = isNew ? null : Number(rawId);
  const entryId = parsedId !== null && Number.isFinite(parsedId) && parsedId > 0 ? parsedId : null;

  const entryQuery = useJournalEntry(entryId);
  const save = useSaveJournalEntry();
  const remove = useDeleteJournalEntry();

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [style, setStyle] = useState<JournalStyle>(DEFAULT_STYLE);
  const [baseline, setBaseline] = useState<{ title: string; body: string; style: JournalStyle }>({ title: '', body: '', style: DEFAULT_STYLE });
  const [hydrated, setHydrated] = useState(isNew);
  const [formatOpen, setFormatOpen] = useState(false);
  const leaving = useRef(false);

  // Load the saved note into the editor once.
  useEffect(() => {
    if (hydrated || !entryQuery.data) return;
    const e = entryQuery.data;
    const s = { ...DEFAULT_STYLE, ...(e.style ?? {}) };
    setTitle(e.title);
    setBody(e.body ?? '');
    setStyle(s);
    setBaseline({ title: e.title, body: e.body ?? '', style: s });
    setHydrated(true);
  }, [entryQuery.data, hydrated]);

  const dirty = hydrated && (title !== baseline.title || body !== baseline.body || !sameStyle(style, baseline.style));
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // Unsaved changes: confirm before leaving (back button, swipe, Android back).
  useEffect(() => {
    const unsub = navigation.addListener('beforeRemove', (e) => {
      if (leaving.current || !dirtyRef.current) return;
      e.preventDefault();
      Alert.alert('Discard changes?', 'You have unsaved changes in this note. Leave without saving?', [
        { text: 'Keep editing', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => {
            leaving.current = true;
            navigation.dispatch(e.data.action);
          },
        },
      ]);
    });
    return unsub;
  }, [navigation]);

  const leave = () => {
    leaving.current = true;
    if (router.canGoBack()) router.back();
    else router.replace('/journal');
  };

  const offline = () => {
    if (useConnectivity.getState().online) return false;
    Toast.show({ type: 'error', text1: "You're offline", text2: 'Connect to the internet to save your note.' });
    return true;
  };

  const canSave = hydrated && !save.isPending && !remove.isPending && title.trim().length > 0 && (isNew || dirty);

  const onSave = () => {
    if (!canSave || offline()) return;
    save.mutate(
      { id: entryId ?? undefined, title: title.trim(), body, style },
      {
        onSuccess: () => {
          Toast.show({ type: 'success', text1: 'Note saved' });
          leave();
        },
        onError: (e) => Toast.show({ type: 'error', text1: 'Could not save your note', text2: errMsg(e) }),
      },
    );
  };

  const onDelete = () => {
    if (!entryId) return;
    Alert.alert('Delete this note?', "This note will be removed from your journal. This can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          if (offline()) return;
          remove.mutate(entryId, {
            onSuccess: () => {
              Toast.show({ type: 'success', text1: 'Note deleted' });
              leave();
            },
            onError: (e) => Toast.show({ type: 'error', text1: 'Could not delete your note', text2: errMsg(e) }),
          });
        },
      },
    ]);
  };

  const bodyStyle = useMemo(() => noteTextStyle(style, colors, isDark), [style, colors, isDark]);

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 10 }}>
      <TouchableOpacity
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}
      >
        <Feather name="arrow-left" size={24} color={colors.text} />
      </TouchableOpacity>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {entryId && hydrated && (
          <TouchableOpacity
            onPress={onDelete}
            disabled={remove.isPending || save.isPending}
            accessibilityRole="button"
            accessibilityLabel="Delete note"
            style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}
          >
            {remove.isPending ? <ActivityIndicator size="small" color={colors.danger} /> : <Feather name="trash-2" size={18} color={colors.danger} />}
          </TouchableOpacity>
        )}
        {hydrated && (
          <PressableScale
            onPress={onSave}
            disabled={!canSave}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              height: 44,
              paddingHorizontal: 18,
              borderRadius: 999,
              backgroundColor: SAVE_GREEN,
              opacity: canSave ? 1 : 0.45,
            }}
          >
            {save.isPending ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Feather name="check" size={18} color="#FFFFFF" />}
            <HelixaText weight="bold" style={{ color: '#FFFFFF', fontSize: 14 }}>Save</HelixaText>
          </PressableScale>
        )}
      </View>
    </View>
  );

  if (!hydrated) {
    const notFound = entryId === null || (entryQuery.error as { response?: { status?: number } } | null)?.response?.status === 404;
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
        {header}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14 }}>
          {notFound ? (
            <>
              <Feather name="file-minus" size={32} color={colors.textMuted} />
              <HelixaText style={{ color: colors.textSecondary, textAlign: 'center' }}>This note no longer exists.</HelixaText>
            </>
          ) : entryQuery.isError ? (
            <>
              <Feather name="cloud-off" size={32} color={colors.textMuted} />
              <HelixaText style={{ color: colors.textSecondary, textAlign: 'center' }}>{errMsg(entryQuery.error)}</HelixaText>
              <TouchableOpacity onPress={() => entryQuery.refetch()} style={{ paddingHorizontal: 22, paddingVertical: 10, borderRadius: 999, backgroundColor: BRAND.pink }}>
                <HelixaText weight="bold" style={{ color: '#FFFFFF' }}>Try again</HelixaText>
              </TouchableOpacity>
            </>
          ) : (
            <ActivityIndicator color={BRAND.pink} />
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <KeyboardAvoid style={{ flex: 1 }}>
        {header}
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Title"
            placeholderTextColor={colors.textMuted}
            maxLength={TITLE_MAX}
            autoFocus={isNew}
            returnKeyType="next"
            accessibilityLabel="Note title"
            style={{ fontFamily: 'Helixa-Bold', fontSize: 28, color: colors.text, paddingVertical: 4 }}
          />
          <HelixaText style={{ fontSize: 13, color: colors.textSecondary, marginTop: 6, marginBottom: 18 }}>
            {editorDate(entryQuery.data?.created_at)}
          </HelixaText>
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder="Start writing…"
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={BODY_MAX}
            scrollEnabled={false}
            textAlignVertical="top"
            accessibilityLabel="Note"
            style={[{ minHeight: 320, padding: 0 }, bodyStyle]}
          />
          {body.length > BODY_MAX * 0.9 && (
            <HelixaText style={{ fontSize: 12, color: colors.textMuted, marginTop: 10, textAlign: 'right' }}>
              {BODY_MAX - body.length} characters left
            </HelixaText>
          )}
        </ScrollView>
        <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 12), borderTopWidth: 1, borderTopColor: colors.divider }}>
          <TouchableOpacity
            onPress={() => setFormatOpen(true)}
            accessibilityRole="button"
            style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, height: 40, borderRadius: 999, backgroundColor: isDark ? colors.elevated : '#111111' }}
          >
            <Feather name="type" size={16} color="#FFFFFF" />
            <HelixaText style={{ color: '#FFFFFF', fontSize: 14 }}>Text format</HelixaText>
          </TouchableOpacity>
        </View>
      </KeyboardAvoid>
      <TextFormatSheet visible={formatOpen} value={style} onChange={setStyle} onClose={() => setFormatOpen(false)} />
    </SafeAreaView>
  );
}

// ---- "Text format" sheet (dark in both schemes, as in the design) ---------------------------------------------

const SHEET_BG = '#16181D';
const SHEET_RAISED = '#24272E';
const SHEET_MUTED = '#9F9F9F';

const FONTS: JournalStyle['font'][] = ['Nunito', 'System', 'Serif'];
const WEIGHTS: JournalStyle['weight'][] = ['Regular', 'Medium', 'Bold'];
const ALIGNS: { key: JournalStyle['align']; icon: React.ComponentProps<typeof Feather>['name'] }[] = [
  { key: 'left', icon: 'align-left' },
  { key: 'center', icon: 'align-center' },
  { key: 'right', icon: 'align-right' },
  { key: 'justify', icon: 'align-justify' },
];
const SIZE_MIN = 12;
const SIZE_MAX = 28;

function TextFormatSheet({ visible, value, onChange, onClose }: { visible: boolean; value: JournalStyle; onChange: (s: JournalStyle) => void; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const set = <K extends keyof JournalStyle>(k: K, v: JournalStyle[K]) => onChange({ ...value, [k]: v });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.35)' }]} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <View style={{ flex: 1 }} pointerEvents="none" />
      <View style={{ backgroundColor: SHEET_BG, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 16) + 8 }}>
        <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: '#3A3D44', marginTop: 10, marginBottom: 14 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
          <HelixaText weight="bold" style={{ fontSize: 18, color: '#FFFFFF' }}>Text format</HelixaText>
          <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityLabel="Close"
            style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: SHEET_RAISED, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="x" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* colour */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 22 }}>
          {SWATCHES.map((s) => {
            const selected = value.color === s.key;
            return (
              <TouchableOpacity
                key={s.key}
                onPress={() => set('color', s.key)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${s.label} text`}
                style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: selected ? BRAND.pink : 'transparent', alignItems: 'center', justifyContent: 'center' }}
              >
                <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: s.hex ?? SHEET_RAISED, borderWidth: s.hex ? 0 : 1, borderColor: '#5A5D64', alignItems: 'center', justifyContent: 'center' }}>
                  {!s.hex && <Feather name="slash" size={14} color={SHEET_MUTED} />}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <Row label="Font">
          <Segmented options={FONTS} value={value.font} onChange={(v) => set('font', v)} />
        </Row>
        <Row label="Weight">
          <Segmented options={WEIGHTS} value={value.weight} onChange={(v) => set('weight', v)} />
        </Row>
        <Row label="Size">
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: SHEET_RAISED, borderRadius: 12 }}>
            <TouchableOpacity
              onPress={() => set('size', Math.max(SIZE_MIN, value.size - 1))}
              disabled={value.size <= SIZE_MIN}
              accessibilityLabel="Smaller text"
              style={{ width: 44, height: 40, alignItems: 'center', justifyContent: 'center', opacity: value.size <= SIZE_MIN ? 0.35 : 1 }}
            >
              <Feather name="minus" size={18} color="#FFFFFF" />
            </TouchableOpacity>
            <HelixaText weight="bold" style={{ color: '#FFFFFF', fontSize: 15, minWidth: 32, textAlign: 'center' }} accessibilityLabel={`Size ${value.size}`}>
              {value.size}
            </HelixaText>
            <TouchableOpacity
              onPress={() => set('size', Math.min(SIZE_MAX, value.size + 1))}
              disabled={value.size >= SIZE_MAX}
              accessibilityLabel="Larger text"
              style={{ width: 44, height: 40, alignItems: 'center', justifyContent: 'center', opacity: value.size >= SIZE_MAX ? 0.35 : 1 }}
            >
              <Feather name="plus" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </Row>
        <Row label="Alignment">
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {ALIGNS.map((a) => {
              const selected = value.align === a.key;
              return (
                <TouchableOpacity
                  key={a.key}
                  onPress={() => set('align', a.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Align ${a.key}`}
                  style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: selected ? BRAND.pink : SHEET_RAISED, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Feather name={a.icon} size={18} color="#FFFFFF" />
                </TouchableOpacity>
              );
            })}
          </View>
        </Row>
      </View>
    </Modal>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 }}>
      <HelixaText style={{ color: SHEET_MUTED, fontSize: 14 }}>{label}</HelixaText>
      {children}
    </View>
  );
}

function Segmented<T extends string>({ options, value, onChange }: { options: T[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: SHEET_RAISED, borderRadius: 12, padding: 3 }}>
      {options.map((o) => {
        const selected = o === value;
        return (
          <TouchableOpacity
            key={o}
            onPress={() => onChange(o)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={{ paddingHorizontal: 12, height: 34, borderRadius: 9, justifyContent: 'center', backgroundColor: selected ? '#FFFFFF' : 'transparent' }}
          >
            <HelixaText weight={selected ? 'bold' : 'regular'} style={{ fontSize: 13, color: selected ? '#000000' : '#FFFFFF' }}>{o}</HelixaText>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
