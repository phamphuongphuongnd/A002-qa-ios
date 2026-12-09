"""Minimal MP4 inspector: frames, fps, size, duration, rotation, audio tracks. Usage: python -I mp4info.py file.mp4"""
import struct
import sys


def boxes(data, start, end):
    i = start
    while i + 8 <= end:
        size, typ = struct.unpack('>I4s', data[i:i + 8])
        hdr = 8
        if size == 1:
            size = struct.unpack('>Q', data[i + 8:i + 16])[0]
            hdr = 16
        elif size == 0:
            size = end - i
        yield typ.decode('latin1'), i + hdr, i + size
        i += size


def find(data, start, end, path):
    for typ, s, e in boxes(data, start, end):
        if typ == path[0]:
            if len(path) == 1:
                yield s, e
            else:
                yield from find(data, s, e, path[1:])


def main(p):
    data = open(p, 'rb').read()
    out = {'bytes': len(data), 'tracks': []}
    for ms, me in find(data, 0, len(data), ['moov']):
        for ts, te in find(data, ms, me, ['trak']):
            t = {}
            for hs, he in find(data, ts, te, ['mdia', 'hdlr']):
                t['handler'] = data[hs + 8:hs + 12].decode('latin1')
            for ds, de in find(data, ts, te, ['mdia', 'mdhd']):
                v = data[ds]
                if v == 1:
                    timescale, duration = struct.unpack('>IQ', data[ds + 20:ds + 32])
                else:
                    timescale, duration = struct.unpack('>II', data[ds + 12:ds + 20])
                t['timescale'] = timescale
                t['duration_s'] = round(duration / timescale, 3)
            for ks, ke in find(data, ts, te, ['tkhd']):
                v = data[ks]
                off = ks + (84 if v == 1 else 72)
                w, h = struct.unpack('>II', data[off + 4:off + 12]) if False else struct.unpack('>II', data[ke - 8:ke])
                t['tkhd_wh'] = (w >> 16, h >> 16)
                mo = ke - 8 - 36
                a, b, _, c, d = struct.unpack('>iii' 'ii', data[mo:mo + 20])[:5]
                t['matrix_ab_cd'] = (a / 65536, b / 65536, c / 65536, d / 65536)
            for ss, se in find(data, ts, te, ['mdia', 'minf', 'stbl', 'stsz']):
                t['frames'] = struct.unpack('>I', data[ss + 8:ss + 12])[0]
            for ss, se in find(data, ts, te, ['mdia', 'minf', 'stbl', 'stts']):
                n = struct.unpack('>I', data[ss + 4:ss + 8])[0]
                ent = [struct.unpack('>II', data[ss + 8 + 8 * k:ss + 16 + 8 * k]) for k in range(min(n, 4))]
                t['stts'] = ent
            for ss, se in find(data, ts, te, ['mdia', 'minf', 'stbl', 'stsd']):
                fmt = data[ss + 12:ss + 16].decode('latin1')
                t['codec'] = fmt
                if fmt in ('avc1', 'hvc1'):
                    w, h = struct.unpack('>HH', data[ss + 8 + 8 + 24:ss + 8 + 8 + 28])
                    t['coded_wh'] = (w, h)
            if 'frames' in t and t.get('duration_s'):
                t['fps'] = round(t['frames'] / t['duration_s'], 2)
            out['tracks'].append(t)
    print(out)


if __name__ == '__main__':
    main(sys.argv[1])
