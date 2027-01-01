// Makes table.blood, all that the JSON schemas say about types, keys and limits: node gltf-validate/tools/table.mjs <checkout of https://github.com/KhronosGroup/glTF> [file]
import {writeFileSync} from 'node:fs'
import {types, keyHash} from '../../gltf/tools/schemas.mjs'
if (!process.argv[2]) { console.error('node gltf-validate/tools/table.mjs <checkout of https://github.com/KhronosGroup/glTF> [file]'); process.exit(2) }
const m = types(process.argv[2]), q = JSON.stringify, typeAt = new Map(m.types.map((t, i) => [t.name, i])), kindAt = new Map(m.lists.map((l, i) => [l[0], i]))
const shapes = [], known = new Map(), words = [], numbers = [], rules = [], MOST = Number.MAX_VALUE, f64 = x => Number.isInteger(x) && Math.abs(x) < 1e15 ? x + '.0' : String(x).replace('e+', 'e')
const choices = (list, all) => { const s = q(all), i = list.findIndex(x => q(x) === s); return i < 0 ? list.push(all) - 1 : i }
const FORMS = {'iri-reference': 'Uri', 'json-pointer': 'Pointer'}
const shape = v => {
  const s = {}, w = (k, x, d) => { if (x !== undefined && x !== d) s[k] = x }
  const range = v => { w('low', f64(v.exclusiveMinimum ?? v.minimum ?? -MOST), f64(-MOST)); w('high', f64(v.exclusiveMaximum ?? v.maximum ?? MOST), f64(MOST)); w('above', v.exclusiveMinimum !== undefined, false); w('below', v.exclusiveMaximum !== undefined, false); w('step', v.multipleOf, 0) }
  switch (v.is) {
    case 'bool': s.is = 'Bool'; break
    case 'number': s.is = 'Number'; range(v); break
    case 'int': s.is = 'Int'; if (v.only) s.of = choices(numbers, v.only); else range(v); break
    case 'text': s.is = 'Text'; if (v.only) s.of = choices(words, v.only); w('form', v.pattern ? 'Version' : FORMS[v.format], undefined); break
    case 'enum': if (typeof v.only[0] === 'string') { s.is = 'Text'; s.of = choices(words, v.only) } else { s.is = 'Int'; if (v.only.every((x, i) => x === i)) range({minimum: 0, maximum: v.only.length - 1}); else s.of = choices(numbers, v.only) } break
    case 'id': if (v.kind === 'local') { s.is = 'Local' } else { s.is = 'Id'; s.of = kindAt.get(v.kind) } break
    case 'object': s.is = 'Object'; s.of = typeAt.get(v.type); break
    case 'json': s.is = v.list ? 'AnyList' : 'Any'; w('least', v.minItems, 0); break
    case 'map': s.is = 'Map'; s.of = shape(v.of); w('least', v.minProperties, 0); break
    case 'array': case 'list': s.is = 'List'; s.of = shape(v.of); w('least', v.minItems, 0); w('most', v.maxItems, 0); w('unique', v.uniqueItems, false); break
    default: throw Error(v.is)
  }
  if (s.form) s.form = 'Form.' + s.form
  const text = `Shape { ${Object.entries(s).map(([k, x]) => `${k}: ${k === 'is' ? 'Is.' + x : x}`).join(', ')} }`
  if (!known.has(text)) { known.set(text, shapes.length); shapes.push(text) }
  return known.get(text)
}
const fields = [], places = [], kinds = []
for (const [i, t] of m.types.entries()) {
  const from = fields.length, at = places.length, first = rules.length
  for (const f of t.fields) fields.push(`Field { key: ${q(f.key)}, shape: ${shape(f.value)}, need: ${f.required} }`)
  for (const e of t.extensions) places.push(`Place { name: ${q(e.ext)}, kind: ${typeAt.get(e.type)} }`)
  const bit = k => { const n = t.fields.findIndex(f => f.key === k); return n < 0 ? 0 : 2 ** n }
  const add = (how, a, b) => rules.push(`Rule { how: Law.${how}, a: ${q(a)}, b: ${q(b)}, first: ${bit(a)}, second: ${bit(b)} }`), r = t.rules
  
  // Without scenes, `scene` is a reference to nothing already
  for (const [a, all] of Object.entries(r.dependentRequired ?? r.dependencies ?? {})) for (const b of all) if (a !== 'scene') add('Needs', a, b)
  if (t.name === 'Gltf') add('Needs', 'extensionsRequired', 'extensionsUsed')
  for (const [how, l] of [['One', r.oneOf], ['Some', r.anyOf]]) if (l) { if (l.length !== 2) throw Error(t.name); add(how, l[0].required[0], l[1].required[0]) }
  for (const x of r.not ? r.not.anyOf ?? [r.not] : []) add('NotBoth', ...x.required)
  const needed = t.fields.reduce((n, f, k) => f.required ? n + 2 ** k : n, 0)
  kinds.push(`Kind { name: ${q(t.name)}, from: ${from}, to: ${fields.length}, place: ${at}, places: ${places.length}, rule: ${first}, rules: ${rules.length}, needed: ${needed} }`)
}
const list = (name, type, all) => [`const ${name}: [${type}; ${all.length}] = [`, ...all.map(x => '    ' + x + ','), ']'], flat = (name, type, all, put) => {
  const at = [0]; for (const l of all) at.push(at.at(-1) + l.length)
  return [`const ${name}: [${type}; ${at.at(-1)}] = [${all.flat().map(put).join(', ')}]`, `const ${name}_AT: [u64; ${at.length}] = [${at.join(', ')}]`]
}
const out = ['// Made by gltf-validate/tools/table.mjs from the JSON schemas of glTF 2.0 and its extensions', 'namespace gltf_validate', '',
  '@derive(Copy, Eq) priv enum Is { Bool, Number, Int, Text, Id, Local, Object, Any, AnyList, Map, List }', '@derive(Copy, Eq) priv enum Form { Any, Version, Uri, Pointer }',
  '/// of: a type for objects, a shape for what lists and maps have, a kind for ids, a list of choices for text and whole numbers', `@derive(Copy) priv struct Shape { is: Is, of: u64 = NONE, low: f64 = -${MOST}, high: f64 = ${MOST}, above: bool = false, below: bool = false, step: u64 = 0, least: u64 = 0, most: u64 = 0, unique: bool = false, form: Form = Form.Any }`.replaceAll('e+', 'e'),
  'priv struct Field { key: str, shape: u64, need: bool }', 'priv struct Place { name: str, kind: u64 }',
  '/// Where the fields, the extensions and the rules of a type are. needed: a bit for each field that has to be there', 'priv struct Kind { name: str, from: u64, to: u64, place: u64, places: u64, rule: u64, rules: u64, needed: u64 }',
  '@derive(Copy, Eq) priv enum Law { Needs, One, Some, NotBoth }', '/// first, second: the bits of a and b, as in `Kind.needed`', 'priv struct Rule { how: Law, a: str, b: str, first: u64, second: u64 }', '',
  ...m.types.filter(t => /^(Gltf|Material|TextureInfo|NormalTextureInfo|OcclusionTextureInfo|ExtMeshGpuInstancing|KhrAnimationPointer|BufferView|Accessor)$/.test(t.name)).map(t => `const ${t.name.replace(/(?<=[a-z])[A-Z]/g, '_$&').toUpperCase()}: u64 = ${typeAt.get(t.name)}`),
  ...list('KINDS', 'Kind', kinds), ...list('FIELDS', 'Field', fields), '/// `gltf.json_key_hash` of the fields', `const HASHES: [u64; ${fields.length}] = [${m.types.flatMap(t => t.fields.map(f => keyHash(f.key))).join(', ')}]`, ...['extensions', 'extras', 'bufferView', 'byteOffset', 'componentType', 'count', 'normalized', 'type', 'sparse', 'buffer', 'byteLength', 'byteStride', 'target'].map(k => `const ${k.replace(/[A-Z]/g, "_$&").toUpperCase()}_HASH: u64 = ${keyHash(k)}`), '/// The extension with the list of each kind in `gltf.KINDS`, or nothing, and the name of the list', `const LISTS: [(str, str); ${m.lists.length}] = [${m.lists.map(l => `(${q(l[2] ?? '')}, ${q(l[1])})`).join(', ')}]`, ...list('PLACES', 'Place', places), ...list('SHAPES', 'Shape', shapes), ...list('RULES', 'Rule', rules), ...flat('WORDS', 'str', words, q), ...flat('NUMBERS', 'u64', numbers, String)]
writeFileSync(process.argv[3] ?? new URL('../table.blood', import.meta.url), out.join('\n') + '\n')
console.log(`${kinds.length} types, ${fields.length} keys, ${places.length} places for extensions, ${rules.length} rules`)
