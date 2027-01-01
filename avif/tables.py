# Writes tables.blood from the AV1 specification (a copy of github.com/AOMediaCodec/av1-spec):  python3 -I avif/tables.py SPEC_FOLDER
import re, sys, glob, os
spec = ''.join(open(f, encoding='utf-8').read() for f in sorted(glob.glob(sys.argv[1] + '/*.md')))
names = {}
def number(names_, start=0):
    for i, n in enumerate(names_.split()): names[n] = i + start
number(' '.join('BLOCK_' + s for s in '4X4 4X8 8X4 8X8 8X16 16X8 16X16 16X32 32X16 32X32 32X64 64X32 64X64 64X128 128X64 128X128 4X16 16X4 8X32 32X8 16X64 64X16 INVALID'.split()))
number(' '.join('TX_' + s for s in '4X4 8X8 16X16 32X32 64X64 4X8 8X4 8X16 16X8 16X32 32X16 32X64 64X32 4X16 16X4 8X32 32X8 16X64 64X16'.split()))
number('DCT_DCT ADST_DCT DCT_ADST ADST_ADST FLIPADST_DCT DCT_FLIPADST FLIPADST_FLIPADST ADST_FLIPADST FLIPADST_ADST IDTX V_DCT H_DCT V_ADST H_ADST V_FLIPADST H_FLIPADST')
def table(name):
    m = re.search(r'\b' + name + r'(\s*\[[^\]=;]*\])+\s*=\s*\{', spec)
    if not m: raise SystemExit('no table ' + name)
    i = m.end() - 1; depth = 0; j = i
    while True:
        depth += {'{': 1, '}': -1}.get(spec[j], 0); j += 1
        if depth == 0: break
    body = re.sub(r'/\*.*?\*/|//[^\n]*', ' ', spec[i:j], flags=re.S)
    body = re.sub(r'\b[A-Z_][A-Z0-9_a-z]*\b', lambda k: str(names[k[0]]), body)
    body = re.sub(r'(?<=[{,\s])0+(?=\d)', '', body)
    body = re.sub(r',\s*\}', '}', body).replace('{', '[').replace('}', ']')
    body = re.sub(r'\]\s*\[', '],[', body)
    body = re.sub(r'(\d)\s+(?=-?\d)', r'\1, ', body)
    return eval(body, {'__builtins__': {}})
def flat(t): return [y for x in t for y in flat(x)] if isinstance(t, list) else [t]
def shape(t):
    s = []
    while isinstance(t, list): s.append(len(t)); t = t[0]
    return s
out = ['namespace blood_avif', '', '// Made by tables.py from the AV1 specification, see NOTICE.md. Not edited by hand', '']
def lines(v, width=150):
    r, line = [], '   '
    for x in v:
        s = ' ' + str(x) + ','
        if len(line) + len(s) > width: r.append(line); line = '   '
        line += s
    r.append(line); return '\n'.join(r)
def put(name, v, type_, note=None):
    if note: out.append('/// ' + note)
    out.append('const %s: [%s; %d] = [\n%s\n]' % (name, type_, len(v), lines(v)))
def give(source, name, type_, note=None): put(name, flat(table(source)), type_, note)

# Probabilities. One list has all of them. Each has 2, 4, 8 or 16 places: what is left above each symbol (32768 - the table's number), zeros, and in the last place a count
def cdf_places(n): return 2 if n == 2 else 4 if n <= 4 else 8 if n <= 8 else 16
def cdf(t):
    r = []
    def go(x):
        if isinstance(x[0], list):
            for y in x: go(y)
            return
        n = len(x) - 1; assert x[n - 1] == 32768 and x[n] == 0, x
        p = cdf_places(n); r.extend([32768 - v for v in x[:n - 1]] + [0] * (p - n + 1))
    go(t); return r
first, coef, at = [], [[] for _ in range(4)], []
def one(name, blood, copies=1):
    t = table('Default_' + name + '_Cdf'); v = cdf(t) * copies
    p = cdf_places(shape(t)[-1] - 1); first.extend([0] * (-len(first) % p))
    at.append((blood, len(first))); first.extend(v)
