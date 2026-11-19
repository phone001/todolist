import type { Category } from '../../core/domain/types.ts';

export function resolveDefaultScheduleCategory(
  categories: readonly Category[],
  savedId: number | null,
): Category | undefined {
  return categories.find((category) => !category.isSystem && category.id === savedId)
    ?? categories.find((category) => category.isSystem);
}

export function defaultScheduleCategoryOptions(categories: readonly Category[], savedId: number | null) {
  const regular = categories.filter((category) => !category.isSystem);
  const fallback: { id: null; name: string } = { id: null, name: '기타' };
  const selected = resolveDefaultScheduleCategory(categories, savedId);
  if (!selected || selected.isSystem) return [fallback, ...regular];
  return [selected, fallback, ...regular.filter((category) => category.id !== selected.id)];
}
