#version 130
// RetroCRT Original P4 R3 Video. Virtual display raster.
#ifdef VERTEX
IN vec4 VertexCoord;
IN vec2 TexCoord;
out vec2 pos;
void main(){pos=TexCoord;gl_Position=VertexCoord;}
#elif defined(FRAGMENT)
in vec2 pos;
out vec4 FragColor;
uniform sampler2D Texture;
uniform vec2 InputSize;
uniform vec2 OutputSize;
#pragma parameter RC_READ "Text Protection" 0.96 0.0 1.0 0.01
uniform float RC_READ;
#pragma parameter RC_FOCUS "Spot focus" 0.73 0.0 1.0 0.01
uniform float RC_FOCUS;
#pragma parameter RC_BOW "Tube bow" 0.0 0.0 1.0 0.01
uniform float RC_BOW;
#pragma parameter RC_LINES "Beam contrast" 0.77 0.0 1.0 0.01
uniform float RC_LINES;
#pragma parameter RC_MASK "Aperture grille" 0.48 0.0 1.0 0.01
uniform float RC_MASK;
#pragma parameter RC_GLOW "Light spread" 0.25 0.0 1.0 0.01
uniform float RC_GLOW;
#pragma parameter RC_TINT "Cool phosphor" 0.38 0.0 1.0 0.01
uniform float RC_TINT;
#pragma parameter RC_GAIN "Light compensation" 0.17 0.0 1.0 0.01
uniform float RC_GAIN;
#pragma parameter RC_DENSITY "Raster density" 0.05 0.0 1.0 0.01
uniform float RC_DENSITY;

float Y(vec3 c){return dot(c,vec3(.25,.65,.10));}
vec3 tap(vec2 p){return texture(Texture,clamp(p,.5/InputSize,1.-.5/InputSize)).rgb;}
void main(){
 vec2 d=2.*pos-1.;
 vec2 bend=1.+RC_BOW*(1.-.69*RC_READ)*vec2(.054,.075)*(1.-d.yx*d.yx);
 vec2 q=d/bend*.5+.5;
 vec2 px=1./OutputSize;
 vec2 stepUV=max(1./InputSize,px);
 vec2 f=gl_FragCoord.xy;
 // Measure two-sided detail and local excursions. Use luminance and
 // chroma to include low-contrast coloured strokes on dark panels.
 vec3 ref=tap(q);
 vec2 hx=vec2(stepUV.x,0.),hy=vec2(0.,stepUV.y);
 vec3 west=tap(q-hx),east=tap(q+hx),north=tap(q-hy),south=tap(q+hy);
 vec3 crossMean=.25*(west+east+north+south);
 vec3 spread=max(max(abs(ref-west),abs(ref-east)),max(abs(ref-north),abs(ref-south)));
 float peak=max(spread.r,max(spread.g,spread.b));
 float ridge=abs(Y(ref-crossMean));
 float stroke=smoothstep(.035,.26,peak+ridge*1.8);
 float paper=smoothstep(.54,.90,Y(ref));
 float localGuard=RC_READ*max(stroke,paper);


 // Narrow central spot with a restrained contour signal.
 vec2 t=fract(q*InputSize-.5);
 vec2 sharp=q+RC_FOCUS*(t*t*(3.-2.*t)-t)*smoothstep(vec2(1.),vec2(2.4),OutputSize/InputSize)/InputSize;
 vec3 a=tap(sharp);
 vec2 x=vec2(stepUV.x,0.),y=vec2(0.,stepUV.y);
 vec3 surround=crossMean;
 float edge=Y(a-surround);
 vec3 c=clamp(a+RC_FOCUS*clamp(edge,-.07,.07),0.,1.);
 vec3 scatter=(tap(q+x*3.)+tap(q-x*3.)+tap(q+y*3.)+tap(q-y*3.))*.25;
 c+=RC_GLOW*(1.-c)*(surround*surround+.63*scatter*scatter);
 c*=mix(vec3(1.),vec3(.95,1.,1.06),RC_TINT);
 vec3 phosphor=cos(6.2831853*f.x/5.+vec3(0.,-2.0944,2.0944));
 float target=240.+480.*RC_DENSITY;

 // Simulated raster, locked to output when the desired pitch is undersampled.
 float rows=floor(min(target,OutputSize.y/mix(4.75,3.15,RC_DENSITY)));
 float phase=q.y*rows;
 float width=max(.001,fwidth(phase));
 float visible=1.-smoothstep(.36,.50,width);
 float light=smoothstep(.04,.96,Y(c));
 float valley=.5+.5*cos(6.2831853*phase);
 float beam=mix(valley,valley*valley,light);
 float average=mix(.5,.375,light);
 float strength=RC_LINES*mix(.68,1.,smoothstep(650.,1080.,OutputSize.y))*visible*(1.-.34*light);
 float maskWeight=RC_MASK*mix(.17,.77,smoothstep(680.,1450.,OutputSize.y));
 
 // No change of coordinates inside the guard, including moving text.
 float recover=RC_READ*stroke;
 c=mix(c,ref,.93*recover);
 strength*=1.-.96*localGuard;
 maskWeight*=1.-.98*localGuard;
 vec3 drive=c+RC_GAIN*(1.-recover)*c*(1.-c);
 drive*=1.+strength*(average-beam)-.055*strength;
 drive+=maskWeight*phosphor*drive*(1.-.67*c);
 FragColor=vec4(clamp(drive,0.,1.),1.);
}
#endif