for a in '''Intra_Frame_Y_Mode Y_FRAME_MODE; Uv_Mode_Cfl_Not_Allowed UV_MODE; Uv_Mode_Cfl_Allowed UV_MODE_CFL; Angle_Delta ANGLE; Intrabc COPIES; Partition_W8 SPLIT_8; Partition_W16 SPLIT_16; Partition_W32 SPLIT_32; Partition_W64 SPLIT_64; Partition_W128 SPLIT_128; Segment_Id SEGMENT; Tx_8x8 DEPTH_8; Tx_16x16 DEPTH_16; Tx_32x32 DEPTH_32; Tx_64x64 DEPTH_64; Txfm_Split TREE; Filter_Intra_Mode FILTER_MODE; Filter_Intra FILTER; Skip SKIP; Palette_Y_Mode HAS_COLORS; Palette_Uv_Mode HAS_COLORS_UV; Palette_Y_Size COLORS; Palette_Uv_Size COLORS_UV; Delta_Q DELTA_Q; Delta_Lf DELTA_LF; Cfl_Sign CFL_SIGNS; Cfl_Alpha CFL_ALPHA; Use_Wiener WIENER; Use_Sgrproj SELF_GUIDED; Restoration_Type RESTORE; Intra_Tx_Type_Set1 TYPE_7; Intra_Tx_Type_Set2 TYPE_5; Inter_Tx_Type_Set1 TYPE_16; Inter_Tx_Type_Set2 TYPE_12; Inter_Tx_Type_Set3 TYPE_2; Mv_Joint MV_JOINT; Mv_Sign MV_SIGN; Mv_Class MV_CLASS; Mv_Class0_Bit MV_CLASS0; Mv_Bit MV_BIT'''.split(';'):
    s, b = a.split()
    one(s, b, 5 if s == 'Delta_Lf' else 2 if s in ('Mv_Sign', 'Mv_Class0_Bit', 'Mv_Bit') else 1)
for n in range(2, 9):
    for p in 'Y', 'Uv': one('Palette_Size_%d_%s_Color' % (n, p), 'COLOR_%d%s' % (n, '' if p == 'Y' else '_UV'))
first.extend([0] * (-len(first) % 16)); at.append(('COEFS', len(first)))
for a in '''Txb_Skip ALL_ZERO; Eob_Pt_16 END_16; Eob_Pt_32 END_32; Eob_Pt_64 END_64; Eob_Pt_128 END_128; Eob_Pt_256 END_256; Eob_Pt_512 END_512; Eob_Pt_1024 END_1024; Eob_Extra END_EXTRA; Dc_Sign DC_SIGN; Coeff_Base_Eob BASE_END; Coeff_Base BASE; Coeff_Br MORE'''.split(';'):
    s, b = a.split(); t = table('Default_' + s + '_Cdf')
    if not isinstance(t[0], list): raise SystemExit(s)
    p = cdf_places(shape(t)[-1] - 1)
    for q in range(4): coef[q].extend([0] * (-len(coef[q]) % p))
    at.append((b, len(first) + len(coef[0])))
    for q in range(4): coef[q].extend(cdf(t[q]))
out.append('/// Where each kind of probability starts in the list of a tile. From COEFS on they are for coefficients')
for b, o in at: out.append('const AT_%s: u64 = %d' % (b, o))
out.append('const AT_END: u64 = %d' % (len(first) + len(coef[0])))
put('START', first, 'i16', 'What a frame starts with: 32768 minus the numbers of the specification')
put('START_COEFS', sum(coef, []), 'i16', 'The same for coefficients, for four ranges of the quantizer')

