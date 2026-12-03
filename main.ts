import fs from"node:fs";
const I=process.env.MAKEFUN_INPUT_DIR||"/input",O=process.env.MAKEFUN_OUTPUT_DIR||"/output";
const E=c=>({e:c}),R=v=>v&&v.e;
let m;
const Ve=E("#VALUE!"),Na=E("#N/A"),Nu=E("#NUM!"),Dv=E("#DIV/0!"),Rf=E("#REF!"),Nm=E("#NAME?");
const Y=/^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(%?)\s*$/;
const N=v=>v===+v?v:v==null?0:R(v)?v:v===true?1:v===false?0:(m=Y.exec(v))?m[2]=="%"?+m[1]/100:+m[1]:Ve;
const T=v=>typeof v=="string"?v:v==null?"":R(v)?v:v===+v?""+ +v.toPrecision(15):v?"TRUE":"FALSE";
const B=v=>typeof v=="boolean"?v:R(v)?v:v==null?false:v===+v?v!=0:(m=v.toUpperCase())=="TRUE"?true:m=="FALSE"?false:Ve;
const K=v=>v===+v?0:typeof v=="string"?1:2;
const C=(a,b)=>{if(a==null)a=typeof b=="number"?0:typeof b=="string"?"":false;if(b==null)b=typeof a=="number"?0:typeof a=="string"?"":false;let x=K(a),y=K(b);if(x-y)return x<y?-1:1;if(x==1)a=a.toLowerCase(),b=b.toLowerCase();return a<b?-1:a>b?1:0};
const L=(v,l,t)=>{let f=-1,w=K(v);for(let k=0;k<l.length;k++){let x=l[k];if(x==null||R(x)||K(x)!=w)continue;let o=C(x,v);if(t==0){if(o==0)return k}else if(t==1?o<=0:o>=0)f=k;else break}return f};
const G=x=>isFinite(x)?x:Nu;
const Wd=/^\$?[A-Z]\$?[1-9]\d?\d?(?::\$?[A-Z]\$?[1-9]\d?\d?)?$/;
function Z(s){const X=/\s*(?:(\d+(?:\.\d+)?)|("(?:[^"]|"")*")|([A-Za-z_$][A-Za-z0-9_.$:]*)|(<>|<=|>=|[-+*/^&=<>%(),]))/y;s=s.trim();let t=[],a=0;for(;a<s.length;){X.lastIndex=a;m=X.exec(s);if(!m)throw 0;a=X.lastIndex;t.push(m[1]?[0,+m[1]]:m[2]?[1,m[2].slice(1,-1).replaceAll('""','"')]:m[3]?Wd.test(m[3])?[2,m[3].replaceAll("$","")]:[3,m[3].toUpperCase()]:[4,m[4]])}return t}
function Q(s){let t=Z(s),i=0,ds=[];
const o=v=>t[i]?.[0]==4&&t[i][1]==v;
const P=v=>{if(!o(v))throw 0;i++};
const lv={"=":1,"<>":1,"<":1,">":1,"<=":1,">=":1,"&":2,"+":3,"-":3,"*":4,"/":4,"^":5};
const A=()=>{let x=t[i++];if(!x)throw 0;
if(x[0]<2)return[0,x[1]];
if(x[0]==2){let p=x[1].split(":"),a=p[0].charCodeAt(0)-64,b=+p[0].slice(1);if(p.length<2){ds.push([a,b]);return[1,a,b]}let c=p[1].charCodeAt(0)-64,d=+p[1].slice(1),q=[a<c?a:c,b<d?b:d,a>c?a:c,b>d?b:d];ds.push(q);return[2,...q]}
if(x[0]==3){if(o("(")){i++;let a=[];while(!o(")")){a.push(B(0));if(o(","))i++}P(")");return[5,x[1],a]}if(x[1]=="TRUE"||x[1]=="FALSE")return[0,x[1]=="TRUE"];return[6,x[1]]}
if(x[0]==4&&x[1]=="("){let v=B(0);P(")");return v}
throw 0};
function B(p){let a;if(o("-")||o("+")){let s=t[i++][1];a=[4,s,B(6)]}else a=A();while(o("%")){i++;a=[4,"%",a]}while(t[i]?.[0]==4&&lv[t[i][1]]>=p){let q=t[i++][1];a=[3,q,a,B(lv[q]+1)]}return a}
let r=B(0);if(i<t.length)throw 0;r.d=ds;return r}
function Wb(s){let cs=[];for(let l of s.split("\n")){if(!l)continue;let p=l.indexOf("\t"),c=l.charCodeAt(0)-64,r=+l.slice(1,p),d=l.slice(p+1),f=d[0]=="=";cs.push({c,r,a:f?Q(d.slice(1)):null,v:f?null:d[0]=="'"?d.slice(1):d=="TRUE"||d=="FALSE"?d=="TRUE":/^-?\d+(\.\d+)?$/.test(d)?+d:d})}return cs}
function cyc(cs,by){let f=cs.filter(x=>x.a),C=new Set();
const D=x=>{let s=[];for(let n of x.a.d){if(!n[2]){let g=by.get(n[1]*32+n[0]);g&&g.a&&s.push(g)}else for(let g of f)g.c>=n[0]&&g.c<=n[2]&&g.r>=n[1]&&g.r<=n[3]&&s.push(g)}return s};
for(let x of f){let v=new Set([x]);const d=y=>D(y).some(z=>z==x||!v.has(z)&&v.add(z)&&d(z));if(d(x))C.add(x)}
return C}
function solve(s){let cs=Wb(s),by=new Map(cs.map(x=>[x.r*32+x.c,x])),cc=cyc(cs,by);
const V=(c,r)=>{let x=by.get(r*32+c);if(!x)return null;if(!x.a)return x.v;if(cc.has(x))return E("#CIRC!");if(x.v==null)x.v=e(x.a)??0;return x.v};
const q=n=>n[0]==1?[n[1],n[2],n[1],n[2]]:n[0]==2?n.slice(1):null;
const rc=a=>{let o=[];for(let r=a[1];r<=a[3];r++)for(let c=a[0];c<=a[2];c++)o.push(V(c,r));return o};
const ns=a=>{let o=[];for(let n of a){let r=q(n);if(r)for(let v of rc(r)){if(R(v))return v;if(v===+v)o.push(v)}else{let v=N(e(n));if(R(v))return v;o.push(v)}}return o};
const J=n=>{let v=N(e(n));return R(v)?v:Math.trunc(v)};
const ac=(a,l,h)=>a.length<l||a.length>h?Ve:0;
const mm=(a,f)=>{let x=ns(a);if(R(x))return x;let m=x.length?x[0]:0;for(let v of x)if(f?v>m:v<m)m=v;return m};
const sd=(a,l)=>{if(ac(a,1,2))return Ve;let t=T(e(a[0]));if(R(t))return t;let n=a.length==2?J(a[1]):1;if(R(n))return n;if(n<0)return Ve;return l?t.slice(0,n):n==0?"":t.slice(-n)};
const pt=(a,k)=>{if(ac(a,1,1))return Ve;let n=N(e(a[0]));if(R(n))return n;n=Math.floor(n);if(n<61||n>2958465)return Nu;return +new Date((n-25569)*864e5).toISOString().slice([0,5,8][k],[4,7,10][k])};
const U={
SUM:a=>{let x=ns(a);if(R(x))return x;let s=0;for(let v of x)s+=v;return G(s)},
AVERAGE:a=>{let x=ns(a);if(R(x))return x;if(!x.length)return Dv;let s=0;for(let v of x)s+=v;return G(s/x.length)},
MIN:a=>mm(a,0),
MAX:a=>mm(a,1),
COUNT:a=>{let n=0;for(let z of a){let r=q(z);if(r){for(let v of rc(r))if(v===+v)n++}else{let v=e(z);if(v===+v)n++;else if(typeof v=="boolean"||typeof v=="string"&&!R(N(v)))n++}}return n},
IF:a=>{if(ac(a,2,3))return Ve;let c=B(e(a[0]));if(R(c))return c;return c?e(a[1]):a.length==3?e(a[2]):false},
VLOOKUP:a=>{if(ac(a,3,4))return Ve;let v=e(a[0]);if(R(v))return v;if(v==null)return Na;let r=q(a[1]);if(!r)return Ve;let c=J(a[2]);if(R(c))return c;let p=a.length==4?B(e(a[3])):true;if(R(p))return p;if(c<1)return Ve;if(c>r[2]-r[0]+1)return Rf;let k=L(v,rc([r[0],r[1],r[0],r[3]]),p?1:0);if(k<0)return Na;return V(r[0]+c-1,r[1]+k)},
INDEX:a=>{if(ac(a,2,3))return Ve;let r=q(a[0]);if(!r)return Ve;let w=J(a[1]);if(R(w))return w;let c=1;if(a.length==3){c=J(a[2]);if(R(c))return c}else if(r[1]==r[3]&&r[2]>r[0]){c=w;w=1}if(w<1||c<1)return Ve;if(w>r[3]-r[1]+1||c>r[2]-r[0]+1)return Rf;return V(r[0]+c-1,r[1]+w-1)},
MATCH:a=>{if(ac(a,2,3))return Ve;let v=e(a[0]);if(R(v))return v;if(v==null)return Na;let r=q(a[1]);if(!r)return Ve;let t=1;if(a.length==3){t=J(a[2]);if(R(t))return t;t=Math.sign(t)}if(r[1]!=r[3]&&r[0]!=r[2])return Na;let k=L(v,rc(r),t);return k<0?Na:k+1},
CONCAT:a=>{let s="";for(let z of a){let r=q(z);for(let v of r?rc(r):[e(z)]){let t=T(v);if(R(t))return t;s+=t}}return s},
LEFT:a=>sd(a,1),
RIGHT:a=>sd(a,0),
LEN:a=>{if(ac(a,1,1))return Ve;let t=T(e(a[0]));return R(t)?t:t.length},
DATE:a=>{if(ac(a,3,3))return Ve;let p=a.map(J);for(let x of p)if(R(x))return x;if(p[0]<1900||p[0]>9999)return Nu;let s=Date.UTC(p[0],p[1]-1,p[2])/864e5+25569;if(s<61||s>2958465||s!=s)return Nu;return s},
YEAR:a=>pt(a,0),
MONTH:a=>pt(a,1),
DAY:a=>pt(a,2)};
function e(n){switch(n[0]){
case 0:return n[1];
case 1:return V(n[1],n[2]);
case 2:return Ve;
case 6:return Nm;
case 4:{let v=e(n[2]);if(n[1]=="+")return v;let x=N(v);if(R(x))return x;return n[1]=="%"?x/100:-x||0}
case 5:{let f=U[n[1]];return f instanceof Function?f(n[2]):Nm}
case 3:{let a=e(n[2]),b=e(n[3]),o=n[1];
if(o=="&"){let s=T(a);if(R(s))return s;let t=T(b);return R(t)?t:s+t}
if("=<>".includes(o[0])){if(R(a))return a;if(R(b))return b;let k=C(a,b);return eval("k"+(o=="<>"?"!=":o=="="?"==":o)+"0")}
let x=N(a);if(R(x))return x;let w=N(b);if(R(w))return w;
if(o=="+")return G(x+w);if(o=="-")return G(x-w);if(o=="*")return G(x*w);if(o=="/")return w==0?Dv:G(x/w);
if(x==0&&w<=0)return w?Dv:Nu;let p=x**w;return p!=p?Nu:G(p)}}}
let o="";for(let x of cs)if(x.a){let v=V(x.c,x.r);o+=String.fromCharCode(64+x.c)+x.r+"\t"+(R(v)?v.e:typeof v=="string"?JSON.stringify(v):v===true?"TRUE":v===false?"FALSE":v+"")+"\n"}return o}
for(let id of fs.readdirSync(I).sort()){fs.mkdirSync(O+"/"+id,{recursive:true});fs.writeFileSync(O+"/"+id+"/values.txt",solve(fs.readFileSync(I+"/"+id+"/workbook.txt","utf8")))}
