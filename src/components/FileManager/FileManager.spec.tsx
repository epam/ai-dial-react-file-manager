import React, { createRef, type ReactElement } from 'react';
import {
  render,
  screen,
  within,
  waitFor,
  fireEvent,
  act,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { DialFileManager } from './FileManager';
import { itemsMock } from './__mocks__/files';
import type { DialFileManagerActionsRef } from '@/models/file-manager';
import {
  useFileManagerColumns,
  type FileManagerGridContext,
  type UseFileManagerColumnsArgs,
} from './hooks/use-file-manager-columns';
import type { FileManagerGridRow } from './FileManagerContext';
import {
  DialFileManagerActions,
  DialFileManagerTabs,
  FileManagerColumnKey,
  FileUploadValidationErrorReason,
} from '@/types/file-manager';
import { GridSelectionMode } from '@/models/selection-mode';
import {
  DialFileNodeType,
  DialFileResourceType,
  DialFilePermission,
  type DialFile,
} from '@/models/file';
import type { DropdownItem } from '@epam/ai-dial-ui-kit';

interface GridRowLike {
  name?: string;
  path?: string;
}

interface MockColumnDef {
  filter?: boolean;
  floatingFilter?: boolean;
}

interface MockCellClickedEvent<Row extends GridRowLike> {
  colDef: { colId: string };
  data: Row;
}

interface MockAdditionalGridOptions<Row extends GridRowLike> {
  onCellClicked?: (event: MockCellClickedEvent<Row>) => void;
  rowHeight?: number;
}

interface MockGridProps<Row extends GridRowLike> {
  rowData?: Row[];
  getRowId?: (row: Row) => string;
  columnDefs?: MockColumnDef[];
  className?: string;
  additionalGridOptions?: MockAdditionalGridOptions<Row>;
  disabledRowIds?: Set<string>;
  selectedRowIds?: Set<string>;
  onSelectionChange?: (ids: Set<string>, rows: Row[]) => void;
}

const widthBreakpoint = vi.hoisted(() => ({ isBelowBreakpoint: false }));

vi.mock('@/hooks/use-width-breakpoint', async () => {
  const { useRef } = await import('react');
  return {
    useWidthBreakpoint: () => ({
      containerRef: useRef<HTMLElement | null>(null),
      isBelowBreakpoint: widthBreakpoint.isBelowBreakpoint,
    }),
  };
});

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@epam/ai-dial-ui-kit')>();

  const Grid = <Row extends GridRowLike>(props: MockGridProps<Row>) => {
    const {
      rowData,
      getRowId,
      columnDefs,
      className,
      additionalGridOptions,
      disabledRowIds,
      selectedRowIds,
      onSelectionChange,
    } = props;

    const rowsArray: Row[] = rowData ?? [];
    const getId =
      getRowId ?? ((_: Row, index: number): string => String(index));

    const filtersDisabled =
      Array.isArray(columnDefs) &&
      columnDefs.length > 0 &&
      columnDefs.every(
        (col) => col.filter === false && col.floatingFilter === false,
      );

    const clickCell = (row: Row, colId: string): void => {
      const handler = additionalGridOptions?.onCellClicked;
      if (!handler) return;
      handler({ colDef: { colId }, data: row });
    };

    const handleRowClick = (row: Row): void => {
      clickCell(row, 'name');
    };

    const toggleSelection = (row: Row, key: string): void => {
      const next = new Set(selectedRowIds ?? []);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      onSelectionChange?.(next, Array.from(next).length ? [row] : []);
    };

    const rows = rowsArray.map((row, index) => {
      const key = getId(row, index);
      const label = row.name ?? row.path ?? String(index);
      const isDisabled = disabledRowIds?.has(key) ?? false;
      const isSelected = selectedRowIds?.has(key) ?? false;

      return (
        <tr
          key={key}
          className="ag-row"
          aria-selected={isSelected}
          data-disabled={isDisabled || undefined}
          ref={(el: HTMLTableRowElement | null) => {
            if (el) el.setAttribute('row-id', key);
          }}
          onClick={() => handleRowClick(row)}
        >
          <td>
            <input
              type="checkbox"
              aria-label={`Select ${label}`}
              checked={isSelected}
              readOnly
              onClick={(event) => {
                event.stopPropagation();
                toggleSelection(row, key);
                clickCell(row, actual.GRID_SELECTION_COLUMN_ID);
              }}
            />
          </td>
          <td>{label}</td>
        </tr>
      );
    });

    return (
      <div
        className={className}
        role={'grid'}
        aria-label="File Manager Grid View"
      >
        <table role="table" data-row-height={additionalGridOptions?.rowHeight}>
          {!filtersDisabled && (
            <thead>
              <tr>
                <th>
                  <input aria-label="column filter" />
                </th>
              </tr>
            </thead>
          )}
          <tbody className="ag-center-cols-container">{rows}</tbody>
        </table>
      </div>
    );
  };

  const TooltipContainer = ({
    children,
  }: {
    children: React.ReactNode;
    open?: boolean;
    placement?: string;
  }) => <>{children}</>;

  const TooltipTrigger = ({
    children,
  }: {
    children: React.ReactNode;
    asChild?: boolean;
  }) => <>{children}</>;

  const TooltipContent = ({
    children,
    className,
  }: {
    children: React.ReactNode;
    className?: string;
  }) => (
    <div
      role="tooltip"
      data-testid="disabled-row-tooltip"
      className={className}
    >
      {children}
    </div>
  );

  const ButtonDropdown = ({
    label,
    items,
    disabled,
  }: {
    label?: string;
    items: DropdownItem[];
    disabled?: boolean;
  }) => (
    <div data-testid="mock-button-dropdown">
      <button disabled={disabled}>{label}</button>
      {items.map((item) => (
        <button
          key={item.key}
          data-testid={`action-${item.key}`}
          onClick={() =>
            item.onClick?.({
              key: item.key,
              domEvent: {} as React.MouseEvent,
            })
          }
        >
          {item.label}
        </button>
      ))}
    </div>
  );

  return {
    ...actual,
    ButtonDropdown,
    Grid,
    TooltipContainer,
    TooltipContent,
    TooltipTrigger,
  };
});

const renderWithinSizedShell = (ui: ReactElement) =>
  render(<div style={{ height: 640, width: 1100 }}>{ui}</div>);

const getGridRegion = () =>
  screen.getByRole('region', { name: 'File Manager Grid View' });

const waitForGridTable = async (): Promise<HTMLElement> => {
  const grid = getGridRegion();
  await within(grid).findByRole('table', undefined, { timeout: 5000 });
  return grid;
};

const findInGridByRowText = async (text: string | RegExp): Promise<Element> => {
  const grid = await waitForGridTable();
  const matcher =
    typeof text === 'string'
      ? (value: string): boolean => value.includes(text)
      : (value: string): boolean => text.test(value);

  let found: Element | null = null;

  await waitFor(
    () => {
      const rows = grid.querySelectorAll('.ag-center-cols-container .ag-row');
      found =
        Array.from(rows).find((row) =>
          matcher((row.textContent ?? '').trim()),
        ) ?? null;
      if (found === null) {
        throw new Error('Row not rendered yet');
      }
    },
    { timeout: 5000 },
  );

  if (found === null) {
    throw new Error('Row not found');
  }

  return found;
};

const queryAllInGridByRowText = async (
  text: string | RegExp,
): Promise<Element[]> => {
  const grid = await waitForGridTable();
  const matcher =
    typeof text === 'string'
      ? (value: string): boolean => value.includes(text)
      : (value: string): boolean => text.test(value);
  const rows = grid.querySelectorAll('.ag-center-cols-container .ag-row');
  return Array.from(rows).filter((row) =>
    matcher((row.textContent ?? '').trim()),
  );
};

const disabledRowItems: DialFile[] = [
  {
    id: 'dr-root',
    name: 'Files',
    path: 'Files',
    parentPath: '',
    nodeType: DialFileNodeType.FOLDER,
    folderId: 'dr-root',
    updatedAt: '2025-01-01',
    items: [
      {
        id: 'dr-svg',
        name: 'icon.svg',
        path: 'Files/icon.svg',
        parentPath: 'Files',
        nodeType: DialFileNodeType.ITEM,
        resourceType: DialFileResourceType.FILE,
        extension: 'svg',
        contentType: 'image/svg+xml',
        folderId: 'dr-root',
        updatedAt: '2025-01-01',
        contentLength: 1024,
        permissions: [DialFilePermission.READ],
      },
      {
        id: 'dr-pdf',
        name: 'report.pdf',
        path: 'Files/report.pdf',
        parentPath: 'Files',
        nodeType: DialFileNodeType.ITEM,
        resourceType: DialFileResourceType.FILE,
        extension: 'pdf',
        contentType: 'application/pdf',
        folderId: 'dr-root',
        updatedAt: '2025-01-01',
        contentLength: 1024,
        permissions: [DialFilePermission.READ],
      },
      {
        id: 'dr-big',
        name: 'large.svg',
        path: 'Files/large.svg',
        parentPath: 'Files',
        nodeType: DialFileNodeType.ITEM,
        resourceType: DialFileResourceType.FILE,
        extension: 'svg',
        contentType: 'image/svg+xml',
        folderId: 'dr-root',
        updatedAt: '2025-01-01',
        contentLength: 10 * 1024 * 1024, // 10 MB
        permissions: [DialFilePermission.READ],
      },
    ],
  },
];

const hoverRowByRowText = async (rowText: string) => {
  const row = await findInGridByRowText(rowText);
  const cell = row.querySelector('td')!;
  fireEvent.mouseMove(cell);
};

const expectNoDisabledTooltip = () => {
  expect(screen.queryByText(/Unsupported file type/)).not.toBeInTheDocument();
  expect(screen.queryByText(/File is too large/)).not.toBeInTheDocument();
};

