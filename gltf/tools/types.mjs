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
p('', '/// Extensions that this package has types for')
p(`pub const EXTENSIONS: [str; ${m.extensions.length}] = [${m.extensions.map(q).join(', ')}]`)
p('/// Extensions without anything that points to other parts of the file', `pub const PLAIN: [str; ${m.plain.length}] = [${m.plain.map(q).join(', ')}]`)
p('/// Extensions that point to parts of the file in ways of their own', `pub const OPAQUE: [str; ${m.opaque.length}] = [${m.opaque.map(q).join(', ')}]`, '')

for (const e of m.enums) {
  const N = e.number ? 'u64' : 'str', o = e.number ? 'value: u64' : 'name: str', b = e.number ? 'value' : 'name'
  p(`@derive(${e.number ? 'Copy, ' : ''}Eq) pub enum ${e.name} { ${e.values.map(v => v[1]).join(', ')}, Other { ${o} } }`)
  p(`pub fn ${e.name}.from_${e.number ? 'number' : 'name'}(x: ${N}) -> ${e.name} { ${e.values.map(v => `if x == ${q(v[0])} { .${v[1]} }`).join(' else ')} else { .Other { ${b}: ${e.number ? 'x' : 'x.clone()'} } } }`)
  p(`pub fn ${e.name}.${e.number ? 'number' : 'name'}(x: ${e.name}) -> ${N} { match x { ${e.values.map(v => `.${v[1]} => ${q(v[0])}`).join(', ')}, .Other { ${b} } => ${e.number ? b : b + '.clone()'} } }`)
}
p('')

// ---- types
for (const t of m.types) {
  const own = [...t.fields.map(f => { const d = fallback(f); return `${f.name}: ${plain(f) ? T(f.value) : `Option<${T(f.value)}>`}${d === null ? '' : ' = ' + d}` }), ...t.extensions.map(e => `${e.name}: Option<${e.type}> = .None`), 'more: Vec<Extra> = []']
  if (t.name === 'Gltf') own.push('bin: Vec<u8> = []', 'notes: Vec<str> = []')
  if (t.name === 'Gltf') p('/// more: what the types here don\'t cover, wherever it stands. bin: all data that buffer views point to. notes: what was left as it is, and why')
  p(`pub struct ${t.name} {`, ...own.map(x => '    ' + x), '}')
}
p('')

// ---- reading. x: the expression of a value, `ok` gets the result
const lift = (v, x) => ({bool: () => `${x}.as_bool()`, number: () => `real_of(${x})`, int: () => v.signed ? `${x}.as_i64()` : `whole_of(${x})`, text: () => `${x}.as_str()`, json: () => `Option.Some(${x}${x === 'x' ? '.to_owned()' : '.clone()'})`,
  id: () => v.kind === 'local' ? `whole_of(${x})` : `read_id_${snake(v.kind)}(${x})`, enum: () => `read_${snake(v.type)}(${x})`, array: () => `read_array_${v.n}(${x})`})[v.is]?.()
