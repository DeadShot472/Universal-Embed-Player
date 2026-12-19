// Proposed boundary for a metadata provider. No network calls or URL resolution.
export function normalizeMetadata(payload) {
  if (!payload || (payload.errno !== 0 && payload.errno !== '0')) {
    throw new Error('Metadata request did not succeed');
  }
  if (!Array.isArray(payload.list)) throw new TypeError('Invalid metadata list');
  return payload.list.map(file => {
    const name = file?.server_filename;
    const directory = file?.isdir;
    if (typeof name !== 'string' || !name.trim() || ![0, 1, '0', '1'].includes(directory)) {
      throw new TypeError('Invalid file metadata');
    }
    const rawSize = file.size;
    const size = typeof rawSize === 'number' || (typeof rawSize === 'string' && /^\d+$/.test(rawSize))
      ? Number(rawSize) : NaN;
    const rawId = file.fs_id;
    const id = typeof rawId === 'string' && /^\d+$/.test(rawId)
      ? rawId : Number.isSafeInteger(rawId) && rawId >= 0 ? String(rawId) : null;
    return Object.freeze({
      name,
      id,
      sizeBytes: Number.isSafeInteger(size) && size >= 0 ? size : null,
      isDirectory: directory === 1 || directory === '1',
      mediaStatus: 'unresolved'
    });
  });
}
