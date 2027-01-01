// Makes types.blood from the JSON schemas of glTF and its extensions: node gltf/tools/types.mjs <checkout of https://github.com/KhronosGroup/glTF> [file]
import {writeFileSync} from 'node:fs'
import {types, snake, keyHash} from './schemas.mjs'
if (!process.argv[2]) { console.error('node gltf/tools/types.mjs <checkout of https://github.com/KhronosGroup/glTF> [file]'); process.exit(2) }
const m = types(process.argv[2]), out = [], enums = new Map(m.enums.map(e => [e.name, e])), byName = new Map(m.types.map(t => [t.name, t]))
const J = 'std.json.Value', q = JSON.stringify, KINDS = m.lists.map(l => l[0]), kindAt = k => KINDS.indexOf(k)
// lists whose places mean something: nothing can go from their middle
const FIXED = new Set(['Skin.joints', 'ExtLightsImageBasedLight.specular_images'])
const p = (...l) => out.push(...l), f64 = x => Number.isInteger(x) ? x + '.0' : String(x)
const T = v => ({bool: () => 'bool', number: () => 'f64', int: () => v.signed ? 'i64' : 'u64', text: () => 'str', id: () => v.kind === 'local' ? 'u64' : v.kind + 'Id', enum: () => v.type, object: () => v.type, json: () => J,
  array: () => `[f64; ${v.n}]`, list: () => `Vec<${T(v.of)}>`, map: () => `Vec<(str, ${T(v.of)})>`})[v.is]()
const many = v => v.is === 'list' || v.is === 'map'
const variant = (e, c) => { const x = enums.get(e).values.find(v => v[0] === c); if (!x) throw Error(e + c); return x[1] }
const literal = (v, d) => v.is === 'array' ? `[${d.map(f64).join(', ')}]` : v.is === 'enum' ? `${v.type}.${variant(v.type, d)}` : v.is === 'number' ? f64(d) : v.is === 'text' ? q(d) : String(d)
// how a field is stored: 'plain' always has a value, 'maybe' is an Option
const plain = f => f.required || f.default !== undefined || many(f.value) || f.value.is === 'text'
const fallback = f => f.default !== undefined ? literal(f.value, f.default) : many(f.value) ? '[]' : f.value.is === 'text' ? '""' : f.required ? null : '.None'
// what a required field has before it's read
const blank = v => ({bool: () => 'false', number: () => '0.0', int: () => '0', text: () => '""', id: () => v.kind === 'local' ? '0' : `${v.kind}Id { at: 0 }`, enum: () => `${v.type}.${enums.get(v.type).values[0][1]}`, json: () => `${J}.Null`,
  object: () => empty(v.type), array: () => `[0.0; ${v.n}]`, list: () => '[]', map: () => '[]'})[v.is]()
const empty = t => { const f = byName.get(t).fields.filter(f => fallback(f) === null); return `${t} { ${f.map(f => `${f.name}: ${blank(f.value)}`).join(', ')} }` }

p(`// Made by gltf/tools/types.mjs from the JSON schemas of glTF 2.0 and its extensions`, 'namespace gltf', '')
p('/// The lists that other things point into', `@derive(Copy, Eq) pub enum Kind { ${KINDS.join(', ')} }`)
p(`pub const KINDS: [Kind; ${KINDS.length}] = [${KINDS.map(k => 'Kind.' + k).join(', ')}]`)
p(`pub fn Kind.at(k: Kind) -> u64 { match k { ${KINDS.map((k, i) => `.${k} => ${i}`).join(', ')} } }`)
p('/// How a JSON pointer to something of this kind begins', `pub fn Kind.path(k: Kind) -> str { match k { ${m.lists.map(l => `.${l[0]} => ${q(l[2] ? `/extensions/${l[2]}/${l[1]}/` : `/${l[1]}/`)}`).join(', ')} } }`, '')
for (const k of KINDS) p(`@derive(Copy, Eq) pub struct ${k}Id { at: u64 }`)
const KNOWN = m.extensions.map(e => e.ext ?? e).filter(e => e !== 'effect_shader')
p('', '/// Extensions that this package has types for')
p(`pub const EXTENSIONS: [str; ${KNOWN.length}] = [${KNOWN.map(q).join(', ')}]`)
p('/// Extensions without anything that points to other parts of the file', `pub const EXTENSIONS_WITHOUT_REFERENCES: [str; ${m.plain.length}] = [${m.plain.map(q).join(', ')}]`)
p('/// Extensions that point to parts of the file in ways of their own', `pub const EXTENSIONS_WITH_OTHER_REFERENCES: [str; ${m.opaque.length}] = [${m.opaque.map(q).join(', ')}]`, '')