for s, b, t, n in [
    ('Partition_Subsize', 'SUBSIZE', 'u8', 'Block size after a partition: [partition * 22 + size]. 22 is none'),
    ('Subsampled_Size', 'PLANE_SIZE', 'u8', 'Block size in a plane: [size * 4 + subsampling x * 2 + subsampling y]'),
    ('Max_Tx_Size_Rect', 'MAX_TX', 'u8', None), ('Max_Tx_Depth', 'MAX_DEPTH', 'u8', None), ('Split_Tx_Size', 'SPLIT_TX', 'u8', None),
    ('Tx_Size_Sqr', 'TX_SQR', 'u8', None), ('Tx_Size_Sqr_Up', 'TX_SQR_UP', 'u8', None), ('Tx_Width_Log2', 'TX_W_LOG2', 'u8', None), ('Tx_Height_Log2', 'TX_H_LOG2', 'u8', None),
    ('Mi_Width_Log2', 'MI_W_LOG2', 'u8', None), ('Mi_Height_Log2', 'MI_H_LOG2', 'u8', None),
    ('Coeff_Base_Ctx_Offset', 'BASE_CONTEXT', 'u8', '[transform size * 25 + row * 5 + column]'),
    ('Dc_Qlookup', 'DC_Q', 'u16', '[(bit depth - 8) / 2 * 256 + index]'), ('Ac_Qlookup', 'AC_Q', 'u16', None),
    ('Dr_Intra_Derivative', 'SLOPES', 'u16', 'By angle'), ('Intra_Filter_Taps', 'FILTER_TAPS', 'i8', '[mode * 56 + pixel * 7 + tap]'),
    ('Sm_Weights_Tx_4x4', 'SMOOTH_4', 'u8', None), ('Sm_Weights_Tx_8x8', 'SMOOTH_8', 'u8', None), ('Sm_Weights_Tx_16x16', 'SMOOTH_16', 'u8', None), ('Sm_Weights_Tx_32x32', 'SMOOTH_32', 'u8', None), ('Sm_Weights_Tx_64x64', 'SMOOTH_64', 'u8', None),
    ('Cos128_Lookup', 'COS128', 'i32', None), ('Upscale_Filter', 'UPSCALE', 'i16', '[position * 8 + tap]'), ('Sgr_Params', 'GUIDED', 'u8', '[set * 4]: radius and strength of both passes'),
    ('Gaussian_Sequence', 'GAUSSIAN', 'i16', None),
]: give(s, b, t, n)

