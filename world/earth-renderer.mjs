// Orthographic projection shared by the city marker and both surface renderers.
export const RAD = Math.PI / 180;
export const BENGALURU = {lat:12.9716, lon:77.5946, name:'Bengaluru'};
export const clamp = (n,lo,hi) => Math.max(lo,Math.min(hi,n));

export function onSphere(place, camera) {
  const a=(place.lon-camera.lon)*RAD, b=place.lat*RAD, phi=camera.lat*RAD;
  const forward=Math.cos(b)*Math.cos(a);
  return {
    x:Math.cos(b)*Math.sin(a),
    y:Math.cos(phi)*Math.sin(b)-Math.sin(phi)*forward,
    z:Math.sin(phi)*Math.sin(b)+Math.cos(phi)*forward
  };
}
const vertex = 'attribute vec2 xy; void main(){ gl_Position=vec4(xy,0.,1.); }';
const fragment = `
precision highp float;
uniform sampler2D earth;
uniform vec2 resolution;
uniform float radius;
uniform vec2 camera;
const float PI=3.14159265359;
void main(){
  vec2 p=(gl_FragCoord.xy-.5*resolution)/radius;
  float r=length(p);
  if(r>=1.){
    float alpha=.50*exp(-48.*(r-1.))+.07*exp(-11.*(r-1.));
    gl_FragColor=vec4(.95,.67,.25,alpha);return;
  }
  float z=sqrt(1.-dot(p,p)), s=sin(camera.y), c=cos(camera.y);
  vec3 n=vec3(p,z);
  float lat=asin(clamp(p.y*c+z*s,-1.,1.));
  float lon=camera.x+atan(p.x,z*c-p.y*s);
  vec3 surface=texture2D(earth,vec2(fract(.5+lon/(2.*PI)),.5-lat/PI)).rgb;
  float sun=max(0.,dot(n,normalize(vec3(-.70,.68,.65))));
  float rim=pow(1.-z,3.);
  float lamp=smoothstep(.65,.98,surface.r)*smoothstep(.07,.24,surface.r-surface.b);
  float light=dot(surface,vec3(.58,.34,.08));
  float land=smoothstep(-.16,.03,surface.r-surface.b);
  vec3 tint=mix(vec3(.43,.42,.41),vec3(1.2,.92,.53),land);
  vec3 color=tint*light*(.51+.83*sun+.44*lamp)+vec3(.91,.65,.26)*rim;
  color+=vec3(.11,.068,.029)*pow(1.-z,1.4);
  gl_FragColor=vec4(color,1.);
}`;

function gpu(canvas) {
  const gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:false,antialias:false,depth:false,powerPreference:'low-power'});
  if(!gl)throw Error('WebGL unavailable');
  function compile(type,source){
    const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error('Globe shader unavailable');
    return shader;
  }
  const program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));
  gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Globe shader unavailable');
  gl.useProgram(program);
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const xy=gl.getAttribLocation(program,'xy');gl.enableVertexAttribArray(xy);gl.vertexAttribPointer(xy,2,gl.FLOAT,false,0,0);
  const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,1,1,0,gl.RGB,gl.UNSIGNED_BYTE,new Uint8Array([33,53,85]));
  const size=gl.getUniformLocation(program,'resolution'),rad=gl.getUniformLocation(program,'radius'),cam=gl.getUniformLocation(program,'camera');
  return {
    maxSide:1450, fps:30,
    image(img){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,img)},
    draw(camera,r){gl.viewport(0,0,canvas.width,canvas.height);gl.uniform2f(size,canvas.width,canvas.height);gl.uniform1f(rad,r);gl.uniform2f(cam,camera.lon*RAD,camera.lat*RAD);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)}
  };
}

// A software sphere keeps the map interactive on devices without WebGL.
function software(canvas){
  const ctx=canvas.getContext('2d');let texture,frame;
  return {
    maxSide:560,fps:16,
    image(img){
      const sample=document.createElement('canvas');sample.width=1024;sample.height=512;
      const c=sample.getContext('2d',{willReadFrequently:true});c.drawImage(img,0,0,1024,512);texture=c.getImageData(0,0,1024,512).data;
    },
    draw(camera,radius){
      const w=canvas.width,h=canvas.height,lat=camera.lat*RAD,lon=camera.lon*RAD,s=Math.sin(lat),c=Math.cos(lat);
      if(!frame||frame.width!==w||frame.height!==h)frame=ctx.createImageData(w,h);
      const data=frame.data;data.fill(0);
      const left=Math.max(0,Math.floor(w/2-radius)),right=Math.min(w,Math.ceil(w/2+radius));
      for(let j=Math.max(0,Math.floor(h/2-radius));j<Math.min(h,Math.ceil(h/2+radius));j++){
        const y=(h/2-j-.5)/radius;
        for(let i=left;i<right;i++){
          const x=(i+.5-w/2)/radius,z2=1-x*x-y*y;if(z2<=0)continue;
          const z=Math.sqrt(z2),u=(.5+(lon+Math.atan2(x,z*c-y*s))/(2*Math.PI)),v=.5-Math.asin(clamp(y*c+z*s,-1,1))/Math.PI;
          const t=4*((Math.floor(u*1024)&1023)+1024*clamp(Math.floor(v*512),0,511));
          const lit=.42+.65*Math.max(0,(-.70*x+.68*y+.65*z)/1.17),rim=(1-z)**3,k=4*(j*w+i);
          const light=((texture?.[t]??35)*.7+(texture?.[t+1]??44)*.3)*lit;
          const land=(texture?.[t]??0)>(texture?.[t+2]??0)-22;
          data[k]=light*(land?1.4:.57)+238*rim;data[k+1]=light*(land?1.1:.53)+170*rim;data[k+2]=light*(land?.62:.48)+78*rim;data[k+3]=255;
        }
      }
      ctx.putImageData(frame,0,0);
    }
  };
}
export function createSurface(host,onReady){
  let canvas=document.createElement('canvas'),renderer;
  canvas.setAttribute('aria-hidden','true');
  try{renderer=gpu(canvas)}catch{canvas=document.createElement('canvas');canvas.setAttribute('aria-hidden','true');renderer=software(canvas)}
  host.prepend(canvas);
  const material=new Image();
  material.onload=()=>{renderer.image(material);onReady()};
  material.onerror=()=>{host.classList.add('imagery-unavailable');onReady()};
  material.src=new URL('./vendor/earth-atlas.webp',import.meta.url).href;
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();const next=document.createElement('canvas');next.setAttribute('aria-hidden','true');canvas.replaceWith(next);canvas=next;renderer=software(next);
    if(material.naturalWidth)renderer.image(material);onReady();
  },{once:true});
  return {
    get fps(){return renderer.fps},
    draw(camera,width,height,radius){
      if(!width||!height)return;
      const density=Math.min(window.devicePixelRatio||1,1.65,renderer.maxSide/Math.max(width,height));
      const w=Math.max(1,Math.round(width*density)),h=Math.max(1,Math.round(height*density));
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
      renderer.draw(camera,radius*density);
    }
  };
}

