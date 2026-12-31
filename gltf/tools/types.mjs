// Makes types.blood from the JSON schemas of glTF and its extensions: node gltf/tools/types.mjs <checkout of https://github.com/KhronosGroup/glTF> [file]
import {writeFileSync} from 'node:fs'
import {types, snake} from './schemas.mjs'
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

// ---- reading. A reader answers a value, and `why` says what's wrong with it. All of them have the same form, so that few functions do the work for all fields: this has to be small as WebAssembly
const lists = new Map() // name of a reader for lists and maps -> its code
const reader = v => {
  if (!many(v)) return v.is === 'object' ? `read_${snake(v.type)}` : v.is === 'enum' ? `read_${snake(v.type)}` : v.is === 'array' ? `read_array_${v.n}` : v.is === 'id' && v.kind !== 'local' ? `read_id_${snake(v.kind)}` : {bool: 'read_bool', number: 'read_real', int: v.signed ? 'read_signed' : 'read_whole', id: 'read_whole', text: 'read_text', json: 'read_json'}[v.is]
  const id = T(v).replace(/std\.json\.Value/g, 'json').replace(/\[f64; (\d+)\]/g, 'array$1').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').map(snake).join('_'), name = `read_${v.is}_${id}`
  if (!lists.has(name)) lists.set(name, `priv fn ${name}(v: ${J}, mut why: str) -> ${T(v)} { read_${v.is}(v, mut why, ${reader(v.of)}) }`)
  return name
}
for (const k of KINDS) p(`priv fn read_id_${snake(k)}(v: ${J}, mut why: str) -> ${k}Id { ${k}Id { at: read_whole(v, mut why) } }`)
for (const e of m.enums) p(`priv fn read_${snake(e.name)}(v: ${J}, mut why: str) -> ${e.name} { ${e.name}.from_${e.number ? 'number(read_whole' : 'name(read_text'}(v, mut why)) }`)
for (const n of [...new Set(m.types.flatMap(t => t.fields.flatMap(f => { const r = []; for (let v = f.value; v; v = v.of) if (v.is === 'array') r.push(v.n); return r })))]) {
  p(`priv fn read_array_${n}(v: ${J}, mut why: str) -> [f64; ${n}] { let r = [0.0f64; ${n}]; read_reals(v, mut why, mut r); r }`)
}
for (const t of m.types) {
  const need = t.fields.filter(f => f.required)
  p(`priv fn read_${snake(t.name)}(v: ${J}, mut why: str) -> ${t.name} {`, `    let r = ${empty(t.name)}`, `    let .Object { keys, values } = v else { why = " has the wrong type"; return r }`)
  if (need.length) p(`    let there = 0u64`)
  p('    for i in 0..keys.len() {', '        let (k, x): (view str, view std.json.Value) = (keys[i], values[i])')
  for (const f of t.fields) {
    const got = f.required ? `there = there | ${2 ** need.indexOf(f)}; ` : '', a = `mut r.${f.name}, x, ${reader(f.value)}`
    // what isn't required and can't be read stays as it is
    p(`        if ${rare(t, f.key) ? 'ALL && ' : ''}k == ${q(f.key)} ${(f.required || t.name === 'Gltf') && (many(f.value) || f.value.is === 'object') ? `{ if !need(${a}, ${q(f.key)}, mut why) { return r }; ${got}continue }` : `&& ${plain(f) ? 'take' : 'take_some'}(${a}) { ${got}continue }`}`)
  }
  p(`        if k == "extensions" { if x is .Object { keys: names, values: all } {`, `            for j in 0..names.len() {`)
  if (t.extensions.length) p(`                let (n, e): (view str, view std.json.Value) = (names[j], all[j])`)
  for (const e of t.extensions) p(`                if ${READ.has(e.ext) ? '' : 'ALL && '}n == ${q(e.ext)} && take_some(mut r.${e.name}, e, read_${snake(e.type)}) { continue }`)
  p('                r.untyped.push(kept(.Extension, x, j))', '            }', '            continue', '        } }', '        r.untyped.push(kept(.Key, v, i))', '    }')
  if (need.length) p(`    missing(there, [${need.map(f => q(f.key)).join(', ')}], mut why)`)
  p('    r', '}')
}
p(...lists.values())