const lists = new Map() // name of a reader for lists and maps -> its code
const reader = v => {
  if (!many(v)) return null
  const inner = many(v.of) ? reader(v.of) : v.of.is === 'object' ? `read_${snake(v.of.type)}` : null, id = T(v).replace(/std\.json\.Value/g, 'json').replace(/\[f64; (\d+)\]/g, 'array$1').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').map(snake).join('_'), name = `read_${v.is}_${id}`
  if (lists.has(name)) return name
  const put = inner ? x => `try { r.push(${v.is === 'map' ? `(keys[i].clone(), ${inner}(${x})?)` : `${inner}(${x})?`}) } catch { Bad { why } => fail Bad { why: "/${v.is === 'map' ? '${keys[i]}' : '$i'}$why" } }`
    : x => `match ${lift(v.of, x)} { .Some(y) => r.push(${v.is === 'map' ? '(keys[i].clone(), y)' : 'y'}), .None => fail Bad { why: "/${v.is === 'map' ? '${keys[i]}' : '$i'} has the wrong type" } }`
  lists.set(name, v.is === 'map' ? [`priv fn ${name}(v: ${J}) -> ${T(v)} fails { Bad } {`, `    let .Object { keys, values } = v else { fail Bad { why: " has the wrong type" } }`, `    let r: ${T(v)} = []`, `    for i in 0..keys.len() { ${put('values[i]')} }`, '    r', '}']
    : [`priv fn ${name}(v: ${J}) -> ${T(v)} fails { Bad } {`, `    let .List { items } = v else { fail Bad { why: " has the wrong type" } }`, `    let r: ${T(v)} = Vec.with_capacity(items.len())`, `    for i in 0..items.len() { ${put('items[i]')} }`, '    r', '}'])
  return name
}
for (const k of KINDS) p(`priv fn read_id_${snake(k)}(v: ${J}) -> Option<${k}Id> { match whole_of(v) { .Some(at) => .Some(${k}Id { at }), .None => .None } }`)
for (const e of m.enums) p(`priv fn read_${snake(e.name)}(v: ${J}) -> Option<${e.name}> { match ${e.number ? 'whole_of(v)' : 'v.as_str()'} { .Some(x) => .Some(${e.name}.from_${e.number ? 'number' : 'name'}(x)), .None => .None } }`)
for (const n of [...new Set(m.types.flatMap(t => t.fields.flatMap(f => { const r = []; for (let v = f.value; v; v = v.of) if (v.is === 'array') r.push(v.n); return r })))]) {
  p(`priv fn read_array_${n}(v: ${J}) -> Option<[f64; ${n}]> {`, `    if v.len() != ${n} { return .None }`, `    let r = [0.0f64; ${n}]`, `    for i in 0..${n}u64 { match v.at_view(i) { .Some(x) => match real_of(x) { .Some(f) => r[i] = f, .None => return .None }, .None => return .None } }`, '    .Some(r)', '}')
}
for (const t of m.types) {
  const need = t.fields.filter(f => f.required), F = `read_${snake(t.name)}`
  p(`priv fn ${F}(v: ${J}) -> ${t.name} fails { Bad } {`, `    let .Object { keys, values } = v else { fail Bad { why: " has the wrong type" } }`, `    let r = ${empty(t.name)}`)
  if (need.length) p(`    let there = 0u64`)
  p('    for i in 0..keys.len() {', '        let (k, x): (view str, view std.json.Value) = (keys[i], values[i])')
  let first = true
  const branch = (key, body) => { p(`        ${first ? '' : 'else '}if k == ${q(key)} { ${body} }`); first = false }
  for (const f of t.fields) {
    const got = f.required ? ` there = there | ${2 ** need.indexOf(f)};` : '', set = y => `r.${f.name} = ${plain(f) ? y : `.Some(${y})`};${got} continue`
    const sub = f.value.is === 'object' ? `read_${snake(f.value.type)}` : reader(f.value)
    // what isn't required and can't be read stays as it is
    branch(f.key, sub ? (f.required || t.name === 'Gltf' ? `try { ${set(`${sub}(x)?`)} } catch { Bad { why } => fail Bad { why: "/${f.key}$why" } }` : `try { ${set(`${sub}(x)?`)} } catch { Bad { .. } => {} }`) : `if ${lift(f.value, 'x')} is .Some(y) { ${set('y')} }`)
  }
  p(`        ${first ? '' : 'else '}if k == "extensions" { if x is .Object { keys: names, values: all } {`, `            for j in 0..names.len() {`, `                let (n, e): (view str, view std.json.Value) = (names[j], all[j])`)
  for (const e of t.extensions) p(`                if n == ${q(e.ext)} { try { r.${e.name} = .Some(read_${snake(e.type)}(e)?); continue } catch { Bad { .. } => {} } }`)
  p(`                r.more.push(Extra { place: .Extension, name: n.to_owned(), value: e.to_owned() })`, '            }', '            continue', '        } }', '        r.more.push(Extra { place: .Key, name: k.to_owned(), value: x.to_owned() })', '    }')
  if (need.length) { const all = 2 ** need.length - 1; p(`    if there != ${all} { ${need.map((f, i) => `if there & ${2 ** i} == 0 { fail Bad { why: "/${f.key} is missing or has the wrong type" } }`).join('; ')} }`) }
  p('    r', '}')
}
for (const l of lists.values()) p(...l)

