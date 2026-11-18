/**
 * AC-112: 네 탭이 시안의 선 아이콘과 공통 선택 스타일을 사용한다.
 * React Native 런타임을 가져오지 않는 정적 내비게이션 구성 검증이다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../src/app/navigation/RootNavigator.tsx', import.meta.url), 'utf-8');

test('AC-112: 각 탭은 역할에 맞는 선 아이콘을 표시한다', () => {
  assert.match(source, /\[TAB_ROUTES\.Dashboard\]:\s*'todo'/);
  assert.match(source, /\[TAB_ROUTES\.Calendar\]:\s*'calendar'/);
  assert.match(source, /\[TAB_ROUTES\.Statistics\]:\s*'chart'/);
  assert.match(source, /\[TAB_ROUTES\.Settings\]:\s*'settings'/);
  assert.match(source, /tabBarIcon:[^\n]+<Icon name=\{tabIcons\[route\.name\]\}/);
});

test('AC-112: 탭 선택 강조는 내비게이션 활성 상태에 연결된다', () => {
  assert.match(source, /tabBarActiveBackgroundColor:\s*colors\.tint/);
  assert.match(source, /tabBarItemStyle:\s*\{[^}]*borderRadius:/);
});
