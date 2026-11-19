import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultScheduleCategoryOptions, resolveDefaultScheduleCategory } from '../../src/app/services/defaultScheduleCategory.ts';
import type { Category } from '../../src/core/domain/types.ts';

function category(id: number, name: string, isSystem = false): Category {
  return { id, name, isSystem, color: '#8E8E93', icon: null, sortOrder: 0, createdAt: 0, updatedAt: 0 };
}

test('AC-132: 유효한 기본 유형만 첫 위치로 옮기고 나머지 순서를 유지한다', () => {
  const first = category(2, '업무');
  const chosen = category(3, '운동');
  const last = category(4, '독서');
  const system = category(1, '기타', true);
  const list = [first, chosen, last, system];
  const fallback = { id: null, name: '기타' };

  assert.deepEqual(defaultScheduleCategoryOptions(list, chosen.id), [chosen, fallback, first, last]);
  assert.deepEqual(defaultScheduleCategoryOptions(list, last.id), [last, fallback, first, chosen]);
  assert.equal(resolveDefaultScheduleCategory(list, chosen.id), chosen);

  for (const savedId of [null, system.id, 99]) {
    assert.deepEqual(defaultScheduleCategoryOptions(list, savedId), [fallback, first, chosen, last]);
    assert.equal(resolveDefaultScheduleCategory(list, savedId), system);
  }

  assert.deepEqual(defaultScheduleCategoryOptions([], null), [fallback]);
  assert.equal(resolveDefaultScheduleCategory([], null), undefined);
});