// ---- writing
let depth = 0
const put = (v, x) => {
  const d = depth++, r = ({bool: () => `o.push_str(if ${x} { "true" } else { "false" })`, number: () => `put_real(mut o, ${x})`, int: () => `o.push_str("\${${x}}")`, text: () => `quoted(mut o, ${x})`, json: () => `o.push_str(${x}.encode())`,
    id: () => v.kind === 'local' ? `o.push_u64(${x})` : `o.push_u64(${x}.at)`, enum: () => enums.get(v.type).number ? `o.push_u64(${x}.number())` : `quoted(mut o, ${x}.name())`, object: () => `put_${snake(v.type)}(mut o, ${x})`,
    array: () => `put_reals(mut o, ${x})`, list: () => `o.push_str("["); for i${d} in 0..${x}.len() { if i${d} > 0 { o.push_str(",") }; ${put(v.of, `${x}[i${d}]`)} }; o.push_str("]")`,
    map: () => `o.push_str("{"); for i${d} in 0..${x}.len() { if i${d} > 0 { o.push_str(",") }; quoted(mut o, ${x}[i${d}].0); o.push_str(":"); ${put(v.of, `${x}[i${d}].1`)} }; o.push_str("}")`})[v.is]()
  depth--; return r
}
for (const t of m.types) {
  p(`priv fn put_${snake(t.name)}(mut o: std.bytes.Bytes, x: ${t.name}) {`, '    o.push_str("{")', '    let n = o.len()')
  for (const f of t.fields) {
    const key = `key(mut o, n, ${q(f.key)}); `, a = `x.${f.name}`
    if (!plain(f)) { p(`    if ${a} is .Some(y) { ${key}${put(f.value, 'y')} }`); continue }
    const cond = f.required && !many(f.value) ? null : many(f.value) ? `${a}.len() > 0` : f.value.is === 'bool' ? (f.default ? `!${a}` : a) : f.value.is === 'text' && f.default === undefined ? `${a}.len() > 0` : `${a} != ${literal(f.value, f.default)}`
    p(cond ? `    if ${cond} { ${key}${put(f.value, a)} }` : `    ${key}${put(f.value, a)}`)
  }
  if (t.extensions.length) {
    p('    let at = open_extensions(mut o, n, x.more)')
    for (const e of t.extensions) p(`    if x.${e.name} is .Some(y) { extension_key(mut o, n, mut at, ${q(e.ext)}); put_${snake(e.type)}(mut o, y) }`)
    p('    if at != 0 { o.push_str("}") }')
  } else p('    if open_extensions(mut o, n, x.more) != 0 { o.push_str("}") }')
  p('    put_rest(mut o, n, x.more)', '    o.push_str("}")', '}')
}

// ---- what points where
const points = (v, seen = new Set()) => v.is === 'id' ? v.kind !== 'local' : many(v) ? points(v.of, seen) : v.is === 'object' ? holds(v.type, seen) : false
const holds = (t, seen = new Set()) => { if (seen.has(t)) return false; seen.add(t); const x = byName.get(t); return true } // `more` can have extensions that aren't known anywhere
const see = (v, x) => { const d = depth++, r = v.is === 'id' ? `see(mut m, ${kindAt(v.kind)}, ${x}.at)` : v.is === 'object' ? `see_${snake(v.type)}(${x}, mut m)` : `for y${d} in ${x} { ${see(v.of, `y${d}${v.is === 'map' ? '.1' : ''}`)} }`; depth--; return r }
p('')
for (const t of m.types) {
  p(`priv fn see_${snake(t.name)}(x: ${t.name}, mut m: Marks) {`, '    see_rest(mut m, x.more)')
  if (t.name === 'KhrAnimationPointer') p('    if pointed(x.pointer) is .Some(y) { see(mut m, y.0, y.1); m.pointed.push((y.0, y.1)) }')
  for (const f of t.fields) if (points(f.value) && !(t.name === 'Gltf' && KINDS.some((k, i) => m.lists[i][1] === f.key && !m.lists[i][2]))) p(plain(f) ? `    ${see(f.value, `x.${f.name}`)}` : `    if x.${f.name} is .Some(y) { ${see(f.value, 'y')} }`)
  for (const e of t.extensions) {
    if (t.name === 'Gltf' && m.lists.some(l => l[2] === e.ext)) p(`    if x.${e.name} is .Some(y) { see_rest(mut m, y.more) }`)
    else p(`    if x.${e.name} is .Some(y) { ${m.opaque.includes(e.ext) ? `strange(mut m, ${q(e.ext)})` : `see_${snake(e.type)}(y, mut m)`} }`)
  }
  p('}')
}
// numbers from before -> numbers from now on. The answer says if the object still has all that it needs
const move = (v, x, fixed) => {
  if (v.kind === 'Buffer') return ['{}'] // all data is in one place, whatever buffers there were // -> [statements that change x, condition under which x is still whole]
  const d = depth++; let r
  if (v.is === 'id') r = [`let n${d} = moved(to, ${kindAt(v.kind)}, ${x}.at); if n${d} == GONE { whole = false } else { ${x} = ${v.kind}Id { at: n${d} } }`]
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
  if (t.name === 'KhrAnimationPointer') lines.push('    if pointed(x.pointer) is .Some(y) { let n = moved(to, y.0, y.1); if n == GONE { whole = false } else { x.pointer = "${KINDS[y.0].path()}$n${y.2}" } }')
  for (const f of t.fields) if (points(f.value) && f.value.kind !== 'Buffer') {
    const fixed = FIXED.has(`${t.name}.${f.name}`)
    if (many(f.value)) { const some = f.required && !fixed; lines.push(`    ${some ? `let had_${f.name} = x.${f.name}.len(); ` : ''}${move(f.value, `x.${f.name}`, fixed)[0]}${some ? `; if had_${f.name} > 0 && x.${f.name}.len() == 0 { whole = false }` : ''}`) }
    else if (plain(f)) lines.push(`    ${move(f.value, `x.${f.name}`)[0]}`)
    else lines.push(`    if move std.mem.take(mut x.${f.name}) is .Some(e) { let y = move e; let was = whole; whole = true; ${move(f.value, 'y')[0]}; if whole { x.${f.name} = .Some(move y) }; whole = was }`)
  }
  for (const e of t.extensions) lines.push(`    if move std.mem.take(mut x.${e.name}) is .Some(e) { let y = move e; if move_${snake(e.type)}(mut y, to) { x.${e.name} = .Some(move y) } }`)
  p(`priv fn move_${snake(t.name)}(mut x: ${t.name}, to: Moves) -> bool {`, '    let whole = true', ...lines, '    whole', '}')
}