for (const e of m.enums) {
  const N = e.number ? 'u64' : 'str', o = e.number ? 'value: u64' : 'name: str', b = e.number ? 'value' : 'name'
  p(`@derive(${e.number ? 'Copy, ' : ''}Eq) pub enum ${e.name} { ${e.values.map(v => v[1]).join(', ')}, Other { ${o} } }`)
  p(`pub fn ${e.name}.from_${e.number ? 'number' : 'name'}(x: ${N}) -> ${e.name} { ${e.values.map(v => `if x == ${q(v[0])} { .${v[1]} }`).join(' else ')} else { .Other { ${b}: ${e.number ? 'x' : 'x.clone()'} } } }`)
  p(`pub fn ${e.name}.${e.number ? 'number' : 'name'}(x: ${e.name}) -> ${N} { match x { ${e.values.map(v => `.${v[1]} => ${q(v[0])}`).join(', ')}, .Other { ${b} } => ${e.number ? b : b + '.clone()'} } }`)
}
p('')

// ---- types
for (const t of m.types) {
  const own = [...t.fields.map(f => { const d = fallback(f); return `${f.name}: ${plain(f) ? T(f.value) : `Option<${T(f.value)}>`}${d === null ? '' : ' = ' + d}` }), ...t.extensions.map(e => `${e.name}: Option<${e.type}> = .None`), 'untyped: Vec<Untyped> = []']
  if (t.name === 'Gltf') own.push('bin: Vec<u8> = []', 'notes: Vec<str> = []')
  if (t.name === 'Gltf') p('/// untyped: what the types here don\'t cover, wherever it stands. bin: all data that buffer views point to. notes: what was left as it is, and why')
  p(`pub struct ${t.name} {`, ...own.map(x => '    ' + x), '}')
}
p('')

// What Needle's effects read, and what they only make. A build with ALL = false (see all.blood) has readers and writers for these alone, and everything else stays the JSON that it is
const READ = new Set([...m.extensions.map(e => e.ext ?? e).filter(k => k.startsWith('NEEDLE_') && k !== 'effect_shader'), 'KHR_texture_basisu', 'EXT_texture_webp', 'EXT_texture_avif'])
const MADE = new Set([...READ, 'effect_shader', ...['transmission', 'ior', 'volume', 'clearcoat', 'dispersion', 'specular', 'unlit'].map(k => `KHR_materials_${k}`)])
const rare = (t, k) => t.name === 'Gltf' && ['animations', 'cameras', 'images', 'skins'].includes(k)

