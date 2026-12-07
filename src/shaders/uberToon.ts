import * as THREE from 'three';

export interface UberToonOptions {
  colorA: string;
  colorB: string;
  patternScale?: number;
  patternMode?: 0 | 1 | 2; // 0 = checker/grid, 1 = wood/stripes, 2 = solid + grain
  rimColor?: string;
  rimStrength?: number;
  inkStrength?: number;
  sunDir?: THREE.Vector3;
  vertexColors?: boolean;
  fog?: boolean;
  flatShading?: boolean;
}

const VERTEX_SHADER = /* glsl */ `
  #include <common>
  #include <color_pars_vertex>
  #include <fog_pars_vertex>

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    #include <color_vertex>
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec4 mvPosition = viewMatrix * worldPos;
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal + vec3(1e-5));
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  #include <common>
  #include <color_pars_fragment>
  #include <fog_pars_fragment>

  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uRimColor;
  uniform vec3 uSunDir;
  uniform float uScale;
  uniform float uMode;
  uniform float uRimStrength;
  uniform float uInkStrength;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec3 n = normalize(vWorldNormal + vec3(1e-5));
    vec3 blend = abs(n);
    blend = blend / max(blend.x + blend.y + blend.z, 0.0001);

    // Triplanar world-space coordinates (no UVs needed)
    vec2 uvX = vWorldPos.zy * uScale;
    vec2 uvY = vWorldPos.xz * uScale;
    vec2 uvZ = vWorldPos.xy * uScale;

    float pat = 0.0;
    if (uMode < 0.5) {
      float cx = mod(floor(uvX.x) + floor(uvX.y), 2.0);
      float cy = mod(floor(uvY.x) + floor(uvY.y), 2.0);
      float cz = mod(floor(uvZ.x) + floor(uvZ.y), 2.0);
      pat = cx * blend.x + cy * blend.y + cz * blend.z;
    } else if (uMode < 1.5) {
      float sx = 0.5 + 0.5 * sin(uvX.y * 6.2831);
      float sy = 0.5 + 0.5 * sin(uvY.x * 6.2831);
      float sz = 0.5 + 0.5 * sin(uvZ.y * 6.2831);
      pat = smoothstep(0.35, 0.65, sx * blend.x + sy * blend.y + sz * blend.z);
    }

    float grain = (hash13(floor(vWorldPos * 12.0)) - 0.5) * 0.04;
    vec3 albedo = mix(uColorA, uColorB, clamp(pat, 0.0, 1.0)) + grain;
    #ifdef USE_COLOR
      albedo *= vColor.rgb;
    #endif

    // 3-band cel shading with warm lit top and cool-teal shadow pocket
    float ndl = dot(n, normalize(uSunDir + vec3(1e-5)));
    float lightBand = ndl > 0.35 ? 1.08 : (ndl > -0.1 ? 0.78 : 0.54);
    vec3 shadowTint = ndl > -0.1 ? vec3(1.0) : vec3(0.84, 0.94, 1.02);

    // Silhouette rim + crisp comic dark ink contour on steep grazing edges
    vec3 viewDir = normalize(cameraPosition - vWorldPos + vec3(1e-5));
    float fres = 1.0 - max(dot(n, viewDir), 0.0);
    float rim = pow(max(0.0001, fres), 3.0);
    float inkEdge = smoothstep(0.76, 0.88, fres) * uInkStrength;

    vec3 color = albedo * lightBand * shadowTint + uRimColor * rim * uRimStrength;
    color = mix(color, vec3(0.06, 0.08, 0.11), clamp(inkEdge, 0.0, 0.85));

    gl_FragColor = vec4(color, 1.0);
    #include <fog_fragment>
  }
`;

export function createUberToonMaterial(opts: UberToonOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    fog: opts.fog ?? true,
    vertexColors: opts.vertexColors ?? false,
    ...(opts.flatShading ? { defines: { FLAT_SHADED: '' } } : {}),
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uColorA: { value: new THREE.Color(opts.colorA) },
      uColorB: { value: new THREE.Color(opts.colorB) },
      uRimColor: { value: new THREE.Color(opts.rimColor ?? '#5eead4') },
      uSunDir: { value: (opts.sunDir ?? new THREE.Vector3(-0.7, 0.62, 0.32)).clone().normalize() },
      uScale: { value: opts.patternScale ?? 0.5 },
      uMode: { value: opts.patternMode ?? 2 },
      uRimStrength: { value: opts.rimStrength ?? 0.22 },
      uInkStrength: { value: opts.inkStrength ?? 0.45 },
    },
  });
}
