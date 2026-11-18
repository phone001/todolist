import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { progressFillRatio } from '../screens/dashboardViewModel.ts';
import { BrandMark, colors, mobileStyles } from './mobileDesign.tsx';

interface ProgressLineProps {
  total: number | null;
  done: number;
  isFuture: boolean;
  title: string;
  testID?: string;
}

export function ProgressLine({ total, done, isFuture, title, testID }: ProgressLineProps) {
  const showProgress = !isFuture && total !== null;
  const ratio = progressFillRatio(total ?? 0, done);

  return (
    <View style={mobileStyles.notice} testID={testID}>
      <View style={styles.content}>
        <View style={styles.labels}>
          <Text style={mobileStyles.label}>{title}</Text>
          <Text style={mobileStyles.body}>
            {total === null ? '일정 조회 중' : isFuture ? `일정 ${total}건` : `${done} / ${total} 완료`}
          </Text>
        </View>
        {showProgress && (
          <>
            <View style={styles.track} accessibilityRole="progressbar"
              accessibilityLabel="일정 진행률" accessibilityValue={{ text: `${done} / ${total} 완료` }}>
              <View style={[styles.fill, { flex: ratio }]} />
              <View style={{ flex: 1 - ratio }} />
            </View>
            <Text style={mobileStyles.muted}>완료율 {Math.round(ratio * 100)}%</Text>
          </>
        )}
      </View>
      <BrandMark size={54} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, gap: 5 },
  labels: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6 },
  track: { flexDirection: 'row', height: 10, borderRadius: 8, backgroundColor: colors.surface, overflow: 'hidden' },
  fill: { backgroundColor: colors.peach, borderRadius: 8 },
});