# Quantizer matrices. 32x32 is symmetric, 16x32 is 32x16 turned, and the others are taken from these two
q = table('Quantizer_Matrix'); offsets = flat(table('Qm_Offset'))
W = [1 << x for x in flat(table('Tx_Width_Log2'))]; H = [1 << x for x in flat(table('Tx_Height_Log2'))]
kept = []
for level in range(15):
    for p in range(2):
        m = q[level][p]
        assert len(m) == 3344, len(m)
        big = m[offsets[3]:offsets[3] + 1024]; wide = m[offsets[10]:offsets[10] + 512]
        def fund(tx, y, x):
            if W[tx] == H[tx]: return big[y * 32 + x]
            return wide[y * 32 + x] if W[tx] > H[tx] else wide[x * 32 + y]
        for tx in range(19):
            if W[tx] == 64 or H[tx] == 64: continue
            fw, fh = (32, 32) if W[tx] == H[tx] else (32, 16) if W[tx] > H[tx] else (16, 32)
            rw, rh = fw // W[tx], fh // H[tx]
            for y in range(H[tx]):
                for x in range(W[tx]):
                    assert m[offsets[tx] + y * W[tx] + x] == fund(tx, rh * y + (rh + 1) // 2 - 1, rw * x + (rw + 1) // 2 - 1), (level, p, tx, y, x)
        for y in range(32):
            for x in range(32): assert big[y * 32 + x] == big[x * 32 + y]
        kept += [big[y * 32 + x] for y in range(32) for x in range(y + 1)] + wide
put('MATRICES', kept, 'u8', '[(level * 2 + chroma) * 1040]: the lower half of the 32x32 matrix, row by row, then the matrix with 32 columns and 16 rows')

# The scans follow rules, see scan_of()
def rule(w, h):
    r = []
    for d in range(w + h - 1):
        c = [(y, d - y) for y in range(h) if 0 <= d - y < w]
        r += c if w < h or (w == h and d % 2 == 1) else c[::-1]
    return [y * w + x for y, x in r]
for m in re.finditer(r'\b(Default|Mrow|Mcol)_Scan_(\d+)x(\d+)\s*\[', spec):
    w, h = int(m[2]), int(m[3]); t = flat(table('%s_Scan_%dx%d' % (m[1], w, h)))
    want = rule(w, h) if m[1] == 'Default' else list(range(w * h)) if m[1] == 'Mrow' else [y * w + x for x in range(w) for y in range(h)]
    if t != want: print('scan differs', m[0], t[:12], want[:12])
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tables.blood'), 'w').write('\n'.join(out) + '\n')

# The steps of the transforms (section 7.13.2), written out. rot() turns two values, both() is their sum and difference
def brev(n, x): return int(format(x, '0%db' % n)[::-1], 2) if n else 0
cos_ = flat(table('Cos128_Lookup'))
def cos(a):
    a &= 255
    return cos_[a] if a <= 64 else -cos_[128 - a] if a <= 128 else -cos_[a - 128] if a <= 192 else cos_[256 - a]
def B(a, b, angle, flip): return ('B', a, b, cos(angle), cos(angle - 64), flip)
def H(a, b, flip): return ('H', b, a) if flip else ('H', a, b)
def dct(n):
    r = []
    def b(least, items):
        if n >= least: r.extend(B(*i) for i in items)
    def h(least, items):
        if n >= least: r.extend(H(*i) for i in items)
    R = range
    b(6, [(32 + i, 63 - i, 63 - 4 * brev(4, i), 0) for i in R(16)])
    b(5, [(16 + i, 31 - i, 6 + (brev(3, 7 - i) << 3), 0) for i in R(8)])
    h(6, [(32 + i * 2, 33 + i * 2, i & 1) for i in R(16)])
    b(4, [(8 + i, 15 - i, 12 + (brev(2, 3 - i) << 4), 0) for i in R(4)])
    h(5, [(16 + 2 * i, 17 + 2 * i, i & 1) for i in R(8)])
    b(6, [(62 - i * 4 - j, 33 + i * 4 + j, 60 - 16 * brev(2, i) + 64 * j, 1) for i in R(4) for j in R(2)])
    b(3, [(4 + i, 7 - i, 56 - 32 * i, 0) for i in R(2)])
    h(4, [(8 + 2 * i, 9 + 2 * i, i & 1) for i in R(4)])
    b(5, [(30 - 4 * i - j, 17 + 4 * i + j, 24 + (j << 6) + ((1 - i) << 5), 1) for i in R(2) for j in R(2)])
    h(6, [(32 + i * 4 + j, 35 + i * 4 - j, i & 1) for i in R(8) for j in R(2)])
    b(2, [(2 * i, 2 * i + 1, 32 + 16 * i, 1 - i) for i in R(2)])
    h(3, [(4 + 2 * i, 5 + 2 * i, i) for i in R(2)])
    b(4, [(14 - i, 9 + i, 48 + 64 * i, 1) for i in R(2)])
    h(5, [(16 + 4 * i + j, 19 + 4 * i - j, i & 1) for i in R(4) for j in R(2)])
    b(6, [(61 - i * 8 - j, 34 + i * 8 + j, 56 - i * 32 + (j >> 1) * 64, 1) for i in R(2) for j in R(4)])
    h(2, [(i, 3 - i, 0) for i in R(2)])
    b(3, [(6, 5, 32, 1)])
    h(4, [(8 + 4 * i + j, 11 + 4 * i - j, i) for i in R(2) for j in R(2)])
    b(5, [(29 - i, 18 + i, 48 + (i >> 1) * 64, 1) for i in R(4)])
    h(6, [(32 + 8 * i + j, 39 + 8 * i - j, i & 1) for i in R(4) for j in R(4)])
    h(3, [(i, 7 - i, 0) for i in R(4)])
    b(4, [(13 - i, 10 + i, 32, 1) for i in R(2)])
    h(5, [(16 + i * 8 + j, 23 + i * 8 - j, i) for i in R(2) for j in R(4)])
    b(6, [(59 - i, 36 + i, 48 if i < 4 else 112, 1) for i in R(8)])
    h(4, [(i, 15 - i, 0) for i in R(8)])
    b(5, [(27 - i, 20 + i, 32, 1) for i in R(4)])
    if n == 6:
        for i in R(8): r.extend([H(32 + i, 47 - i, 0), H(48 + i, 63 - i, 1)])
    h(5, [(i, 31 - i, 0) for i in R(16)])
    b(6, [(55 - i, 40 + i, 32, 1) for i in R(8)])
    h(6, [(i, 63 - i, 0) for i in R(32)])
    return r
def adst(n):
    R = range
    if n == 3:
        return ([B(2 * i, 2 * i + 1, 60 - 16 * i, 1) for i in R(4)] + [H(i, 4 + i, 0) for i in R(4)] + [B(4 + 3 * i, 5 + i, 48 - 32 * i, 1) for i in R(2)]
            + [H(4 * j + i, 2 + 4 * j + i, 0) for i in R(2) for j in R(2)] + [B(2 + 4 * i, 3 + 4 * i, 32, 1) for i in R(2)])
    r = [B(2 * i, 2 * i + 1, 62 - 8 * i, 1) for i in R(8)] + [H(i, 8 + i, 0) for i in R(8)]
    for i in R(2): r += [B(8 + 2 * i, 9 + 2 * i, 56 - 32 * i, 1), B(13 + 2 * i, 12 + 2 * i, 8 + 32 * i, 1)]
    return (r + [H(8 * j + i, 4 + 8 * j + i, 0) for i in R(4) for j in R(2)] + [B(4 + 8 * j + 3 * i, 5 + 8 * j + i, 48 - 32 * i, 1) for i in R(2) for j in R(2)]
        + [H(4 * j + i, 2 + 4 * j + i, 0) for i in R(2) for j in R(4)] + [B(2 + 4 * i, 3 + 4 * i, 32, 1) for i in R(4)])
steps = ['namespace blood_avif', '', '// Made by tables.py from the AV1 specification, see NOTICE.md. Not edited by hand', '']
def write(name, note, ops, before=None):
    write_as(name, note, ops, before, '(mut t: [simd<i32, 8>; 64], top: i32)', ', top', '')
    # 64 values at once are rare, and their steps take much room
    if name != 'dct64': write_as('short_' + name, note + ', with 16 bits for each', ops, 'short_' + before if before else None, '(mut t: [simd<i16, 8>; 64])', '', 'short_')
def write_as(name, note, ops, before, takes, top, kind):
    steps.append('/// ' + note)
    # larger ones call those of half the size, so that the code isn't there several times
    steps.append('@inline(%s)\nfn %s%s {' % ('never' if re.search('dct(16|32)$', name) else 'always', name, takes))
    if before: steps.append('    %s(mut t%s)' % (before, top))
    line = '   '
    for o in ops:
        if o[0] == 'B': s = ' %s(mut t, %d, %d, %d, %d);' % (kind + ('rot_swap' if o[5] else 'rot'), o[1], o[2], o[3], o[4])
        else: s = ' %sboth(mut t, %d, %d%s);' % (kind, o[1], o[2], top)
        if len(line) + len(s) > 170: steps.append(line); line = '   '
        line += s
    steps.extend([line.rstrip(';'), '}'])
for n in range(2, 7):
    all_ = dct(n); less = dct(n - 1) if n > 2 else []
    own = [o for o in all_ if o not in less]; half = 1 << (n - 1)
    assert len(own) + len(less) == len(all_) and [o for o in all_ if o in less] == less
    # what a size adds works on its upper half, up to the sums at the end
    ends = [o for o in own if o[0] == 'H' and min(o[1:3]) < half] if n > 2 else own
    assert n == 2 or (own[-len(ends):] == ends and all(min(o[1:3]) >= half for o in own[:-len(ends)]))
    write('dct%d' % (1 << n), 'An inverse DCT of %d values that are already in the order that it needs' % (1 << n), own, 'dct%d' % half if n > 2 else None)
write('adst8', 'An inverse ADST of 8 values, before the last change of order', adst(3))
write('adst16', 'An inverse ADST of 16 values, before the last change of order', adst(4))
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'steps.blood'), 'w').write('\n'.join(steps) + '\n')

