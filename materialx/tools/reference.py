#!/usr/bin/env python3
"""Shaders that MaterialX itself makes for each line of cases.txt, as JSON for nodes.mjs: python3 -I reference.py <cases.txt> <folder with MaterialX libraries>. It needs the MaterialX package for Python."""
import json, os, re, sys
import MaterialX as mx
import MaterialX.PyMaterialXGenShader as gen
import MaterialX.PyMaterialXGenGlsl as glsl

def xml_of(line):
    if line.startswith('<'): return line
    category, type_, *inputs = line.split(' ')
    text = before = ''
    for i in inputs:
        name, value = i.split('=')
        name, _, t = name.partition(':')
        if name in ('texcoord', 'position', 'normal'):  # MaterialX takes the geometry in place of plain values of these
            before += f'<constant name="at_{name}" type="{t or type_}"><input name="value" type="{t or type_}" value="{value}"/></constant>'
            text += f'<input name="{name}" type="{t or type_}" nodename="at_{name}"/>'
        else: text += f'<input name="{name}" type="{t or type_}" value="{value}"/>'
    return f'{before}<{category} name="n" type="{type_}">{text}</{category}>'

cases, libraries = sys.argv[1:3]
path = mx.FileSearchPath(libraries)
library = mx.createDocument()
mx.loadLibraries(mx.getDefaultDataLibraryFolders(), mx.FileSearchPath(os.path.dirname(libraries.rstrip('/'))), library)
out = []
for line in open(cases):
    line = line.strip()
    if not line or line[0] == '#': continue
    xml = xml_of(line)
    type_ = re.findall(r'<\w+ name="n" type="(\w+)"', xml)[0]
    row = dict(line=line, xml=xml, type=type_)
    out.append(row)
    try:
        doc = mx.createDocument()
        mx.readFromXmlString(doc, f'<materialx version="1.39" colorspace="lin_rec709"><nodegraph name="g">{xml}<output name="out" type="{type_}" nodename="n"/></nodegraph></materialx>')
        doc.setDataLibrary(library)
        g = glsl.EsslShaderGenerator.create()
        colors = gen.DefaultColorManagementSystem.create(g.getTarget()); colors.loadLibrary(library); g.setColorManagementSystem(colors)
        units = gen.UnitSystem.create(g.getTarget()); units.loadLibrary(library); units.setUnitConverterRegistry(mx.UnitConverterRegistry.create()); g.setUnitSystem(units)
        c = gen.GenContext(g)
        c.getOptions().shaderInterfaceType = gen.ShaderInterfaceType.SHADER_INTERFACE_REDUCED
        c.registerSourceCodeSearchPath(mx.FileSearchPath(os.path.dirname(libraries.rstrip('/'))))
        c.registerSourceCodeSearchPath(path)
        s = g.generate('n', doc.getNodeGraph('g').getOutput('out'), c)
        row['vertex'], row['pixel'] = s.getSourceCode('vertex'), s.getSourceCode('pixel')
    except Exception as e: row['error'] = str(e)
json.dump(out, sys.stdout)
