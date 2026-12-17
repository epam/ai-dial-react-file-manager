import {
  type FC,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { IconCaretRightFilled, IconDotsVertical } from '@tabler/icons-react';
import { DialFileNodeType, type DialFile } from '@/models/file';
import {
  mergeClasses,
  Dropdown,
  GhostIconButton,
  DropdownTrigger,
  NoDataContent,
  DialItemType,
  ElementSize,
  TooltipContainer,
  TooltipContent,
  TooltipPlacement,
  TooltipTrigger,
  useSkeletonTiming,
  LiveRegion,
} from '@epam/ai-dial-ui-kit';
import { FILE_MANAGER_ICON_PROPS } from '@/constants/icon';
import type { DropdownItem } from '@epam/ai-dial-ui-kit';
import {
  caretHitAreaClassName,
  hiddenCaretClassName,
  CARET_ICON_PROPS,
  EMPTY_PATHS,
  FOLDER_LEVEL_PADDING,
  NEW_FOLDER_TEMP_NAME,
} from './constants';
import {
  getForbiddenSymbolsTooltip,
  isBlockingValidationError,
  isHiddenDotFile,
} from '@/components/FileManager/utils';
import { DialFileManagerItemName } from '@/components/FileManager/components/FileManagerItemName/FileManagerItemName';
import { BASE_FILE_MANAGER_ICON_SIZE } from '@/components/FileManager/constants';
import { useExpandedPaths } from './hooks/use-expanded-paths';
import {
  FolderChildrenSkeleton,
  FolderNameSkeleton,
  FoldersTreeSkeleton,
} from './FoldersTreeSkeleton';

export interface DialFoldersTreeProps {
  items: DialFile[];
  expandedPaths?: Set<string>;
  loadingPaths?: Set<string>;
  loadedPaths?: Set<string>;
  sharedByMePaths?: Set<string>;
  selectedPath?: string;
  renamedPath?: string;
  createdFolderPath?: string | null;
  showFiles?: boolean;
  hideRootsIcon?: boolean;
  rootItemPath?: string;
  rootItemLabel?: string;
  emptyStateTitle?: string;
  emptyStateDescription?: string;
  emptyStateIcon?: ReactNode;
  /**
   * Whether the tree's items are still loading. With no `items` yet it shows a
   * skeleton instead of the empty state, which appears only once loading ends.
   */
  loading?: boolean;
  /** Text announced to assistive technology while the skeleton shows. Defaults to `'Loading folders'`. */
  loadingLabel?: string;
  onItemClick?: (item: DialFile) => void;
  onRenameSave?: (value: string) => void;
  onRenameCancel?: () => void;
  onRenameValidate?: (value: string, item: DialFile) => string | null;
  onCreateFolderSave?: (value: string) => void;
  onCreateFolderCancel?: () => void;
  getContextMenuItems?: (item: DialFile) => DropdownItem[];
  /** Inline row actions shown on hover, before the context-menu trigger. */
  renderItemActions?: (item: DialFile) => ReactNode;
  /**
   * Icon drawn instead of a row's type icon, e.g. to mark a special folder.
   * Return `undefined` to keep the default icon; the shared badge is not drawn
   * on a custom icon, and a row being renamed keeps its default icon.
   */
  getItemIcon?: (item: DialFile) => ReactNode | undefined;
  areHiddenFilesVisible?: boolean;
  onExpandedPathsChange?: (expandedPaths: Set<string>) => void;
  forbiddenSymbolsRegExp?: RegExp;
  forbiddenSymbolsTooltip?: ReactNode;
  newFolderDefaultName?: string;
  /** Accessible name of the `role="tree"` root. Defaults to `'Folders'`. */
  ariaLabel?: string;
  /** Moves focus to the selected row (or the first row) when the tree mounts. */
  autoFocus?: boolean;
  /** Called when Escape is pressed on a row, e.g. to close an overlay hosting the tree. */
  onEscape?: () => void;
  /** Whether clicking a folder's caret also selects it. Defaults to `false`: the caret only expands or collapses the folder. */
  selectOnCaretClick?: boolean;
  /** Whether rows show the hover "more" button that opens the `getContextMenuItems` menu. Defaults to `true`; the right-click menu and `renderItemActions` stay either way. */
  showContextMenuButton?: boolean;
  /** Accessible name of the hover "more" button. Defaults to `'More actions'`. */
  contextMenuButtonLabel?: string;
  /** Search query whose first case-insensitive match is highlighted in each row's name; the root row is left as is. The tree does not filter by it. */
  searchQuery?: string;
  /**
   * Reason a row is unavailable. A non-empty string disables the row: it is
   * muted, marked `aria-disabled`, and the reason is shown in a tooltip on hover
   * or focus and announced as the row's description. A disabled row stays
   * focusable and a folder still expands and collapses (its children may be
   * usable), but it is never passed to `onItemClick`, and its context menu and
   * `renderItemActions` are not shown. Return `undefined` to keep a row enabled.
   * On touch devices the tooltip may not appear; the reason still reaches
   * assistive technology.
   * While `searchQuery` is set, the kit's `Highlight` draws the name and cannot
   * hide its own truncation tooltip, so a truncated disabled name may show the
   * full-name tooltip as well.
   */
  getDisabledTooltip?: (item: DialFile) => string | undefined;
  /**
   * Renders only the rows in view (plus `overscan` rows on each side) instead
   * of every expanded row, so a tree with thousands of open folders stays fast
   * to click and scroll. Off by default; `true` uses an overscan of 10 rows.
   *
   * In this mode the rows are one flat list of 32 px rows, 4 px apart, inside
   * the tree's own scroll container, and:
   * - a folder loading its children shows the loading state on its own row
   *   only, without the placeholder rows under it;
   * - the first-load skeleton of the top level renders as usual; rows are
   *   windowed once it is gone;
   * - keyboard navigation scrolls the target row into view before focusing it,
   *   and Tab still reaches the tree when its tabbable row is scrolled away.
   */
  virtualized?: boolean | DialFoldersTreeVirtualizationOptions;
}

export interface DialFoldersTreeVirtualizationOptions {
  /** Rows rendered beyond each edge of the view. Defaults to 10. */
  overscan?: number;
}

interface VisibleRow {
  node: DialFile;
  parentPath?: string;
}

/** A row of the virtualized tree, with the ARIA position it would have in the nested one. */
interface VirtualTreeRow {
  node: DialFile;
  level: number;
  index: number;
  setSize: number;
}

/** Height of a row in the virtualized tree, in px. */
const VIRTUAL_ROW_HEIGHT = 32;
/** Space between rows of the virtualized tree (`gap-1`), in px. */
const VIRTUAL_ROW_GAP = 4;
const VIRTUAL_ROW_STRIDE = VIRTUAL_ROW_HEIGHT + VIRTUAL_ROW_GAP;
const DEFAULT_VIRTUAL_OVERSCAN = 10;
/** Used until the scroll container reports a height (and where it never does, e.g. jsdom). */
const FALLBACK_VIEWPORT_HEIGHT = 800;

const toNewFolderNode = (
  parentPath: string,
  name: string | undefined,
): DialFile => ({
  folderId: NEW_FOLDER_TEMP_NAME,
  id: NEW_FOLDER_TEMP_NAME,
  items: [],
  name: name || '',
  nodeType: DialFileNodeType.FOLDER,
  parentPath,
  path: `${parentPath}/${NEW_FOLDER_TEMP_NAME}`,
});

/** The virtualized tree's rows, in the order and with the ARIA positions of the nested tree. */
const collectVirtualRows = (
  nodes: DialFile[],
  expandedPaths: Set<string>,
  isNodeVisible: (node: DialFile) => boolean,
  createdFolderPath: string | null | undefined,
  newFolderDefaultName: string | undefined,
  level = 0,
  parentNode?: DialFile,
  rows: VirtualTreeRow[] = [],
): VirtualTreeRow[] => {
  const siblings =
    parentNode && parentNode.path === createdFolderPath
      ? [toNewFolderNode(createdFolderPath, newFolderDefaultName), ...nodes]
      : nodes;
  const visibleNodes = siblings.filter(isNodeVisible);
  visibleNodes.forEach((node, index) => {
    rows.push({ node, level, index, setSize: visibleNodes.length });
    if (
      expandedPaths.has(node.path) &&
      (node.items || node.path === createdFolderPath)
    ) {
      collectVirtualRows(
        node.items ?? [],
        expandedPaths,
        isNodeVisible,
        createdFolderPath,
        newFolderDefaultName,
        level + 1,
        node,
        rows,
      );
    }
  });
  return rows;
};

const collectVisibleRows = (
  nodes: DialFile[],
  expandedPaths: Set<string>,
  isNodeVisible: (node: DialFile) => boolean,
  parentPath?: string,
): VisibleRow[] =>
  nodes.flatMap((node) => {
    if (!isNodeVisible(node)) return [];
    const row: VisibleRow = { node, parentPath };
    if (
      node.nodeType !== DialFileNodeType.FOLDER ||
      !expandedPaths.has(node.path)
    ) {
      return [row];
    }
    return [
      row,
      ...collectVisibleRows(
        node.items ?? [],
        expandedPaths,
        isNodeVisible,
        node.path,
      ),
    ];
  });

/**
 * DialFoldersTree — A hierarchical folder tree component with nested expand/collapse support, selection highlighting,
 * and optional file display.
 *
 * Provides a fully interactive, recursive folder structure with:
 * - Expandable and collapsible items
 * - Optional file visibility
 * - Loading state indicators for specific paths
 * - Inline renaming support for folders or files
 * - Multi-item selection highlighting
 * - Context menu integration via `Dropdown`
 * - Recursive rendering with indentation and icons
 * - Customizable empty state (title, description, and icon)
 *
 * @example
 * ```tsx
 * // Basic usage with folders and files
 * const items: DialFile[] = [
 *   {
 *     path: '/documents',
 *     name: 'Documents',
 *     nodeType: DialFileNodeType.FOLDER,
 *     items: [
 *       {
 *         path: '/documents/file.txt',
 *         name: 'file.txt',
 *         nodeType: DialFileNodeType.FILE,
 *       },
 *     ],
 *   },
 * ];
 *
 * <DialFoldersTree items={items} showFiles />
 *
 * // With expanded and selected items
 * const expandedPaths = new Set(['/documents']);
 *
 * <DialFoldersTree
 *   items={items}
 *   expandedPaths={expandedPaths}
 *   selectedPath="/documents/file.txt"
 *   onItemClick={(item) => console.log('Clicked:', item.path)}
 * />
 *
 * // With inline renaming and validation
 * <DialFoldersTree
 *   items={items}
 *   renamedPath="/documents"
 *   onRenameValidate={(value) => (value.trim() ? null : 'Name cannot be empty')}
 *   onRenameSave={(newValue) => console.log('Saved new name:', newValue)}
 *   onRenameCancel={() => console.log('Edit cancelled')}
 * />
 *
 * // With custom empty state and context menu
 * const getContextMenuItems = (item: DialFile): DropdownItem[] => [
 *   { key: 'rename', label: 'Rename' },
 *   { key: 'delete', label: 'Delete', danger: true },
 * ];
 *
 * <DialFoldersTree
 *   items={[]}
 *   emptyStateTitle="No Content"
 *   emptyStateDescription="Upload files or create a new folder to get started."
 *   emptyStateIcon={<IconFolderPlus {...FILE_MANAGER_ICON_PROPS} />}
 *   getContextMenuItems={getContextMenuItems}
 * />
 * ```
 *
 * @param [items] - Array of folder and file nodes to display in the tree.
 * @param [expandedPaths] - Set of folder paths that should be expanded.
 * @param [loadingPaths] - Set of folder paths currently loading (shows spinner or placeholder).
 * @param [loadedPaths] - Set of folder paths that have loaded.
 * @param [sharedByMePaths] - Set of items paths that the user has shared with others. Enables UI indicators (icons/badges).
 * @param [selectedPath] - Path representing the currently selected folder or file.
 * @param [renamedPath] - Path of the folder or file currently being edited.
 * @param [showFiles=false] - Whether to show files in addition to folders.
 * @param [emptyStateTitle='No Folders'] - Title text displayed when there are no items.
 * @param [emptyStateDescription] - Optional description text for the empty state.
 * @param [emptyStateIcon] - Optional icon to display in the empty state.
 * @param [loading=false] - Whether the items are still loading; with no items yet, a skeleton replaces the empty state.
 * @param [loadingLabel='Loading folders'] - Text announced to assistive technology while the skeleton shows.
 * @param [onItemClick] - Callback fired when a folder or file is clicked (receives the corresponding `DialFile` node).
 * @param [onRenameSave] - Callback fired when editing is confirmed with a valid name (receives the new name).
 * @param [onRenameCancel] - Callback fired when editing is cancelled.
 * @param [onRenameValidate] - Function to validate the new name during editing. Should return an error string or `null` if valid.
 * @param [getContextMenuItems] - Function returning context menu items for a given node.
 * @param [renderItemActions] - Function returning inline actions shown on row hover (e.g. a delete button).
 * @param [getItemIcon] - Function returning a custom icon for a given node, replacing its type icon; return `undefined` to keep the default.
 * @param [areHiddenFilesVisible=false] - Whether hidden files (dotfiles) should be visible in the tree.
 * @param [rootItemPath] - Path of the folder to treat as the custom root node (no context menu, special label).
 * @param [rootItemLabel] - Label to display for the root node instead of its actual name.
 * @param [forbiddenSymbolsRegExp] - Optional RegExp used to validate folder and file names for forbidden characters.
 * @param [forbiddenSymbolsTooltip] - Optional tooltip content displayed when a name contains forbidden characters.
 * @param [createdFolderPath] - Optional Path of the new created folder.
 * @param [onCreateFolderSave] - Optional Callback fired when create new folder is confirmed
 * @param [onCreateFolderCancel] - Optional Callback fired when create new folder is cancelled
 * @param [newFolderDefaultName] - Optional new folder default name.
 * @param [ariaLabel='Folders'] - Accessible name of the `role="tree"` root.
 * @param [autoFocus=false] - Moves focus to the selected row (or the first row) on mount.
 * @param [onEscape] - Callback fired when Escape is pressed on a row.
 * @param [selectOnCaretClick=false] - Whether clicking a folder's caret also selects it; by default the caret only expands or collapses the folder.
 * @param [showContextMenuButton=true] - Whether rows show the hover "more" button that opens the `getContextMenuItems` menu; the right-click menu and `renderItemActions` stay either way.
 * @param [contextMenuButtonLabel='More actions'] - Accessible name of the hover "more" button.
 * @param [searchQuery] - Query highlighted in row names (not the root row); the tree does not filter by it.
 * @param [getDisabledTooltip] - Function returning the reason a row is unavailable; a non-empty string disables the row (muted, `aria-disabled`, tooltip on the row, reason announced as its description). A disabled row is not passed to `onItemClick` and has no context menu or item actions, but stays focusable and a folder still expands and collapses.
 * @remarks
 * - Folder and file data must follow the `DialFile` model.
 * - The `expandedPaths`, `loadingPaths`, `selectedPath`, and `renamedPath` props are externally controlled.
 * - Inline renaming is fully customizable using `onRenameSave`, `onRenameCancel`, and `onRenameValidate`.
 * - Context menus can be attached to both folders and files using `getContextMenuItems`.
 * - Use `showFiles={false}` to render only folders for a simplified tree.
 * - Rows are `role="treeitem"` with a roving tabIndex: Arrow Up/Down and
 *   Home/End move focus, Arrow Right/Left expand, collapse or move to the
 *   parent (mirrored under `dir="rtl"`), Enter/Space activate the row as a
 *   click does, and Escape calls `onEscape`.
 */
export const DialFoldersTree: FC<DialFoldersTreeProps> = ({
  items,
  showFiles = false,
  hideRootsIcon = false,
  expandedPaths: externalExpandedPaths,
  loadingPaths = EMPTY_PATHS as Set<string>,
  loadedPaths = EMPTY_PATHS as Set<string>,
  sharedByMePaths = EMPTY_PATHS as Set<string>,
  selectedPath,
  emptyStateTitle = 'No Folders',
  emptyStateDescription,
  emptyStateIcon,
  loading = false,
  loadingLabel = 'Loading folders',
  areHiddenFilesVisible = false,
  renamedPath,
  createdFolderPath,
  rootItemLabel,
  rootItemPath,
  onItemClick,
  getContextMenuItems,
  renderItemActions,
  getItemIcon,
  onRenameSave,
  onRenameCancel,
  onRenameValidate,
  onExpandedPathsChange,
  onCreateFolderSave,
  onCreateFolderCancel,
  forbiddenSymbolsRegExp,
  forbiddenSymbolsTooltip,
  newFolderDefaultName,
  ariaLabel = 'Folders',
  autoFocus = false,
  onEscape,
  selectOnCaretClick = false,
  showContextMenuButton = true,
  contextMenuButtonLabel = 'More actions',
  searchQuery,
  getDisabledTooltip,
  virtualized = false,
}) => {
  const treeId = useId();
  const { expandedPaths, togglePath } = useExpandedPaths({
    expandedPaths: externalExpandedPaths ?? (EMPTY_PATHS as Set<string>),
    onExpandedPathsChange,
  });

  const isNodeVisible = (node: DialFile) =>
    (areHiddenFilesVisible || !isHiddenDotFile(node)) &&
    (showFiles || node.nodeType === DialFileNodeType.FOLDER);

  /*
   * First-load skeleton. It covers the tree's first level while that level
   * loads, in one of two shapes:
   * - no items at all: the skeleton replaces the whole tree;
   * - only the top-level folder(s), expanded but with no children yet (a host
   *   such as DIAL Chat passes its root folder before listing it): the real
   *   root row stays and the skeleton stands in for its children.
   * The host supplies the tree's own loading signal, independently of grid
   * reloads. Loading is checked before emptiness, so the empty state never
   * shows while the items are still on their way.
   */
  const isAwaitingFirstLevel =
    items.length === 0 ||
    (items.some(
      (node) => expandedPaths.has(node.path) && !loadedPaths.has(node.path),
    ) &&
      !items.some((node) => (node.items?.length ?? 0) > 0));
  const {
    showPlaceholder,
    showSkeleton,
    placeholderClassName,
    contentClassName,
  } = useSkeletonTiming(loading && isAwaitingFirstLevel);
  // One tree-level announcement for the first load and for folder loads, so
  // several folders loading at once are announced once.
  const { showSkeleton: showFolderSkeleton } = useSkeletonTiming(
    loadingPaths.size > 0,
  );

  const rows = useMemo(
    () =>
      collectVisibleRows(
        items,
        showPlaceholder
          ? new Set(
              [...expandedPaths].filter(
                (path) =>
                  !items.some(
                    (root) => root.path === path && !loadedPaths.has(path),
                  ),
              ),
            )
          : expandedPaths,
        isNodeVisible,
      ),
    // isNodeVisible only reads the two flags listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      items,
      expandedPaths,
      loadedPaths,
      areHiddenFilesVisible,
      showFiles,
      showPlaceholder,
    ],
  );
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const [focusedPath, setFocusedPath] = useState<string>();

  /*
   * Virtualized mode. It starts once the first-level placeholder is gone:
   * until then the tree holds only its top level, and the placeholder's own
   * timing decides its height.
   */
  const isVirtual = !!virtualized && !showPlaceholder;
  const overscan =
    (typeof virtualized === 'object' ? virtualized.overscan : undefined) ??
    DEFAULT_VIRTUAL_OVERSCAN;
  const virtualRows = useMemo(
    () =>
      isVirtual
        ? collectVirtualRows(
            items,
            expandedPaths,
            isNodeVisible,
            createdFolderPath,
            newFolderDefaultName,
          )
        : [],
    // isNodeVisible only reads the two flags listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      isVirtual,
      items,
      expandedPaths,
      areHiddenFilesVisible,
      showFiles,
      createdFolderPath,
      newFolderDefaultName,
    ],
  );
  const virtualIndexByPath = useMemo(
    () => new Map(virtualRows.map((row, index) => [row.node.path, index])),
    [virtualRows],
  );
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [firstVisibleIndex, setFirstVisibleIndex] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const pendingFocusPathRef = useRef<string>(undefined);

  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    if (!isVirtual || !container) return;
    setViewportHeight(container.clientHeight);
    setFirstVisibleIndex(Math.floor(container.scrollTop / VIRTUAL_ROW_STRIDE));
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() =>
      setViewportHeight(container.clientHeight),
    );
    observer.observe(container);
    return () => observer.disconnect();
  }, [isVirtual]);

  const windowStart = Math.max(0, firstVisibleIndex - overscan);
  const windowEnd = Math.min(
    virtualRows.length,
    firstVisibleIndex +
      Math.ceil(
        (viewportHeight || FALLBACK_VIEWPORT_HEIGHT) / VIRTUAL_ROW_STRIDE,
      ) +
      overscan,
  );

  const handleScroll = () => {
    const container = scrollContainerRef.current;
    if (!isVirtual || !container) return;
    setFirstVisibleIndex(Math.floor(container.scrollTop / VIRTUAL_ROW_STRIDE));
  };

  /* Scrolls the least distance that brings the virtual row into view. */
  const scrollToVirtualRow = (index: number) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const height = container.clientHeight || FALLBACK_VIEWPORT_HEIGHT;
    const top = index * VIRTUAL_ROW_STRIDE;
    const bottom = top + VIRTUAL_ROW_HEIGHT;
    let scrollTop = container.scrollTop;
    if (top < scrollTop) scrollTop = top;
    else if (bottom > scrollTop + height) scrollTop = bottom - height;
    container.scrollTop = scrollTop;
    setFirstVisibleIndex(Math.floor(scrollTop / VIRTUAL_ROW_STRIDE));
  };

  /* A row the keyboard moved to before it was rendered gets focus once it is. */
  useLayoutEffect(() => {
    const path = pendingFocusPathRef.current;
    if (path == null) return;
    const element = rowRefs.current.get(path);
    if (!element) return;
    pendingFocusPathRef.current = undefined;
    element.focus();
  });

  const getDisabledReason = (node: DialFile) =>
    getDisabledTooltip?.(node) || undefined;

  const hasRow = (path: string | undefined) =>
    path != null && rows.some((row) => row.node.path === path);
  /* The one row reachable with Tab: the last focused, else the selected, else the first. */
  const tabbablePath = hasRow(focusedPath)
    ? focusedPath
    : hasRow(selectedPath)
      ? selectedPath
      : rows[0]?.node.path;

  useEffect(() => {
    if (autoFocus && tabbablePath != null) {
      if (isVirtual) focusVirtualRow(tabbablePath);
      else rowRefs.current.get(tabbablePath)?.focus();
    }
    // Focus the initial row once, when the tree mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
   * Clicking a row opens the folder: it selects it and expands a collapsed
   * one, but never collapses an expanded one — only the caret does that.
   */
  const handleFolderClick = (node: DialFile) => {
    if (!getDisabledReason(node)) onItemClick?.(node);
    if (!expandedPaths.has(node.path)) togglePath(node.path);
  };

  /* Focuses a virtual row, rendering it first when it is outside the window. */
  const focusVirtualRow = (path: string) => {
    const element = rowRefs.current.get(path);
    const index = virtualIndexByPath.get(path);
    if (index != null && (index < windowStart || index >= windowEnd)) {
      pendingFocusPathRef.current = path;
      scrollToVirtualRow(index);
      return;
    }
    if (index != null) scrollToVirtualRow(index);
    element?.focus();
  };

  const moveFocusTo = (path: string | undefined) => {
    if (path == null) return;
    setFocusedPath(path);
    if (isVirtual) focusVirtualRow(path);
    else rowRefs.current.get(path)?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    /* Only row keystrokes navigate — a rename input or a row's menu button keeps its own keys. */
    const index = rows.findIndex(
      (row) => rowRefs.current.get(row.node.path) === event.target,
    );
    if (index === -1) return;
    const { node, parentPath } = rows[index];
    const isFolder = node.nodeType === DialFileNodeType.FOLDER;
    const isExpanded = expandedPaths.has(node.path);
    const isRtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const forwardKey = isRtl ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = isRtl ? 'ArrowRight' : 'ArrowLeft';

    switch (event.key) {
      case 'ArrowDown':
        moveFocusTo(rows[index + 1]?.node.path);
        break;
      case 'ArrowUp':
        moveFocusTo(rows[index - 1]?.node.path);
        break;
      case 'Home':
        moveFocusTo(rows[0]?.node.path);
        break;
      case 'End':
        moveFocusTo(rows[rows.length - 1]?.node.path);
        break;
      case forwardKey:
        if (isFolder && !isExpanded) {
          togglePath(node.path);
        } else if (isFolder && rows[index + 1]?.parentPath === node.path) {
          moveFocusTo(rows[index + 1].node.path);
        }
        break;
      case backwardKey:
        if (isFolder && isExpanded) {
          togglePath(node.path);
        } else {
          moveFocusTo(parentPath);
        }
        break;
      case 'Enter':
      case ' ':
        if (isFolder) {
          handleFolderClick(node);
        } else if (!getDisabledReason(node)) {
          onItemClick?.(node);
        }
        break;
      case 'Escape':
        if (!onEscape) return;
        onEscape();
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  /* One row — the treeitem and its menu or tooltip wrapper — without its children. */
  const renderRow = (
    node: DialFile,
    level: number,
    index: number,
    setSize: number,
  ) => {
    const { path, nodeType, name, items } = node;

    const isFolder = nodeType === DialFileNodeType.FOLDER;

    const hasValidItems =
      Array.isArray(items) &&
      items.length > 0 &&
      items.some((n) => n.nodeType === DialFileNodeType.FOLDER || showFiles);

    const isExpanded = expandedPaths.has(path);
    const isSelected = selectedPath === path;
    const isLoading = loadingPaths.has(path);
    const isRenaming =
      renamedPath === path ||
      path === `${createdFolderPath}/${NEW_FOLDER_TEMP_NAME}`;
    const isLoaded = loadedPaths.has(path);
    const isSharedByMe = sharedByMePaths.has(path);
    const isRootFolder =
      rootItemPath && rootItemLabel && path === rootItemPath && isFolder;
    const disabledReason = isRenaming ? undefined : getDisabledReason(node);
    const isDisabled = !!disabledReason;
    const reasonId = `${treeId}-${encodeURIComponent(path)}-reason`;

    const validateHandler =
      onRenameValidate && ((value: string) => onRenameValidate(value, node));
    /*
     * The inline editor shows `onRenameValidate`'s message but commits
     * through these callbacks regardless, so a value the host rejected must
     * never reach them.
     */
    const guardSave = (save?: (value: string) => void) =>
      save &&
      ((value: string) => {
        if (isBlockingValidationError(validateHandler?.(value))) return;
        save(value);
      });

    const selectedClass = isSelected
      ? 'bg-control-accent-alpha-active-subtle'
      : '';

    const menuItems =
      isRootFolder || isDisabled ? [] : (getContextMenuItems?.(node) ?? []);
    const itemActions =
      isRootFolder || isRenaming || isDisabled
        ? null
        : renderItemActions?.(node);
    const isContextMenuButtonShown =
      showContextMenuButton &&
      menuItems.length > 0 &&
      !isRenaming &&
      !isRootFolder;
    const tooltipContent = forbiddenSymbolsRegExp
      ? getForbiddenSymbolsTooltip(
          { name: node.name, isFolder },
          forbiddenSymbolsRegExp,
          forbiddenSymbolsTooltip,
        )
      : undefined;

    const isCaretHidden = isLoaded && !hasValidItems;
    const caretIcon = (
      <IconCaretRightFilled
        {...CARET_ICON_PROPS}
        className={mergeClasses(
          'shrink-0 text-secondary',
          isExpanded && 'rotate-90 transition-all',
          isCaretHidden && 'text-transparent',
        )}
      />
    );

    const itemName = (
      <DialFileManagerItemName
        elementId={`${path}-tree-item`}
        name={isRootFolder ? rootItemLabel : name}
        type={isFolder ? DialItemType.Folder : DialItemType.File}
        loading={isRenaming && isLoading}
        muted={isDisabled}
        hideTooltip={isDisabled}
        shared={isSharedByMe}
        icon={
          hideRootsIcon && level === 0 && isFolder ? <></> : getItemIcon?.(node)
        }
        sharedIndicatorClassName={mergeClasses(
          'group-hover/item:bg-control-accent-alpha-hover-subtle',
          isSelected && 'bg-control-accent-alpha-active-subtle',
        )}
        iconSize={BASE_FILE_MANAGER_ICON_SIZE}
        forbiddenSymbolsRegExp={forbiddenSymbolsRegExp}
        forbiddenSymbolsTooltip={tooltipContent}
        {...(!isRootFolder && {
          searchQuery,
          editing: isRenaming,
          creating: path === `${createdFolderPath}/${NEW_FOLDER_TEMP_NAME}`,
          onSave: guardSave(onRenameSave),
          onCancel: onRenameCancel,
          validate: validateHandler,
          onCreateFolderSave: guardSave(onCreateFolderSave),
          onCreateFolderCancel: onCreateFolderCancel,
        })}
      />
    );

    const row = (
      <div
        ref={(element) => {
          if (element) rowRefs.current.set(path, element);
          else rowRefs.current.delete(path);
        }}
        role="treeitem"
        aria-label={isRootFolder ? rootItemLabel : name}
        aria-level={level + 1}
        aria-posinset={index + 1}
        aria-setsize={setSize}
        aria-expanded={isFolder ? isExpanded : undefined}
        aria-selected={isSelected}
        aria-disabled={isDisabled || undefined}
        aria-describedby={isDisabled ? reasonId : undefined}
        tabIndex={path === tabbablePath ? 0 : -1}
        onFocus={(event) => {
          if (event.target === event.currentTarget) setFocusedPath(path);
        }}
        style={{ paddingLeft: `${level * FOLDER_LEVEL_PADDING}px` }}
        className={mergeClasses(
          'py-1 pr-3 gap-2 dial-small-paragraph-text flex justify-between rounded-full group/item w-full relative',
          !isDisabled && 'hover:bg-control-accent-alpha-hover-subtle',
          'outline-hidden focus-visible:outline focus-visible:outline-focus focus-visible:-outline-offset-1',
          selectedClass,
        )}
      >
        {isDisabled && (
          <span id={reasonId} className="sr-only">
            {disabledReason}
          </span>
        )}
        {!isRenaming && (
          <div
            className="absolute size-full left-0 top-0 z-0"
            onClick={() => handleFolderClick(node)}
          />
        )}
        <div
          className={mergeClasses(
            'relative flex flex-row truncate items-center w-fit h-6 gap-x-1 pl-[5px]',
            isDisabled && 'opacity-75',
          )}
          onClick={() => !isRenaming && handleFolderClick(node)}
        >
          <>
            {isFolder &&
              (selectOnCaretClick ? (
                caretIcon
              ) : (
                <span
                  className={
                    isCaretHidden ? hiddenCaretClassName : caretHitAreaClassName
                  }
                  onClick={(event) => {
                    event.stopPropagation();
                    togglePath(node.path);
                  }}
                >
                  {caretIcon}
                </span>
              ))}
            {/* A file has no caret; keep its slot so file and folder
                        icons on the same level line up. */}
            {!isFolder && (
              <span
                aria-hidden
                className="shrink-0"
                style={{ width: CARET_ICON_PROPS.size }}
              />
            )}
            {/*
             * A loading folder shows a skeleton circle and name bar instead
             * of its icon (or the kit spinner) and name, until its children
             * arrive. The row's `aria-label` keeps the name for assistive
             * technology. A row being renamed keeps its editor, which uses
             * `loading` to lock the input while the rename saves.
             */}
            {isFolder && !isRenaming ? (
              <FolderNameSkeleton
                loading={isLoading}
                iconSize={BASE_FILE_MANAGER_ICON_SIZE}
                name={(isRootFolder ? rootItemLabel : name) ?? ''}
                index={index}
              >
                {itemName}
              </FolderNameSkeleton>
            ) : (
              itemName
            )}
          </>
        </div>

        {(itemActions || isContextMenuButtonShown) && (
          <div className="flex-1 flex justify-end items-center gap-1">
            {itemActions && (
              <div className="relative flex items-center invisible group-hover/item:visible group-focus-within/item:visible">
                {itemActions}
              </div>
            )}
            {isContextMenuButtonShown && (
              <Dropdown
                placement="bottom-start"
                allowedPlacements={['top-start', 'top-end']}
                items={menuItems}
                className="sticky right-0"
              >
                <GhostIconButton
                  size={ElementSize.Small}
                  className="invisible group-hover/item:visible"
                  aria-label={contextMenuButtonLabel}
                  icon={<IconDotsVertical {...FILE_MANAGER_ICON_PROPS} />}
                />
              </Dropdown>
            )}
          </div>
        )}
      </div>
    );

    const rowClassName = 'flex w-full h-[32px] items-center';

    /* A row without menu items skips the Dropdown: with no trigger it
         would hand its popup attributes (`aria-haspopup`,
         `aria-expanded`) to the treeitem, marking a file expandable. */
    let rowContainer: ReactNode;
    if (menuItems.length > 0) {
      rowContainer = (
        <Dropdown
          trigger={[DropdownTrigger.ContextMenu]}
          className="w-full h-[32px]"
          anchorToMouse
          items={menuItems}
        >
          {row}
        </Dropdown>
      );
    } else if (isDisabled) {
      rowContainer = (
        <TooltipContainer placement={TooltipPlacement.Top}>
          <TooltipTrigger className={rowClassName}>{row}</TooltipTrigger>
          <TooltipContent className="text-center">
            {disabledReason}
          </TooltipContent>
        </TooltipContainer>
      );
    } else {
      rowContainer = <div className={rowClassName}>{row}</div>;
    }

    return { rowContainer, isDisabled, isExpanded, isLoaded, isLoading };
  };

  const renderTree = (
    nodes: DialFile[],
    level: number,
    parentNode?: DialFile,
  ) => {
    let newNodes = nodes;
    if (parentNode && parentNode.path === createdFolderPath) {
      newNodes = [
        toNewFolderNode(createdFolderPath, newFolderDefaultName),
        ...nodes,
      ];
    }
    const visibleNodes = newNodes.filter(isNodeVisible);
    return visibleNodes.map((node, index) => {
      const { path, items } = node;
      const isFolder = node.nodeType === DialFileNodeType.FOLDER;
      const { rowContainer, isDisabled, isExpanded, isLoaded, isLoading } =
        renderRow(node, level, index, visibleNodes.length);

      return (
        <div
          key={`${path}-children`}
          className={isDisabled ? 'cursor-default' : 'cursor-pointer'}
        >
          <div className="flex flex-col w-full gap-1">
            {rowContainer}

            {isExpanded &&
              (items || node?.path === createdFolderPath) &&
              (level === 0
                ? /*
                   * While the first-load skeleton stands in for the top level's
                   * children (it stays for its minimum time even when they
                   * arrive sooner), they are held back, then fade in.
                   */
                  (!showPlaceholder || isLoaded) && (
                    <div
                      className={mergeClasses(
                        'flex flex-col gap-1',
                        contentClassName,
                      )}
                    >
                      {renderTree(items || [], level + 1, node)}
                    </div>
                  )
                : renderTree(items || [], level + 1, node))}

            {/* Each expanded root owns its decorative first-level placeholder. */}
            {level === 0 && isExpanded && showPlaceholder && !isLoaded && (
              <div
                aria-hidden="true"
                inert
                style={{ paddingLeft: `${FOLDER_LEVEL_PADDING}px` }}
              >
                <FoldersTreeSkeleton className={placeholderClassName} />
              </div>
            )}

            {/*
             * An expanded folder loading its children shows placeholder rows
             * in their place, unless the first-load skeleton already covers
             * the top level.
             */}
            {isFolder &&
              isExpanded &&
              !(Array.isArray(items) && items.some(isNodeVisible)) &&
              !(level === 0 && showPlaceholder && !isLoaded) && (
                <FolderChildrenSkeleton
                  inset={(level + 1) * FOLDER_LEVEL_PADDING}
                  loading={isLoading}
                />
              )}
          </div>
        </div>
      );
    });
  };

  const renderVirtualTree = () => {
    const tabbableIndex =
      tabbablePath == null ? undefined : virtualIndexByPath.get(tabbablePath);
    /*
     * The roving tabIndex lives on a row; when that row is scrolled out of the
     * window, the tree itself takes the Tab stop and hands focus to the row.
     */
    const isTabbableRowRendered =
      tabbableIndex == null ||
      (tabbableIndex >= windowStart && tabbableIndex < windowEnd);

    return (
      <div
        role="tree"
        aria-label={ariaLabel}
        onKeyDown={handleKeyDown}
        tabIndex={isTabbableRowRendered ? undefined : 0}
        onFocus={(event) => {
          if (event.target === event.currentTarget && tabbablePath != null) {
            focusVirtualRow(tabbablePath);
          }
        }}
        className="flex flex-col gap-1 outline-hidden"
        style={{
          paddingTop: `${windowStart * VIRTUAL_ROW_STRIDE}px`,
          paddingBottom: `${(virtualRows.length - windowEnd) * VIRTUAL_ROW_STRIDE}px`,
        }}
      >
        {virtualRows
          .slice(windowStart, windowEnd)
          .map(({ node, level, index, setSize }) => {
            const { rowContainer, isDisabled } = renderRow(
              node,
              level,
              index,
              setSize,
            );
            return (
              <div
                key={`${node.path}-children`}
                className={isDisabled ? 'cursor-default' : 'cursor-pointer'}
              >
                {rowContainer}
              </div>
            );
          })}
      </div>
    );
  };

  let content: ReactNode;
  if (items.length > 0) {
    content = isVirtual ? (
      renderVirtualTree()
    ) : (
      // Focus lives on the roving-tabIndex rows; the root only routes their keys.
      <div role="tree" aria-label={ariaLabel} onKeyDown={handleKeyDown}>
        {renderTree(items, 0)}
      </div>
    );
  }

  return (
    <div
      ref={scrollContainerRef}
      onScroll={isVirtual ? handleScroll : undefined}
      className="flex-1 size-full overflow-y-auto pb-6"
    >
      {items.length > 0 ? (
        content
      ) : showPlaceholder ? (
        <FoldersTreeSkeleton className={placeholderClassName} />
      ) : (
        <NoDataContent
          title={emptyStateTitle}
          description={emptyStateDescription}
          icon={emptyStateIcon}
        />
      )}
      <LiveRegion visuallyHidden>
        {showSkeleton || showFolderSkeleton ? loadingLabel : ''}
      </LiveRegion>
    </div>
  );
};
