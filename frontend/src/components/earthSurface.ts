import { unproject, type Position } from './orbit';

export function required<T>(value: T | null): T {
  if (value === null) throw new Error('Globe rendering resource unavailable');
  return value;
}

// A single full-screen triangle. Sample the two local equirectangular images
// directly instead of tessellating a sphere or loading a 3D framework.
const fragment = `
precision highp float;
uniform sampler2D sunlight, darkness;
uniform vec2 center;
uniform float size;
void main(){
  vec2 p=2.*gl_FragCoord.xy/size-1.;
  float r=length(p);
  if(r>1.) {gl_FragColor=vec4(0.);return;}
  float z=sqrt(max(0.,1.-r*r));
  float c=cos(center.y),s=sin(center.y);
  vec2 uv=vec2(.5+(center.x+atan(p.x,z*c-p.y*s))/6.2831853,.5-asin(clamp(z*s+p.y*c,-1.,1.))/3.14159265);
  vec3 land=texture2D(sunlight,uv).rgb;
  vec3 night=texture2D(darkness,uv).rgb;
  vec3 n=vec3(p,z);
  float light=smoothstep(-.32,.75,dot(n,normalize(vec3(-.65,.85,.16))));
  vec3 lit=land*vec3(.82,.98,1.08)+vec3(.0,.035,.07);
  vec3 dark=night*vec3(.86,.90,1.)+land*.13+vec3(.005,.024,.047);
  vec3 color=mix(dark,lit,light);
  float rim=pow(1.-z,3.);
  color+=vec3(.08,.6,1.)*rim*(.56+light)+vec3(.35,.86,1.)*pow(1.-z,12.);
  gl_FragColor=vec4(color,1.-smoothstep(1.-2./size,1.,r));
}`;

function hardware(gl: WebGLRenderingContext, images: HTMLImageElement[]) {
  const program = required(gl.createProgram());
  for (const [type, source] of [
    [gl.VERTEX_SHADER, 'attribute vec2 v; void main(){gl_Position=vec4(v,0.,1.);}'],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = required(gl.createShader(type));
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    throw new Error('Globe shader unavailable');
  }
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, 'v');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const textures = images.map((image, i) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(gl.getUniformLocation(program, i ? 'darkness' : 'sunlight'), i);
    return texture;
  });
  const center = gl.getUniformLocation(program, 'center'),
    size = gl.getUniformLocation(program, 'size');
  return {
    accelerated: true,
    draw(view: Position, width: number) {
      if (gl.canvas.width !== width) gl.canvas.width = gl.canvas.height = width;
      gl.viewport(0, 0, width, width);
      gl.uniform2f(center, view.lon, view.lat);
      gl.uniform1f(size, width);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      textures.forEach((t) => gl.deleteTexture(t));
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}

// A bounded static raster for machines where WebView2 has WebGL disabled.
function software(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const source = document.createElement('canvas');
  source.width = 1024;
  source.height = 512;
  const context = required(source.getContext('2d'));
  context.drawImage(image, 0, 0, 1024, 512);
  const pixels = new Uint32Array(context.getImageData(0, 0, 1024, 512).data.buffer);
  const side = 384;
  canvas.width = canvas.height = side;
  const ctx = required(canvas.getContext('2d'));
  const frame = ctx.createImageData(side, side);
  const output = new Uint32Array(frame.data.buffer);
  return {
    accelerated: false,
    draw(view: Position) {
      for (let i = 0; i < side * side; i++) {
        const x = (2 * ((i % side) + 0.5)) / side - 1,
          y = (2 * (Math.floor(i / side) + 0.5)) / side - 1;
        if (x * x + y * y > 1) continue;
        const p = unproject(x, y, view);
        const j =
          Math.min(511, Math.floor((0.5 - p.lat / Math.PI) * 512)) * 1024 +
          (Math.floor((0.5 + p.lon / (2 * Math.PI)) * 1024) % 1024);
        output[i] = pixels[j];
      }
      ctx.putImageData(frame, 0, 0);
    },
    dispose() {
      canvas.width = 0;
    },
  };
}

export function earthSurface(host: HTMLElement, images: HTMLImageElement[]) {
  let canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  });
  if (gl) {
    try {
      const surface = hardware(gl, images);
      host.replaceChildren(canvas);
      return surface;
    } catch {
      canvas = document.createElement('canvas');
    }
  }
  host.replaceChildren(canvas);
  return software(canvas, images[0]);
}