// ---- reading. A reader sets `to` and answers whether it could. If not, `why` says what's wrong. Things in lists are read where they stay, as large ones take long to move
const lists = new Map() // name of a reader for lists and maps -> its code
const reader = v => {
  if (!many(v)) return v.is === 'object' || v.is === 'enum' ? `read_${snake(v.type)}` : v.is === 'array' ? 'read_reals' : v.is === 'id' && v.kind !== 'local' ? `read_id_${snake(v.kind)}` : {bool: 'read_bool', number: 'read_real', int: v.signed ? 'read_signed' : 'read_whole', id: 'read_whole', text: 'read_text', json: 'read_json'}[v.is]
  const id = T(v).replace(/std\.json\.Value/g, 'json').replace(/\[f64; (\d+)\]/g, 'array$1').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').map(snake).join('_'), name = `read_${v.is}_${id}`, inner = v.of
  if (!lists.has(name)) {
    lists.set(name, '')
    const head = `@inline(never) priv fn ${name}(v: JsonValue, mut to: ${T(v)}, mut why: str) -> bool {`, all = `let r: ${T(v)} = Vec.with_capacity(v.len())`
    const each = inner.is === 'object' ? x => `r.push(${empty(inner.type)}); if !${reader(inner)}(${x}, mut r[i], mut why)` : x => `let y: ${T(inner)} = ${blank(inner)}; if !${reader(inner)}(${x}, mut y, mut why)`
    lists.set(name, v.is === 'list' ? [head, '    if !v.is_list() { why = WRONG; return false }', `    ${all}`, `    for i in 0..v.len() { let .Some(x) = v.at(i) else { break }; ${each('x')} { why = "/$i$why"; return false }${inner.is === 'object' ? '' : '; r.push(move y)'} }`, '    to = move r', '    true', '}'].join('\n')
      : [head, '    if !v.is_object() { why = WRONG; return false }', `    ${all}`, `    let f = v.fields()`, `    while f.next() is .Some(x) { let y: ${T(inner)} = ${blank(inner)}; if !${reader(inner)}(x.value, mut y, mut why) { why = "/\${x.text()}$why"; return false }; r.push((x.text(), move y)) }`, '    to = move r', '    true', '}'].join('\n'))
  }
  return name
}
for (const k of KINDS) p(`@inline priv fn read_id_${snake(k)}(v: JsonValue, mut to: ${k}Id, mut why: str) -> bool { read_whole(v, mut to.at, mut why) }`)
for (const e of m.enums) p(`priv fn read_${snake(e.name)}(v: JsonValue, mut to: ${e.name}, mut why: str) -> bool { ${e.number ? `let x = 0u64; if !read_whole(v, mut x, mut why) { return false }; to = ${e.name}.from_number(x)` : `let .Some(b) = v.as_bytes() else { why = WRONG; return false }; to = ${e.name}.from_name(str.from_utf8_lossy(b))`}; true }`)
for (const t of m.types) {
  const need = t.fields.filter(f => f.required), rares = t.fields.map(f => rare(t, f.key) ? 'ALL && ' : '')
  p(`@inline(never) priv fn read_${snake(t.name)}(v: JsonValue, mut r: ${t.name}, mut why: str) -> bool {`, '    if !v.is_object() { why = WRONG; return false }', '    let no = ""')
  if (need.length) p(`    let there = 0u64`)
  p('    let f = v.fields()', '    while f.next() is .Some(y) {', '        let (h, x) = (y.hash(), y.value)')
  for (const [i, f] of t.fields.entries()) {
    const got = f.required ? `there = there | ${2 ** need.indexOf(f)}; ` : '', read = reader(f.value), to = `r.${f.name}`, name = q(f.key)
    // lists and objects are read apart, as what isn't right may not change the field
    const direct = plain(f) && f.value.is !== 'object', apart = `let z: ${T(f.value)} = ${blank(f.value)}`, set = `${to} = ${plain(f) ? 'move z' : '.Some(move z)'}`
    p(`        if ${rares[i]}h == ${keyHash(f.key)} && y.is(${name}) {`)
    // what isn't required and can't be read stays as it is
    if ((f.required || t.name === 'Gltf') && (many(f.value) || f.value.is === 'object')) p(direct ? `            if !${read}(x, mut ${to}, mut why) { why = "/${f.key}$why"; return false }` : `            ${apart}; if !${read}(x, mut z, mut why) { why = "/${f.key}$why"; return false }; ${set}`, `            ${got}continue`)
    else p(direct ? `            if ${read}(x, mut ${to}, mut no) { ${got}continue }` : `            ${apart}; if ${read}(x, mut z, mut no) { ${set}; ${got}continue }`, '            no = ""')
    p('        }')
  }
  p(`        if h == ${keyHash('extensions')} && x.is_object() && y.is("extensions") {`, '            let g = x.fields()', '            while g.next() is .Some(e) {')
  p(`                ${t.extensions.length ? `if !read_${snake(t.name)}_extension(e, mut r) { r.untyped.push(kept(.Extension, e)) }` : 'r.untyped.push(kept(.Extension, e))'}`, '            }', '            continue', '        }', '        r.untyped.push(kept(.Key, y))', '    }')
  if (need.length) p(`    if there != ${2 ** need.length - 1} { missing(there, [${need.map(f => q(f.key)).join(', ')}], mut why); return false }`)
  p('    true', '}')
  if (!t.extensions.length) continue
  // apart, so that objects without extensions need no room for all of these
  p(`@inline(never) priv fn read_${snake(t.name)}_extension(e: JsonField, mut r: ${t.name}) -> bool {`, '    let (h, x, no) = (e.hash(), e.value, "")')
  for (const e of t.extensions) p(`    if ${READ.has(e.ext) ? '' : 'ALL && '}h == ${keyHash(e.ext)} && e.is(${q(e.ext)}) { let z = ${empty(e.type)}; if read_${snake(e.type)}(x, mut z, mut no) { r.${e.name} = .Some(move z); return true }; no = "" }`)
  p('    false', '}')
}
p(...lists.values())

