import { useRef } from 'react';

const isShallowEqual = (a: object, b: object): boolean => {
  const aEntries = Object.entries(a);
  if (aEntries.length !== Object.keys(b).length) return false;
  return aEntries.every(
    ([key, value]) =>
      Object.prototype.hasOwnProperty.call(b, key) &&
      Object.is(value, (b as Record<string, unknown>)[key]),
  );
};

/**
 * Returns the previous object while every own property is the same value, so
 * an object rebuilt on each render (a rest spread of props, for example) can
 * sit in a `useMemo` dependency list without invalidating it every time.
 */
export const useShallowStable = <T extends object>(value: T): T => {
  const ref = useRef(value);
  if (!isShallowEqual(ref.current, value)) ref.current = value;
  return ref.current;
};
