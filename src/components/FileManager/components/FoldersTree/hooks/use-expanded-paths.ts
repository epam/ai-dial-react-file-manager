import { useState, useCallback, useMemo, useEffect, useRef } from 'react';

export interface UseExpandedPathsOptions {
  expandedPaths?: Set<string>;
  onExpandedPathsChange?: (expandedPaths: Set<string>) => void;
}

export const useExpandedPaths = (options?: UseExpandedPathsOptions) => {
  const [internalExpandedPaths, setInternalExpandedPaths] = useState<
    Set<string>
  >(options?.expandedPaths ?? new Set());

  const isControlled = useMemo(
    () => !!options?.onExpandedPathsChange,
    [options?.onExpandedPathsChange],
  );

  const expandedPaths = useMemo(
    () =>
      isControlled
        ? (options?.expandedPaths ?? new Set<string>())
        : internalExpandedPaths,
    [isControlled, options?.expandedPaths, internalExpandedPaths],
  );

  /*
   * While controlled, the host's set is remembered without touching state:
   * copying it into state on every change cost every host one more render of
   * the tree (and of the whole file manager) per expand or collapse. The copy
   * is taken only when the host stops controlling the paths, so the
   * uncontrolled state continues from the host's last value.
   */
  const lastControlledPathsRef = useRef(options?.expandedPaths);
  useEffect(() => {
    if (isControlled && options?.expandedPaths) {
      lastControlledPathsRef.current = options.expandedPaths;
    }
  }, [isControlled, options?.expandedPaths]);
  const [wasControlled, setWasControlled] = useState(isControlled);
  if (wasControlled !== isControlled) {
    /* Adjusted while rendering, so the handoff render already shows the host's last paths. */
    setWasControlled(isControlled);
    if (!isControlled && lastControlledPathsRef.current) {
      setInternalExpandedPaths(new Set(lastControlledPathsRef.current));
    }
  }

  const setExpandedPaths = useCallback(
    (newSet: Set<string>) => {
      if (isControlled) {
        options?.onExpandedPathsChange?.(newSet);
      } else {
        setInternalExpandedPaths(newSet);
      }
    },
    [isControlled, options],
  );

  const togglePath = useCallback(
    (path: string) => {
      const newSet = new Set<string>(expandedPaths);
      if (newSet.has(path)) {
        newSet.delete(path);
      } else {
        newSet.add(path);
      }
      setExpandedPaths(newSet);
    },
    [expandedPaths, setExpandedPaths],
  );

  const collapseAll = useCallback(() => {
    setExpandedPaths(new Set<string>());
  }, [setExpandedPaths]);

  const expandPath = useCallback(
    (path: string) => {
      const newSet = new Set<string>(expandedPaths);
      newSet.add(path);
      setExpandedPaths(newSet);
    },
    [expandedPaths, setExpandedPaths],
  );

  const collapsePath = useCallback(
    (path: string) => {
      const newSet = new Set<string>(expandedPaths);
      newSet.delete(path);
      setExpandedPaths(newSet);
    },
    [expandedPaths, setExpandedPaths],
  );

  return {
    expandedPaths,
    setExpandedPaths,
    togglePath,
    collapseAll,
    expandPath,
    collapsePath,
    isControlled,
  };
};
