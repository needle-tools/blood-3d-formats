// Reads the JSON schemas of glTF and its extensions into plain lists of types: `types(folder)`, with a checkout of https://github.com/KhronosGroup/glTF. Names, kinds and limits
// are taken, texts aren't.
import {readFileSync, readdirSync, existsSync} from 'node:fs'
import {join, basename} from 'node:path'

// Where an extension stands when the name of its schema doesn't say so
const PLACES = {
  EXT_mesh_gpu_instancing: ['node'], EXT_texture_webp: ['texture'], MSFT_texture_dds: ['texture'], MSFT_lod: ['node', 'material'], GODOT_single_root: ['glTF'],
  MSFT_packing_normalRoughnessMetallic: ['material'], MSFT_packing_occlusionRoughnessMetallic: ['material'], KHR_materials_pbrSpecularGlossiness: ['material'],
  ADOBE_materials_clearcoat_specular: ['material'], ADOBE_materials_thin_transparency: ['material'], EXT_mesh_primitive_restart: ['mesh'],
  EXT_mesh_primitive_edge_visibility: ['mesh.primitive'], CESIUM_primitive_outline: ['mesh.primitive'], KHR_texture_transform: ['material.textureInfo', 'material.normalTextureInfo', 'material.occlusionTextureInfo'],
}
const XMP = ['asset', 'scene', 'node', 'mesh', 'material', 'image', 'animation']

