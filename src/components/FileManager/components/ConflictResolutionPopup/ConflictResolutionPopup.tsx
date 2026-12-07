import {
  NeutralButton,
  PrimaryButton,
  FileName,
  FolderName,
  Grid,
  Dropdown,
  DropdownTrigger,
  Popup,
  PopupSize,
  RadioGroup,
  ElementSize,
  InlineSelectTrigger,
  mergeClasses,
} from '@epam/ai-dial-ui-kit';
import { BASE_FILE_MANAGER_ICON_SIZE } from '@/components/FileManager/constants';
import type { DropdownItem, RadioGroupItem } from '@epam/ai-dial-ui-kit';
import type { DialFile } from '@/models/file';
import { DialFileNodeType } from '@/models/file';
import {
  DialFileManagerConflictActions,
  DialFileManagerConflictStrategies,
} from '@/types/file-manager';
import { IconCircleFilled } from '@tabler/icons-react';
import type { ColDef } from 'ag-grid-community';
import { type FC, useCallback, useMemo, useState } from 'react';

export interface FileConflictDecision {
  file: DialFile;
  action: DialFileManagerConflictActions;
}

export interface ConflictResolutionPopupProps {
  open: boolean;
  onClose: () => void;
  onReplace: () => void;
  onDuplicate: () => void;
  onDecideForEach?: (decisions: FileConflictDecision[]) => void;
  conflictingFiles: DialFile[];
  singleFileTitle?: string;
  multipleFilesTitle?: string;
  message?: string;

  actionLabels?: {
    [DialFileManagerConflictActions.Replace]?: string;
    [DialFileManagerConflictActions.Duplicate]?: string;
    [DialFileManagerConflictActions.Cancel]?: string;
  };

  strategyLabels?: {
    [DialFileManagerConflictStrategies.ReplaceAll]?: string;
    [DialFileManagerConflictStrategies.DuplicateAll]?: string;
    [DialFileManagerConflictStrategies.DecideForEach]?: string;
  };

  confirmLabel?: string;
  cancelLabel?: string;
  nameColumnLabel?: string;
  actionColumnLabel?: string;
}

interface ConflictGridRow {
  id: string;
  name: string;
  path: string;
  nodeType: DialFileNodeType;
  action: DialFileManagerConflictActions;
}

/**
 * ConflictResolutionPopup
 *
 * A popup dialog for resolving file name conflicts during copy or move operations.
 * Shows different UI based on number of conflicting files:
 * - Single file: Simple Replace/Duplicate choice with radio buttons
 * - Multiple files: Replace all / Duplicate all / Decide for each strategy with optional grid
 *
 * When "Decide for each" is selected, displays a grid with dropdown selectors for individual
 * file resolution (Replace/Duplicate/Cancel). A long list scrolls inside the grid, while the
 * message, the strategy options, the column header and the footer stay in view.
 *
 * @example
 * ```tsx
 * // Single file conflict
 * <ConflictResolutionPopup
 *   open={isOpen}
 *   onClose={handleClose}
 *   onReplace={handleReplace}
 *   onDuplicate={handleDuplicate}
 *   conflictingFiles={[file]}
 * />
 *
 * // Multiple files with custom labels
 * <ConflictResolutionPopup
 *   open={isOpen}
 *   onClose={handleClose}
 *   onReplace={handleReplaceAll}
 *   onDuplicate={handleDuplicateAll}
 *   onDecideForEach={handleDecisions}
 *   conflictingFiles={files}
 *   actionLabels={{
 *     [DialFileManagerConflictActions.Replace]: 'Overwrite',
 *     [DialFileManagerConflictActions.Duplicate]: 'Keep Both',
 *   }}
 *   strategyLabels={{
 *     [DialFileManagerConflictStrategies.ReplaceAll]: 'Overwrite All',
 *     [DialFileManagerConflictStrategies.DuplicateAll]: 'Keep All',
 *   }}
 * />
 * ```
 *
 * @param open - Whether the popup is visible
 * @param onClose - Callback fired when the popup is closed
 * @param onReplace - Callback fired when Replace/Replace All is confirmed
 * @param onDuplicate - Callback fired when Duplicate/Duplicate All is confirmed
 * @param [onDecideForEach] - Callback fired when individual decisions are confirmed; receives array of decisions
 * @param conflictingFiles - Array of files with name conflicts
 * @param [singleFileTitle="Replace Or Duplicate Item"] - Title for single file conflicts
 * @param [multipleFilesTitle="Replace Or Duplicate Items"] - Title for multiple file conflicts
 * @param [message] - Custom message (overrides default conflict description)
 * @param [actionLabels] - Custom labels for conflict actions (Replace/Duplicate/Cancel)
 * @param [strategyLabels] - Custom labels for conflict strategies (Replace all/Duplicate all/Decide for each)
 * @param [confirmLabel="Confirm"] - Label for the confirm button
 * @param [cancelLabel="Cancel"] - Label for the cancel button
 * @param [nameColumnLabel="Name"] - Label for the file name column in the grid
 * @param [actionColumnLabel="Action"] - Label for the action column in the grid
 */
