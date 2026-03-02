type DiffResult = {
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  changedFields: string[];
};

const normalizeValue = (value: unknown) => {
  if (value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  return value;
};

const valuesEqual = (a: unknown, b: unknown): boolean => {
  const left = normalizeValue(a);
  const right = normalizeValue(b);
  if (left === null || right === null) {
    return left === right;
  }
  if (typeof left === 'object' && typeof right === 'object') {
    try {
      return JSON.stringify(left) === JSON.stringify(right);
    } catch {
      return false;
    }
  }
  return Object.is(left, right);
};

export const diffFields = <T extends object>(
  before: T,
  after: T,
  fields: readonly (keyof T)[]
): DiffResult => {
  const beforeDiff: Record<string, unknown> = {};
  const afterDiff: Record<string, unknown> = {};
  const changedFields: string[] = [];

  fields.forEach((field) => {
    const beforeValue = before[field];
    const afterValue = after[field];
    if (valuesEqual(beforeValue, afterValue)) return;
    changedFields.push(String(field));
    beforeDiff[String(field)] = normalizeValue(beforeValue);
    afterDiff[String(field)] = normalizeValue(afterValue);
  });

  return { before: beforeDiff, after: afterDiff, changedFields };
};
