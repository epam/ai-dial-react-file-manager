import { render, waitFor } from '@testing-library/react';
import { describe, expect, test, afterAll } from 'vitest';
import type { GridApi } from 'ag-grid-community';
import { DialFileManager } from '../FileManager';
import { DialFileNodeType, type DialFile } from '@/models/file';

const NAMES = [
  'New folder 1',
  'New folder 2',
  'New folder 10',
  'Uno-Rules-PDF-Official-Rules-unorules.org_ (1).pdf',
  'appdata',
  'code app 07.08',
  'Zebra',
  'banana',
];

const ROOT_PATH = 'All files';

/** Delay of the timer AG Grid sets when a column animation finishes. */
const AG_GRID_FLUSH_MS = 200;

const buildItems = (names: string[]): DialFile[] => [
  {
    id: 'root',
    name: ROOT_PATH,
    path: ROOT_PATH,
    folderId: '',
    nodeType: DialFileNodeType.FOLDER,
    items: names.map(
      (name, index) =>
        ({
          id: `id-${index}`,
          name,
          path: `${ROOT_PATH}/${name}`,
          folderId: ROOT_PATH,
          nodeType: name.endsWith('.pdf')
            ? DialFileNodeType.ITEM
            : DialFileNodeType.FOLDER,
          items: [],
        }) as unknown as DialFile,
    ),
  } as unknown as DialFile,
];

const renderGrid = async (names: string[]): Promise<GridApi> => {
  let api: GridApi | undefined;

  render(
    <DialFileManager
      items={buildItems(names)}
      defaultPath={ROOT_PATH}
      onGridApiChange={(gridApi) => (api = gridApi)}
    />,
  );

  await waitFor(() => expect(api).toBeTruthy());
  await waitFor(() => expect(api!.getDisplayedRowCount()).toBe(names.length));

  return api!;
};

const sortedNames = (api: GridApi, sort: 'asc' | 'desc'): string[] => {
  api.applyColumnState({ state: [{ colId: 'name', sort }] });

  const names: string[] = [];
  api.forEachNodeAfterFilterAndSort((node) => {
    const name = (node.data as { name?: string } | undefined)?.name;
    if (name) names.push(name);
  });

  return names;
};

describe('Dial UI Kit :: FileManager name sorting', () => {
  /*
   * Changing the column state starts AG Grid's column animation, whose `flush`
   * schedules a 200ms timer that still touches `document`. When the last test
   * ends sooner than that, jsdom is torn down first and the timer throws an
   * unhandled `ReferenceError`, failing the run although every test passed.
   * Waiting a little longer than the timer lets it fire while jsdom is alive.
   */
  afterAll(async () => {
    await new Promise((resolve) => setTimeout(resolve, AG_GRID_FLUSH_MS + 50));
  });

  test('sorts names alphabetically without regard to letter case', async () => {
    const api = await renderGrid(NAMES);

    expect(sortedNames(api, 'asc')).toEqual([
      'appdata',
      'banana',
      'code app 07.08',
      'New folder 1',
      'New folder 2',
      'New folder 10',
      'Uno-Rules-PDF-Official-Rules-unorules.org_ (1).pdf',
      'Zebra',
    ]);
  });

  test('does not place all uppercase names before lowercase ones', async () => {
    const api = await renderGrid(['Zebra', 'appdata', 'Banana', 'cherry']);

    expect(sortedNames(api, 'asc')).toEqual([
      'appdata',
      'Banana',
      'cherry',
      'Zebra',
    ]);
  });

  test('orders numbered folders numerically rather than lexicographically', async () => {
    const api = await renderGrid([
      'New folder 10',
      'New folder 2',
      'New folder 1',
    ]);

    expect(sortedNames(api, 'asc')).toEqual([
      'New folder 1',
      'New folder 2',
      'New folder 10',
    ]);
  });

  test('reverses the same case-insensitive order on descending sort', async () => {
    const api = await renderGrid(['Zebra', 'appdata', 'Banana', 'cherry']);

    expect(sortedNames(api, 'desc')).toEqual([
      'Zebra',
      'cherry',
      'Banana',
      'appdata',
    ]);
  });
});
