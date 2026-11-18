/**
 * AC-112: 공통 하단 탭의 표시 이름과 순서를 검증한다.
 * 실제 탭 화면은 React Native에서 렌더링하므로 등록 구성을 읽는다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../src/app/navigation/RootNavigator.tsx', import.meta.url), 'utf-8');

test('AC-112: 할 일, 캘린더, 통계, 설정 순으로 각 탭이 한 번 표시된다', () => {
  const tabs = [...source.matchAll(/<Tab\.Screen name=\{TAB_ROUTES\.(\w+)\}[^\n]+title:\s*'([^']+)'/g)];
  assert.deepEqual(tabs.map(([, name, title]) => [name, title]), [
    ['Dashboard', '할 일'],
    ['Calendar', '캘린더'],
    ['Statistics', '통계'],
    ['Settings', '설정'],
  ]);
});
