export type FsaPermissionMode = 'read' | 'readwrite'

export interface FsaPermissionDescriptor {
  mode?: FsaPermissionMode
}

export interface FsaDirectoryPickerOptions {
  id?: string
  mode?: FsaPermissionMode
  startIn?:
    | 'desktop'
    | 'documents'
    | 'downloads'
    | 'music'
    | 'pictures'
    | 'videos'
    | FileSystemHandle
}

export interface FsaPermissionCapableHandle {
  queryPermission?: (
    descriptor?: FsaPermissionDescriptor,
  ) => Promise<PermissionState>
  requestPermission?: (
    descriptor?: FsaPermissionDescriptor,
  ) => Promise<PermissionState>
}

export interface FsaFileHandle extends FileSystemFileHandle, FsaPermissionCapableHandle {}

export interface FsaDirectoryHandle
  extends FileSystemDirectoryHandle,
    FsaPermissionCapableHandle {}

export interface FsaWindow extends Window {
  showDirectoryPicker?: (
    options?: FsaDirectoryPickerOptions,
  ) => Promise<FsaDirectoryHandle>
}
