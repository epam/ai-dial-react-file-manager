import { useMemo } from 'react';
import { DialFilePermission, type DialFile } from '@/models/file';
import { DialFileManagerActions } from '@/types/file-manager';
import type { DropdownItem } from '@epam/ai-dial-ui-kit';
import {
  IconCopy,
  IconDownload,
  IconPencilMinus,
  IconTrashX,
  IconInfoCircle,
  IconExternalLink,
  IconEye,
  IconUserX,
} from '@tabler/icons-react';
import CopyToIcon from '@/assets/icons/copy-to.svg?react';
import MoveToIcon from '@/assets/icons/move-to.svg?react';
import AddChild from '@/assets/icons/add-child.svg?react';
import AddSibling from '@/assets/icons/add-sibling.svg?react';
import { DropdownItemType } from '@epam/ai-dial-ui-kit';
import { FILE_MANAGER_ICON_PROPS } from '@/constants/icon';
import { DialFileNodeType } from '@/models/file';
import {
  cleanForbiddenSymbolsRegExp,
  getRestrictedItemProps,
  type GetItemActionRestriction,
} from '../utils';

export interface UseGridContextMenuProps {
  actionLabels?: {
    [DialFileManagerActions.AddSibling]?: string;
    [DialFileManagerActions.AddChild]?: string;
    [DialFileManagerActions.Copy]?: string;
    [DialFileManagerActions.Duplicate]?: string;
    [DialFileManagerActions.Copy]?: string;
    [DialFileManagerActions.Rename]?: string;
    [DialFileManagerActions.Download]?: string;
    [DialFileManagerActions.ManagePermissions]?: string;
    [DialFileManagerActions.Preview]?: string;
    [DialFileManagerActions.Delete]?: string;
    [DialFileManagerActions.Move]?: string;
    [DialFileManagerActions.Info]?: string;
    [DialFileManagerActions.Unshare]?: string;
    [DialFileManagerActions.RemoveAccess]?: string;
    [DialFileManagerActions.OpenInNewTab]?: string;
  };
  onDuplicate: (file: DialFile) => void;
  onCopy: (file: DialFile) => void;
  onMove: (file: DialFile) => void;
  onDownload: (file: DialFile) => void;
  onRename: (filePath: string) => void;
  onDelete: (file: DialFile, parentFolderPath: string) => void;
  onInfo: (file: DialFile) => void;
  onUnshare: (file: DialFile) => void;
  onRemoveAccess?: (file: DialFile) => void;
  sharedWithMeIds?: string[];
  sharedByMePaths?: Set<string>;
  onManagePermissions?: (path?: string) => void;
  onPreview?: (path?: string) => void;
  onOpenInNewTab?: (file: DialFile) => void;
  previewExtensions?: string[];
  isRenameFileAvailable?: boolean;
  isDuplicateFolderAvailable?: boolean;
  getItemActionRestriction?: GetItemActionRestriction;
  forbiddenSymbolsRegExp?: RegExp;
  skipForbiddenSymbolsCheckForActions?: boolean;
  onGridCreateSiblingFolder: (files: DialFile[]) => void;
  onGridCreateChildFolder: (files: DialFile[]) => void;
}

