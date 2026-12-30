// Writes ../cases.blood: what each line of cases.txt gives in the shaders that MaterialX makes for it itself, run by a browser without a window.
//   node materialx/tools/cases.mjs <folder with MaterialX libraries>     needs Chrome, and the MaterialX package for Python
import {spawn,execFileSync} from "node:child_process";import fs from "node:fs";import os from "node:os";import path from "node:path";
const here=path.dirname(new URL(import.meta.url).pathname),[libraries]=process.argv.slice(2);
const cases=JSON.parse(execFileSync("python3",["-I",here+"/reference.py",here+"/cases.txt",libraries],{maxBuffer:1<<28}));
const chrome=process.env.CHROME??["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome","/usr/bin/google-chrome","/usr/bin/chromium"].find(fs.existsSync);
const run=cases=>{
	const gl=document.createElement("canvas").getContext("webgl2");gl.getExtension("EXT_color_buffer_float");
	const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,1,1);gl.bindFramebuffer(gl.FRAMEBUFFER,gl.createFramebuffer());gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);gl.viewport(0,0,1,1);
	const place={i_position:[.3,-.7,1.1],i_normal:[.6,0,.8],i_tangent:[.8,0,-.6],i_bitangent:[0,1,0],i_texcoord_0:[.37,.82],i_color_0:[.2,.4,.6,.8]},one=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
	return cases.map(c=>{
		if(c.error)return{error:c.error};
		const p=gl.createProgram(),said=[];
		for(const[k,s]of[[gl.VERTEX_SHADER,c.vertex.replace(/gl_Position = [^;]*;/,"gl_Position=vec4(float(gl_VertexID&1)*4.-1.,float(gl_VertexID>>1)*4.-1.,0.,1.);")],[gl.FRAGMENT_SHADER,c.pixel]]){const x=gl.createShader(k);gl.shaderSource(x,s.replaceAll("precision mediump float","precision highp float").trim());gl.compileShader(x);const l=gl.getShaderInfoLog(x);if(l)said.push(l);gl.attachShader(p,x);}
		gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))return{error:said.join()+gl.getProgramInfoLog(p)};gl.useProgram(p);
		for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_ATTRIBUTES);i++){const a=gl.getActiveAttrib(p,i),l=gl.getAttribLocation(p,a.name);if(l<0)continue;const v=place[a.name];if(!v)return{error:"no "+a.name};gl.disableVertexAttribArray(l);gl.vertexAttrib4fv(l,[...v,0,0,0,1].slice(0,4));}
		for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){const u=gl.getActiveUniform(p,i),l=gl.getUniformLocation(p,u.name);if(u.name=="u_viewPosition")gl.uniform3f(l,0,0,5);else if(u.type==gl.FLOAT_MAT4)gl.uniformMatrix4fv(l,false,one);else return{error:"nobody sets "+u.name};}
		gl.drawArrays(gl.TRIANGLES,0,3);const o=new Float32Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,o);return{v:[...o]};
	});
};
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"mtlx."));
const c=spawn(chrome,["--headless=new","--user-data-dir="+dir,"--no-first-run","--remote-debugging-port=0",...(process.env.CHROME_ARGS?.split(" ")??[]),"about:blank"],{stdio:"ignore"});
try{
	let port;for(let i=0;i<60&&!port;i++){await new Promise(r=>setTimeout(r,200));try{port=fs.readFileSync(dir+"/DevToolsActivePort","utf8").split("\n")[0]}catch{}}
	const t=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x=>x.type==="page"),ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
	const got=await new Promise(r=>{ws.onmessage=e=>r(JSON.parse(e.data));ws.send(JSON.stringify({id:1,method:"Runtime.evaluate",params:{expression:`(${run})(${JSON.stringify(cases)})`,returnByValue:true}}))});
	if(!got.result.result.value)throw new Error(JSON.stringify(got).slice(0,1000));
	const n={float:1,integer:1,boolean:1,vector2:2,vector3:3,color3:3,vector4:4,color4:4},rows=[];
	got.result.result.value.forEach((x,i)=>{const c=cases[i];if(x.error||x.v.some(v=>!isFinite(v))){console.error(c.line.slice(0,90),x.error??x.v);return;}
		rows.push(`    ("${c.xml.replaceAll("\\","\\\\").replaceAll('"','\\"')}", "${c.type}", [${x.v.map((v,k)=>k<n[c.type]?String(+v.toPrecision(8)).replace(/^(-?\d+)$/,"$1.0"):"0.0").join(", ")}]),`)});
	fs.writeFileSync(here+"/../cases.blood",`/// Written by tools/cases.mjs: single nodes, and the values that the shaders of MaterialX ${"1.39"} give for them. The result is the node called n, with one to four values.\nnamespace materialx\n\npub const CASES: [(str, str, [f32; 4]); ${rows.length}] = [\n${rows.join("\n")}\n]\n`);
	console.log(rows.length,"of",cases.length);
}finally{c.kill();await new Promise(r=>setTimeout(r,600));fs.rmSync(dir,{recursive:true,force:true})}
