import { PLACE_GLSL } from '../gl';

/** The warped photograph. */
export const FACE_VERTEX = /* glsl */ `#version 300 es
${PLACE_GLSL}
in vec2 aPosition;  // displaced, image pixels
in vec2 aRest;      // where this vertex came from
out vec2 vUv;
void main() {
  vUv = aRest / uImageSize;
  gl_Position = place(aPosition);
}`;

export const FACE_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTexture;
in vec2 vUv;
out vec4 outColor;
void main() {
  outColor = texture(uTexture, vUv);
}`;

/** A strip between the two sides of the seam, painted procedurally. */
export const INTERIOR_VERTEX = /* glsl */ `#version 300 es
${PLACE_GLSL}
in vec2 aPosition;  // image pixels
in vec2 aEdges;     // y of the upper and lower lip edge in this column
in vec2 aRest;      // x and seam y of this column in the photograph
out vec2 vPosition;
out vec2 vEdges;
out vec2 vRest;
void main() {
  vPosition = aPosition;
  vEdges = aEdges;
  vRest = aRest;
  gl_Position = place(aPosition);
}`;

export const INTERIOR_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTexture;
uniform vec2 uImageSize;
uniform vec3 uMouth;   // centre x, half width, seam y at the centre
uniform vec4 uShape;   // jaw drop (px), tongue tip 0..1, lip press 0..1, lip tuck 0..1
uniform vec2 uTeeth;   // upper teeth: depth below the seam (px); lower teeth: height (px)
in vec2 vPosition;
in vec2 vEdges;
in vec2 vRest;
out vec4 outColor;

float bell(float x, float s) { return exp(-(x * x) / (s * s)); }

// Distance, in half mouth widths, to the nearest gap between two teeth.
float toothGap(float au) {
  float d = au;
  d = min(d, abs(au - 0.17));
  d = min(d, abs(au - 0.31));
  d = min(d, abs(au - 0.44));
  d = min(d, abs(au - 0.55));
  return min(d, abs(au - 0.65));
}

void main() {
  float halfWidth = uMouth.y;
  float unit = halfWidth / 169.0;            // pixel sizes below were tuned on the 2048 px portrait
  float top = vEdges.x;
  float bottom = vEdges.y;
  float gap = bottom - top;
  float y = vPosition.y;
  float aa = max(fwidth(y), 1.2 * unit);
  // Teeth and tongue belong to the skull and jaw: they do not stretch with the lips.
  float ut = (vPosition.x - uMouth.x) / halfWidth;
  float au = abs(ut);
  float depth = clamp((y - top) / max(gap, 1.0), 0.0, 1.0);

  // Cavity: dark, a little warmer near the lips than at the back.
  vec3 color = mix(vec3(0.19, 0.075, 0.07), vec3(0.075, 0.028, 0.028), smoothstep(0.0, 0.5, depth));
  color = mix(color, vec3(0.16, 0.06, 0.06), smoothstep(0.55, 1.0, depth));

  // Tongue resting on the floor of the mouth.
  float span = clamp(1.0 - (ut * ut) / 0.4, 0.0, 1.0);
  float tongueTop = bottom - gap * 0.52 * pow(span, 0.85);
  vec3 tongue = mix(vec3(0.55, 0.25, 0.25), vec3(0.31, 0.12, 0.13), smoothstep(tongueTop, bottom, y));
  tongue *= 1.0 - 0.07 * bell(ut, 0.05);
  color = mix(color, tongue, smoothstep(tongueTop - 5.0 * unit, tongueTop + 6.0 * unit, y) * smoothstep(0.0, 0.35, span));

  float toGap = toothGap(au) * halfWidth;     // px
  float grooves = bell(toGap, 1.2 * unit);
  float edges = bell(toGap, 4.5 * unit);      // teeth have rounded biting edges
  vec3 enamel = vec3(0.83, 0.76, 0.68) * mix(1.0, 0.34, smoothstep(0.1, 0.72, au)) * (1.0 - 0.13 * grooves);
  enamel *= 1.0 - 0.07 * smoothstep(0.16, 0.19, au) * (1.0 - smoothstep(0.31, 0.34, au));
  float arch = 1.0 - 0.42 * ut * ut;

  // Lower teeth travel with the jaw.
  float lowerTop = bottom - uTeeth.y * arch + 2.0 * unit * edges;
  float lowerMask = smoothstep(lowerTop - aa, lowerTop + aa, y) * (1.0 - smoothstep(0.46, 0.62, au))
                  * smoothstep(0.5 * unit, 3.0 * unit, uTeeth.y);
  vec3 lowerColor = enamel * 0.8 * mix(1.0, 0.72, smoothstep(bottom - 6.0 * unit, bottom, y));
  color = mix(color, lowerColor, lowerMask);

  float upperBottom = vRest.y + uTeeth.x * arch - 2.1 * unit * edges;

  // L, TH: the tongue tip reaches up behind the upper teeth.
  float tipTop = upperBottom - 4.0 * unit + 75.0 * unit * ut * ut;
  float tip = uShape.y * smoothstep(tipTop - aa, tipTop + 2.0 * unit, y) * (1.0 - smoothstep(0.3, 0.45, au));
  vec3 tipColor = mix(vec3(0.71, 0.37, 0.36), vec3(0.42, 0.18, 0.18), smoothstep(tipTop, tipTop + 38.0 * unit, y));
  tipColor *= 1.0 - 0.1 * bell(ut, 0.03);
  tip *= 1.0 - 0.75 * smoothstep(bottom - 12.0 * unit, bottom - 2.0 * unit, y);   // shadow under it
  color = mix(color, tipColor, tip);

  // Upper teeth stay with the head, shaded by the lip above them.
  float breadth = 1.0 - 0.18 * uShape.w;      // a tucked lip meets mainly the front teeth
  float upperMask = (1.0 - smoothstep(upperBottom - aa, upperBottom + aa, y))
                  * (1.0 - smoothstep(0.64 * breadth, 0.8 * breadth, au));
  vec3 upperColor = enamel * mix(0.56, 1.0, smoothstep(top, top + 11.0 * unit, y));
  upperColor *= 1.0 - 0.14 * smoothstep(upperBottom - 4.0 * unit, upperBottom, y);
  color = mix(color, upperColor, upperMask);

  // Wet inner rim of each lip, coloured from the lip it belongs to.
  vec3 upperLip = texture(uTexture, vec2(vRest.x, vRest.y - 8.0 * unit) / uImageSize).rgb;
  vec3 lowerLip = texture(uTexture, vec2(vRest.x, vRest.y + 12.0 * unit) / uImageSize).rgb;
  float rim = clamp(gap * 0.24, unit, 6.5 * unit);
  color = mix(color, upperLip * vec3(0.66, 0.55, 0.55), 1.0 - smoothstep(top, top + rim, y));
  color = mix(color, lowerLip * vec3(0.78, 0.68, 0.68), smoothstep(bottom - rim, bottom + unit, y));
  // Just below the opening, paint the lower lip over the dark closing line of the photograph.
  color = mix(color, lowerLip * 0.96, smoothstep(bottom, bottom + 3.5 * unit, y));

  // A barely open mouth is still just a dark line.
  color = mix(upperLip * vec3(0.46, 0.36, 0.36), color, smoothstep(2.0 * unit, 11.0 * unit, gap));

  float opened = smoothstep(0.7 * unit, 5.0 * unit, gap);
  float alpha = opened * smoothstep(top - 2.5 * unit, top + 0.8 * unit, y)
              * (1.0 - smoothstep(bottom + 2.0 * unit, bottom + 8.0 * unit, y));
  // Only a clearly open mouth may paint over the photograph below the opening.
  alpha *= mix(1.0, smoothstep(7.0 * unit, 24.0 * unit, gap), smoothstep(bottom - unit, bottom + unit, y));

  // F, V: the upper teeth rest on top of the tucked lower lip.
  float resting = uShape.w * (1.0 - smoothstep(0.28, 0.64, au)) * smoothstep(top - unit, top + 2.0 * unit, y);
  float overLip = resting * upperMask * smoothstep(bottom - 2.0 * unit, bottom, y);
  float contact = resting * (1.0 - upperMask) * bell(y - upperBottom - 3.0 * unit, 5.5 * unit)
                * smoothstep(bottom - 2.0 * unit, bottom, y);
  color = mix(color, upperColor * 0.94, overLip);
  color = mix(color, lowerLip * 0.45, contact);
  alpha = max(alpha, max(overLip, 0.85 * contact));

  // M, B, P: a firmer, darker line where the lips are squeezed together.
  float line = uShape.z * 0.6 * bell(y - top, 2.6 * unit) * (1.0 - smoothstep(0.7, 0.98, au));
  vec3 lineColor = upperLip * vec3(0.45, 0.34, 0.34);
  float total = line + alpha * (1.0 - line);
  if (total <= 0.002) discard;
  outColor = vec4((lineColor * line + color * alpha * (1.0 - line)) / total, total);
}`;
