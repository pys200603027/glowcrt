namespace RetroCrt {
  interface ZipMember {
    path: string;
    start: number;
    end: number;
    size: number;
    method: number;
    crc: number;
    directory: boolean;
  }

  export function crc32(bytes: Uint8Array): number {
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ -1) >>> 0;
  }

  export async function readShaderZip(file: File, backup = false): Promise<Map<string, Blob>> {
    const ceiling = backup ? importLimits.library + 32 * 1024 ** 2 : importLimits.archive;
    if (file.size > ceiling || file.size < 22) throw new AppError("zipSize");
    const data = await file.arrayBuffer();
    const view = new DataView(data);
    const bytes = new Uint8Array(data);
    const u16 = (at: number) => view.getUint16(at, true);
    const u32 = (at: number) => view.getUint32(at, true);
    const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    let end = bytes.length - 22;
    const first = Math.max(0, end - 65535);
    while (end >= first && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
    if (end < first) throw new AppError("zipDirectoryMissing");
    const count = u16(end + 10);
    const central = u32(end + 16);
    if (u16(end + 4) || u16(end + 6) || u16(end + 8) !== count || central + u32(end + 12) !== end) {
      throw new AppError("zipFormat");
    }
    if (!count || count > (backup ? importLimits.files * importLimits.packs + 1 : importLimits.files))
      throw new AppError("zipCount");
    const entries: ZipMember[] = [];
    const ranges: { start: number; end: number }[] = [];
    const names = new Set<string>();
    let total = 0;
    let offset = central;
    for (let index = 0; index < count; index++) {
      if (offset + 46 > end || u32(offset) !== 0x02014b50) throw new AppError("zipDirectory");
      const flags = u16(offset + 8),
        method = u16(offset + 10);
      const compressed = u32(offset + 20),
        size = u32(offset + 24),
        length = u16(offset + 28);
      const local = u32(offset + 42);
      const next = offset + 46 + length + u16(offset + 30) + u16(offset + 32);
      const mode = u32(offset + 38) >>> 16;
      if (flags & ~0x80e || (method !== 0 && method !== 8) || u16(offset + 34) || (mode & 0xf000) === 0xa000)
        throw new AppError("zipMethod");
      total += size;
      if (
        size > (backup ? 24 * 1024 ** 2 : importLimits.file) ||
        total > (backup ? ceiling : importLimits.expanded)
      )
        throw new AppError("zipLimit");
      if (
        next > end ||
        local + 30 > central ||
        u32(local) !== 0x04034b50 ||
        u16(local + 6) !== flags ||
        u16(local + 8) !== method ||
        u16(local + 26) !== length
      ) {
        throw new AppError("zipEntry");
      }
      const rawName = bytes.subarray(offset + 46, offset + 46 + length);
      if (!rawName.every((byte, pos) => byte === bytes[local + 30 + pos])) throw new AppError("zipName");
      const name = decoder.decode(rawName);
      const directory = /[/\\]$/.test(name);
      const path = importPath(directory ? name.slice(0, -1) : name);
      if (names.has(path) || (directory && size)) throw new AppError("zipDuplicate", path);
      names.add(path);
      if (
        backup &&
        (method !== 0 ||
          directory ||
          (path !== "manifest.json" && (!/^imported\/\d+\/\d+$/.test(path) || size > importLimits.file)))
      )
        throw new AppError("backupEntry");
      const start = local + 30 + length + u16(local + 28),
        stop = start + compressed;
      const crc = u32(offset + 16);
      if (stop > central || (method === 0 && compressed !== size)) throw new AppError("zipLength");
      let localEnd = stop;
      if (flags & 8) {
        const descriptor = stop + 4 <= central && u32(stop) === 0x08074b50 ? stop + 4 : stop;
        localEnd = descriptor + 12;
        if (
          localEnd > central ||
          u32(descriptor) !== crc ||
          u32(descriptor + 4) !== compressed ||
          u32(descriptor + 8) !== size
        )
          throw new AppError("zipDescriptor");
      } else if (u32(local + 14) !== crc || u32(local + 18) !== compressed || u32(local + 22) !== size) {
        throw new AppError("zipChecksum");
      }
      ranges.push({ start: local, end: localEnd });
      entries.push({ path, start, end: stop, size, method, crc, directory });
      offset = next;
    }
    ranges.sort((left, right) => left.start - right.start);
    if (offset !== end || ranges.some((range, index) => index > 0 && range.start < ranges[index - 1].end)) {
      throw new AppError("zipOverlap");
    }
    const files = new Map<string, Blob>();
    for (const entry of entries) {
      if (entry.directory || (!backup && !(importAsset(entry.path) || importNotice(entry.path)))) continue;
      let output = bytes.subarray(entry.start, entry.end);
      if (entry.method === 8) {
        const reader = new Blob([output])
          .stream()
          .pipeThrough(new DecompressionStream("deflate-raw"))
          .getReader();
        output = new Uint8Array(entry.size);
        let written = 0;
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (written + value.length > entry.size) throw new AppError("zipOverflow", entry.path);
            output.set(value, written);
            written += value.length;
          }
          if (written !== entry.size) throw new AppError("zipMismatch", entry.path);
        } finally {
          await reader.cancel().catch(() => {});
        }
      }
      if (crc32(output) !== entry.crc) throw new AppError("zipCrc", entry.path);
      files.set(entry.path, new Blob([output]));
    }
    return files;
  }
}