export const ConflictResolutionPopup: FC<ConflictResolutionPopupProps> = ({
  open,
  onClose,
  onReplace,
  onDuplicate,
  onDecideForEach,
  conflictingFiles,
  singleFileTitle = 'Replace Or Duplicate Item',
  multipleFilesTitle = 'Replace Or Duplicate Items',
  message,
  actionLabels,
  strategyLabels,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  nameColumnLabel = 'Name',
  actionColumnLabel = 'Action',
}) => {
  const isSingleFile = conflictingFiles.length === 1;
  const fileName = isSingleFile ? conflictingFiles[0]?.name : '';

  const replaceLabel =
    actionLabels?.[DialFileManagerConflictActions.Replace] ?? 'Replace';
  const duplicateLabel =
    actionLabels?.[DialFileManagerConflictActions.Duplicate] ?? 'Duplicate';
  const cancelActionLabel =
    actionLabels?.[DialFileManagerConflictActions.Cancel] ?? 'Cancel';

  const replaceAllLabel =
    strategyLabels?.[DialFileManagerConflictStrategies.ReplaceAll] ??
    'Replace all';
  const duplicateAllLabel =
    strategyLabels?.[DialFileManagerConflictStrategies.DuplicateAll] ??
    'Duplicate all';
  const decideForEachLabel =
    strategyLabels?.[DialFileManagerConflictStrategies.DecideForEach] ??
    'Decide for each';

  const [singleFileMode, setSingleFileMode] = useState(
    DialFileManagerConflictActions.Replace,
  );

  const [strategy, setStrategy] = useState(
    DialFileManagerConflictStrategies.ReplaceAll,
  );
  const [fileDecisions, setFileDecisions] = useState<
    Map<string, DialFileManagerConflictActions>
  >(
    new Map(
      conflictingFiles.map((file) => [
        file.path,
        DialFileManagerConflictActions.Replace,
      ]),
    ),
  );

  const [openDropdownPath, setOpenDropdownPath] = useState<string | undefined>(
    undefined,
  );

  const title = isSingleFile ? singleFileTitle : multipleFilesTitle;

  const defaultSingleFileMessage = (
    <>
      Item with the name <span className="text-primary">"{fileName}"</span>{' '}
      already exists in this destination.
    </>
  );

  const defaultMultipleFilesMessage = `${conflictingFiles.length} items with the same names already exist in this destination.`;

  const displayMessage =
    message ??
    (isSingleFile ? defaultSingleFileMessage : defaultMultipleFilesMessage);

  // Radio options for single file
  const singleFileRadioOptions: RadioGroupItem[] = useMemo(
    () => [
      {
        value: DialFileManagerConflictActions.Replace,
        label: replaceLabel,
      },
      {
        value: DialFileManagerConflictActions.Duplicate,
        label: duplicateLabel,
      },
    ],
    [replaceLabel, duplicateLabel],
  );

  const gridRows = useMemo<ConflictGridRow[]>(() => {
    return conflictingFiles.map((file) => ({
      id: file.path,
      name: file.name,
      path: file.path,
      nodeType: file.nodeType ?? DialFileNodeType.ITEM,
      action:
        fileDecisions.get(file.path) || DialFileManagerConflictActions.Replace,
    }));
  }, [conflictingFiles, fileDecisions]);

  const columnDefs = useMemo<ColDef<ConflictGridRow>[]>(() => {
    return [
      {
        field: 'name',
        headerName: nameColumnLabel,
        flex: 1,
        minWidth: 200,
        floatingFilter: false,
        filter: false,
        resizable: false,
        cellRenderer: (params: { data: ConflictGridRow }) => {
          return params.data?.nodeType === DialFileNodeType.FOLDER ? (
            <FolderName
              name={params.data.name}
              iconSize={BASE_FILE_MANAGER_ICON_SIZE}
            />
          ) : (
            <FileName
              name={params.data.name}
              iconSize={BASE_FILE_MANAGER_ICON_SIZE}
            />
          );
        },
      },
      {
        field: 'action',
        headerName: actionColumnLabel,
        width: 140,
        suppressSizeToFit: true,
        sortable: false,
        filter: false,
        floatingFilter: false,
        resizable: false,
        cellRenderer: (params: { data: ConflictGridRow }) => {
          if (!params.data) return null;

          const dropdownItems: DropdownItem[] = [
            {
              key: DialFileManagerConflictActions.Replace,
              label: replaceLabel,
              icon: <IconCircleFilled size={10} className="text-violet-1" />,
            },
            {
              key: DialFileManagerConflictActions.Duplicate,
              label: duplicateLabel,
              icon: <IconCircleFilled size={10} className="text-success" />,
            },
            {
              key: DialFileManagerConflictActions.Cancel,
              label: cancelActionLabel,
              icon: <IconCircleFilled size={10} className="text-error" />,
            },
          ];

          /*
           * The trigger renders the chosen action as plain text, so its label
           * comes from the source strings rather than from the dropdown item,
           * whose own `label` is a ReactNode.
           */
          const triggerLabels: Record<DialFileManagerConflictActions, string> =
            {
              [DialFileManagerConflictActions.Replace]: replaceLabel,
              [DialFileManagerConflictActions.Duplicate]: duplicateLabel,
              [DialFileManagerConflictActions.Cancel]: cancelActionLabel,
            };

          const isOpen = openDropdownPath === params.data.path;

          return (
            <div className="flex items-center h-full">
              <Dropdown
                trigger={[DropdownTrigger.Click]}
                open={isOpen}
                items={dropdownItems}
                onItemClick={({ key }) => {
                  setFileDecisions((prev) => {
                    const next = new Map(prev);
                    next.set(
                      params.data.path,
                      key as DialFileManagerConflictActions,
                    );
                    return next;
                  });
                  setOpenDropdownPath(undefined);
                }}
                placement="bottom-start"
                matchReferenceWidth={false}
                allowedPlacements={['bottom-start', 'top-start']}
                onOpenChange={(open) => {
                  setOpenDropdownPath(open ? params.data.path : undefined);
                }}
              >
                <InlineSelectTrigger
                  size={ElementSize.Small}
                  isOpen={isOpen}
                  aria-label={actionColumnLabel}
                  label={triggerLabels[params.data.action]}
                />
              </Dropdown>
            </div>
          );
        },
      },
    ];
  }, [
    nameColumnLabel,
    actionColumnLabel,
    replaceLabel,
    duplicateLabel,
    cancelActionLabel,
    openDropdownPath,
  ]);

  // The grid is rendered under the radio group, not as an option's `content`:
  // the group's option wrappers cannot take part in the popup body's flex
  // layout, so a grid inside them could not scroll on its own.
  const multipleFilesRadioOptions: RadioGroupItem[] = useMemo(
    () => [
      {
        value: DialFileManagerConflictStrategies.ReplaceAll,
        label: replaceAllLabel,
      },
      {
        value: DialFileManagerConflictStrategies.DuplicateAll,
        label: duplicateAllLabel,
      },
      {
        value: DialFileManagerConflictStrategies.DecideForEach,
        label: decideForEachLabel,
      },
    ],
    [replaceAllLabel, duplicateAllLabel, decideForEachLabel],
  );

  const showDecisionsGrid =
    !isSingleFile &&
    strategy === DialFileManagerConflictStrategies.DecideForEach;

  const resetState = useCallback(() => {
    setSingleFileMode(DialFileManagerConflictActions.Replace);
    setStrategy(DialFileManagerConflictStrategies.ReplaceAll);
    setFileDecisions(
      new Map(
        conflictingFiles.map((file) => [
          file.path,
          DialFileManagerConflictActions.Replace,
        ]),
      ),
    );
  }, [conflictingFiles]);

  const handleClose = useCallback(() => {
    resetState();
    onClose();
  }, [resetState, onClose]);

  const handleConfirm = useCallback(() => {
    resetState();
    if (isSingleFile) {
      if (singleFileMode === DialFileManagerConflictActions.Replace) {
        onReplace();
      } else {
        onDuplicate();
      }
    } else {
      if (strategy === DialFileManagerConflictStrategies.ReplaceAll) {
        onReplace();
      } else if (strategy === DialFileManagerConflictStrategies.DuplicateAll) {
        onDuplicate();
      } else if (
        strategy === DialFileManagerConflictStrategies.DecideForEach &&
        onDecideForEach
      ) {
        const decisions: FileConflictDecision[] = conflictingFiles.map(
          (file) => ({
            file,
            action:
              fileDecisions.get(file.path) ||
              DialFileManagerConflictActions.Replace,
          }),
        );
        onDecideForEach(decisions);
      }
    }
  }, [
    resetState,
    isSingleFile,
    singleFileMode,
    onReplace,
    onDuplicate,
    strategy,
    onDecideForEach,
    conflictingFiles,
    fileDecisions,
  ]);

  return (
    <Popup
      open={open}
      onClose={handleClose}
      size={isSingleFile ? PopupSize.Sm : PopupSize.Md}
      className={mergeClasses([
        !isSingleFile && 'w-[600px]',
        // The grid fills the popup, which needs a definite height to flex into:
        // it takes the whole overlay height (the popup base class sets
        // `md:h-auto`, so the `md:` variant has to be overridden too).
        showDecisionsGrid && 'h-full md:h-full',
      ])}
      header={title}
      preventKeyboardOnOpen
      // In grid mode the body is a non-scrolling flex column: the message and
      // the strategy options stay pinned and only the grid scrolls its rows.
      // Otherwise there is nothing to scroll, so the default body is kept.
      bodyClassName={
        showDecisionsGrid ? 'flex flex-col overflow-hidden' : undefined
      }
      footer={
        <div className="flex justify-end gap-3 py-4 px-6 border-t border-tertiary">
          <NeutralButton onClick={handleClose} label={cancelLabel} />
          <PrimaryButton onClick={handleConfirm} label={confirmLabel} />
        </div>
      }
    >
      <div className="flex min-h-0 grow flex-col px-6 py-4">
        {/* Pinned part: never shrinks, so only the grid below gives up height. */}
        <div className="shrink-0">
          <p className="text-secondary mb-4 break-words">{displayMessage}</p>

          {isSingleFile ? (
            <RadioGroup
              id="single-file-conflict"
              ariaLabel={title}
              items={singleFileRadioOptions}
              value={singleFileMode}
              onChange={(value) =>
                setSingleFileMode(value as DialFileManagerConflictActions)
              }
            />
          ) : (
            <RadioGroup
              id="multiple-files-conflict"
              ariaLabel={title}
              items={multipleFilesRadioOptions}
              value={strategy}
              onChange={(value) =>
                setStrategy(value as DialFileManagerConflictStrategies)
              }
            />
          )}
        </div>

        {showDecisionsGrid && (
          /*
           * The grid region takes all the height the popup has left. It is
           * absolutely positioned inside because a percentage height cannot
           * resolve against a flexed item.
           */
          <div
            data-testid="conflict-resolution-grid"
            className="relative mt-3 min-h-24 flex-1"
          >
            <div className="absolute inset-0">
              <Grid<ConflictGridRow>
                columnDefs={columnDefs}
                rowData={gridRows}
                getRowId={(row) => row.id}
                wrapCustomCellRenderers={false}
                alternateOddRowColors={false}
              />
            </div>
          </div>
        )}
      </div>
    </Popup>
  );
};