describe('Dial UI Kit :: FileManager', () => {
  test('search scans descendants; "svg" lists SVG folder and *.svg files but NOT "24px" in the grid', async () => {
    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        path="/All files/Design/Icons"
        treeOptions={{
          expandedPaths: new Set([
            '/All files',
            '/All files/Design',
            '/All files/Design/Icons',
            '/All files/Design/Icons/SVG',
          ]),
          showFiles: true,
        }}
        navigationPanelOptions={{ searchable: true }}
      />,
    );

    const searchRegion = screen.getByRole('search', { name: 'Search' });
    const searchInput = within(searchRegion).getByRole('textbox');
    await userEvent.clear(searchInput);
    await userEvent.type(searchInput, 'svg');

    expect(await findInGridByRowText('SVG')).toBeInTheDocument();
    expect(await findInGridByRowText('alert.svg')).toBeInTheDocument();
    expect(await findInGridByRowText('settings.svg')).toBeInTheDocument();

    expect((await queryAllInGridByRowText('24px')).length).toBe(0);
  });

  test('breadcrumb navigation updates grid to show parent folder children', async () => {
    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        defaultPath="/All files/Design/Icons/SVG/24px"
        treeOptions={{
          expandedPaths: new Set([
            'All files',
            'All files/Design',
            'All files/Design/Icons',
            'All files/Design/Icons/SVG',
            'All files/Design/Icons/SVG/24px',
          ]),
          showFiles: true,
        }}
        navigationPanelOptions={{ searchable: true }}
      />,
    );

    const iconsCrumb = screen.getByRole('link', { name: 'SVG' });
    await userEvent.click(iconsCrumb);

    expect(await findInGridByRowText('24px')).toBeInTheDocument();
    expect((await queryAllInGridByRowText('alert.svg')).length).toBe(0);
  });

  test('passes treeOptions.virtualized to the folders tree', () => {
    const treeOptions = {
      expandedPaths: new Set(['All files', 'All files/Design']),
    };
    const { rerender } = renderWithinSizedShell(
      <DialFileManager items={itemsMock} treeOptions={treeOptions} />,
    );
    const nestedTree = screen.getByRole('tree', { name: 'Folders' });
    expect(nestedTree.style.paddingTop).toBe('');

    rerender(
      <div style={{ height: 640, width: 1100 }}>
        <DialFileManager
          items={itemsMock}
          treeOptions={{ ...treeOptions, virtualized: true }}
        />
      </div>,
    );

    const tree = screen.getByRole('tree', { name: 'Folders' });
    expect(tree.style.paddingTop).toBe('0px');
    expect(
      within(tree).getByRole('treeitem', { name: 'Design' }),
    ).toBeInTheDocument();
  });

  test('clicking a node in the tree updates the grid contents', async () => {
    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        defaultPath="All files"
        treeOptions={{
          expandedPaths: new Set(['All files', 'All files/Media']),
          showFiles: true,
        }}
      />,
    );

    const videoNode = await screen.findByText('Video', {}, { timeout: 5000 });
    await userEvent.click(videoNode);

    expect(await findInGridByRowText('promo.mp4')).toBeInTheDocument();
  });

  test('clicking a folder row selection checkbox selects it without navigating into the folder', async () => {
    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        defaultPath="All files/Design/Icons"
        gridOptions={{
          selectionMode: GridSelectionMode.MULTIPLE,
          showFiles: true,
        }}
      />,
    );

    const folderRow = await findInGridByRowText('SVG');
    await userEvent.click(
      within(folderRow as HTMLElement).getByRole('checkbox', {
        name: 'Select SVG',
      }),
    );

    /* The listing must stay on the parent folder, so its siblings remain visible. */
    expect(await findInGridByRowText('PNG')).toBeInTheDocument();
    expect(await findInGridByRowText('SVG')).toBeInTheDocument();
    expect((await queryAllInGridByRowText('24px')).length).toBe(0);
  });

  test('clicking a folder name cell still navigates into the folder', async () => {
    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        defaultPath="All files/Design/Icons"
        gridOptions={{
          selectionMode: GridSelectionMode.MULTIPLE,
          showFiles: true,
        }}
      />,
    );

    const folderRow = await findInGridByRowText('SVG');
    await userEvent.click(within(folderRow as HTMLElement).getByText('SVG'));

    expect(await findInGridByRowText('24px')).toBeInTheDocument();
  });

  test('gridOptions.filterable=false disables floating filters in grid header', async () => {
    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        path="/All files/Design/Icons"
        treeOptions={{
          expandedPaths: new Set([
            '/All files',
            '/All files/Design',
            '/All files/Design/Icons',
          ]),
        }}
        gridOptions={{ filterable: false }}
        navigationPanelOptions={{ searchable: true }}
      />,
    );

    const grid = await waitForGridTable();
    const textboxesInsideGrid = within(grid).queryAllByRole('textbox');
    expect(textboxesInsideGrid.length).toBe(0);
  });

  describe('content layout', () => {
    const getFoldersPanel = (name = 'File storage') =>
      screen.getByRole('complementary', { name });

    const tabsMock = [
      { value: DialFileManagerTabs.MyFiles, label: 'My files' },
      { value: DialFileManagerTabs.Shared, label: 'Shared' },
    ];

    test('renders the filter row inside the folders panel, not the toolbar', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          path="/All files"
          treeOptions={{
            header: 'File storage',
            tabs: tabsMock,
            activeTab: DialFileManagerTabs.MyFiles,
            onTabChange: vi.fn(),
          }}
          toolbarOptions={{}}
        />,
      );

      await waitForGridTable();

      const panel = getFoldersPanel();
      // The chip row is named from the panel's own visible heading.
      const chipRow = within(panel).getByRole('group', {
        name: 'File storage',
      });

      expect(
        within(chipRow).getByRole('button', { name: 'My files' }),
      ).toHaveAttribute('aria-pressed', 'true');
      expect(
        within(chipRow).getByRole('button', { name: 'Shared' }),
      ).toHaveAttribute('aria-pressed', 'false');
      // Semibold in every state, not only once selected.
      for (const chip of within(chipRow).getAllByRole('button')) {
        expect(chip).toHaveClass('dial-tiny-semi-text');
      }

      const toolbar = screen.getByRole('toolbar', {
        name: 'File Manager Toolbar',
      });
      expect(within(toolbar).queryByRole('group')).not.toBeInTheDocument();
    });

    test('names the folders panel from its heading', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          path="/All files"
          treeOptions={{ header: 'File storage' }}
        />,
      );

      await waitForGridTable();

      expect(getFoldersPanel()).toBeInTheDocument();
    });

    test('renders the grid container with a shadow by default', async () => {
      renderWithinSizedShell(
        <DialFileManager items={itemsMock} path="/All files" />,
      );

      await waitForGridTable();

      expect(
        screen.getByRole('region', { name: 'File Manager Grid View' }),
      ).toHaveClass('rounded-xl', 'shadow-sm');
    });

    test('merges custom grid container classes with the defaults', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          path="/All files"
          gridOptions={{ containerClassName: 'custom-grid-container' }}
        />,
      );

      await waitForGridTable();

      expect(
        screen.getByRole('region', { name: 'File Manager Grid View' }),
      ).toHaveClass('custom-grid-container', 'rounded-xl', 'shadow-sm');
    });

    test('lets custom grid container classes override matching defaults', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          path="/All files"
          gridOptions={{ containerClassName: 'shadow-none' }}
        />,
      );

      await waitForGridTable();

      const region = screen.getByRole('region', {
        name: 'File Manager Grid View',
      });
      expect(region).toHaveClass('shadow-none');
      expect(region).not.toHaveClass('shadow-sm');
    });

    test('merges custom content classes with the defaults', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          path="/All files"
          contentClassName="pb-0 custom-content"
        />,
      );

      await waitForGridTable();

      const content = screen.getByRole('region', {
        name: 'File Manager Grid View',
      }).parentElement?.parentElement;
      expect(content).toHaveClass('custom-content', 'pb-0', 'flex', 'min-h-0');
      expect(content).not.toHaveClass('pb-4');
    });

    test('merges custom content header classes with the defaults', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          path="/All files"
          contentHeaderClassName="h-10 custom-content-header"
        />,
      );

      await waitForGridTable();

      const header = screen.getByLabelText('navigation-panel').parentElement;
      expect(header).toHaveClass(
        'custom-content-header',
        'h-10',
        'flex',
        'shrink-0',
      );
      expect(header).not.toHaveClass('h-[64px]');
    });

    test('shows the drag-over outline on the rounded grid container', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          path="All files/Design/Icons/SVG/24px"
          onUploadFiles={vi.fn()}
          uploadEnabled
        />,
      );

      await waitForGridTable();

      const region = screen.getByRole('region', {
        name: 'File Manager Grid View',
      });
      expect(region).not.toHaveClass('outline-dashed');

      const dragEnter = new Event('dragenter', { bubbles: true });
      Object.defineProperty(dragEnter, 'dataTransfer', {
        value: { types: ['Files'] },
      });
      act(() => {
        window.dispatchEvent(dragEnter);
      });

      await waitFor(() => {
        expect(region).toHaveClass('outline-dashed', 'outline-primary');
      });
      expect(region).toHaveClass('rounded-xl');
      expect(screen.getByRole('grid')).not.toHaveClass('border-dashed');
    });

    /*
     * jsdom does no layout, so this pins the classes that keep a long folder
     * name from widening the panel when its parent folder is expanded.
     */
    test('keeps the folders panel at a fixed, non-shrinking width', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          path="/All files"
          treeOptions={{ header: 'File storage' }}
        />,
      );

      await waitForGridTable();

      const panel = getFoldersPanel();
      expect(panel).toHaveClass('w-[360px]', 'shrink-0');
      expect(panel).not.toHaveClass('min-w-[360px]');
    });

    test('falls back to a landmark label when the panel has no heading', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          path="/All files"
          treeOptions={{ header: null }}
        />,
      );

      await waitForGridTable();

      expect(
        getFoldersPanel('File Manager Tree Navigation'),
      ).toBeInTheDocument();
    });

    test('names the filter row from tabsAriaLabel when the panel has no heading', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          path="/All files"
          treeOptions={{
            header: null,
            tabs: tabsMock,
            activeTab: DialFileManagerTabs.MyFiles,
            onTabChange: vi.fn(),
          }}
        />,
      );

      await waitForGridTable();

      expect(
        screen.getByRole('group', { name: 'File storage sections' }),
      ).toBeInTheDocument();
    });

    test('reports tab changes through treeOptions.onTabChange', async () => {
      const onTabChange = vi.fn();

      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          path="/All files"
          treeOptions={{
            tabs: tabsMock,
            activeTab: DialFileManagerTabs.MyFiles,
            onTabChange,
          }}
        />,
      );

      await waitForGridTable();

      await userEvent.click(screen.getByRole('button', { name: 'Shared' }));

      expect(onTabChange).toHaveBeenCalledWith(DialFileManagerTabs.Shared);
    });

    describe('compact view', () => {
      beforeEach(() => {
        widthBreakpoint.isBelowBreakpoint = true;
        return () => {
          widthBreakpoint.isBelowBreakpoint = false;
        };
      });

      test('opens the navigation card into the filter row and keeps it open on a section change', async () => {
        const onTabChange = vi.fn();

        renderWithinSizedShell(
          <DialFileManager
            items={itemsMock}
            path="/All files"
            treeOptions={{
              header: 'File storage',
              tabs: tabsMock,
              activeTab: DialFileManagerTabs.MyFiles,
              onTabChange,
            }}
          />,
        );

        await waitForGridTable();

        expect(
          screen.queryByRole('complementary', { name: 'File storage' }),
        ).not.toBeInTheDocument();
        expect(
          screen.queryByRole('group', { name: 'File storage' }),
        ).not.toBeInTheDocument();

        await userEvent.click(
          screen.getByRole('button', { name: 'All files', expanded: false }),
        );

        const chipRow = screen.getByRole('group', { name: 'File storage' });
        expect(
          within(chipRow).getByRole('button', { name: 'My files' }),
        ).toHaveAttribute('aria-pressed', 'true');

        await userEvent.click(
          within(chipRow).getByRole('button', { name: 'Shared' }),
        );

        expect(onTabChange).toHaveBeenCalledWith(DialFileManagerTabs.Shared);
        expect(
          screen.getByRole('button', { name: 'All files', expanded: true }),
        ).toBeInTheDocument();
      });

      test('draws an explicit treeOptions.header as a heading above the compact navigation', async () => {
        renderWithinSizedShell(
          <DialFileManager
            items={itemsMock}
            path="/All files"
            treeOptions={{
              header: 'File storage',
              tabs: tabsMock,
              activeTab: DialFileManagerTabs.MyFiles,
              onTabChange: vi.fn(),
            }}
          />,
        );

        await waitForGridTable();

        const heading = screen.getByRole('heading', {
          level: 1,
          name: 'File storage',
        });
        const navigation = screen.getByRole('button', {
          name: 'All files',
          expanded: false,
        });
        expect(
          heading.compareDocumentPosition(navigation) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      });

      test('draws the default "Files" header in the compact view, as the panel does', async () => {
        renderWithinSizedShell(
          <DialFileManager
            items={itemsMock}
            path="/All files"
            treeOptions={{
              tabs: tabsMock,
              activeTab: DialFileManagerTabs.MyFiles,
              onTabChange: vi.fn(),
            }}
          />,
        );

        await waitForGridTable();

        expect(
          screen.getByRole('heading', { level: 1, name: 'Files' }),
        ).toBeInTheDocument();
      });

      test('does not draw a heading in the compact view when the host header is null', async () => {
        renderWithinSizedShell(
          <DialFileManager
            items={itemsMock}
            path="/All files"
            treeOptions={{ header: null }}
          />,
        );

        await waitForGridTable();

        expect(
          screen.queryByRole('heading', { level: 1 }),
        ).not.toBeInTheDocument();
      });

      test('names the compact filter row from tabsAriaLabel when the header is not text', async () => {
        renderWithinSizedShell(
          <DialFileManager
            items={itemsMock}
            path="/All files"
            treeOptions={{
              header: <span>File storage</span>,
              tabs: tabsMock,
              activeTab: DialFileManagerTabs.MyFiles,
              onTabChange: vi.fn(),
            }}
          />,
        );

        await waitForGridTable();
        await userEvent.click(
          screen.getByRole('button', { name: 'All files', expanded: false }),
        );

        expect(
          screen.getByRole('group', { name: 'File storage sections' }),
        ).toBeInTheDocument();
      });

      test('gives grid rows the taller compact height', async () => {
        renderWithinSizedShell(
          <DialFileManager items={itemsMock} path="/All files" />,
        );

        const grid = await waitForGridTable();

        expect(within(grid).getByRole('table')).toHaveAttribute(
          'data-row-height',
          '68',
        );
      });

      test('keeps the default row height outside the compact view', async () => {
        widthBreakpoint.isBelowBreakpoint = false;
        renderWithinSizedShell(
          <DialFileManager items={itemsMock} path="/All files" />,
        );

        const grid = await waitForGridTable();

        expect(within(grid).getByRole('table')).toHaveAttribute(
          'data-row-height',
          '44',
        );
      });

      test('takes the grid out of view while the navigation card is open', async () => {
        renderWithinSizedShell(
          <DialFileManager items={itemsMock} path="/All files" />,
        );

        await waitForGridTable();
        const gridRegion = screen.getByRole('region', {
          name: 'File Manager Grid View',
        });
        expect(gridRegion).not.toHaveClass('invisible');

        await userEvent.click(
          screen.getByRole('button', { name: 'All files', expanded: false }),
        );

        expect(gridRegion).toHaveClass('invisible');
        expect(
          screen.getByRole('search', { name: 'Search' }),
        ).toBeInTheDocument();
      });

      test('lets sortOptions override the compact default', async () => {
        renderWithinSizedShell(
          <DialFileManager
            items={itemsMock}
            path="/All files"
            sortOptions={{ iconOnly: false, showLabel: true }}
          />,
        );

        await waitForGridTable();

        expect(screen.getByRole('button', { name: 'Sort' })).toHaveTextContent(
          'Sort',
        );
      });

      test('names the navigation card after the active section while no folder is loaded', async () => {
        renderWithinSizedShell(
          <DialFileManager
            items={[]}
            treeOptions={{
              tabs: tabsMock,
              activeTab: DialFileManagerTabs.Shared,
              onTabChange: vi.fn(),
            }}
          />,
        );

        expect(
          await screen.findByRole('button', {
            name: 'Shared',
            expanded: false,
          }),
        ).toBeInTheDocument();
      });

      test('closes the navigation card on Escape and returns focus to it', async () => {
        renderWithinSizedShell(
          <DialFileManager items={itemsMock} path="/All files" />,
        );

        await waitForGridTable();
        await userEvent.click(
          screen.getByRole('button', { name: 'All files', expanded: false }),
        );
        within(screen.getByRole('tree'))
          .getByRole('treeitem', { name: 'All files' })
          .focus();
        await userEvent.keyboard('{Escape}');

        const trigger = screen.getByRole('button', {
          name: 'All files',
          expanded: false,
        });
        expect(trigger).toHaveFocus();
      });

      test('returns focus to the navigation card once a folder is picked from the keyboard', async () => {
        renderWithinSizedShell(
          <DialFileManager items={itemsMock} path="/All files" />,
        );

        await waitForGridTable();
        await userEvent.click(
          screen.getByRole('button', { name: 'All files', expanded: false }),
        );
        within(screen.getByRole('tree'))
          .getByRole('treeitem', { name: 'All files' })
          .focus();
        await userEvent.keyboard('{Enter}');

        expect(
          screen.getByRole('button', { name: 'All files', expanded: false }),
        ).toHaveFocus();
      });

      test('lets treeOptions.selectOnCaretClick override the compact default', async () => {
        renderWithinSizedShell(
          <DialFileManager
            items={itemsMock}
            path="/All files"
            treeOptions={{ selectOnCaretClick: true }}
          />,
        );

        await waitForGridTable();
        await userEvent.click(
          screen.getByRole('button', { name: 'All files', expanded: false }),
        );

        const rootRow = within(screen.getByRole('tree')).getByRole('treeitem', {
          name: 'All files',
        });
        await userEvent.click(rootRow.querySelector('svg')!);

        expect(
          screen.getByRole('button', { name: 'All files', expanded: false }),
        ).toBeInTheDocument();
      });

      test('keeps the navigation card open while a folder is expanded from its caret', async () => {
        renderWithinSizedShell(
          <DialFileManager items={itemsMock} path="/All files" />,
        );

        await waitForGridTable();
        await userEvent.click(
          screen.getByRole('button', { name: 'All files', expanded: false }),
        );

        const rootRow = within(screen.getByRole('tree')).getByRole('treeitem', {
          name: 'All files',
        });
        const wasExpanded = rootRow.getAttribute('aria-expanded');
        // The caret is a decorative icon with no role of its own.
        await userEvent.click(rootRow.querySelector('svg')!);

        expect(rootRow.getAttribute('aria-expanded')).not.toBe(wasExpanded);
        expect(
          screen.getByRole('button', { name: 'All files', expanded: true }),
        ).toBeInTheDocument();
      });

      describe('toolbar menus', () => {
        const writableItems: DialFile[] = [
          {
            name: 'My files',
            path: '/My files',
            folderId: 'root',
            nodeType: DialFileNodeType.FOLDER,
            permissions: [DialFilePermission.READ, DialFilePermission.WRITE],
            items: [
              {
                name: 'notes.txt',
                path: '/My files/notes.txt',
                folderId: 'root',
                nodeType: DialFileNodeType.ITEM,
              },
            ],
          },
        ];

        const openCard = async () => {
          renderWithinSizedShell(
            <DialFileManager
              items={writableItems}
              path="/My files"
              toolbarOptions={{
                newActions: { newFolder: { label: 'New Folder' } },
              }}
              onCreateFolder={vi.fn()}
            />,
          );
          await waitForGridTable();
          await userEvent.click(
            screen.getByRole('button', { name: 'My files', expanded: false }),
          );
        };

        const expectCardOpen = (isOpen: boolean) =>
          expect(
            screen.getByRole('button', { name: 'My files', expanded: isOpen }),
          ).toBeInTheDocument();

        test('closes the card once Show hidden files is picked, not when the menu opens', async () => {
          await openCard();

          await userEvent.click(
            screen.getByRole('button', { name: 'More actions' }),
          );
          expectCardOpen(true);

          await userEvent.click(
            await screen.findByRole('menuitem', { name: 'Show hidden files' }),
          );
          expectCardOpen(false);
        });

        test('closes the card once a sort is picked, not when the menu opens', async () => {
          await openCard();

          await userEvent.click(screen.getByRole('button', { name: 'Sort' }));
          expectCardOpen(true);

          await userEvent.click(
            await screen.findByRole('menuitemradio', { name: 'Size' }),
          );
          expectCardOpen(false);
        });

        test('closes the card once New Folder is picked, not when the menu opens', async () => {
          await openCard();

          await userEvent.click(screen.getByRole('button', { name: 'Add' }));
          expectCardOpen(true);

          await userEvent.click(
            await screen.findByRole('menuitem', { name: 'New Folder' }),
          );
          expectCardOpen(false);
        });
      });

      test('closes the navigation card once a search query is typed', async () => {
        renderWithinSizedShell(
          <DialFileManager
            items={itemsMock}
            path="/All files"
            navigationPanelOptions={{ searchable: true }}
          />,
        );

        await waitForGridTable();
        await userEvent.click(
          screen.getByRole('button', { name: 'All files', expanded: false }),
        );
        await userEvent.type(
          within(screen.getByRole('search', { name: 'Search' })).getByRole(
            'textbox',
          ),
          'svg',
        );

        expect(
          screen.getByRole('button', { name: 'All files', expanded: false }),
        ).toBeInTheDocument();
        expect(
          screen.getByRole('region', { name: 'File Manager Grid View' }),
        ).not.toHaveClass('invisible');
      });

      test('moves the toolbar into the search row after the search field', async () => {
        renderWithinSizedShell(
          <DialFileManager
            items={itemsMock}
            path="/All files"
            navigationPanelOptions={{ searchable: true }}
            toolbarOptions={{}}
          />,
        );

        await waitForGridTable();

        const toolbar = screen.getByRole('toolbar', {
          name: 'File Manager Toolbar',
        });
        const searchInput = within(
          screen.getByRole('search', { name: 'Search' }),
        ).getByRole('textbox');

        expect(
          within(toolbar)
            .getAllByRole('button')
            .map((button) => button.getAttribute('aria-label')),
        ).toEqual(['More actions', 'Sort']);
        expect(within(toolbar).queryByRole('switch')).not.toBeInTheDocument();
        expect(
          searchInput.compareDocumentPosition(toolbar) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      });

      test('keeps the icon-only sort beside the toolbar outside the compact view', async () => {
        widthBreakpoint.isBelowBreakpoint = false;

        renderWithinSizedShell(
          <DialFileManager
            items={itemsMock}
            path="/All files"
            navigationPanelOptions={{ searchable: true }}
            toolbarOptions={{}}
          />,
        );

        await waitForGridTable();

        const toolbar = screen.getByRole('toolbar', {
          name: 'File Manager Toolbar',
        });

        expect(within(toolbar).getByRole('switch')).toBeInTheDocument();
        expect(
          within(toolbar).queryByRole('button', { name: 'Sort' }),
        ).not.toBeInTheDocument();
        expect(
          screen.getByRole('button', { name: 'Sort' }),
        ).not.toHaveTextContent('Sort');
      });

      test('renders host additionalButtons before the sort in the compact toolbar', async () => {
        renderWithinSizedShell(
          <DialFileManager
            items={itemsMock}
            path="/All files"
            navigationPanelOptions={{ searchable: true }}
            toolbarOptions={{
              additionalButtons: <button type="button">Reset filters</button>,
            }}
          />,
        );

        await waitForGridTable();

        const toolbar = screen.getByRole('toolbar', {
          name: 'File Manager Toolbar',
        });

        expect(
          within(toolbar)
            .getAllByRole('button')
            .map(
              (button) =>
                button.getAttribute('aria-label') ?? button.textContent,
            ),
        ).toEqual(['More actions', 'Reset filters', 'Sort']);
      });

      test('renders host additionalButtons in the toolbar outside the compact view', async () => {
        widthBreakpoint.isBelowBreakpoint = false;

        renderWithinSizedShell(
          <DialFileManager
            items={itemsMock}
            path="/All files"
            navigationPanelOptions={{ searchable: true }}
            toolbarOptions={{
              additionalButtons: <button type="button">Reset filters</button>,
            }}
          />,
        );

        await waitForGridTable();

        const toolbar = screen.getByRole('toolbar', {
          name: 'File Manager Toolbar',
        });

        expect(
          within(toolbar).getByRole('button', { name: 'Reset filters' }),
        ).toBeInTheDocument();
      });

      describe('with several roots', () => {
        const makeRoot = (name: string, childName: string): DialFile => ({
          name,
          path: `/${name}`,
          folderId: name,
          nodeType: DialFileNodeType.FOLDER,
          items: [
            {
              name: childName,
              path: `/${name}/${childName}`,
              folderId: name,
              nodeType: DialFileNodeType.ITEM,
            },
          ],
        });
        const rootsMock = [
          makeRoot('My files', 'mine.txt'),
          makeRoot('Shared', 'theirs.txt'),
        ];
        const allTabsMock = [
          { value: DialFileManagerTabs.All, label: 'All' },
          ...tabsMock,
        ];

        const ControlledRoots = ({
          initialPath = '/My files',
          activeTab = DialFileManagerTabs.All,
        }: {
          initialPath?: string;
          activeTab?: DialFileManagerTabs;
        }): ReactElement => {
          const [path, setPath] = React.useState<string | undefined>(
            initialPath,
          );
          return (
            <DialFileManager
              items={rootsMock}
              path={path}
              onPathChange={setPath}
              treeOptions={{
                header: 'File storage',
                tabs: allTabsMock,
                activeTab,
                onTabChange: vi.fn(),
              }}
            />
          );
        };

        test('opens on the current root and names it on the navigation card', async () => {
          renderWithinSizedShell(<ControlledRoots />);

          const grid = await waitForGridTable();

          expect(within(grid).getByText('mine.txt')).toBeInTheDocument();
          expect(
            screen.getByRole('button', { name: 'My files', expanded: false }),
          ).toBeInTheDocument();
          expect(
            screen.queryByRole('navigation', { name: 'Breadcrumb' }),
          ).not.toBeInTheDocument();
        });

        test('picks another root from the card tree and closes the card', async () => {
          renderWithinSizedShell(<ControlledRoots />);

          const grid = await waitForGridTable();
          await userEvent.click(
            screen.getByRole('button', { name: 'My files', expanded: false }),
          );
          await userEvent.click(
            within(screen.getByRole('tree')).getByText('Shared'),
          );

          expect(
            await within(grid).findByText('theirs.txt'),
          ).toBeInTheDocument();
          expect(screen.queryByRole('tree')).not.toBeInTheDocument();
          expect(
            screen.getByRole('button', { name: 'Shared', expanded: false }),
          ).toBeInTheDocument();
        });

        test('keeps the wide view on the current root', async () => {
          widthBreakpoint.isBelowBreakpoint = false;
          renderWithinSizedShell(<ControlledRoots />);

          const grid = await waitForGridTable();

          expect(within(grid).getByText('mine.txt')).toBeInTheDocument();
          expect(within(grid).queryByText('Shared')).not.toBeInTheDocument();
        });
      });
    });

    test('renders no filter row when treeOptions carries no tabs', async () => {
      renderWithinSizedShell(
        <DialFileManager items={itemsMock} path="/All files" />,
      );

      await waitForGridTable();

      expect(screen.queryByRole('group')).not.toBeInTheDocument();
    });

    test('renders the search field above the grid rather than inside it', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          path="/All files"
          navigationPanelOptions={{ searchable: true }}
        />,
      );

      const grid = await waitForGridTable();

      const search = screen.getByRole('search', { name: 'Search' });
      expect(search).toBeInTheDocument();
      expect(grid.contains(search)).toBe(false);
    });

    /*
     * The bulk bar used to take the header's place. It floats over the grid
     * now, so the breadcrumbs and the header actions survive a selection.
     */
    test('hides the bulk actions toolbar while a search has no results', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          path="/All files"
          selectedPaths={new Set(['/All files/Design'])}
          navigationPanelOptions={{ searchable: true }}
          bulkActionsToolbarOptions={{
            getSelectionLabel: () => 'selected',
            actionLabels: { download: 'Download', delete: 'Delete' },
          }}
        />,
      );

      await waitForGridTable();
      expect(
        screen.getByRole('toolbar', { name: 'File bulk actions' }),
      ).toBeInTheDocument();

      const searchRegion = screen.getByRole('search', { name: 'Search' });
      await userEvent.type(
        within(searchRegion).getByRole('textbox'),
        'no-such-file-xyz',
      );

      expect(await screen.findByText('No data')).toBeInTheDocument();
      expect(
        screen.queryByRole('toolbar', { name: 'File bulk actions' }),
      ).not.toBeInTheDocument();
    });

    test('docks the bulk actions toolbar over the bottom of the file manager in the compact view', async () => {
      widthBreakpoint.isBelowBreakpoint = true;

      try {
        const SelectionHarness = () => {
          const [selectedPaths, setSelectedPaths] = React.useState(
            () => new Set(['All files/Design']),
          );

          return (
            <DialFileManager
              items={itemsMock}
              path="All files"
              selectedPaths={selectedPaths}
              onSelectedPathsChange={setSelectedPaths}
              gridOptions={{ className: 'host-grid' }}
              bulkActionsToolbarOptions={{
                getSelectionLabel: (count) =>
                  `item${count === 1 ? '' : 's'} selected`,
                actionLabels: { download: 'Download', delete: 'Delete' },
              }}
            />
          );
        };

        const { container } = renderWithinSizedShell(<SelectionHarness />);

        await waitForGridTable();

        const toolbar = screen.getByRole('toolbar', {
          name: 'File bulk actions',
        });
        expect(
          container.querySelector('section')?.lastElementChild,
        ).toContainElement(toolbar);
        expect(screen.getByRole('grid')).toHaveClass(
          'host-grid',
          '[&_.ag-body-viewport]:pb-16',
        );
        expect(
          within(toolbar).getByRole('button', { name: 'Clear selection' }),
        ).toBeInTheDocument();
        expect(within(toolbar).getByText('item selected')).toHaveClass(
          'sr-only',
        );

        await userEvent.click(
          within(toolbar).getByRole('button', { name: 'Clear selection' }),
        );
        expect(screen.getByRole('grid')).not.toHaveClass(
          '[&_.ag-body-viewport]:pb-16',
        );
      } finally {
        widthBreakpoint.isBelowBreakpoint = false;
      }
    });

    test('keeps the content header while a selection is live', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          path="/All files"
          selectedPaths={new Set(['/All files/Design'])}
          toolbarOptions={{}}
          bulkActionsToolbarOptions={{
            getSelectionLabel: (count) =>
              `item${count === 1 ? '' : 's'} selected`,
            actionLabels: { download: 'Download', delete: 'Delete' },
          }}
        />,
      );

      await waitForGridTable();

      expect(
        screen.getByRole('toolbar', { name: 'File bulk actions' }),
      ).toBeInTheDocument();
      expect(screen.getByText('1')).toBeInTheDocument();
      expect(screen.getByText('item selected')).toBeInTheDocument();

      expect(
        screen.getByRole('toolbar', { name: 'File Manager Toolbar' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('navigation', { name: 'Breadcrumb' }),
      ).toBeInTheDocument();
    });
  });

  test('actionsRef.createFolder adds a new row to the grid', async () => {
    const actionsRef = createRef<DialFileManagerActionsRef>();

    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        path="/All files"
        actionsRef={actionsRef}
        treeOptions={{
          expandedPaths: new Set(['/All files']),
          showFiles: true,
        }}
      />,
    );

    const rowsBefore = screen.getAllByRole('row').length;

    expect(actionsRef.current).not.toBeNull();
    expect(typeof actionsRef.current?.createFolder).toBe('function');
    actionsRef.current?.createFolder();

    await waitFor(() => {
      const rowsAfter = screen.getAllByRole('row').length;
      expect(rowsAfter).toBe(rowsBefore + 1);
    });
  });

  test('shows My Files empty state when My Files tab active', async () => {
    renderWithinSizedShell(
      <DialFileManager
        items={[]}
        toolbarOptions={{
          tabs: [
            { id: 'my_files', label: 'My Files' },
            { id: 'shared', label: 'Shared with Me' },
            { id: 'organization', label: 'Organization' },
          ],
          activeTab: 'my_files',
        }}
      />,
    );

    expect(screen.getByText('This folder is empty')).toBeInTheDocument();
  });

  test('custom title + description override default empty state for active tab', async () => {
    renderWithinSizedShell(
      <DialFileManager
        items={[]}
        emptyStateTitle="Custom title goes here"
        emptyStateDescription="Custom description text"
        toolbarOptions={{
          tabs: [
            { id: 'my_files', label: 'My Files' },
            { id: 'shared', label: 'Shared with Me' },
            { id: 'organization', label: 'Organization' },
          ],
          activeTab: 'my_files',
        }}
      />,
    );

    expect(screen.getByText('Custom title goes here')).toBeInTheDocument();
    expect(screen.getByText('Custom description text')).toBeInTheDocument();

    expect(screen.queryByText('This folder is empty')).not.toBeInTheDocument();
  });

  describe('disabled-row tooltips', () => {
    test('file exceeding maxSelectableFileSize shows size tooltip', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={disabledRowItems}
          path="Files"
          maxSelectableFileSize={5 * 1024 * 1024}
        />,
      );

      await hoverRowByRowText('large.svg');

      await waitFor(() => {
        expect(
          screen.getByText(/File is too large\. Maximum size: .+/),
        ).toBeInTheDocument();
      });
    });

    test('accepted file does NOT show disabled tooltip', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={disabledRowItems}
          path="Files"
          allowedFileTypes={['image/svg+xml']}
          maxSelectableFileSize={5 * 1024 * 1024}
        />,
      );

      await hoverRowByRowText('icon.svg');

      await waitFor(() => {
        expectNoDisabledTooltip();
      });
    });

    test('custom getDisabledTooltip overrides default text', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={disabledRowItems}
          path="Files"
          allowedFileTypes={['image/svg+xml']}
          getDisabledTooltip={(file) =>
            file.contentType === 'application/pdf'
              ? 'PDF files are not allowed'
              : undefined
          }
        />,
      );

      await hoverRowByRowText('report.pdf');

      await waitFor(() => {
        expect(
          screen.getByText('PDF files are not allowed'),
        ).toBeInTheDocument();
      });
    });

    test('custom unsupportedFileTypeTooltip overrides default', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={disabledRowItems}
          path="Files"
          allowedFileTypes={['image/svg+xml']}
          unsupportedFileTypeTooltip="Wrong file type"
        />,
      );

      await hoverRowByRowText('report.pdf');

      await waitFor(() => {
        expect(screen.getByText('Wrong file type')).toBeInTheDocument();
      });

      expect(
        screen.queryByText(/Unsupported file type\. Supported types/),
      ).not.toBeInTheDocument();
    });

    test('custom fileTooLargeTooltip overrides default', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={disabledRowItems}
          path="Files"
          maxSelectableFileSize={5 * 1024 * 1024}
          fileTooLargeTooltip="File exceeds limit"
        />,
      );

      await hoverRowByRowText('large.svg');

      await waitFor(() => {
        expect(screen.getByText('File exceeds limit')).toBeInTheDocument();
      });

      expect(
        screen.queryByText(/File is too large\. Maximum size/),
      ).not.toBeInTheDocument();
    });

    test('tooltip disappears on scroll', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={disabledRowItems}
          path="Files"
          allowedFileTypes={['image/*']}
        />,
      );

      await hoverRowByRowText('report.pdf');

      await waitFor(() => {
        expect(
          screen.getByText('Unsupported file type. Supported types: images.'),
        ).toBeInTheDocument();
      });

      fireEvent.scroll(window);

      await waitFor(() => {
        expect(
          screen.queryByText('Unsupported file type. Supported types: images.'),
        ).not.toBeInTheDocument();
      });
    });

    test('switching from one disabled row to another updates tooltip', async () => {
      renderWithinSizedShell(
        <DialFileManager
          items={disabledRowItems}
          path="Files"
          allowedFileTypes={['image/svg+xml']}
          maxSelectableFileSize={5 * 1024 * 1024}
          unsupportedFileTypeTooltip="Wrong type"
          fileTooLargeTooltip="Too large"
        />,
      );

      await hoverRowByRowText('report.pdf');

      await waitFor(() => {
        expect(screen.getByText('Wrong type')).toBeInTheDocument();
      });

      await hoverRowByRowText('large.svg');

      await waitFor(() => {
        expect(screen.getByText('Too large')).toBeInTheDocument();
        expect(screen.queryByText('Wrong type')).not.toBeInTheDocument();
      });
    });
  });

  test('search does NOT show files from hidden folders when hidden files toggle is off', async () => {
    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        defaultPath="All files"
        showHiddenFiles={false}
        treeOptions={{
          expandedPaths: new Set([
            'All files',
            'All files/Design',
            'All files/Design/Icons',
            'All files/Design/Icons/SVG',
            'All files/Design/Icons/SVG/24px',
          ]),
        }}
        navigationPanelOptions={{ searchable: true }}
      />,
    );

    const searchRegion = screen.getByRole('search', { name: 'Search' });
    const searchInput = within(searchRegion).getByRole('textbox');
    await userEvent.clear(searchInput);
    await userEvent.type(searchInput, 'inside-hidden');

    expect(await screen.findByText('No data')).toBeInTheDocument();
    expect(
      within(getGridRegion()).queryByRole('table'),
    ).not.toBeInTheDocument();
  });

  test('search with no results hides the grid and shows only the empty-state title', async () => {
    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        defaultPath="All files"
        emptyStateDescription="Folder description"
        searchEmptyStateTitle="Nothing matches"
        navigationPanelOptions={{ searchable: true }}
      />,
    );

    const searchRegion = screen.getByRole('search', { name: 'Search' });
    const searchInput = within(searchRegion).getByRole('textbox');
    await userEvent.type(searchInput, 'no-such-file-xyz');

    expect(await screen.findByText('Nothing matches')).toBeInTheDocument();
    expect(screen.queryByText('Folder description')).not.toBeInTheDocument();
    expect(
      within(getGridRegion()).queryByRole('table'),
    ).not.toBeInTheDocument();
  });

  test('search DOES show files from hidden folders when hidden files toggle is on', async () => {
    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        defaultPath="All files"
        showHiddenFiles={true}
        treeOptions={{
          expandedPaths: new Set([
            'All files',
            'All files/Design',
            'All files/Design/Icons',
            'All files/Design/Icons/SVG',
            'All files/Design/Icons/SVG/24px',
          ]),
        }}
        navigationPanelOptions={{ searchable: true }}
      />,
    );

    const searchRegion = screen.getByRole('search', { name: 'Search' });
    const searchInput = within(searchRegion).getByRole('textbox');
    await userEvent.clear(searchInput);
    await userEvent.type(searchInput, 'inside-hidden');

    expect(await findInGridByRowText('inside-hidden')).toBeInTheDocument();
  });

  test('actionsRef.createFolder clears search and adds a new row', async () => {
    const actionsRef = createRef<DialFileManagerActionsRef>();

    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        path="/All files/Design/Icons"
        actionsRef={actionsRef}
        treeOptions={{
          expandedPaths: new Set([
            '/All files',
            '/All files/Design',
            '/All files/Design/Icons',
          ]),
          showFiles: true,
        }}
        navigationPanelOptions={{ searchable: true }}
      />,
    );

    const baselineRowCount = screen.getAllByRole('row').length;

    const searchRegion = screen.getByRole('search', { name: 'Search' });
    const searchInput = within(searchRegion).getByRole('textbox');
    await userEvent.clear(searchInput);
    await userEvent.type(searchInput, 'svg');

    expect(await findInGridByRowText('alert.svg')).toBeInTheDocument();

    actionsRef.current?.createFolder();

    await waitFor(() => {
      expect(searchInput).toHaveValue('');
      const rowsAfter = screen.getAllByRole('row').length;
      expect(rowsAfter).toBe(baselineRowCount + 1);
    });
  });

  describe('search persistence across file operations', () => {
    const SEARCH_QUERY = 'svg';
    const CURRENT_PATH = '/All files/Design/Icons/SVG/24px';
    const EXPANDED_PATHS = new Set([
      '/All files',
      '/All files/Design',
      '/All files/Design/Icons',
      '/All files/Design/Icons/SVG',
      '/All files/Design/Icons/SVG/24px',
    ]);

    const deepCloneItems = (): DialFile[] =>
      JSON.parse(JSON.stringify(itemsMock)) as DialFile[];

    const find24pxFolder = (items: DialFile[]): DialFile => {
      const design = items[0].items!.find((i) => i.name === 'Design')!;
      const icons = design.items!.find((i) => i.name === 'Icons')!;
      const svg = icons.items!.find((i) => i.name === 'SVG')!;
      return svg.items!.find((i) => i.name === '24px')!;
    };

    const renderSearchableManager = (items: DialFile[]) =>
      renderWithinSizedShell(
        <DialFileManager
          items={items}
          path={CURRENT_PATH}
          treeOptions={{ expandedPaths: EXPANDED_PATHS, showFiles: true }}
          navigationPanelOptions={{ searchable: true }}
        />,
      );

    const rerenderManager = (
      rerender: ReturnType<typeof render>['rerender'],
      items: DialFile[],
    ) =>
      rerender(
        <div style={{ height: 640, width: 1100 }}>
          <DialFileManager
            items={items}
            path={CURRENT_PATH}
            treeOptions={{ expandedPaths: EXPANDED_PATHS, showFiles: true }}
            navigationPanelOptions={{ searchable: true }}
          />
        </div>,
      );

    const typeSearchQuery = async (query: string): Promise<HTMLElement> => {
      const searchRegion = screen.getByRole('search', { name: 'Search' });
      const searchInput = within(searchRegion).getByRole('textbox');
      await userEvent.clear(searchInput);
      await userEvent.type(searchInput, query);
      return searchInput;
    };

    const expectRowAbsent = async (text: string): Promise<void> => {
      const grid = await waitForGridTable();
      await waitFor(() => {
        const rows = grid.querySelectorAll('.ag-center-cols-container .ag-row');
        const cellTexts = Array.from(rows).map((r) =>
          (r.textContent ?? '').trim(),
        );
        expect(cellTexts).not.toContain(text);
      });
    };

    test('rename: search query persists and renamed file appears in results', async () => {
      const items = deepCloneItems();
      const { rerender } = renderSearchableManager(items);
      const searchInput = await typeSearchQuery(SEARCH_QUERY);

      expect(await findInGridByRowText('alert.svg')).toBeInTheDocument();
      expect(await findInGridByRowText('logo.svg')).toBeInTheDocument();

      const mutatedItems = deepCloneItems();
      const folder = find24pxFolder(mutatedItems);
      const target = folder.items!.find((i) => i.name === 'alert.svg')!;
      target.name = 'renamed_alert.svg';
      target.path = `${CURRENT_PATH}/renamed_alert.svg`;
      target.id = 'renamed-alert-id';

      rerenderManager(rerender, mutatedItems);

      expect(searchInput).toHaveValue(SEARCH_QUERY);
      expect(
        await findInGridByRowText('renamed_alert.svg'),
      ).toBeInTheDocument();
      expect(await findInGridByRowText('logo.svg')).toBeInTheDocument();
      await expectRowAbsent('alert.svg');
    });

    test('delete: search query persists and deleted file disappears from results', async () => {
      const items = deepCloneItems();
      const { rerender } = renderSearchableManager(items);
      const searchInput = await typeSearchQuery(SEARCH_QUERY);

      expect(await findInGridByRowText('logo.svg')).toBeInTheDocument();

      const mutatedItems = deepCloneItems();
      const folder = find24pxFolder(mutatedItems);
      folder.items = folder.items!.filter((i) => i.name !== 'logo.svg');

      rerenderManager(rerender, mutatedItems);

      expect(searchInput).toHaveValue(SEARCH_QUERY);
      await expectRowAbsent('logo.svg');
      expect(await findInGridByRowText('alert.svg')).toBeInTheDocument();
    });

    test('duplicate: search query persists and duplicated file appears in results', async () => {
      const items = deepCloneItems();
      const { rerender } = renderSearchableManager(items);
      const searchInput = await typeSearchQuery(SEARCH_QUERY);

      expect(await findInGridByRowText('alert.svg')).toBeInTheDocument();

      const mutatedItems = deepCloneItems();
      const folder = find24pxFolder(mutatedItems);
      folder.items!.push({
        id: 'dup-alert',
        name: 'alert copy.svg',
        path: `${CURRENT_PATH}/alert copy.svg`,
        parentPath: CURRENT_PATH,
        folderId: 'icons-svg-24',
        nodeType: DialFileNodeType.ITEM,
        resourceType: DialFileResourceType.FILE,
        extension: 'svg',
        contentLength: 1024,
      });

      rerenderManager(rerender, mutatedItems);

      expect(searchInput).toHaveValue(SEARCH_QUERY);
      expect(await findInGridByRowText('alert.svg')).toBeInTheDocument();
      expect(await findInGridByRowText('alert copy.svg')).toBeInTheDocument();
    });

    test('copy (new file added): search query persists and copied file appears in results', async () => {
      const items = deepCloneItems();
      const { rerender } = renderSearchableManager(items);
      const searchInput = await typeSearchQuery(SEARCH_QUERY);

      const mutatedItems = deepCloneItems();
      const folder = find24pxFolder(mutatedItems);
      folder.items!.push({
        id: 'copied-icon',
        name: 'copied-icon.svg',
        path: `${CURRENT_PATH}/copied-icon.svg`,
        parentPath: CURRENT_PATH,
        folderId: 'icons-svg-24',
        nodeType: DialFileNodeType.ITEM,
        resourceType: DialFileResourceType.FILE,
        extension: 'svg',
        contentLength: 2048,
      });

      rerenderManager(rerender, mutatedItems);

      expect(searchInput).toHaveValue(SEARCH_QUERY);
      expect(await findInGridByRowText('copied-icon.svg')).toBeInTheDocument();
      expect(await findInGridByRowText('alert.svg')).toBeInTheDocument();
    });

    test('move (path change): search query persists and moved file reflects new name/path', async () => {
      const items = deepCloneItems();
      const { rerender } = renderSearchableManager(items);
      const searchInput = await typeSearchQuery(SEARCH_QUERY);

      expect(await findInGridByRowText('alert.svg')).toBeInTheDocument();

      const mutatedItems = deepCloneItems();
      const folder = find24pxFolder(mutatedItems);
      const target = folder.items!.find((i) => i.name === 'alert.svg')!;
      target.name = 'alert-moved.svg';
      target.path = `${CURRENT_PATH}/alert-moved.svg`;

      rerenderManager(rerender, mutatedItems);

      expect(searchInput).toHaveValue(SEARCH_QUERY);
      expect(await findInGridByRowText('alert-moved.svg')).toBeInTheDocument();
      await expectRowAbsent('alert.svg');
    });
  });

  describe('New actions clear search', () => {
    const renderWithNewActions = () =>
      renderWithinSizedShell(
        <DialFileManager
          items={itemsMock}
          defaultPath="All files"
          navigationPanelOptions={{ searchable: true }}
          toolbarOptions={{
            newActions: {
              newFolder: { label: 'New Folder' },
              uploadFiles: { label: 'Upload Files' },
              uploadArchive: { label: 'Upload Archive' },
            },
          }}
          treeOptions={{
            expandedPaths: new Set([
              'All files',
              'All files/Design',
              'All files/Design/Icons',
              'All files/Design/Icons/SVG',
            ]),
            showFiles: true,
          }}
        />,
      );

    const typeSearchAndVerify = async () => {
      const searchRegion = screen.getByRole('search', { name: 'Search' });
      const searchInput = within(searchRegion).getByRole('textbox');
      await userEvent.clear(searchInput);
      await userEvent.type(searchInput, 'svg');

      expect(await findInGridByRowText('SVG')).toBeInTheDocument();
      expect(searchInput).toHaveValue('svg');
      return searchInput;
    };

    test('New Folder clears the search text and results', async () => {
      renderWithNewActions();
      const searchInput = await typeSearchAndVerify();

      await userEvent.click(screen.getByTestId('action-new-folder'));

      await waitFor(() => {
        expect(searchInput).toHaveValue('');
      });
      expect((await queryAllInGridByRowText('SVG')).length).toBe(0);
    });

    test('Upload Files clears the search text and results', async () => {
      renderWithNewActions();
      const searchInput = await typeSearchAndVerify();

      await userEvent.click(screen.getByTestId('action-upload-file'));

      await waitFor(() => {
        expect(searchInput).toHaveValue('');
      });
      expect((await queryAllInGridByRowText('SVG')).length).toBe(0);
    });

    test('Upload Archive clears the search text and results', async () => {
      renderWithNewActions();
      const searchInput = await typeSearchAndVerify();

      await userEvent.click(screen.getByTestId('action-upload-archive'));

      await waitFor(() => {
        expect(searchInput).toHaveValue('');
      });
      expect((await queryAllInGridByRowText('SVG')).length).toBe(0);
    });

    test('drag and drop clears the search text and results', async () => {
      renderWithNewActions();
      const searchInput = await typeSearchAndVerify();

      fireEvent.drop(getGridRegion(), {
        dataTransfer: {
          files: [new File([''], 'test.txt', { type: 'text/plain' })],
          types: ['Files'],
        },
      });

      await waitFor(() => {
        expect(searchInput).toHaveValue('');
      });
      expect((await queryAllInGridByRowText('SVG')).length).toBe(0);
    });
  });

  describe('hideSearchPathItemName: path column cell renderer', () => {
    let pathCellRenderer: (params: {
      data: Pick<FileManagerGridRow, 'path'>;
      context: Partial<FileManagerGridContext>;
    }) => React.ReactElement;

    beforeEach(() => {
      let capturedRenderer: typeof pathCellRenderer;
      function HookHarness() {
        const { columnDefs } = useFileManagerColumns({
          effectiveVisibleColumns: [FileManagerColumnKey.Path],
        } as UseFileManagerColumnsArgs);
        const pathCol = columnDefs.find(
          (c) => c.colId === FileManagerColumnKey.Path,
        )!;
        capturedRenderer = pathCol.cellRenderer as typeof pathCellRenderer;
        return null;
      }
      render(<HookHarness />);
      pathCellRenderer = capturedRenderer!;
    });

    test('renders the trimmed path (without file name) when enabled', () => {
      const result = pathCellRenderer({
        data: { path: 'All files/Design/Icons/SVG/24px/logo.svg' },
        context: { hideSearchPathItemName: true },
      }) as React.ReactElement<{ text: string }>;
      expect(result.props.text).toBe('All files/Design/Icons/SVG/24px');
    });

    test('renders the full path (including file name) when disabled', () => {
      const result = pathCellRenderer({
        data: { path: 'All files/Design/Icons/SVG/24px/logo.svg' },
        context: { hideSearchPathItemName: false },
      }) as React.ReactElement<{ text: string }>;
      expect(result.props.text).toBe(
        'All files/Design/Icons/SVG/24px/logo.svg',
      );
    });

    test('strips trailing-slash folder name correctly when enabled', () => {
      const result = pathCellRenderer({
        data: { path: 'All files/Design/Icons/SVG/' },
        context: { hideSearchPathItemName: true },
      }) as React.ReactElement<{ text: string }>;
      expect(result.props.text).toBe('All files/Design/Icons');
    });
  });

  describe('selection of server-side search results', () => {
    const SEARCH_ROOT = 'All files';
    const SEARCH_RESULT_PATH = 'All files/Archive/2024/report.pdf';

    /* Lives in a folder the tree has never loaded, as a recursive search hit does. */
    const searchResultFile: DialFile = {
      id: 'archive-report',
      name: 'report.pdf',
      path: SEARCH_RESULT_PATH,
      parentPath: 'All files/Archive/2024',
      nodeType: DialFileNodeType.ITEM,
      resourceType: DialFileResourceType.FILE,
      extension: 'pdf',
      contentType: 'application/pdf',
      folderId: 'archive-2024',
      updatedAt: '2025-02-01',
      contentLength: 1024,
      permissions: [DialFilePermission.READ],
    };

    interface ControlledManagerProps {
      searchResults: DialFile[];
      onSelectionCommit: (paths: Set<string>) => void;
      onSearchFiles?: (folder: string, query: string) => void;
      initialSelectedPaths?: Set<string>;
    }

    const ControlledManager = ({
      searchResults,
      onSelectionCommit,
      onSearchFiles,
      initialSelectedPaths,
    }: ControlledManagerProps) => {
      const [selectedPaths, setSelectedPaths] = React.useState<Set<string>>(
        () => initialSelectedPaths ?? new Set<string>(),
      );

      return (
        <DialFileManager
          items={itemsMock}
          path={SEARCH_ROOT}
          navigationPanelOptions={{ searchable: true }}
          gridOptions={{
            selectionMode: GridSelectionMode.MULTIPLE,
            showFiles: true,
          }}
          onSearchFiles={onSearchFiles}
          searchResults={searchResults}
          selectedPaths={selectedPaths}
          onSelectedPathsChange={(paths) => {
            setSelectedPaths(new Set(paths));
            onSelectionCommit(new Set(paths));
          }}
        />
      );
    };

    test('a file selected in the search results stays selected', async () => {
      const onSearchFiles = vi.fn();
      const onSelectionCommit = vi.fn();

      const { rerender } = renderWithinSizedShell(
        <ControlledManager
          searchResults={[]}
          onSearchFiles={onSearchFiles}
          onSelectionCommit={onSelectionCommit}
        />,
      );

      const searchRegion = screen.getByRole('search', { name: 'Search' });
      const searchInput = within(searchRegion).getByRole('textbox');
      await userEvent.type(searchInput, 'report');

      await waitFor(() => {
        expect(onSearchFiles).toHaveBeenCalled();
      });

      rerender(
        <div style={{ height: 640, width: 1100 }}>
          <ControlledManager
            searchResults={[searchResultFile]}
            onSearchFiles={onSearchFiles}
            onSelectionCommit={onSelectionCommit}
          />
        </div>,
      );

      const row = (await findInGridByRowText('report.pdf')) as HTMLElement;
      await userEvent.click(within(row).getByRole('checkbox'));

      await waitFor(() => {
        expect(row).toHaveAttribute('aria-selected', 'true');
      });
      expect(onSelectionCommit).toHaveBeenLastCalledWith(
        new Set([SEARCH_RESULT_PATH]),
      );
    });

    test('a selected path missing from both the tree and the search results is dropped', async () => {
      const onSelectionCommit = vi.fn();

      renderWithinSizedShell(
        <ControlledManager
          searchResults={[]}
          onSelectionCommit={onSelectionCommit}
          initialSelectedPaths={new Set(['All files/Ghost/missing.txt'])}
        />,
      );

      await waitFor(() => {
        expect(onSelectionCommit).toHaveBeenLastCalledWith(new Set());
      });
    });
  });

  describe('auto-select uploaded files', () => {
    const UPLOAD_PATH = 'All files/Design/Icons/SVG/24px';
    const EXPANDED_PATHS = new Set([
      'All files',
      'All files/Design',
      'All files/Design/Icons',
      'All files/Design/Icons/SVG',
      'All files/Design/Icons/SVG/24px',
    ]);

    const deepCloneItems = (): DialFile[] =>
      JSON.parse(JSON.stringify(itemsMock)) as DialFile[];

    const find24pxFolder = (items: DialFile[]): DialFile => {
      const design = items[0].items!.find((i) => i.name === 'Design')!;
      const icons = design.items!.find((i) => i.name === 'Icons')!;
      const svg = icons.items!.find((i) => i.name === 'SVG')!;
      return svg.items!.find((i) => i.name === '24px')!;
    };

    test('uploaded files via drag-and-drop are auto-selected after items update', async () => {
      const items = deepCloneItems();
      const onUploadFiles = vi.fn();
      const onSelectedPathsChange = vi.fn();

      const { rerender } = renderWithinSizedShell(
        <DialFileManager
          items={items}
          path={UPLOAD_PATH}
          treeOptions={{ expandedPaths: EXPANDED_PATHS, showFiles: true }}
          onUploadFiles={onUploadFiles}
          onSelectedPathsChange={onSelectedPathsChange}
          uploadEnabled
          autoSelectUploadedItems
        />,
      );

      fireEvent.drop(getGridRegion(), {
        dataTransfer: {
          files: [
            new File(['content1'], 'uploaded1.txt', { type: 'text/plain' }),
            new File(['content2'], 'uploaded2.txt', { type: 'text/plain' }),
          ],
          types: ['Files'],
        },
      });

      await waitFor(() => {
        expect(onUploadFiles).toHaveBeenCalledTimes(1);
      });

      const uploadedFileNames = onUploadFiles.mock.calls[0][0].map(
        (f: { name: string }) => f.name,
      );
      expect(uploadedFileNames).toEqual(
        expect.arrayContaining(['uploaded1.txt', 'uploaded2.txt']),
      );

      const updatedItems = deepCloneItems();
      const folder = find24pxFolder(updatedItems);
      folder.items!.push(
        {
          id: 'uploaded-1',
          name: 'uploaded1.txt',
          path: `${UPLOAD_PATH}/uploaded1.txt`,
          parentPath: UPLOAD_PATH,
          nodeType: DialFileNodeType.ITEM,
          resourceType: DialFileResourceType.FILE,
          extension: 'txt',
          contentType: 'text/plain',
          folderId: 'icons-svg-24',
          updatedAt: '2025-02-01',
          contentLength: 8,
          permissions: [DialFilePermission.READ],
        },
        {
          id: 'uploaded-2',
          name: 'uploaded2.txt',
          path: `${UPLOAD_PATH}/uploaded2.txt`,
          parentPath: UPLOAD_PATH,
          nodeType: DialFileNodeType.ITEM,
          resourceType: DialFileResourceType.FILE,
          extension: 'txt',
          contentType: 'text/plain',
          folderId: 'icons-svg-24',
          updatedAt: '2025-02-01',
          contentLength: 8,
          permissions: [DialFilePermission.READ],
        },
      );

      rerender(
        <div style={{ height: 640, width: 1100 }}>
          <DialFileManager
            items={updatedItems}
            path={UPLOAD_PATH}
            treeOptions={{ expandedPaths: EXPANDED_PATHS, showFiles: true }}
            onUploadFiles={onUploadFiles}
            onSelectedPathsChange={onSelectedPathsChange}
            uploadEnabled
            autoSelectUploadedItems
          />
        </div>,
      );

      await waitFor(() => {
        expect(onSelectedPathsChange).toHaveBeenCalled();
        const lastCall = onSelectedPathsChange.mock.calls[
          onSelectedPathsChange.mock.calls.length - 1
        ][0] as Set<string>;
        expect(lastCall.has(`${UPLOAD_PATH}/uploaded1.txt`)).toBe(true);
        expect(lastCall.has(`${UPLOAD_PATH}/uploaded2.txt`)).toBe(true);
      });
    });

    test('auto-selection does not fire when user navigates away before items update', async () => {
      const items = deepCloneItems();
      const onUploadFiles = vi.fn();
      const onSelectedPathsChange = vi.fn();

      const { rerender } = renderWithinSizedShell(
        <DialFileManager
          items={items}
          path={UPLOAD_PATH}
          treeOptions={{ expandedPaths: EXPANDED_PATHS, showFiles: true }}
          onUploadFiles={onUploadFiles}
          onSelectedPathsChange={onSelectedPathsChange}
          uploadEnabled
          autoSelectUploadedItems
        />,
      );

      fireEvent.drop(getGridRegion(), {
        dataTransfer: {
          files: [
            new File(['content'], 'navigated-away.txt', {
              type: 'text/plain',
            }),
          ],
          types: ['Files'],
        },
      });

      await waitFor(() => {
        expect(onUploadFiles).toHaveBeenCalledTimes(1);
      });

      onSelectedPathsChange.mockClear();

      const updatedItems = deepCloneItems();
      const folder = find24pxFolder(updatedItems);
      folder.items!.push({
        id: 'nav-away-file',
        name: 'navigated-away.txt',
        path: `${UPLOAD_PATH}/navigated-away.txt`,
        parentPath: UPLOAD_PATH,
        nodeType: DialFileNodeType.ITEM,
        resourceType: DialFileResourceType.FILE,
        extension: 'txt',
        contentType: 'text/plain',
        folderId: 'icons-svg-24',
        updatedAt: '2025-02-01',
        contentLength: 7,
        permissions: [DialFilePermission.READ],
      });

      rerender(
        <div style={{ height: 640, width: 1100 }}>
          <DialFileManager
            items={updatedItems}
            path="All files"
            treeOptions={{ expandedPaths: EXPANDED_PATHS, showFiles: true }}
            onUploadFiles={onUploadFiles}
            onSelectedPathsChange={onSelectedPathsChange}
            uploadEnabled
          />
        </div>,
      );

      await waitFor(() => {
        const selectionCalls = onSelectedPathsChange.mock.calls;
        const hasUploadedFile = selectionCalls.some((call) => {
          const paths = call[0] as Set<string>;
          return paths.has(`${UPLOAD_PATH}/navigated-away.txt`);
        });
        expect(hasUploadedFile).toBe(false);
      });
    });

    test('auto-selects uploaded archive', async () => {
      const items = deepCloneItems();
      const onUploadArchive = vi.fn();
      const onSelectedPathsChange = vi.fn();

      const { rerender } = renderWithinSizedShell(
        <DialFileManager
          items={items}
          path={UPLOAD_PATH}
          treeOptions={{ expandedPaths: EXPANDED_PATHS, showFiles: true }}
          onUploadArchive={onUploadArchive}
          onSelectedPathsChange={onSelectedPathsChange}
          uploadEnabled
          autoSelectUploadedItems
          toolbarOptions={{
            newActions: {
              uploadArchive: { label: 'Upload Archive' },
            },
          }}
        />,
      );

      await userEvent.click(screen.getByTestId('action-upload-archive'));

      const input = document.body.querySelector(
        'input[accept=".zip,application/zip"]',
      ) as HTMLInputElement;

      expect(input).not.toBeNull();

      const file = new File(['mock content'], 'archive.zip', {
        type: 'application/zip',
      });
      Object.defineProperty(input, 'files', { value: [file] });
      act(() => {
        input.dispatchEvent(new Event('change'));
      });

      await waitFor(() => {
        expect(onUploadArchive).toHaveBeenCalledTimes(1);
      });

      const updatedItems = deepCloneItems();
      const folder = find24pxFolder(updatedItems);
      folder.items!.push({
        id: 'archive-0',
        name: 'archive',
        path: `${UPLOAD_PATH}/archive`,
        parentPath: UPLOAD_PATH,
        nodeType: DialFileNodeType.FOLDER,
        folderId: 'icons-svg-24',
        updatedAt: '2025-02-01',
        items: [],
      });

      rerender(
        <div style={{ height: 640, width: 1100 }}>
          <DialFileManager
            items={updatedItems}
            path={UPLOAD_PATH}
            treeOptions={{ expandedPaths: EXPANDED_PATHS, showFiles: true }}
            onUploadArchive={onUploadArchive}
            onSelectedPathsChange={onSelectedPathsChange}
            uploadEnabled
            autoSelectUploadedItems
          />
        </div>,
      );

      await waitFor(() => {
        expect(onSelectedPathsChange).toHaveBeenCalled();
        const lastCall = onSelectedPathsChange.mock.calls[
          onSelectedPathsChange.mock.calls.length - 1
        ][0] as Set<string>;
        expect(lastCall.has(`${UPLOAD_PATH}/archive`)).toBe(true);
      });
    });

    test('does not auto-select uploaded file that exceeds maxSelectableFileSize', async () => {
      const items = deepCloneItems();
      const onUploadFiles = vi.fn();
      const onSelectedPathsChange = vi.fn();
      const MAX_SIZE = 100 * 1024; // 100 KB

      const { rerender } = renderWithinSizedShell(
        <DialFileManager
          items={items}
          path={UPLOAD_PATH}
          treeOptions={{ expandedPaths: EXPANDED_PATHS, showFiles: true }}
          onUploadFiles={onUploadFiles}
          onSelectedPathsChange={onSelectedPathsChange}
          uploadEnabled
          autoSelectUploadedItems
          maxSelectableFileSize={MAX_SIZE}
        />,
      );

      fireEvent.drop(getGridRegion(), {
        dataTransfer: {
          files: [
            new File(['content'], 'too-large.png', { type: 'image/png' }),
          ],
          types: ['Files'],
        },
      });

      await waitFor(() => {
        expect(onUploadFiles).toHaveBeenCalledTimes(1);
      });

      onSelectedPathsChange.mockClear();

      const updatedItems = deepCloneItems();
      const folder = find24pxFolder(updatedItems);
      folder.items!.push({
        id: 'too-large-1',
        name: 'too-large.png',
        path: `${UPLOAD_PATH}/too-large.png`,
        parentPath: UPLOAD_PATH,
        nodeType: DialFileNodeType.ITEM,
        resourceType: DialFileResourceType.FILE,
        extension: 'png',
        contentType: 'image/png',
        folderId: 'icons-svg-24',
        updatedAt: '2025-02-01',
        contentLength: MAX_SIZE + 1,
        permissions: [DialFilePermission.READ],
      });

      vi.useFakeTimers();
      try {
        rerender(
          <div style={{ height: 640, width: 1100 }}>
            <DialFileManager
              items={updatedItems}
              path={UPLOAD_PATH}
              treeOptions={{ expandedPaths: EXPANDED_PATHS, showFiles: true }}
              onUploadFiles={onUploadFiles}
              onSelectedPathsChange={onSelectedPathsChange}
              uploadEnabled
              autoSelectUploadedItems
              maxSelectableFileSize={MAX_SIZE}
            />
          </div>,
        );

        await act(async () => {
          await vi.runAllTimersAsync();
        });

        const hasOversizedFile = onSelectedPathsChange.mock.calls.some(
          (call) => {
            const paths = call[0] as Set<string>;
            return paths.has(`${UPLOAD_PATH}/too-large.png`);
          },
        );
        expect(hasOversizedFile).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    test('auto-selects only files that pass constraints when batch has mixed results', async () => {
      const items = deepCloneItems();
      const onUploadFiles = vi.fn();
      const onSelectedPathsChange = vi.fn();
      const MAX_SIZE = 100 * 1024;

      const { rerender } = renderWithinSizedShell(
        <DialFileManager
          items={items}
          path={UPLOAD_PATH}
          treeOptions={{ expandedPaths: EXPANDED_PATHS, showFiles: true }}
          onUploadFiles={onUploadFiles}
          onSelectedPathsChange={onSelectedPathsChange}
          uploadEnabled
          autoSelectUploadedItems
          maxSelectableFileSize={MAX_SIZE}
        />,
      );

      fireEvent.drop(getGridRegion(), {
        dataTransfer: {
          files: [
            new File(['ok'], 'small.txt', { type: 'text/plain' }),
            new File(['big'], 'large.txt', { type: 'text/plain' }),
          ],
          types: ['Files'],
        },
      });

      await waitFor(() => {
        expect(onUploadFiles).toHaveBeenCalledTimes(1);
      });

      const updatedItems = deepCloneItems();
      const folder = find24pxFolder(updatedItems);
      folder.items!.push(
        {
          id: 'small-1',
          name: 'small.txt',
          path: `${UPLOAD_PATH}/small.txt`,
          parentPath: UPLOAD_PATH,
          nodeType: DialFileNodeType.ITEM,
          resourceType: DialFileResourceType.FILE,
          extension: 'txt',
          contentType: 'text/plain',
          folderId: 'icons-svg-24',
          updatedAt: '2025-02-01',
          contentLength: 3,
          permissions: [DialFilePermission.READ],
        },
        {
          id: 'large-1',
          name: 'large.txt',
          path: `${UPLOAD_PATH}/large.txt`,
          parentPath: UPLOAD_PATH,
          nodeType: DialFileNodeType.ITEM,
          resourceType: DialFileResourceType.FILE,
          extension: 'txt',
          contentType: 'text/plain',
          folderId: 'icons-svg-24',
          updatedAt: '2025-02-01',
          contentLength: MAX_SIZE + 1,
          permissions: [DialFilePermission.READ],
        },
      );

      rerender(
        <div style={{ height: 640, width: 1100 }}>
          <DialFileManager
            items={updatedItems}
            path={UPLOAD_PATH}
            treeOptions={{ expandedPaths: EXPANDED_PATHS, showFiles: true }}
            onUploadFiles={onUploadFiles}
            onSelectedPathsChange={onSelectedPathsChange}
            uploadEnabled
            autoSelectUploadedItems
            maxSelectableFileSize={MAX_SIZE}
          />
        </div>,
      );

      await waitFor(() => {
        expect(onSelectedPathsChange).toHaveBeenCalled();
        const lastCall = onSelectedPathsChange.mock.calls[
          onSelectedPathsChange.mock.calls.length - 1
        ][0] as Set<string>;
        expect(lastCall.has(`${UPLOAD_PATH}/small.txt`)).toBe(true);
        expect(lastCall.has(`${UPLOAD_PATH}/large.txt`)).toBe(false);
      });
    });
  });

  describe('maxNewFolderDepth / onNewFolderDepthExceeded', () => {
    const ROOT_PATH = '/L1';
    const L2 = `${ROOT_PATH}/L2`;
    const L3 = `${L2}/L3`;
    const L4 = `${L3}/L4`;
    const L5 = `${L4}/L5`;

    const deepItems: DialFile[] = [
      {
        id: 'l1',
        name: 'L1',
        path: ROOT_PATH,
        parentPath: '',
        nodeType: DialFileNodeType.FOLDER,
        folderId: 'l1',
        items: [
          {
            id: 'l2',
            name: 'L2',
            path: L2,
            parentPath: ROOT_PATH,
            nodeType: DialFileNodeType.FOLDER,
            folderId: 'l2',
            items: [
              {
                id: 'l3',
                name: 'L3',
                path: L3,
                parentPath: L2,
                nodeType: DialFileNodeType.FOLDER,
                folderId: 'l3',
                items: [
                  {
                    id: 'l4',
                    name: 'L4',
                    path: L4,
                    parentPath: L3,
                    nodeType: DialFileNodeType.FOLDER,
                    folderId: 'l4',
                    items: [],
                  },
                ],
              },
            ],
          },
        ],
      },
    ];

    test('calls onNewFolderDepthExceeded when creating folder at max depth via toolbar', async () => {
      const onNewFolderDepthExceeded = vi.fn();
      const onCreateFolder = vi.fn();

      renderWithinSizedShell(
        <DialFileManager
          items={deepItems}
          path={L4}
          maxNewFolderDepth={4}
          onNewFolderDepthExceeded={onNewFolderDepthExceeded}
          onCreateFolder={onCreateFolder}
          toolbarOptions={{
            newActions: { newFolder: { label: 'New Folder' } },
          }}
        />,
      );

      const newFolderBtn = await screen.findByTestId('action-new-folder');
      await userEvent.click(newFolderBtn);

      expect(onNewFolderDepthExceeded).toHaveBeenCalledTimes(1);
      expect(onCreateFolder).not.toHaveBeenCalled();
    });

    test('does not call onNewFolderDepthExceeded when below max depth', async () => {
      const onNewFolderDepthExceeded = vi.fn();

      renderWithinSizedShell(
        <DialFileManager
          items={deepItems}
          path={L3}
          maxNewFolderDepth={4}
          onNewFolderDepthExceeded={onNewFolderDepthExceeded}
          onCreateFolder={vi.fn()}
          toolbarOptions={{
            newActions: { newFolder: { label: 'New Folder' } },
          }}
        />,
      );

      const newFolderBtn = await screen.findByTestId('action-new-folder');
      await userEvent.click(newFolderBtn);

      expect(onNewFolderDepthExceeded).not.toHaveBeenCalled();
    });

    test('does not restrict creation when maxNewFolderDepth is not set', async () => {
      const onNewFolderDepthExceeded = vi.fn();

      renderWithinSizedShell(
        <DialFileManager
          items={deepItems}
          path={L4}
          onNewFolderDepthExceeded={onNewFolderDepthExceeded}
          onCreateFolder={vi.fn()}
          toolbarOptions={{
            newActions: { newFolder: { label: 'New Folder' } },
          }}
        />,
      );

      const newFolderBtn = await screen.findByTestId('action-new-folder');
      await userEvent.click(newFolderBtn);

      expect(onNewFolderDepthExceeded).not.toHaveBeenCalled();
    });
  });
});

describe('DialFileManager — upload rejection', () => {
  const UPLOAD_PATH = 'All files/Design/Icons/SVG/24px';
  const EXPANDED_PATHS = new Set([
    'All files',
    'All files/Design',
    'All files/Design/Icons',
    'All files/Design/Icons/SVG',
  ]);

  const sizedFile = (name: string, size: number): File => {
    const file = new File([''], name, { type: 'text/plain' });
    Object.defineProperty(file, 'size', { value: size });
    return file;
  };

  const dropFiles = (files: File[]) =>
    fireEvent.drop(getGridRegion(), {
      dataTransfer: { files, types: ['Files'] },
    });

  const renderUploadable = (
    props: Partial<React.ComponentProps<typeof DialFileManager>> = {},
  ) =>
    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        path={UPLOAD_PATH}
        treeOptions={{ expandedPaths: EXPANDED_PATHS }}
        uploadEnabled
        maxFileSize={1024}
        uploadValidationMessages={{ oversizedFiles: 'Max file size is 1 KB.' }}
        {...props}
      />,
    );

  test('shows why an oversized file was rejected', async () => {
    const onUploadFiles = vi.fn();
    renderUploadable({ onUploadFiles });

    dropFiles([sizedFile('huge.bin', 2048)]);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Max file size is 1 KB.',
    );
    expect(onUploadFiles).not.toHaveBeenCalled();
  });

  test('still uploads the files within the limit dropped alongside an oversized one', async () => {
    const onUploadFiles = vi.fn();
    renderUploadable({ onUploadFiles });

    dropFiles([sizedFile('huge.bin', 2048), sizedFile('small.txt', 512)]);

    await waitFor(() => expect(onUploadFiles).toHaveBeenCalledOnce());
    expect(onUploadFiles).toHaveBeenCalledWith(
      [expect.objectContaining({ name: 'small.txt' })],
      UPLOAD_PATH,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Max file size is 1 KB.',
    );
  });

  test('dismisses the rejection message with its close button', async () => {
    const user = userEvent.setup();
    renderUploadable();

    dropFiles([sizedFile('huge.bin', 2048)]);
    await screen.findByRole('alert');
    await user.click(
      screen.getByRole('button', { name: 'Close notification' }),
    );

    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('hands the rejection to onUploadValidationError instead of showing it', async () => {
    const onUploadValidationError = vi.fn();
    renderUploadable({ onUploadValidationError });

    dropFiles([sizedFile('huge.bin', 2048)]);

    await waitFor(() =>
      expect(onUploadValidationError).toHaveBeenCalledWith({
        reason: FileUploadValidationErrorReason.OversizedFiles,
        message: 'Max file size is 1 KB.',
        fileNames: ['huge.bin'],
      }),
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('DialFileManager — custom item icons', () => {
  const marker = (text: string) => <span data-icon={text} />;

  test('passes hideRootsIcon through treeOptions', () => {
    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        treeOptions={{
          hideRootsIcon: true,
          expandedPaths: new Set(['All files']),
        }}
      />,
    );

    const root = screen.getByRole('treeitem', { name: 'All files' });
    const child = screen.getByRole('treeitem', { name: 'Design' });
    expect(root.querySelector('.dial-kit-file-name svg')).toBeNull();
    expect(child.querySelector('.dial-kit-file-name svg')).toBeInTheDocument();
  });

  test('draws the tree icon returned through treeOptions', async () => {
    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        defaultPath="All files/Design"
        treeOptions={{
          getItemIcon: (item) =>
            item.name === 'All files' ? marker('design-folder') : undefined,
        }}
      />,
    );

    const tree = await screen.findByRole('tree');

    await waitFor(() =>
      expect(tree.querySelector('[data-icon="design-folder"]')).not.toBeNull(),
    );
  });

  describe('name column cell renderer', () => {
    type NameRenderer = (params: {
      data: Partial<FileManagerGridRow>;
      context: Partial<FileManagerGridContext>;
    }) => React.ReactElement<{ icon?: React.ReactNode }>;

    let nameCellRenderer: NameRenderer;

    beforeEach(() => {
      let captured: NameRenderer;
      function HookHarness() {
        const { columnDefs } = useFileManagerColumns({
          effectiveVisibleColumns: [FileManagerColumnKey.Name],
        } as UseFileManagerColumnsArgs);
        const nameCol = columnDefs.find(
          (c) => c.colId === FileManagerColumnKey.Name,
        )!;
        captured = nameCol.cellRenderer as NameRenderer;
        return null;
      }
      render(<HookHarness />);
      nameCellRenderer = captured!;
    });

    const folderRow = {
      id: 'icons-svg',
      name: 'SVG',
      path: 'All files/Design/Icons/SVG',
      nodeType: DialFileNodeType.FOLDER,
    };

    test('passes the icon the context returns for the row', () => {
      const icon = marker('unit');
      const getItemIcon = vi.fn(() => icon);

      const result = nameCellRenderer({
        data: folderRow,
        context: { getItemIcon },
      });

      expect(getItemIcon).toHaveBeenCalledWith(folderRow);
      expect(result.props.icon).toBe(icon);
    });

    test('leaves the icon unset when the context has no callback', () => {
      const result = nameCellRenderer({ data: folderRow, context: {} });

      expect(result.props.icon).toBeUndefined();
    });
  });
});

describe('DialFileManager onDestinationRequest', () => {
  const renderWithRequestHandler = (
    props: Partial<React.ComponentProps<typeof DialFileManager>> = {},
  ) =>
    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        path="All files"
        selectedPaths={new Set(['All files/Design'])}
        bulkActionsToolbarOptions={{
          getSelectionLabel: () => 'selected',
          actionLabels: { copy: 'Copy to', move: 'Move to' },
        }}
        {...props}
      />,
    );

  const clickBulkAction = async (name: string) => {
    await waitForGridTable();
    const toolbar = screen.getByRole('toolbar', { name: 'File bulk actions' });
    const buttons = within(toolbar).getAllByRole('button');
    await userEvent.click(
      buttons.find(
        (button) => button.getAttribute('aria-haspopup') === 'menu',
      )!,
    );
    await userEvent.click(await screen.findByRole('menuitem', { name }));
  };

  test('disables Copy in the tree menu when the item is restricted', async () => {
    const onDestinationRequest = vi.fn();
    renderWithinSizedShell(
      <DialFileManager
        items={itemsMock}
        path={'All files'}
        treeOptions={{
          expandedPaths: new Set(['All files']),
          actionLabels: { copy: 'Copy to', move: 'Move to' },
        }}
        getItemActionRestriction={(_file, action) =>
          action === DialFileManagerActions.Copy ? 'Cannot copy' : undefined
        }
        onDestinationRequest={onDestinationRequest}
      />,
    );

    const row = screen.getByRole('treeitem', { name: 'Design' });
    await userEvent.click(
      within(row).getByRole('button', { name: 'More actions' }),
    );
    const copy = await screen.findByRole('menuitem', { name: 'Copy to' });
    expect(copy).toHaveAttribute('aria-disabled', 'true');
    expect(
      screen.getByRole('menuitem', { name: 'Move to' }),
    ).not.toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(copy);
    expect(onDestinationRequest).not.toHaveBeenCalled();
  });

  test('raises a copy request with the selected items and their folder', async () => {
    const onDestinationRequest = vi.fn();
    renderWithRequestHandler({ onDestinationRequest });

    await clickBulkAction('Copy to');

    expect(onDestinationRequest).toHaveBeenCalledTimes(1);
    const request = onDestinationRequest.mock.calls[0][0];
    expect(request.mode).toBe('copy');
    expect(request.sourceFolder).toBe('All files');
    expect(request.items.map((item: DialFile) => item.path)).toEqual([
      'All files/Design',
    ]);
  });

  test('raises a move request', async () => {
    const onDestinationRequest = vi.fn();
    renderWithRequestHandler({ onDestinationRequest });

    await clickBulkAction('Move to');

    expect(onDestinationRequest.mock.calls[0][0].mode).toBe('move');
  });

  test('confirm runs the copy and reports it to onCopyFiles', async () => {
    const onDestinationRequest = vi.fn();
    const onCopyFiles = vi.fn();
    renderWithRequestHandler({ onDestinationRequest, onCopyFiles });

    await clickBulkAction('Copy to');
    act(() =>
      onDestinationRequest.mock.calls[0][0].confirm('All files/Design/Icons'),
    );

    await waitFor(() => expect(onCopyFiles).toHaveBeenCalled());
  });

  test('confirm runs the move and reports it to onMoveToFiles', async () => {
    const onDestinationRequest = vi.fn();
    const onMoveToFiles = vi.fn();
    renderWithRequestHandler({ onDestinationRequest, onMoveToFiles });

    await clickBulkAction('Move to');
    act(() =>
      onDestinationRequest.mock.calls[0][0].confirm('All files/Design/Icons'),
    );

    await waitFor(() => expect(onMoveToFiles).toHaveBeenCalled());
    expect(onMoveToFiles.mock.calls[0][1]).toBe('All files');
  });

  test('cancel does not copy or move anything', async () => {
    const onDestinationRequest = vi.fn();
    const onCopyFiles = vi.fn();
    const onMoveToFiles = vi.fn();
    renderWithRequestHandler({
      onDestinationRequest,
      onCopyFiles,
      onMoveToFiles,
    });

    await clickBulkAction('Copy to');
    act(() => onDestinationRequest.mock.calls[0][0].cancel());

    expect(onCopyFiles).not.toHaveBeenCalled();
    expect(onMoveToFiles).not.toHaveBeenCalled();
  });

  test('shows no panel of its own when a handler is provided', async () => {
    renderWithRequestHandler({ onDestinationRequest: vi.fn() });

    await clickBulkAction('Copy to');

    expect(screen.queryByRole('dialog', { name: 'Copy to' })).toBeNull();
  });

  describe('built-in destination panel', () => {
    test('opens a Copy panel naming the item when no handler is provided', async () => {
      renderWithRequestHandler();

      await clickBulkAction('Copy to');

      const dialog = await screen.findByRole('dialog', { name: 'Copy to' });
      expect(within(dialog).getByText('Design')).toBeInTheDocument();
      expect(
        within(dialog).getByRole('button', { name: 'Copy' }),
      ).toBeEnabled();
    });

    test('opens a Move panel that disables the folder the items are already in', async () => {
      renderWithRequestHandler();

      await clickBulkAction('Move to');

      const dialog = await screen.findByRole('dialog', { name: 'Move to' });
      expect(
        within(dialog).getByRole('button', { name: 'Move' }),
      ).toBeDisabled();
    });

    test('copies into the folder picked in the panel and closes it', async () => {
      const onCopyFiles = vi.fn();
      renderWithRequestHandler({ onCopyFiles });

      await clickBulkAction('Copy to');
      const dialog = await screen.findByRole('dialog', { name: 'Copy to' });
      await userEvent.click(
        within(dialog).getByRole('button', { name: 'Change' }),
      );
      await userEvent.click(
        within(await within(dialog).findByRole('tree')).getByText('Deep Nest'),
      );
      await userEvent.click(
        within(dialog).getByRole('button', { name: 'Select' }),
      );
      await userEvent.click(
        within(dialog).getByRole('button', { name: 'Copy' }),
      );

      await waitFor(() => expect(onCopyFiles).toHaveBeenCalled());
      expect(onCopyFiles.mock.calls[0][1]).toBe('All files/Deep Nest');
      expect(screen.queryByRole('dialog', { name: 'Copy to' })).toBeNull();
    });

    test('Cancel closes the panel without copying', async () => {
      const onCopyFiles = vi.fn();
      renderWithRequestHandler({ onCopyFiles });

      await clickBulkAction('Copy to');
      const dialog = await screen.findByRole('dialog', { name: 'Copy to' });
      await userEvent.click(
        within(dialog).getByRole('button', { name: 'Cancel' }),
      );

      await waitFor(() =>
        expect(screen.queryByRole('dialog', { name: 'Copy to' })).toBeNull(),
      );
      expect(onCopyFiles).not.toHaveBeenCalled();
    });

    test('takes its text from destinationPanelOptions', async () => {
      renderWithRequestHandler({
        destinationPanelOptions: {
          copyTitle: 'Duplicate into',
          copyLabel: 'Go',
        },
      });

      await clickBulkAction('Copy to');

      const dialog = await screen.findByRole('dialog', {
        name: 'Duplicate into',
      });
      expect(within(dialog).getByRole('button', { name: 'Go' })).toBeTruthy();
    });
  });
});