// ---- writing
let depth = 0
const put = (v, x) => {
  const d = depth++, r = ({bool: () => `put(mut o, if ${x} { "true" } else { "false" })`, number: () => `put_real(mut o, ${x})`, int: () => v.signed ? `o.b.push_i64(${x})` : `put_whole(mut o, ${x})`, text: () => `quoted(mut o, ${x})`, json: () => `put_json(mut o, ${x})`,
    id: () => v.kind === 'local' ? `put_whole(mut o, ${x})` : v.kind === 'BufferView' ? `put_view(mut o, ${x})` : `put_whole(mut o, ${x}.at)`, enum: () => enums.get(v.type).number ? `put_whole(mut o, ${x}.number())` : `quoted(mut o, ${x}.name())`, object: () => `put_${snake(v.type)}(mut o, ${x})`,
    array: () => `put_reals(mut o, ${x})`, list: () => `put(mut o, "["); for i${d} in 0..${x}.len() { if i${d} > 0 { put(mut o, ",") }; ${put(v.of, `${x}[i${d}]`)} }; put(mut o, "]")`,
    map: () => `put(mut o, "{"); for i${d} in 0..${x}.len() { if i${d} > 0 { put(mut o, ",") }; quoted(mut o, ${x}[i${d}].0); put(mut o, ":"); ${put(v.of, `${x}[i${d}].1`)} }; put(mut o, "}")`})[v.is]()
  depth--; return r
}
for (const t of m.types) {
  // where the data of a file is changes when it's written
  const other = f => ({Gltf: ['buffers'], BufferView: ['buffer', 'byte_offset']})[t.name]?.includes(f.name)
  const place = {BufferView: ', buffer: BufferId, byte_offset: u64', Gltf: ', buffers: Vec<Buffer>'}[t.name] ?? ''
  p(`priv fn put_${snake(t.name)}(mut o: Out, x: ${t.name}${place}) {`, '    put(mut o, "{")', '    let n = o.b.len()')
  for (const f of t.fields) {
    const key = `key(mut o, n, ${q(`,"${f.key}":`)}); `, a = other(f) ? f.name : `x.${f.name}`
    if (!plain(f)) { p(`    if ${a} is .Some(y) { ${key}${put(f.value, 'y')} }`); continue }
    if (t.name === 'Gltf' && f.name === 'buffer_views') { p(`    if o.any_views(${a}) { ${key}put_views(mut o, ${a}) }`); continue }
    const cond = f.required || f.keep ? null : many(f.value) ? `${a}.len() > 0` : f.value.is === 'bool' ? (f.default ? `!${a}` : a) : f.value.is === 'text' && f.default === undefined ? `${a}.len() > 0` : `${a} != ${literal(f.value, f.default)}`
    p(cond ? `    if ${rare(t, f.key) ? 'ALL && ' : ''}${cond} { ${key}${put(f.value, a)} }` : `    ${key}${put(f.value, a)}`)
  }
  if (t.extensions.length) {
    p('    let at = open_extensions(mut o, n, x.untyped)')
    for (const e of t.extensions) { const w = `if x.${e.name} is .Some(y) { extension_key(mut o, n, mut at, ${q(e.ext)}); put_${snake(e.type)}(mut o, y) }`; p(`    ${MADE.has(e.ext) ? w : `if ALL { ${w} }`}`) }
    p('    if at != 0 { put(mut o, "}") }')
  } else p('    if open_extensions(mut o, n, x.untyped) != 0 { put(mut o, "}") }')
  p('    put_rest(mut o, n, x.untyped)', '    put(mut o, "}")', '}')
}