// What an index counts, by the name of its property. `local`: something inside of the same object
const BY_NAME = {
  bufferView: 'BufferView', buffer: 'Buffer', camera: 'Camera', mesh: 'Mesh', skin: 'Skin', children: 'Node', nodes: 'Node', joints: 'Node', skeleton: 'Node', node: 'Node', inverseBindMatrices: 'Accessor', surfacePoints: 'Accessor',
  input: 'Accessor', output: 'Accessor', attributes: 'Accessor', targets: 'Accessor', indices: 'Accessor', visibility: 'Accessor', silhouetteNormals: 'Accessor', mergeIndices: 'Accessor', mergeValues: 'Accessor',
  material: 'Material', scene: 'Scene', index: 'Texture', source: 'Image', specularImages: 'Image',
}
const BY_PLACE = {
  'AnimationChannel.sampler': 'local', 'Texture.sampler': 'Sampler', 'KhrLightsPunctualNode.light': 'Light', 'ExtLightsImageBasedScene.light': 'ImageLight', 'ExtLightsIesNode.light': 'LightProfile',
  'KhrXmpJsonLdPacket.packet': 'Packet', 'KhrMaterialsVariantsPrimitiveMapping.variants': 'Variant', 'MsftLodNode.ids': 'Node', 'MsftLodMaterial.ids': 'Material', 'ExtMeshPrimitiveRestartPrimitiveGroup.primitives': 'local',
  'KhrDracoMeshCompression.attributes': 'local', 'KhrInteractivity.graph': 'local',
}
/** The lists that indices count, in the order of the enum `Kind`: [name, type that has the list, its field, how a JSON pointer begins] */
export const LISTS = [
  ['Accessor', 'accessors'], ['Animation', 'animations'], ['Buffer', 'buffers'], ['BufferView', 'bufferViews'], ['Camera', 'cameras'], ['Image', 'images'], ['Material', 'materials'], ['Mesh', 'meshes'], ['Node', 'nodes'],
  ['Sampler', 'samplers'], ['Scene', 'scenes'], ['Skin', 'skins'], ['Texture', 'textures'], ['Light', 'lights', 'KHR_lights_punctual'], ['ImageLight', 'lights', 'EXT_lights_image_based'],
  ['LightProfile', 'lights', 'EXT_lights_ies'], ['Variant', 'variants', 'KHR_materials_variants'], ['Packet', 'packets', 'KHR_xmp_json_ld'],
]
const ID = {$ref: 'glTFid.schema.json'}, INFO = {$ref: 'textureInfo.schema.json'}, TEXT = {type: 'string'}, BOOL = {type: 'boolean'}, REAL = {type: 'number'}, REALS = {type: 'array', items: REAL}, INT = {type: 'integer', minimum: 0}, LIST = n => ({...REALS, minItems: n, maxItems: n})
/** Extensions without a schema in that repository, as far as programs here need them. Everything with an index has to be there */
const OWN = [
  ['EXT_texture_avif', 'texture', {source: ID}],
  ['KHR_materials_volume_scatter', 'material', {multiscatterColorFactor: {type: 'array', items: {type: 'number', minimum: 0, maximum: 1}, minItems: 3, maxItems: 3, default: [0, 0, 0]}, multiscatterColorTexture: INFO, scatterAnisotropy: {type: 'number', exclusiveMinimum: -1, exclusiveMaximum: 1, default: 0}}],
  ['NEEDLE_mesh_impostor', 'mesh.primitive', {version: INT, mapping: TEXT, frames: INT, frameResolution: INT, padding: INT, radius: REAL, boundsMin: LIST(3), boundsMax: LIST(3), viewBounds: REALS, captureDirection: LIST(3), coverageEncoding: TEXT, captureAlphaCutoff: REAL, blendZone: REAL,
    parallaxSteps: INT, material: {type: 'object', properties: {occlusion: REAL, roughness: REAL, metalness: REAL}}, compression: {type: 'object', properties: {version: INT, layout: TEXT, depthEncoding: TEXT, emissive: BOOL}}, textures: {type: 'object', additionalProperties: INFO}}],
  ['NEEDLE_box_impostor', 'mesh.primitive', {version: INT, atlasResolution: INT, padding: INT, raySteps: INT, depthMode: TEXT, alphaMode: TEXT, alphaCutoff: REAL, transparency: TEXT, interpolation: TEXT, emissiveStrength: REAL, fresnelOpacity: BOOL, textures: {type: 'object', additionalProperties: INFO},
    boxes: {type: 'array', items: {type: 'object', properties: {center: LIST(3), halfSize: LIST(3), axes: {type: 'array', items: LIST(3)}, views: {type: 'array', items: LIST(4)}, planes: LIST(6), planeErrors: LIST(6), depthBounds: LIST(12)}}}}],
  // its version is a number or a text
  ['NEEDLE_pixel_impostor', 'mesh.primitive', {version: {}, storage: TEXT, dimensions: LIST(3), volumeMin: LIST(3), volumeSize: LIST(3), occupiedMin: LIST(3), occupiedSize: LIST(3), atlasColumns: INT, atlasRows: INT, surfaceAtlasSize: LIST(2), indexAtlasSize: LIST(2), alphaCutoff: REAL,
    surfacePoints: ID, atlas: INFO, normalAtlas: INFO, ormAtlas: INFO, indexAtlas: INFO, display: {type: 'object', properties: {mode: TEXT, snapMode: TEXT, projectedNormalMix: REAL, pixelSize: REAL, splatScale: REAL, pbr: BOOL}}}],
  ['NEEDLE_hull_effect', 'scene', {version: INT, mode: TEXT, values: {type: 'object', additionalProperties: {}, keep: true}}],
  // not an extension, and never in a file: what the packages for the four above set on a material, a shader and its numbers
  ['effect_shader', 'material', {shader: {...INT, default: 0}, stands: {...INT, default: 0}, across: {...REAL, default: 4}, numbers: REALS, texture0: INFO, texture1: INFO, texture2: INFO, texture3: INFO, texture4: INFO}],
]
/** Extensions that have no indices, or only to things of their own, and are kept as JSON */
export const EXTENSIONS_WITHOUT_REFERENCES = ['KHR_xmp', 'NEEDLE_progressive', 'NEEDLE_progressive_mesh_settings', 'NEEDLE_mesh_compression']
/** Extensions that point to things in ways of their own: with one of them, nothing gets a new number */
export const EXTENSIONS_WITH_OTHER_REFERENCES = ['KHR_interactivity']

