import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { DialFoldersTree, type DialFoldersTreeProps } from './FoldersTree';
import { DialFileNodeType, type DialFile } from '@/models/file';

/* jsdom lays nothing out, so the tree falls back to an 800 px view: 23 rows of 36 px. */
const ROWS_IN_FALLBACK_VIEW = 23;
const ROW_STRIDE = 36;
const CHILD_COUNT = 200;

const folder = (path: string, name: string, items?: DialFile[]): DialFile => ({
  name,
  path,
  folderId: path,
  nodeType: DialFileNodeType.FOLDER,
  ...(items ? { items } : {}),
});

const bigTree: DialFile[] = [
  folder(
    '/root',
    'Root',
    Array.from({ length: CHILD_COUNT }, (_, index) =>
      folder(`/root/f${index}`, `Folder ${index}`, []),
    ),
  ),
];

const renderBigTree = (props: Partial<DialFoldersTreeProps> = {}) =>
  render(
    <DialFoldersTree
      items={bigTree}
      expandedPaths={new Set(['/root'])}
      onExpandedPathsChange={vi.fn()}
      virtualized={{ overscan: 0 }}
      {...props}
    />,
  );

const getScrollContainer = () =>
  screen.getByRole('tree').parentElement as HTMLDivElement;

const scrollToRow = (index: number) => {
  const container = getScrollContainer();
  act(() => {
    container.scrollTop = index * ROW_STRIDE;
    fireEvent.scroll(container);
  });
};

describe('Dial UI Kit :: DialFoldersTree — virtualized', () => {
  test('renders only the rows in view', () => {
    renderBigTree();

    expect(screen.getAllByRole('treeitem')).toHaveLength(ROWS_IN_FALLBACK_VIEW);
    expect(screen.queryByRole('treeitem', { name: 'Folder 100' })).toBeNull();
  });

  test('keeps the ARIA position each row has in the nested tree', () => {
    renderBigTree();

    const row = screen.getByRole('treeitem', { name: 'Folder 3' });
    expect(row).toHaveAttribute('aria-level', '2');
    expect(row).toHaveAttribute('aria-posinset', '4');
    expect(row).toHaveAttribute('aria-setsize', String(CHILD_COUNT));
  });

  test('renders the same rows as the nested tree when they all fit', () => {
    const items: DialFile[] = [
      folder('/root', 'Root', [
        folder('/root/a', 'A', [folder('/root/a/b', 'B', [])]),
        folder('/root/c', 'C', []),
      ]),
    ];
    const expandedPaths = new Set(['/root', '/root/a']);
    const describeRows = () =>
      screen
        .getAllByRole('treeitem')
        .map((row) =>
          [
            row.getAttribute('aria-label'),
            row.getAttribute('aria-level'),
            row.getAttribute('aria-posinset'),
            row.getAttribute('aria-setsize'),
            row.getAttribute('aria-expanded'),
          ].join('|'),
        );

    const { unmount } = render(
      <DialFoldersTree items={items} expandedPaths={expandedPaths} />,
    );
    const nested = describeRows();
    unmount();
    render(
      <DialFoldersTree
        items={items}
        expandedPaths={expandedPaths}
        virtualized
      />,
    );

    expect(describeRows()).toEqual(nested);
  });

  test('renders the rows scrolled into view', () => {
    renderBigTree();

    scrollToRow(100);

    expect(
      screen.getByRole('treeitem', { name: 'Folder 100' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('treeitem', { name: 'Root' })).toBeNull();
  });

  test('reserves the height of the rows outside the view', () => {
    renderBigTree();

    const tree = screen.getByRole('tree');
    const rowsBelow = CHILD_COUNT + 1 - ROWS_IN_FALLBACK_VIEW;
    expect(tree.style.paddingTop).toBe('0px');
    expect(tree.style.paddingBottom).toBe(`${rowsBelow * ROW_STRIDE}px`);
  });

  test('moves focus to a row outside the view with the keyboard', () => {
    renderBigTree();
    const root = screen.getByRole('treeitem', { name: 'Root' });
    act(() => root.focus());

    fireEvent.keyDown(root, { key: 'End' });

    expect(document.activeElement).toBe(
      screen.getByRole('treeitem', { name: `Folder ${CHILD_COUNT - 1}` }),
    );
  });

  test('keeps the tree reachable with Tab when its tabbable row is scrolled away', () => {
    renderBigTree();
    expect(screen.getByRole('tree')).not.toHaveAttribute('tabindex');

    scrollToRow(100);
    const tree = screen.getByRole('tree');
    expect(tree).toHaveAttribute('tabindex', '0');

    act(() => tree.focus());

    expect(document.activeElement).toBe(
      screen.getByRole('treeitem', { name: 'Root' }),
    );
  });

  test('opens a folder on click', () => {
    const onItemClick = vi.fn();
    renderBigTree({ onItemClick });

    fireEvent.click(screen.getByText('Folder 2'));

    expect(onItemClick).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/root/f2' }),
    );
  });

  test('shows the folder being created as a row', () => {
    renderBigTree({
      createdFolderPath: '/root',
      newFolderDefaultName: 'New folder',
    });

    const rows = screen.getAllByRole('treeitem');
    expect(rows[1]).toHaveAttribute('aria-level', '2');
    expect(rows[1]).toHaveAttribute('aria-setsize', String(CHILD_COUNT + 1));
  });
});