// ---- the lists by their number
const where = m.lists.map(([k, field, ext]) => { const g = byName.get('Gltf'), t = ext ? byName.get(g.extensions.find(e => e.ext === ext).type) : g, f = t.fields.find(f => f.key === field); return {k, ext: ext && snake(ext), name: f.name, of: f.value.of} })
p('', '/// The same without `bin`', `pub fn Gltf.document(g: Gltf) -> Gltf { Gltf { ${byName.get('Gltf').fields.map(f => `${f.name}: g.${f.name}.clone()`).join(', ')}, ${byName.get('Gltf').extensions.map(e => `${e.name}: g.${e.name}.clone()`).join(', ')}, more: g.more.clone(), notes: g.notes.clone() } }`)
p('', '/// How many things of a kind there are', 'pub fn Gltf.count(g: Gltf, kind: Kind) -> u64 {', '    match kind {')
for (const w of where) p(`        .${w.k} => ${w.ext ? `match g.${w.ext} { .Some(x) => x.${w.name}.len(), .None => 0 }` : `g.${w.name}.len()`},`)
p('    }', '}', 'priv fn see_item(g: Gltf, kind: Kind, i: u64, mut m: Marks) {', '    match kind {')
for (const w of where) { const s = x => w.of.is === 'object' ? `see_${snake(w.of.type)}(${x}, mut m)` : '{}'; p(`        .${w.k} => ${w.ext ? `if g.${w.ext} is .Some(x) { if i < x.${w.name}.len() { ${s(`x.${w.name}[i]`)} } }` : `if i < g.${w.name}.len() { ${s(`g.${w.name}[i]`)} }`},`) }
p('    }', '}', '/// Takes out what has no new number, and writes the new numbers everywhere else. Things in a list that can\'t be whole any more are answered, and still there', 'priv fn move_all(mut g: Gltf, to: Moves) -> Vec<(u64, u64)> {', '    let broken: Vec<(u64, u64)> = []', '    let whole = true')
const list = (w, i, x) => { const t = T(w.of), mv = w.of.is === 'object'; return `let keep: Vec<${t}> = Vec.with_capacity(${x}.len()); let all = std.mem.take(mut ${x}); let i = 0u64; for e in move all { if stays(to, ${i}, i) { let y = move e; ${mv ? `if !move_${snake(w.of.type)}(mut y, to) { broken.push((${i}, keep.len())) }; ` : ''}keep.push(move y) }; i += 1 }; ${x} = move keep` }
where.forEach((w, i) => p(w.ext ? `    if move std.mem.take(mut g.${w.ext}) is .Some(e) { let x = move e; ${list(w, i, `x.${w.name}`)}; if x.${w.name}.len() > 0 { g.${w.ext} = .Some(move x) } }` : `    { ${list(w, i, `g.${w.name}`)} }`))
{ const g = byName.get('Gltf'); for (const f of g.fields) if (f.value.is === 'id') p(`    if g.${f.name} is .Some(y) { let n = moved(to, ${kindAt(f.value.kind)}, y.at); g.${f.name} = if n == GONE { .None } else { .Some(${f.value.kind}Id { at: n }) } }`); p('    if !move_asset(mut g.asset, to) { whole = false }') }
p('    broken', '}')
writeFileSync(process.argv[3] ?? new URL('../types.blood', import.meta.url), out.join('\n') + '\n')
console.log(`${m.types.length} types, ${m.extensions.length} extensions, ${out.length} lines`)
