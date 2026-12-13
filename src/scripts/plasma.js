import { WebGLRenderer, Scene, OrthographicCamera, Texture, Mesh, PlaneGeometry, ShaderMaterial } from "three";

// The SDO photograph is already projected onto a disc. Reconstruct depth from
// the visible hemisphere so rotation approaches zero at the limb.
export async function init(photo, canvas) {
  const context = canvas.getContext("webgl2", { antialias: false, powerPreference: "low-power" });
  if (!context) return;
  await photo.decode();
  const renderer = new WebGLRenderer({ canvas, context });
  const size = Math.min(1024, Math.ceil(canvas.clientWidth * Math.min(devicePixelRatio, 2)));
  renderer.setSize(size, size, false);
  const texture = new Texture(photo);
  texture.needsUpdate = true;
  const scene = new Scene();
  const camera = new OrthographicCamera(-1,1,1,-1,0,2);
  camera.position.z = 1;
  const uniforms = {
    image: { value: texture }, time: { value: 0 }, turn: { value: [0,0] },
  };
  scene.add(new Mesh(new PlaneGeometry(2,2), new ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec2 point;
      void main() { point = uv; gl_Position = vec4(position.xy,0.,1.); }
    `,
    fragmentShader: `
      varying vec2 point;
      uniform sampler2D image;
      uniform vec2 turn;
      uniform float time;
      void main() {
        vec2 p = (point - .5) / .391;
        float r = length(p);
        float depth = sqrt(max(0.,1.-r*r));
        vec2 uv = point + depth * (turn + vec2(.035*sin(time*.13), .008*cos(time*.16)));
        vec2 flow = vec2(sin(uv.y*34.+time*.65),cos(uv.x*48.+time*.53));
        vec2 eddies = texture2D(image,point+flow*.007).rg;
        vec2 displace = (eddies-.5) * (.0015+.0025*depth);
        vec3 col = texture2D(image,uv+displace).rgb;
        float heat = sin(time*1.15+p.x*17.+flow.y)*cos(p.y*19.+time*.75);
        col += col * heat * vec3(.023,.066,.055);
        gl_FragColor = vec4(col,1.);
      }
    `,
  })));
  canvas.addEventListener("webglcontextlost", () => {
    canvas.style.visibility = "hidden";
    photo.style.visibility = "visible";
  });
  return (t, x, y) => {
    if (context.isContextLost()) return;
    uniforms.time.value = t;
    const turn = uniforms.turn.value;
    turn[0] += (.036*x - turn[0]) * .07;
    turn[1] += (-.032*y - turn[1]) * .07;
    renderer.render(scene, camera);
    canvas.style.visibility = "visible";
    photo.style.visibility = "hidden";
  };
}
