// Fogón del reloj: llamas calculadas en WebGL sobre leños dibujados en SVG.
// Crece con la cantidad de fotos del año y se aviva al cambiar. Sin WebGL queda la llama fija del SVG.
window.Fogon = caja => {
  const { calmo } = Sitio;
  const lienzo = caja.querySelector("canvas");
  const gl = lienzo.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
  const nada = { avivar() {} };
  if (!gl) return nada;

  const vertices = "attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}";
  const fragmentos = `
    precision highp float;
    varying vec2 v; uniform float t, f;
    float azar(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
    float ruido(vec2 p){ vec2 i=floor(p),u=fract(p); u=u*u*(3.-2.*u);
      return mix(mix(azar(i),azar(i+vec2(1,0)),u.x),mix(azar(i+vec2(0,1)),azar(i+vec2(1,1)),u.x),u.y); }
    float nube(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*ruido(p); p=p*2.03+17.; a*=.5; } return s; }
    // Una lengua de fuego: angosta arriba, comida por ruido que sube
    float lengua(vec2 p,float cx,float alto,float ancho,float fase){
      alto*=.86+.28*ruido(vec2(t*1.7,fase));
      float y=p.y/alto;
      if(y<-.12||y>1.25) return 0.;
      float e=clamp(y,0.,1.);
      float x=p.x-cx*(1.-.75*e);
      x+=(nube(vec2(p.y*2.1-t*1.9,fase))-.47)*.62*e;
      x+=sin(p.y*7.-t*4.6+fase)*.035*e;
      float w=ancho*pow(max(0.,1.-e),.78)*(.72+.75*sqrt(e+.04));
      float c=1.-abs(x)/max(w,.03);
      float n=nube(vec2(p.x*5.2+fase,p.y*3.3-t*2.7));
      return (c-(n-.22)*(.5+1.15*e))*smoothstep(-.12,.03,y)*smoothstep(1.,.74,e+(n-.45)*.35);
    }
    void main(){
      vec2 p=vec2(v.x*.95,v.y*.95+.56);
      float a=.78+.42*f;
      float T=lengua(p,0.,1.10*a,.215,1.3);
      T=max(T,lengua(p,-.2,.70*a,.165,7.1));
      T=max(T,lengua(p,.19,.80*a,.165,13.7));
      T=max(T,lengua(p,-.34,.42*a,.11,21.4)*.9);
      T=max(T,lengua(p,.35,.38*a,.11,29.9)*.9);
      float frio=clamp(p.y/(1.2*a),0.,1.);
      float calor=T*(1.22-.62*frio);
      vec3 c=mix(vec3(.78,.09,.07),vec3(.96,.36,.05),smoothstep(.02,.24,calor));
      c=mix(c,vec3(.98,.65,.09),smoothstep(.2,.46,calor));
      c=mix(c,vec3(1.,.93,.66),smoothstep(.46,.86,calor));
      float o=smoothstep(.0,.13,T);
      // Luz sobre el piso y el aire
      float r=length((p-vec2(0.,.26))*vec2(1.,.92));
      float luz=.40*a*pow(max(0.,1.-r/.93),2.2)*(.93+.07*ruido(vec2(t*5.,3.)));
      vec3 col=c*o+vec3(.96,.5,.08)*luz*(1.-o);
      float alfa=o+luz*(1.-o);
      // Chispas: cada una con su columna, su ritmo y su deriva
      for(int i=0;i<16;i++){
        float k=float(i),s=azar(vec2(k,4.2)),ciclo=t*(.22+.24*s)+s*9.;
        float n=fract(ciclo),q=azar(vec2(k,floor(ciclo)));
        vec2 z=vec2((q-.5)*.42+sin(n*6.+q*20.)*.09*n+(q-.5)*.5*n,.12+n*1.25*a);
        float d=length((p-z)*vec2(1.,.72));
        float b=smoothstep(.0125,.003,d)*(1.-n)*smoothstep(0.,.1,n);
        col+=vec3(1.,.74,.3)*b; alfa=max(alfa,b);
      }
      gl_FragColor=vec4(min(col,1.),clamp(alfa,0.,1.));
    }`;
  const compilar = (tipo, codigo) => {
    const s = gl.createShader(tipo);
    gl.shaderSource(s, codigo); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn("Fogón:", gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, compilar(gl.VERTEX_SHADER, vertices));
  gl.attachShader(prog, compilar(gl.FRAGMENT_SHADER, fragmentos));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return nada;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(prog, 0, "p");
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const uT = gl.getUniformLocation(prog, "t"), uF = gl.getUniformLocation(prog, "f");
  caja.classList.add("viva");
  lienzo.addEventListener("webglcontextlost", () => { visible = false; caja.classList.remove("viva"); });

  let tope = 560, lentos = 0; // en equipos lentos baja la resolución de la llama
  let fuerza = .4, meta = .4, golpe = 0, reloj = 40, antes = 0, visible = false, andando = false;
  const cuadro = () => { gl.uniform1f(uT, reloj); gl.uniform1f(uF, fuerza + golpe); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const medir = () => {
    const lado = Math.min(tope, Math.round(lienzo.clientWidth * Math.min(devicePixelRatio, 1.5)));
    if (!lado || lado === lienzo.width) return;
    lienzo.width = lienzo.height = lado;
    gl.viewport(0, 0, lado, lado);
    cuadro();
  };
  const seguir = ahora => {
    if (!visible || calmo.matches) { andando = false; return; }
    const real = (ahora - antes) / 1000 || 0, dt = Math.min(.1, real);
    lentos = real > .034 && real < 1 ? lentos + 1 : Math.max(0, lentos - 2);
    if (lentos > 12 && tope > 140) { tope = Math.round(Math.min(tope, lienzo.width) / 1.6); lentos = 0; medir(); }
    antes = ahora;
    reloj += dt * (1 + golpe * .8);
    fuerza += (meta - fuerza) * Math.min(1, dt * 2.4);
    golpe *= Math.exp(-dt * 2.2);
    cuadro();
    requestAnimationFrame(seguir);
  };
  const arrancar = () => { if (visible && !andando && !calmo.matches) { andando = true; antes = performance.now(); requestAnimationFrame(seguir); } };
  new ResizeObserver(medir).observe(lienzo);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; arrancar(); }).observe(lienzo);
  calmo.addEventListener("change", arrancar);
  medir();
  return {
    avivar(fotos) {
      meta = .15 + .75 * Math.min(1, fotos / 30);
      if (calmo.matches) { fuerza = meta; cuadro(); } else golpe = .55;
    }
  };
};