// ---- what points where
const points = (v, seen = new Set()) => v.is === 'id' ? v.kind !== 'local' : many(v) ? points(v.of, seen) : v.is === 'object' ? holds(v.type, seen) : false
const holds = (t, seen = new Set()) => { if (seen.has(t)) return false; seen.add(t); const x = byName.get(t); return true } // `untyped` can have extensions that aren't known anywhere
const see = (v, x) => { const d = depth++, r = v.is === 'id' ? `see(mut m, ${kindAt(v.kind)}, ${x}.at)` : v.is === 'object' ? `see_${snake(v.type)}(${x}, mut m)` : `for y${d} in ${x} { ${see(v.of, `y${d}${v.is === 'map' ? '.1' : ''}`)} }`; depth--; return r }
p('')
for (const t of m.types) {
  p(`priv fn see_${snake(t.name)}(x: ${t.name}, mut m: References) {`, '    see_rest(mut m, x.untyped)')
  if (t.name === 'KhrAnimationPointer') p('    if pointed(x.pointer) is .Some(y) { see(mut m, y.0, y.1); m.pointed.push((y.0, y.1)); if KINDS[y.0] is .Buffer | .BufferView || "${KINDS[y.0].path()}${y.1}${y.2}" != x.pointer { m.lost = true } }')
  for (const f of t.fields) if (points(f.value) && !(t.name === 'Gltf' && KINDS.some((k, i) => m.lists[i][1] === f.key && !m.lists[i][2]))) p(plain(f) ? `    ${see(f.value, `x.${f.name}`)}` : `    if x.${f.name} is .Some(y) { ${see(f.value, 'y')} }`)
  for (const e of t.extensions) {
    if (t.name === 'Gltf' && m.lists.some(l => l[2] === e.ext)) p(`    if x.${e.name} is .Some(y) { see_rest(mut m, y.untyped); if y.${snake(m.lists.find(l => l[2] === e.ext)[1])}.len() == 0 { m.lost = true } }`)
    else p(`    if x.${e.name} is .Some(y) { ${m.opaque.includes(e.ext) ? `strange(mut m, ${q(e.ext)})` : `see_${snake(e.type)}(y, mut m)`} }`)
  }
  p('}')
}
// numbers from before -> numbers from now on. The answer says if the object still has all that it needs
const move = (v, x, fixed) => {
  if (v.kind === 'Buffer') return ['{}'] // all data is in one place, whatever buffers there were // -> [statements that change x, condition under which x is still whole]
  const d = depth++; let r
  if (v.is === 'id') r = [`let n${d} = moved(to, ${kindAt(v.kind)}, ${x}.at); if n${d} == REMOVED { whole = false } else { ${x} = ${v.kind}Id { at: n${d} } }`]
  else if (v.is === 'object') r = [`if !move_${snake(v.type)}(mut ${x}, to) { whole = false }`]
  else {
    const y = `y${d}`, keep = `k${d}`, inner = v.is === 'map' ? `${y}.1` : y
    const drop = !fixed && !many(v.of)
    const slow = [`let ${keep}: ${T(v)} = []; let a${d} = std.mem.take(mut ${x}); for e${d} in move a${d} { let ${y} = move e${d}; ${drop ? `let was${d} = whole; whole = true; ` : ''}${move(v.of, inner, fixed)[0]}; ${drop ? `if whole { ${keep}.push(move ${y}) }; whole = was${d}` : `${keep}.push(move ${y})`} }; ${x} = move ${keep}`]
    // most lists only get other numbers, and stay where they are
    if (v.of.is === 'id' && v.of.kind !== 'Buffer') { const at = `${x}[i${d}]${v.is === 'map' ? '.1' : ''}`, k = kindAt(v.of.kind); r = [`let gone${d} = false; for i${d} in 0..${x}.len() { if moved(to, ${k}, ${at}.at) == REMOVED { gone${d} = true } }; if gone${d} { ${slow[0]} } else { for i${d} in 0..${x}.len() { ${at} = ${v.of.kind}Id { at: moved(to, ${k}, ${at}.at) } } }`] }
    else if (v.of.is === 'object' && v.is !== 'map') r = [`let bad${d}: Vec<u64> = []; for i${d} in 0..${x}.len() { if !move_${snake(v.of.type)}(mut ${x}[i${d}], to) { bad${d}.push(i${d}) } }; if bad${d}.len() > 0 { ${fixed ? 'whole = false' : `let i${d} = 0u64; let b${d} = 0u64; ${x}.retain { _ => let out = b${d} < bad${d}.len() && bad${d}[b${d}] == i${d}; if out { b${d} += 1 }; i${d} += 1; !out }`} }`]
    else r = slow
  }
  depth--; return r
}
for (const t of m.types) {
  if (t.name === 'Gltf') continue
  const lines = []
  if (t.name === 'KhrAnimationPointer') lines.push('    if pointed(x.pointer) is .Some(y) { let n = moved(to, y.0, y.1); if n == REMOVED { whole = false } else { x.pointer = "${KINDS[y.0].path()}$n${y.2}" } }')
  for (const f of t.fields) if (points(f.value) && f.value.kind !== 'Buffer') {
    const fixed = FIXED.has(`${t.name}.${f.name}`)
    if (many(f.value)) { const some = f.required && !fixed; lines.push(`    ${some ? `let had_${f.name} = x.${f.name}.len(); ` : ''}${move(f.value, `x.${f.name}`, fixed)[0]}${some ? `; if had_${f.name} > 0 && x.${f.name}.len() == 0 { whole = false }` : ''}`) }
    else if (plain(f)) lines.push(`    ${move(f.value, `x.${f.name}`)[0]}`)
    else if (f.value.is === 'id') lines.push(`    if x.${f.name} is .Some(y) { let n = moved(to, ${kindAt(f.value.kind)}, y.at); x.${f.name} = if n == REMOVED { .None } else { .Some(${f.value.kind}Id { at: n }) } }`)
    else lines.push(`    if x.${f.name} is .Some(_) { if move std.mem.take(mut x.${f.name}) is .Some(e) { let y = move e; let was = whole; whole = true; ${move(f.value, 'y')[0]}; if whole { x.${f.name} = .Some(move y) }; whole = was } }`)
  }
  for (const e of t.extensions) lines.push(`    if x.${e.name} is .Some(_) { if move std.mem.take(mut x.${e.name}) is .Some(e) { let y = move e; if move_${snake(e.type)}(mut y, to) { x.${e.name} = .Some(move y) } } }`)
  p(`priv fn move_${snake(t.name)}(mut x: ${t.name}, to: Renumbering) -> bool {`, '    let whole = true', ...lines, '    whole', '}')
}