const ENUMS = { // names for lists of values. The others are called like their type and property
  'Accessor.componentType': 'ComponentType', 'AccessorSparseIndices.componentType': 'ComponentType', 'Accessor.type': 'ElementType', 'Sampler.wrapS': 'Wrap', 'Sampler.wrapT': 'Wrap', 'Sampler.magFilter': 'Filter', 'Sampler.minFilter': 'Filter',
  'Material.alphaMode': 'AlphaMode', 'Primitive.mode': 'Mode', 'AnimationSampler.interpolation': 'Interpolation', 'AnimationChannelTarget.path': 'TargetPath', 'BufferView.target': 'Target', 'Camera.type': 'CameraType',
}
const NUMBERS = { // names for values that are numbers
  5120: 'I8', 5121: 'U8', 5122: 'I16', 5123: 'U16', 5125: 'U32', 5126: 'F32', 34962: 'Vertices', 34963: 'Indices', 9728: 'Nearest', 9729: 'Linear', 9984: 'NearestMipNearest', 9985: 'LinearMipNearest', 9986: 'NearestMipLinear',
  9987: 'LinearMipLinear', 10497: 'Repeat', 33071: 'Clamp', 33648: 'Mirror', 0: 'Points', 1: 'Lines', 2: 'LineLoop', 3: 'LineStrip', 4: 'Triangles', 5: 'TriangleStrip', 6: 'TriangleFan',
}
export const pascal = s => s.split(/[^A-Za-z0-9]+/).filter(Boolean).map(w => /^[A-Z0-9]+$/.test(w) ? w[0] + w.slice(1).toLowerCase() : w[0].toUpperCase() + w.slice(1)).join('')
export const snake = s => { const r = s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9]+/g, '_').toLowerCase(); return ({type: 'kind', in: 'in_', loop: 'looped'})[r] ?? r }
/** The number that gltf/json.blood has for a key */
export const keyHash = s => {
  const b = Buffer.from(s), n = b.length, word = at => { let x = 0n; for (let k = 0; k < 8; k++) x |= BigInt(b[at + k] ?? 0) << BigInt(k * 8); return x }, U = x => BigInt.asUintN(64, x)
  const last = n >= 8 ? word(n - 8) : 0n
  return Number(U((word(0) ^ U(last << 1n | last >> 63n) ^ BigInt(n)) * 0x9e3779b97f4a7c15n) >> 32n)
}
const single = s => s.replace(/ies$/, 'y').replace(/(x|sh|ch)es$/, '$1').replace(/s$/, '')