# The same steps from the last to the first, each the other way round, are the forward transforms (times a constant)
steps = ['namespace blood_avif', '', '// Made by tables.py from the AV1 specification, see NOTICE.md. Not edited by hand', '']
def turned(name, note, ops, after=None):
    steps.append('/// ' + note)
    steps.append('@inline(always)\nfn %s(mut t: [simd<f32, 8>; 64]) {' % name)
    line = '   '
    for o in reversed(ops):
        if o[0] == 'B': s = ' %s(mut t, %d, %d, %s, %s);' % ('unrot_swap' if o[5] else 'unrot', o[1], o[2], o[3] / 4096, o[4] / 4096)
        else: s = ' sums(mut t, %d, %d);' % (o[1], o[2])
        if len(line) + len(s) > 170: steps.append(line); line = '   '
        line += s
    steps.append(line.rstrip(';'))
    if after: steps.append('    %s(mut t)' % after)
    steps.append('}')
for n in range(2, 7):
    less = dct(n - 1) if n > 2 else []
    turned('forward_dct%d' % (1 << n), 'A DCT of %d values. They come out in the order of the inverse one' % (1 << n), [o for o in dct(n) if o not in less], 'forward_dct%d' % (1 << (n - 1)) if n > 2 else None)
turned('forward_adst8', 'An ADST of 8 values, after the first change of order', adst(3))
turned('forward_adst16', 'An ADST of 16 values, after the first change of order', adst(4))
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'forward_steps.blood'), 'w').write('\n'.join(steps) + '\n')
