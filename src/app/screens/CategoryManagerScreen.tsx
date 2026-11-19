import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandMark, colors, Icon, IconButton, mobileStyles } from '../components/mobileDesign.tsx';
import { useServices } from '../bootstrap/AppContext.tsx';
import { useShellStore } from '../state/stores.native.ts';
import { CATEGORY_COLOR_PALETTE } from '../../core/domain/categoryColor.ts';
import type { Category } from '../../core/domain/types.ts';

function CategoryColorPicker({ value, onChange, disabled }: {
  value: string | undefined;
  onChange: (color: string) => void;
  disabled: boolean;
}) {
  return (
    <View style={styles.palette}>
      {CATEGORY_COLOR_PALETTE.map((color) => {
        const selected = color === value;
        return (
          <Pressable key={color} accessibilityRole="button" accessibilityLabel={`색상 ${color}`}
            accessibilityState={{ selected, disabled }} disabled={disabled} onPress={() => onChange(color)}
            style={[styles.colorOption, selected && styles.colorSelected]}>
            <View style={[styles.swatch, { backgroundColor: color }]}>
              {selected && <Icon name="check" size={14} color="#fff" />}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function CategoryManagerScreen() {
  const { categories } = useServices();
  const invalidate = useShellStore((s) => s.invalidate);

  const [cats, setCats] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [newColor, setNewColor] = useState<string>();
  const [editing, setEditing] = useState<{ id: number; color: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);

  useEffect(() => {
    let active = true;
    void categories.list().then((list) => {
      if (!active) return;
      setCats(list);
      setReady(true);
    }).catch(() => {
      if (active) Alert.alert('유형 불러오기 실패', '다시 유형 관리 화면을 열어주세요.');
    });
    return () => { active = false; };
  }, [categories]);

  const write = async (action: () => Promise<void>, errorTitle: string, errorMessage: string) => {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    try {
      await action();
    } catch (err) {
      Alert.alert(errorTitle, err instanceof Error ? err.message : errorMessage);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };

  const add = async () => {
    const trimmed = name.trim();
    if (!ready || trimmed.length === 0) return;
    await write(async () => {
      const category = await categories.create(trimmed, newColor);
      setCats((previous) => [...previous, category].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id));
      setName('');
      setNewColor(undefined);
      invalidate('categories');
    }, '유형 추가 실패', '이름은 1~30자여야 합니다.');
  };

  const saveColor = async () => {
    if (!editing) return;
    await write(async () => {
      const updated = await categories.updateColor(editing.id, editing.color);
      setCats((previous) => previous.map((category) => category.id === updated.id ? updated : category));
      setEditing(null);
      invalidate('categories', 'list', 'dashboard');
    }, '유형 색상 저장 실패', '잠시 후 다시 시도해주세요.');
  };

  const remove = (c: Category) => {
    Alert.alert('유형 삭제', `"${c.name}" 을(를) 삭제할까요?\n이 유형의 일정은 "기타"로 이동합니다.`, [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: () => {
          void write(async () => {
            await categories.remove(c.id);
            setCats((previous) => previous.filter((category) => category.id !== c.id));
            setEditing((previous) => previous?.id === c.id ? null : previous);
            invalidate('categories', 'list', 'dashboard');
          }, '삭제 실패', '잠시 후 다시 시도해주세요.');
        },
      },
    ]);
  };

  const addDisabled = !ready || busy || name.trim().length === 0;

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={mobileStyles.screen}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={mobileStyles.content}>
        <Text style={mobileStyles.body}>할 일을 나만의 유형으로 나눠보세요.</Text>
        <View style={mobileStyles.card}>
          {cats.map((category, index) => {
            const draft = editing?.id === category.id ? editing : null;
            const saveDisabled = busy || draft?.color === category.color;
            return (
              <View key={category.id} style={index > 0 && styles.divider}>
                <View style={styles.row}>
                  <View style={[styles.swatch, { backgroundColor: category.color }]} />
                  <Text style={[mobileStyles.label, styles.name]}>{category.name}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${category.name} 색상 편집`}
                    accessibilityState={{ expanded: draft !== null, disabled: busy }} disabled={busy}
                    onPress={() => setEditing(draft ? null : { id: category.id, color: category.color })}
                    style={styles.textButton}>
                    <Text style={mobileStyles.muted}>색상 편집</Text>
                  </Pressable>
                  {category.isSystem ? (
                    <Text style={mobileStyles.muted}>기본 유형</Text>
                  ) : (
                    <IconButton icon="trash" label={`${category.name} 유형 삭제`}
                      onPress={() => { if (!writing.current) remove(category); }} />
                  )}
                </View>
                {draft && (
                  <View style={styles.form}>
                    <Text style={mobileStyles.muted}>현재 색상 {category.color}</Text>
                    <CategoryColorPicker value={draft.color} disabled={busy}
                      onChange={(color) => setEditing({ id: category.id, color })} />
                    <View style={styles.editActions}>
                      <Pressable accessibilityRole="button" disabled={busy}
                        onPress={() => setEditing(null)} style={styles.textButton}>
                        <Text style={mobileStyles.label}>취소</Text>
                      </Pressable>
                      <Pressable accessibilityRole="button" accessibilityState={{ disabled: saveDisabled }}
                        disabled={saveDisabled} onPress={() => void saveColor()} style={styles.textButton}>
                        <Text style={saveDisabled ? mobileStyles.muted : mobileStyles.label}>색상 저장</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            );
          })}
        </View>
        <View style={mobileStyles.notice}>
          <BrandMark size={42} />
          <View style={styles.name}>
            <Text style={mobileStyles.label}>유형을 삭제해도 할 일은 유지돼요.</Text>
            <Text style={mobileStyles.muted}>해당 할 일의 유형은 기타로 변경돼요.</Text>
          </View>
        </View>
        <View style={styles.heading}>
          <Icon name="plus" size={20} />
          <Text accessibilityRole="header" style={mobileStyles.label}>새 유형 추가</Text>
        </View>
        <View style={[mobileStyles.card, styles.form]}>
          <View style={styles.heading}>
            <Icon name="edit" size={18} />
            <Text style={mobileStyles.label}>유형 이름</Text>
          </View>
          <TextInput accessibilityLabel="유형 이름" placeholder="예: 취미, 약속" placeholderTextColor={colors.muted}
            value={name} onChangeText={setName} onSubmitEditing={() => void add()} returnKeyType="done"
            editable={!busy} maxLength={30} style={mobileStyles.input} />
          <View style={styles.heading}>
            <Text style={[mobileStyles.label, styles.name]}>유형 색상</Text>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: newColor === undefined, disabled: busy }}
              disabled={busy} onPress={() => setNewColor(undefined)}
              style={[styles.textButton, newColor === undefined && styles.autoSelected]}>
              <Text style={mobileStyles.muted}>{newColor === undefined ? '✓ 자동 배정' : '자동 배정'}</Text>
            </Pressable>
          </View>
          <CategoryColorPicker value={newColor} onChange={setNewColor} disabled={busy} />
        </View>
        <Pressable onPress={() => void add()} accessibilityRole="button" accessibilityState={{ disabled: addDisabled }}
          disabled={addDisabled} style={[mobileStyles.action, addDisabled && styles.disabled]}>
          <Text style={mobileStyles.actionText}>＋ 유형 추가하기</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 48, paddingLeft: 12, paddingRight: 9, flexDirection: 'row', alignItems: 'center', gap: 9 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  swatch: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  form: { padding: 10, gap: 7 },
  palette: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  colorOption: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  colorSelected: { borderColor: colors.ink, borderWidth: 2 },
  textButton: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  autoSelected: { backgroundColor: colors.tint, borderRadius: 8 },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  disabled: { backgroundColor: colors.tint },
});