export const useGridContextMenu = ({
  actionLabels,
  onDuplicate,
  onCopy,
  onMove,
  onDownload,
  onRename,
  onDelete,
  onInfo,
  onUnshare,
  onRemoveAccess,
  sharedWithMeIds,
  sharedByMePaths,
  onManagePermissions,
  onPreview,
  onOpenInNewTab,
  previewExtensions,
  isRenameFileAvailable = true,
  isDuplicateFolderAvailable = true,
  getItemActionRestriction,
  forbiddenSymbolsRegExp,
  skipForbiddenSymbolsCheckForActions,
  onGridCreateSiblingFolder,
  onGridCreateChildFolder,
}: UseGridContextMenuProps) => {
  return useMemo(() => {
    return (file: DialFile): DropdownItem[] => {
      const items: DropdownItem[] = [];

      if (!actionLabels) {
        return items;
      }

      const hasRestrictedSymbolsInName =
        !skipForbiddenSymbolsCheckForActions &&
        cleanForbiddenSymbolsRegExp(forbiddenSymbolsRegExp)?.test(file.name);

      if (
        actionLabels[DialFileManagerActions.AddSibling] &&
        file.nodeType === DialFileNodeType.FOLDER
      ) {
        items.push({
          key: 'addSibling',
          label: actionLabels[DialFileManagerActions.AddSibling],
          icon: (
            <AddSibling
              width={FILE_MANAGER_ICON_PROPS.size}
              height={FILE_MANAGER_ICON_PROPS.size}
              className="text-secondary"
            />
          ),
          onClick: () => onGridCreateSiblingFolder([file]),
        });
      }

      if (
        actionLabels[DialFileManagerActions.AddChild] &&
        file.nodeType === DialFileNodeType.FOLDER &&
        !hasRestrictedSymbolsInName
      ) {
        items.push(
          {
            key: 'addChild',
            label: actionLabels[DialFileManagerActions.AddChild],
            icon: (
              <AddChild
                width={FILE_MANAGER_ICON_PROPS.size}
                height={FILE_MANAGER_ICON_PROPS.size}
                className="text-secondary"
              />
            ),
            onClick: () => onGridCreateChildFolder([file]),
          },
          {
            key: 'divider',
            type: DropdownItemType.Divider,
          },
        );
      }

      if (
        actionLabels[DialFileManagerActions.OpenInNewTab] &&
        typeof onOpenInNewTab === 'function' &&
        file.nodeType === DialFileNodeType.ITEM &&
        !hasRestrictedSymbolsInName
      ) {
        items.push({
          key: DialFileManagerActions.OpenInNewTab,
          label: actionLabels[DialFileManagerActions.OpenInNewTab],
          icon: (
            <IconExternalLink
              {...FILE_MANAGER_ICON_PROPS}
              className="text-secondary"
            />
          ),
          onClick: () => onOpenInNewTab?.(file),
        });
      }

      const isDuplicateAvailable =
        file.nodeType === DialFileNodeType.ITEM ||
        (file.nodeType === DialFileNodeType.FOLDER &&
          isDuplicateFolderAvailable);

      if (
        actionLabels[DialFileManagerActions.Duplicate] &&
        isDuplicateAvailable &&
        !hasRestrictedSymbolsInName
      ) {
        items.push({
          key: DialFileManagerActions.Duplicate,
          label: actionLabels[DialFileManagerActions.Duplicate],
          icon: (
            <IconCopy {...FILE_MANAGER_ICON_PROPS} className="text-secondary" />
          ),
          onClick: () => onDuplicate(file),
        });
      }

      if (
        actionLabels[DialFileManagerActions.Copy] &&
        !hasRestrictedSymbolsInName
      ) {
        items.push({
          key: DialFileManagerActions.Copy,
          label: actionLabels[DialFileManagerActions.Copy],
          icon: (
            <CopyToIcon
              width={FILE_MANAGER_ICON_PROPS.size}
              height={FILE_MANAGER_ICON_PROPS.size}
              className="text-secondary"
            />
          ),
          ...getRestrictedItemProps(
            getItemActionRestriction?.(file, DialFileManagerActions.Copy),
          ),
          onClick: () => onCopy(file),
        });
      }

      if (
        actionLabels[DialFileManagerActions.Move] &&
        !hasRestrictedSymbolsInName
      ) {
        items.push({
          key: DialFileManagerActions.Move,
          label: actionLabels[DialFileManagerActions.Move],
          icon: (
            <MoveToIcon
              width={FILE_MANAGER_ICON_PROPS.size}
              height={FILE_MANAGER_ICON_PROPS.size}
              className="text-secondary"
            />
          ),
          ...getRestrictedItemProps(
            getItemActionRestriction?.(file, DialFileManagerActions.Move),
          ),
          onClick: () => onMove(file),
        });
      }

      if (
        actionLabels[DialFileManagerActions.Download] &&
        !hasRestrictedSymbolsInName
      ) {
        items.push({
          key: DialFileManagerActions.Download,
          label: actionLabels[DialFileManagerActions.Download],
          icon: (
            <IconDownload
              {...FILE_MANAGER_ICON_PROPS}
              className="text-secondary"
            />
          ),
          ...getRestrictedItemProps(
            getItemActionRestriction?.(file, DialFileManagerActions.Download),
          ),
          onClick: () => onDownload(file),
        });
      }

      if (
        actionLabels[DialFileManagerActions.ManagePermissions] &&
        typeof onManagePermissions === 'function' &&
        file.nodeType === DialFileNodeType.FOLDER &&
        !hasRestrictedSymbolsInName
      ) {
        items.push({
          key: DialFileManagerActions.ManagePermissions,
          label: actionLabels[DialFileManagerActions.ManagePermissions],
          icon: (
            <IconExternalLink
              {...FILE_MANAGER_ICON_PROPS}
              className="text-secondary"
            />
          ),
          onClick: () => onManagePermissions?.(file.path),
        });
      }

      const parts = file.name.split('.');
      const extension = parts.length > 1 ? parts[parts.length - 1] : '';
      const isPreviewAvailable =
        extension && previewExtensions?.includes(`.${extension}`);

      if (
        actionLabels[DialFileManagerActions.Preview] &&
        typeof onPreview === 'function' &&
        file.nodeType === DialFileNodeType.ITEM &&
        isPreviewAvailable &&
        !hasRestrictedSymbolsInName
      ) {
        items.push({
          key: DialFileManagerActions.Preview,
          label: actionLabels[DialFileManagerActions.Preview],
          icon: (
            <IconEye {...FILE_MANAGER_ICON_PROPS} className="text-secondary" />
          ),
          onClick: () => onPreview?.(file.path),
        });
      }

      const emptyOrWritePermissions =
        !file.permissions ||
        file.permissions.includes(DialFilePermission.WRITE);

      const isRenameAvailable =
        file.nodeType === DialFileNodeType.FOLDER ||
        (file.nodeType === DialFileNodeType.ITEM && isRenameFileAvailable);
      if (
        actionLabels[DialFileManagerActions.Rename] &&
        isRenameAvailable &&
        emptyOrWritePermissions
      ) {
        items.push({
          key: DialFileManagerActions.Rename,
          label: actionLabels[DialFileManagerActions.Rename],
          icon: (
            <IconPencilMinus
              {...FILE_MANAGER_ICON_PROPS}
              className="text-secondary"
            />
          ),
          ...getRestrictedItemProps(
            getItemActionRestriction?.(file, DialFileManagerActions.Rename),
          ),
          onClick: () => onRename(file.path),
        });
      }

      if (
        actionLabels[DialFileManagerActions.Info] &&
        file.nodeType === DialFileNodeType.ITEM &&
        !hasRestrictedSymbolsInName
      ) {
        items.push({
          key: DialFileManagerActions.Info,
          label: actionLabels[DialFileManagerActions.Info],
          icon: (
            <IconInfoCircle
              {...FILE_MANAGER_ICON_PROPS}
              className="text-secondary"
            />
          ),
          onClick: () => onInfo(file),
        });
      }

      if (
        actionLabels[DialFileManagerActions.Unshare] &&
        sharedWithMeIds?.includes(file.path)
      ) {
        items.push({
          key: DialFileManagerActions.Unshare,
          label: actionLabels[DialFileManagerActions.Unshare],
          icon: (
            <IconTrashX
              {...FILE_MANAGER_ICON_PROPS}
              className="text-secondary"
            />
          ),
          onClick: () => onUnshare(file),
        });
      }

      if (
        actionLabels[DialFileManagerActions.RemoveAccess] &&
        sharedByMePaths?.has(file.path) &&
        onRemoveAccess
      ) {
        items.push({
          key: DialFileManagerActions.RemoveAccess,
          label: actionLabels[DialFileManagerActions.RemoveAccess],
          icon: (
            <IconUserX
              {...FILE_MANAGER_ICON_PROPS}
              className="text-secondary"
            />
          ),
          onClick: () => onRemoveAccess(file),
        });
      }

      if (
        actionLabels[DialFileManagerActions.Delete] &&
        emptyOrWritePermissions
      ) {
        items.push({
          key: DialFileManagerActions.Delete,
          label: actionLabels[DialFileManagerActions.Delete],
          icon: <IconTrashX {...FILE_MANAGER_ICON_PROPS} />,
          danger: true,
          ...getRestrictedItemProps(
            getItemActionRestriction?.(file, DialFileManagerActions.Delete),
          ),
          onClick: () => onDelete(file, file.parentPath ?? ''),
        });
      }

      return items;
    };
  }, [
    actionLabels,
    onDuplicate,
    onCopy,
    onMove,
    onDownload,
    onDelete,
    onRename,
    onInfo,
    onUnshare,
    onRemoveAccess,
    sharedWithMeIds,
    sharedByMePaths,
    onManagePermissions,
    onPreview,
    onOpenInNewTab,
    previewExtensions,
    isRenameFileAvailable,
    isDuplicateFolderAvailable,
    getItemActionRestriction,
    forbiddenSymbolsRegExp,
    skipForbiddenSymbolsCheckForActions,
    onGridCreateChildFolder,
    onGridCreateSiblingFolder,
  ]);
};
