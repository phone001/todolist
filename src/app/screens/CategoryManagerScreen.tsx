/**
 * 유형 관리 — 유형(카테고리) 목록 조회 + 추가 + 삭제 (F-06, E-06-1/E-06-2).
 * 설정 화면의 "유형 관리" 행에서 진입한다.
 * 바인딩: CategoryService.list/create/remove → categories 무효화.
 * 환경 제약: react / react-native 의존 → 파이프라인 미실행(정적 리뷰).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandMark, colors, Icon, IconButton, mobileStyles } from '../components/mobileDesign.tsx';
import { useServices } from '../bootstrap/AppContext.tsx';
import { useShellStore } from '../state/stores.native.ts';
import type { Category } from '../../core/domain/types.ts';

export function CategoryManagerScreen() {
  const { categories } = useServices();
  const invalidate = useShellStore((s) => s.invalidate);

  const [cats, setCats] = useState<Category[]>([]);
  const [name, setName] = useState('');

  const load = useCallback(async () => {
    setCats(await categories.list());
  }, [categories]);

  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    const trimmed = name.trim();
    if (trimmed.length === 0) return;
    try {
      await categories.create(trimmed);
      setName('');
      invalidate('categories');
      await load();
    } catch (err) {
      Alert.alert('유형 추가 실패', err instanceof Error ? err.message : '이름은 1~30자여야 합니다.');
    }
  };

  const remove = (c: Category) => {
    Alert.alert('유형 삭제', `"${c.name}" 을(를) 삭제할까요?\n이 유형의 일정은 "기타"로 이동합니다.`, [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: async () => {
          try {
            await categories.remove(c.id);
            invalidate('categories', 'list', 'dashboard');
            await load();
          } catch (err) {
            Alert.alert('삭제 실패', err instanceof Error ? err.message : '기본 유형은 삭제할 수 없습니다.');
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={mobileStyles.screen}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={mobileStyles.content}>
        <Text style={mobileStyles.body}>할 일을 나만의 유형으로 나눠보세요.</Text>
        <View style={mobileStyles.card}>
          {cats.map((category, index) => (
            <View key={category.id} style={[styles.row, index > 0 && styles.divider]}>
              <View style={[styles.swatch, { backgroundColor: category.color }]} />
              <Text style={[mobileStyles.label, styles.name]}>{category.name}</Text>
              {category.isSystem ? (
                <Text style={mobileStyles.muted}>기본 유형</Text>
              ) : (
                <IconButton icon="trash" label={`${category.name} 유형 삭제`} onPress={() => remove(category)} />
              )}
            </View>
          ))}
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
            maxLength={30} style={mobileStyles.input} />
        </View>
        <Pressable onPress={() => void add()} accessibilityRole="button" accessibilityState={{ disabled: name.trim().length === 0 }}
          disabled={name.trim().length === 0} style={[mobileStyles.action, name.trim().length === 0 && styles.disabled]}>
          <Text style={mobileStyles.actionText}>＋ 유형 추가하기</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 48, paddingLeft: 12, paddingRight: 9, flexDirection: 'row', alignItems: 'center', gap: 9 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  swatch: { width: 20, height: 20, borderRadius: 10 },
  name: { flex: 1 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  form: { padding: 10, gap: 7 },
  disabled: { backgroundColor: colors.tint },
});