// ---- the lists by their number
const where = m.lists.map(([k, field, ext]) => { const g = byName.get('Gltf'), t = ext ? byName.get(g.extensions.find(e => e.ext === ext).type) : g, f = t.fields.find(f => f.key === field); return {k, ext: ext && snake(ext), name: f.name, of: f.value.of} })
p('', '/// The same without `bin`', `pub fn Gltf.document(g: Gltf) -> Gltf { Gltf { ${byName.get('Gltf').fields.map(f => `${f.name}: g.${f.name}.clone()`).join(', ')}, ${byName.get('Gltf').extensions.map(e => `${e.name}: g.${e.name}.clone()`).join(', ')}, untyped: g.untyped.clone(), notes: g.notes.clone() } }`)
p('', '/// How many things of a kind there are', 'pub fn Gltf.count(g: Gltf, kind: Kind) -> u64 {', '    match kind {')
for (const w of where) p(`        .${w.k} => ${w.ext ? `match g.${w.ext} { .Some(x) => x.${w.name}.len(), .None => 0 }` : `g.${w.name}.len()`},`)
p('    }', '}', 'priv fn see_item(g: Gltf, kind: Kind, i: u64, mut m: References) {', '    match kind {')
for (const w of where) { const s = x => w.of.is === 'object' ? `see_${snake(w.of.type)}(${x}, mut m)` : '{}'; p(`        .${w.k} => ${w.ext ? `if g.${w.ext} is .Some(x) { if i < x.${w.name}.len() { ${s(`x.${w.name}[i]`)} } }` : `if i < g.${w.name}.len() { ${s(`g.${w.name}[i]`)} }`},`) }
p('    }', '}', '/// Takes out what has no new number, and writes the new numbers everywhere else. Things in a list that can\'t be whole any more are answered, and still there', 'priv fn move_all(mut g: Gltf, to: Renumbering) -> Vec<(u64, u64)> {', '    let broken: Vec<(u64, u64)> = []', '    let whole = true')
const list = (w, i, x) => { const t = T(w.of), mv = w.of.is === 'object'; return `if to.gone[${i}].contains(true) { let i = 0u64; ${x}.retain { _ => i += 1; !to.gone[${i}][i - 1] } }${mv ? `; for i in 0..${x}.len() { if !move_${snake(w.of.type)}(mut ${x}[i], to) { broken.push((${i}, i)) } }` : ''}` }
where.forEach((w, i) => p(w.ext ? `    if move std.mem.take(mut g.${w.ext}) is .Some(e) { let x = move e; ${list(w, i, `x.${w.name}`)}; if x.${w.name}.len() > 0 { g.${w.ext} = .Some(move x) } }` : `    { ${list(w, i, `g.${w.name}`)} }`))
{ const g = byName.get('Gltf'); for (const f of g.fields) if (f.value.is === 'id') p(`    if g.${f.name} is .Some(y) { let n = moved(to, ${kindAt(f.value.kind)}, y.at); g.${f.name} = if n == REMOVED { .None } else { .Some(${f.value.kind}Id { at: n }) } }`); p('    if !move_asset(mut g.asset, to) { whole = false }') }
p('    broken', '}')
writeFileSync(process.argv[3] ?? new URL('../types.blood', import.meta.url), out.join('\n') + '\n')
console.log(`${m.types.length} types, ${m.extensions.length} extensions, ${out.length} lines`)
