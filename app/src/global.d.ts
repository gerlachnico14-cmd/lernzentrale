declare const __VERSION__: string

// Ordnerzugriff von Chrome und Edge, fehlt noch in den Typen von TypeScript.
declare function showDirectoryPicker(o?: { id?: string; mode?: 'read' | 'readwrite' }): Promise<FileSystemDirectoryHandle>
interface FileSystemHandle {
  requestPermission(o: { mode: 'read' | 'readwrite' }): Promise<PermissionState>
}