// ---- writing
let depth = 0
const put = (v, x) => {
  const d = depth++, r = ({bool: () => `put(mut o, if ${x} { "true" } else { "false" })`, number: () => `put_real(mut o, ${x})`, int: () => v.signed ? `o.push_str("\${${x}}")` : `put_whole(mut o, ${x})`, text: () => `quoted(mut o, ${x})`, json: () => `put(mut o, ${x}.encode())`,
    id: () => v.kind === 'local' ? `put_whole(mut o, ${x})` : `put_whole(mut o, ${x}.at)`, enum: () => enums.get(v.type).number ? `put_whole(mut o, ${x}.number())` : `quoted(mut o, ${x}.name())`, object: () => `put_${snake(v.type)}(mut o, ${x})`,
    array: () => `put_reals(mut o, ${x})`, list: () => `put(mut o, "["); for i${d} in 0..${x}.len() { if i${d} > 0 { put(mut o, ",") }; ${put(v.of, `${x}[i${d}]`)} }; put(mut o, "]")`,
    map: () => `put(mut o, "{"); for i${d} in 0..${x}.len() { if i${d} > 0 { put(mut o, ",") }; quoted(mut o, ${x}[i${d}].0); put(mut o, ":"); ${put(v.of, `${x}[i${d}].1`)} }; put(mut o, "}")`})[v.is]()
  depth--; return r
}
for (const t of m.types) {
  p(`priv fn put_${snake(t.name)}(mut o: std.bytes.Bytes, x: ${t.name}) {`, '    put(mut o, "{")', '    let n = o.len()')
  for (const f of t.fields) {
    const key = `key(mut o, n, ${q(f.key)}); `, a = `x.${f.name}`
    if (!plain(f)) { p(`    if ${a} is .Some(y) { ${key}${put(f.value, 'y')} }`); continue }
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
  if (t.name === 'KhrAnimationPointer') p('    if pointed(x.pointer) is .Some(y) { see(mut m, y.0, y.1); m.pointed.push((y.0, y.1)) }')
  for (const f of t.fields) if (points(f.value) && !(t.name === 'Gltf' && KINDS.some((k, i) => m.lists[i][1] === f.key && !m.lists[i][2]))) p(plain(f) ? `    ${see(f.value, `x.${f.name}`)}` : `    if x.${f.name} is .Some(y) { ${see(f.value, 'y')} }`)
  for (const e of t.extensions) {
    if (t.name === 'Gltf' && m.lists.some(l => l[2] === e.ext)) p(`    if x.${e.name} is .Some(y) { see_rest(mut m, y.untyped) }`)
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
    r = [`let ${keep}: ${T(v)} = []; let a${d} = std.mem.take(mut ${x}); for e${d} in move a${d} { let ${y} = move e${d}; ${drop ? `let was${d} = whole; whole = true; ` : ''}${move(v.of, inner, fixed)[0]}; ${drop ? `if whole { ${keep}.push(move ${y}) }; whole = was${d}` : `${keep}.push(move ${y})`} }; ${x} = move ${keep}`]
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
    else lines.push(`    if move std.mem.take(mut x.${f.name}) is .Some(e) { let y = move e; let was = whole; whole = true; ${move(f.value, 'y')[0]}; if whole { x.${f.name} = .Some(move y) }; whole = was }`)
  }
  for (const e of t.extensions) lines.push(`    if move std.mem.take(mut x.${e.name}) is .Some(e) { let y = move e; if move_${snake(e.type)}(mut y, to) { x.${e.name} = .Some(move y) } }`)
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
const list = (w, i, x) => { const t = T(w.of), mv = w.of.is === 'object'; return `let keep: Vec<${t}> = Vec.with_capacity(${x}.len()); let all = std.mem.take(mut ${x}); let i = 0u64; for e in move all { if stays(to, ${i}, i) { let y = move e; ${mv ? `if !move_${snake(w.of.type)}(mut y, to) { broken.push((${i}, keep.len())) }; ` : ''}keep.push(move y) }; i += 1 }; ${x} = move keep` }
where.forEach((w, i) => p(w.ext ? `    if move std.mem.take(mut g.${w.ext}) is .Some(e) { let x = move e; ${list(w, i, `x.${w.name}`)}; if x.${w.name}.len() > 0 { g.${w.ext} = .Some(move x) } }` : `    { ${list(w, i, `g.${w.name}`)} }`))
{ const g = byName.get('Gltf'); for (const f of g.fields) if (f.value.is === 'id') p(`    if g.${f.name} is .Some(y) { let n = moved(to, ${kindAt(f.value.kind)}, y.at); g.${f.name} = if n == REMOVED { .None } else { .Some(${f.value.kind}Id { at: n }) } }`); p('    if !move_asset(mut g.asset, to) { whole = false }') }
p('    broken', '}')
writeFileSync(process.argv[3] ?? new URL('../types.blood', import.meta.url), out.join('\n') + '\n')
console.log(`${m.types.length} types, ${m.extensions.length} extensions, ${out.length} lines`)
