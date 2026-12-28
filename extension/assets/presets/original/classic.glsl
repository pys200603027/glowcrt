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
#pragma parameter RC_SOFT "Signal spread" 0.68 0.0 1.0 0.01
uniform float RC_SOFT;
#pragma parameter RC_BOW "Tube bow" 0.8 0.0 1.0 0.01
uniform float RC_BOW;
#pragma parameter RC_LINES "Beam contrast" 0.49 0.0 1.0 0.01
uniform float RC_LINES;
#pragma parameter RC_MASK "Slot mask" 0.46 0.0 1.0 0.01
uniform float RC_MASK;
#pragma parameter RC_GLOW "Light spread" 0.4 0.0 1.0 0.01
uniform float RC_GLOW;
#pragma parameter RC_TINT "Warm phosphor" 0.7 0.0 1.0 0.01
uniform float RC_TINT;
#pragma parameter RC_GAIN "Light compensation" 0.22 0.0 1.0 0.01
uniform float RC_GAIN;
#pragma parameter RC_DENSITY "Raster density" 0.0 0.0 1.0 0.01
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


 // Wide colour response and asymmetric horizontal signal delay.
 vec2 dx=vec2(stepUV.x,0.), dy=vec2(0.,stepUV.y);
 vec3 a=ref, l=west, r=east;
 vec3 broad=(tap(q-2.3*dx)+tap(q+2.3*dx)+tap(q-dy*1.8)+tap(q+dy*1.8))*.25;
 vec3 delta=(l+r)*.5-a;
 vec3 chroma=.43*l+.24*r+.33*broad-a;
 vec3 c=a+RC_SOFT*(.48*Y(delta)+chroma-Y(chroma));
 c=clamp(c,0.,1.);
 c+=RC_GLOW*(1.-c)*(.8*broad*broad+.25*max(l,r)*max(l,r));
 c*=mix(vec3(1.),vec3(1.07,1.,.89),RC_TINT);
 vec2 corner=max(abs(d)-vec2(.90,.87),vec2(0.))/vec2(.10,.13);
 float lip=smoothstep(.84,1.17,length(corner));
 c*=1.-RC_BOW*(.16*dot(d*d,d*d)+.83*lip);
 c=pow(max(c,vec3(0.)),vec3(1.08));
 // Staggered slots. Mask belongs to the glass, not the moving signal.
 float pitch=6.;
 vec3 mask=cos(6.2831853*f.x/pitch+vec3(0.,-2.0944,2.0944));
 float joint=cos(3.14159*f.x/pitch)*cos(6.2831853*f.y/(pitch+1.));
 vec3 phosphor=mask*.55+joint*.45;
 float target=240.+120.*RC_DENSITY;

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
