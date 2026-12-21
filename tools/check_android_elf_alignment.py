"""Inspect 16 KiB compatibility of loadable segments in an APK's native libraries."""
import argparse
import struct
from zipfile import ZipFile

PAGE = 16384
PT_LOAD = 1


def segments(data):
    if len(data) < 16 or data[:4] != b'\x7fELF' or data[5] not in (1, 2):
        raise ValueError('invalid ELF identification')
    endian = '<' if data[5] == 1 else '>'
    if data[4] == 1:
        header, phdr = 'HHIIIIIHHHHHH', 'IIIIIIII'
        offset_index, vaddr_index, alignment_index = 1, 2, 7
    elif data[4] == 2:
        header, phdr = 'HHIQQQIHHHHHH', 'IIQQQQQQ'
        offset_index, vaddr_index, alignment_index = 2, 3, 7
    else:
        raise ValueError('unsupported ELF class')
    fields = struct.unpack_from(endian + header, data, 16)
    offset, entry_size, count = fields[4], fields[8], fields[9]
    if not count or entry_size < struct.calcsize(endian + phdr) or offset + entry_size * count > len(data):
        raise ValueError('invalid program-header table')
    for index in range(count):
        row = struct.unpack_from(endian + phdr, data, offset + index * entry_size)
        if row[0] == PT_LOAD:
            yield row[offset_index], row[vaddr_index], row[alignment_index]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk')
    args = parser.parse_args()
    failures = 0
    with ZipFile(args.apk) as apk:
        libs = sorted((entry for entry in apk.infolist() if entry.filename.startswith('lib/') and
                       entry.filename.endswith('.so')), key=lambda entry: entry.filename)
        if not libs:
            print('N/A: APK has no packaged native libraries')
        for lib in libs:
            try:
                rows = list(segments(apk.read(lib)))
                passed = bool(rows) and all(
                    alignment >= PAGE and alignment & (alignment - 1) == 0 and
                    offset % alignment == vaddr % alignment for offset, vaddr, alignment in rows
                )
                print(f'{"PASS" if passed else "FAIL"} {lib.filename} PT_LOAD p_align: ' +
                      ', '.join(f'0x{alignment:x}' for _, _, alignment in rows))
            except (ValueError, struct.error) as error:
                passed = False
                print(f'FAIL {lib.filename}: {error}')
            failures += not passed
    return int(bool(failures))


if __name__ == '__main__':
    raise SystemExit(main())