export function types(folder) {
  const core = join(folder, 'specification/2.0/schema'), all = new Map(), enums = new Map(), exts = []
  const load = (dir, name) => {
    for (const p of [join(dir, name), join(core, name), join(core, 'material.' + name)]) if (existsSync(p)) return [JSON.parse(readFileSync(p)), p.slice(0, p.length - basename(p).length - 1), basename(p)]
    throw Error(`no ${name} for ${dir}`)
  }
  const refOf = s => s.$ref ?? s.allOf?.find(x => x.$ref)?.$ref
  // a schema with everything that it takes over from others
  const whole = (s, dir) => {
    let r = {properties: {}, required: []}
    for (const b of [s.$ref && {$ref: s.$ref}, ...(s.allOf ?? [])]) if (b) {
      const [t, d] = b.$ref ? (b.$ref[0] === '#' ? [b, dir] : load(dir, b.$ref)) : [b, dir], w = whole(t.$ref === b.$ref && b.$ref[0] === '#' ? {} : t, d)
      r = {...r, ...w, properties: {...r.properties, ...w.properties}, required: [...r.required, ...w.required]}
    }
    const own = {...(s.properties ?? {})}
    for (const [k, v] of Object.entries(own)) { if (!Object.keys(v).length) { if (r.properties[k]) delete own[k] } else own[k] = {...v, dir} }
    const {$ref, allOf, properties, required, ...rest} = s
    return {...r, ...rest, properties: {...r.properties, ...own}, required: [...new Set([...r.required, ...(required ?? [])])]}
  }
  const short = {MaterialTextureInfo: 'TextureInfo', MaterialNormalTextureInfo: 'NormalTextureInfo', MaterialOcclusionTextureInfo: 'OcclusionTextureInfo', MaterialPbrMetallicRoughness: 'PbrMetallicRoughness', MeshPrimitive: 'Primitive'}
  const named = (file, prefix) => { const n = pascal(file.replace('.schema.json', '')); return prefix ? prefix + n : short[n] ?? n }
  const limits = p => {
    const r = {}; for (const k of ['minimum', 'maximum', 'multipleOf', 'minItems', 'maxItems', 'uniqueItems', 'minProperties', 'pattern', 'format']) if (p[k] !== undefined) r[k] = p[k]
    for (const [a, b] of [['exclusiveMinimum', 'minimum'], ['exclusiveMaximum', 'maximum']]) if (p[a] !== undefined) { if (p[a] === true) r[a] = p[b]; else r[a] = p[a]; if (p[a] === true) delete r[b] }
    return r
  }
  // what a value is: {is: 'bool'|'number'|'int'|'text'|'id'|'enum'|'object'|'list'|'array'|'map'|'json', ...}
  const value = (type, key, s, dir, prefix) => {
    const ref = s.properties ? undefined : refOf(s)
    if (ref && ref.endsWith('glTFid.schema.json')) return id(type, key)
    if (ref && ref[0] === '#') return {is: 'json'}
    if (ref) { const [t, d, file] = load(dir, ref), core_ = d === core; const n = named(file, core_ ? '' : prefix.name); object(n, whole(t, d), d, core_ ? null : prefix); return {is: 'object', type: n} }
    const consts = (s.anyOf ?? s.oneOf ?? []).flatMap(x => x.const !== undefined ? [x.const] : x.enum ?? [])
    if (consts.length > 1 && !/^image|^application/.test(consts[0])) {
      const name = ENUMS[`${type}.${key}`] ?? pascal(type + '.' + key), number = typeof consts[0] === 'number', e = enums.get(name) ?? {name, number, values: []}
      for (const c of consts) if (!e.values.some(v => v[0] === c)) e.values.push([c, number ? NUMBERS[c] ?? 'V' + c : c === 'CUBICSPLINE' ? 'CubicSpline' : pascal(/^[A-Z0-9]+$/.test(c) ? c.toLowerCase() : c)])
      enums.set(name, e); return {is: 'enum', type: name, only: consts}
    }
    if (consts.length) return typeof consts[0] === 'string' ? {is: 'text', only: consts} : {is: 'int', only: consts}
    switch (s.type) {
      case 'boolean': return {is: 'bool'}
      case 'number': return {is: 'number', ...limits(s)}
      case 'integer': return BY_PLACE[`${type}.${key}`] || BY_NAME[key] ? id(type, key) : {is: 'int', signed: s.minimum === undefined && !s.exclusiveMinimum, ...limits(s)}
      case 'string': return {is: 'text', ...limits(s)}
      case 'array': {
        if (!s.items) return {is: 'json', list: true, ...limits(s)}
        const of = value(type, key, s.items, dir, prefix)
        return of.is === 'number' && s.minItems === s.maxItems && s.minItems ? {...limits(s), is: 'array', of, n: s.minItems} : {...limits(s), is: 'list', of}
      }
      case 'object': case undefined:
        if (s.additionalProperties && typeof s.additionalProperties === 'object' && !s.properties) return {...limits(s), is: 'map', of: value(type, key, s.additionalProperties, dir, prefix)}
        if (s.properties) { if (s.properties.index && Object.keys(s.properties).filter(k => !['extensions', 'extras', 'texCoord'].includes(k)).length === 1) return value(type, key, {$ref: 'textureInfo.schema.json'}, dir, prefix); const n = type + pascal(single(key)); object(n, whole(s, dir), dir, prefix); return {is: 'object', type: n} }
    }
    return {is: 'json'}
  }
  const id = (type, key) => {
    const kind = BY_PLACE[`${type}.${key}`] ?? (/^KhrInteractivity/.test(type) ? 'local' : BY_NAME[key])
    if (!kind) throw Error(`what does ${type}.${key} count?`)
    return {is: 'id', kind}
  }
  const object = (name, s, dir, prefix) => {
    if (all.has(name)) return
    const t = {name, fields: [], ext: prefix?.ext, extensions: [], rules: {}}; all.set(name, t)
    for (const [key, p] of Object.entries(s.properties)) {
      if (key === 'extensions' || key === 'extras') continue
      const f = {key, name: snake(key), required: s.required.includes(key), ...(p.keep ? {keep: true} : {}), // written even if it's empty
        ...(p.default !== undefined ? {default: p.default} : {}), value: value(name, key, p, p.dir ?? dir, prefix ?? {name})}
      if (f.value.is === 'object' && f.default !== undefined) delete f.default
      t.fields.push(f)
    }
    for (const k of ['dependentRequired', 'dependencies', 'oneOf', 'anyOf', 'not']) if (s[k]) t.rules[k] = s[k]
  }
  object('Gltf', whole(...load(core, 'glTF.schema.json').slice(0, 2)), core)
  all.get('Asset').fields.push({key: 'thumbnail', name: 'thumbnail', required: false, own: true, value: {is: 'id', kind: 'Image'}}) // not official, but Needle's files have it
  const place = p => p === 'glTF' ? 'Gltf' : p === 'primitive' || p === 'mesh.primitive' ? 'Primitive' : p === 'textureInfo' ? 'TextureInfo' : short[pascal(p)] ?? pascal(p)
  const extend = (ext, at, s, dir, many, shared) => {
    const type = shared ?? pascal(ext) + (many && place(at) !== 'Gltf' ? place(at) : '')
    object(type, whole(s, dir), dir, {name: pascal(ext), ext}); const to = all.get(place(at)); if (!to) throw Error(`${ext}: no ${at}`)
    to.extensions.push({ext, name: snake(ext), type}); if (!exts.includes(ext)) exts.push(ext)
  }
  for (const group of ['Khronos', 'Vendor', 'Archived']) for (const ext of readdirSync(join(folder, 'extensions/2.0', group)).sort()) {
    if (group === 'Vendor' && !/^(EXT|MSFT|ADOBE|CESIUM|GODOT)_/.test(ext) || group === 'Archived' && ext !== 'KHR_materials_pbrSpecularGlossiness') continue
    const dir = join(folder, 'extensions/2.0', group, ext, 'schema'); if (!existsSync(dir)) { if (!EXTENSIONS_WITHOUT_REFERENCES.includes(ext)) EXTENSIONS_WITHOUT_REFERENCES.push(ext); continue }
    const files = readdirSync(dir).filter(f => f.endsWith(ext + '.schema.json')).sort()
    for (const f of files) {
      const s = JSON.parse(readFileSync(join(dir, f))), at = f.slice(0, Math.max(0, f.length - ext.length - '.schema.json'.length - 1))
      if (ext === 'KHR_xmp_json_ld' && !at) { for (const p of XMP) extend(ext, p, s, dir, true, 'KhrXmpJsonLdPacket'); continue }
      const at_ = PLACES[ext] ?? [at === 'gltf' ? 'glTF' : at]
      for (const p of at_) extend(ext, p, s, dir, files.length > 1 || at_.length > 1, ext === 'KHR_texture_transform' ? 'KhrTextureTransform' : undefined)
    }
  }
  for (const [ext, at, properties] of OWN) extend(ext, at, {type: 'object', $ref: 'glTFProperty.schema.json', properties}, core)
  return {types: [...all.values()], enums: [...enums.values()], extensions: exts, plain: EXTENSIONS_WITHOUT_REFERENCES, opaque: EXTENSIONS_WITH_OTHER_REFERENCES, lists: LISTS}
}
