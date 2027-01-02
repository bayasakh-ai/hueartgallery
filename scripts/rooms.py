"""
Renders the room pictures of "View on your wall" (public/rooms/, src/lib/wall.ts).
Everything in them is modelled here, so there are no photo licences to keep.

  pip install bpy            (Blender as a Python module; not needed to build the site)
  python scripts/rooms.py <living|bedroom|hallway|hall> <land|port> <scale %> <samples> <out.png>

Used: "land 80 20" and "port 100 20", saved as WebP (quality 82).
CFG holds each view's width of wall in metres and the height of its centre:
ROOMS in src/lib/wall.ts has the same numbers in cm, so paintings are life size.
"""
import bpy, sys, math, random, os
from mathutils import Vector
room, shape, pct, samples, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene; S.render.engine='CYCLES'
def lin(h):
    h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return tuple((x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for x in c)+(1,)
def mat(name,col,rough=.6,metal=0,bump=None,trans=0,sheen=0,emit=None):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree.nodes; l=m.node_tree.links
    b=next(x for x in n if x.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=lin(col); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if trans: b.inputs['Transmission Weight'].default_value=trans
    if sheen: b.inputs['Sheen Weight'].default_value=sheen
    if emit: b.inputs['Emission Color'].default_value=lin(emit[0]); b.inputs['Emission Strength'].default_value=emit[1]
    if bump:
        sc,st=bump
        co=n.new('ShaderNodeTexCoord'); t=n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=sc; t.inputs['Detail'].default_value=6
        bp=n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=st; bp.inputs['Distance'].default_value=.01
        l.new(co.outputs['Object'],t.inputs['Vector']); l.new(t.outputs[0],bp.inputs['Height']); l.new(bp.outputs['Normal'],b.inputs['Normal'])
    return m
def wood(name,c1,c2,planks=False,axis='X',rough=.45):
    m=mat(name,c1,rough); n=m.node_tree.nodes; l=m.node_tree.links; b=next(x for x in n if x.type=='BSDF_PRINCIPLED')
    co=n.new('ShaderNodeTexCoord'); mp=n.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value={'X':(1.2,14,14),'Y':(14,1.2,14),'Z':(14,14,1.2)}[axis]
    g=n.new('ShaderNodeTexNoise'); g.inputs['Scale'].default_value=2.2; g.inputs['Detail'].default_value=9; g.inputs['Distortion'].default_value=.6
    l.new(co.outputs['Object'],mp.inputs['Vector']); l.new(mp.outputs['Vector'],g.inputs['Vector'])
    r=n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.32; r.color_ramp.elements[1].position=.7
    r.color_ramp.elements[0].color=lin(c2); r.color_ramp.elements[1].color=lin(c1)
    l.new(g.outputs[0],r.inputs['Fac']); col=r.outputs['Color']
    if planks:
        br=n.new('ShaderNodeTexBrick'); br.inputs['Scale'].default_value=1; br.inputs['Brick Width'].default_value=1.7; br.inputs['Row Height'].default_value=.16
        br.inputs['Mortar Size'].default_value=.0022; br.inputs['Color1'].default_value=(1,1,1,1); br.inputs['Color2'].default_value=(.72,.72,.72,1); br.inputs['Mortar'].default_value=(.12,.1,.08,1); br.offset=.37
        l.new(co.outputs['Object'],br.inputs['Vector'])
        mx=n.new('ShaderNodeMixRGB'); mx.blend_type='MULTIPLY'; mx.inputs['Fac'].default_value=1
        l.new(col,mx.inputs['Color1']); l.new(br.outputs['Color'],mx.inputs['Color2']); col=mx.outputs['Color']
    l.new(col,b.inputs['Base Color'])
    bp=n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.12; bp.inputs['Distance'].default_value=.004
    l.new(g.outputs[0],bp.inputs['Height']); l.new(bp.outputs['Normal'],b.inputs['Normal'])
    return m
def smooth(o):
    for p in o.data.polygons: p.use_smooth=True
def box(c,s,m,bev=.008,rot=(0,0,0),seg=3):
    bpy.ops.mesh.primitive_cube_add(size=1,location=c,rotation=rot); o=bpy.context.object; o.scale=s
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bev:
        b=o.modifiers.new('b','BEVEL'); b.width=min(bev,min(s)*.49); b.segments=seg; b.limit_method='NONE'; smooth(o)
        o.modifiers.new('w','WEIGHTED_NORMAL')
    o.data.materials.append(m); return o
_t={}
def noise_tex(k,sz):
    if (k,sz) not in _t:
        t=bpy.data.textures.new(f'{k}{sz}','CLOUDS'); t.noise_scale=sz; _t[(k,sz)]=t
    return _t[(k,sz)]
def cushion(c,s,m,rot=(0,0,0),puff=.3,wr=.02,round_=.35):
    """Soft cushion: a bevelled box, puffed in the middle, with light wrinkles."""
    bpy.ops.mesh.primitive_cube_add(size=1,location=c,rotation=rot); o=bpy.context.object; o.scale=s
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    t=min(range(3),key=lambda i:s[i])
    b=o.modifiers.new('b','BEVEL'); b.width=s[t]*round_; b.segments=4; b.limit_method='NONE'
    bpy.ops.object.modifier_apply(modifier='b')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.subdivide(number_cuts=12); bpy.ops.object.mode_set(mode='OBJECT')
    a=[i for i in range(3) if i!=t]
    for v in o.data.vertices:
        u=[min(1,abs(v.co[i])/(s[i]/2)) for i in a]
        k=(1-u[0]**2.5)*(1-u[1]**2.5)
        v.co[t]*=1+puff*k
    d=o.modifiers.new('d','DISPLACE'); d.texture=noise_tex('c',.16); d.strength=wr; d.texture_coords='GLOBAL'
    e=o.modifiers.new('e','SMOOTH'); e.factor=.5; e.iterations=30 # rounds off the bevel's facets
    u=o.modifiers.new('s','SUBSURF'); u.levels=u.render_levels=1
    smooth(o); o.data.materials.append(m); return o
def cyl(c,r,h,m,v=48,rot=(0,0,0),r2=None,bev=.003):
    bpy.ops.mesh.primitive_cone_add(vertices=v,radius1=r,radius2=r if r2 is None else r2,depth=h,location=c,rotation=rot); o=bpy.context.object
    if bev:
        b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=3; b.limit_method='ANGLE'
    smooth(o); o.modifiers.new('w','WEIGHTED_NORMAL'); o.data.materials.append(m); return o
def lathe(c,prof,m,thick=.004):
    me=bpy.data.meshes.new('l'); N=64; vs=[];fs=[]
    for r,z in prof:
        for i in range(N): a=2*math.pi*i/N; vs.append((r*math.cos(a),r*math.sin(a),z))
    for j in range(len(prof)-1):
        for i in range(N): k=(i+1)%N; fs.append((j*N+i,j*N+k,(j+1)*N+k,(j+1)*N+i))
    me.from_pydata(vs,[],fs); o=bpy.data.objects.new('l',me); S.collection.objects.link(o); o.location=c
    o.modifiers.new('t','SOLIDIFY').thickness=thick
    u=o.modifiers.new('s','SUBSURF'); u.levels=u.render_levels=2
    smooth(o); me.materials.append(m); return o
def tube(pts,r,m):
    cu=bpy.data.curves.new('t','CURVE'); cu.dimensions='3D'; cu.bevel_depth=r; cu.bevel_resolution=4
    sp=cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts)-1)
    for p,q in zip(sp.bezier_points,pts): p.co=q; p.handle_left_type=p.handle_right_type='AUTO'
    o=bpy.data.objects.new('t',cu); S.collection.objects.link(o); cu.materials.append(m); return o
def leaf(base,az,tilt,L,W,m,droop=.35):
    """One leaf: a curved blade from base, leaning out at azimuth az."""
    me=bpy.data.meshes.new('lf'); vs=[];fs=[]; n=10; p=Vector(base); ang=tilt
    d=Vector((math.cos(az),math.sin(az),0)); side=Vector((-math.sin(az),math.cos(az),0))
    for i in range(n+1):
        t=i/n; w=W*math.sin(math.pi*min(1,t**.75*.97+.03))**.8
        up=Vector((0,0,1)); dirv=d*math.sin(ang)+up*math.cos(ang); nr=dirv.cross(side)
        vs+=[p-side*w/2+nr*w*-.12,p.copy(),p+side*w/2+nr*w*-.12]; p=p+dirv*(L/n); ang+=droop/n*(1+2*t)
    for i in range(n): a=i*3; fs+=[(a,a+1,a+4,a+3),(a+1,a+2,a+5,a+4)]
    me.from_pydata([tuple(v) for v in vs],[],fs); o=bpy.data.objects.new('lf',me); S.collection.objects.link(o)
    u=o.modifiers.new('s','SUBSURF'); u.levels=u.render_levels=2; smooth(o); me.materials.append(m)
def plant(x,y,h=1.35):
    pot=mat('pot','#d9d2c6',.55,bump=(60,.15)); soil=mat('soil','#2c211a',.95); g=mat('leafg','#3c5a34',.38); g2=mat('leafg2','#4f7040',.4); st=mat('stem','#4b5b35',.6)
    lathe((x,y,0),[(.0,.005),(.13,.005),(.15,.03),(.175,.2),(.18,.33),(.17,.345)],pot,.012); cyl((x,y,.3),.165,.02,soil)
    for i in range(17):
        az=i*2.4+random.uniform(-.25,.25); k=i/16; top=h*(.38+.5*k); lean=.24*(1-k)+.04
        b=(x+.03*math.cos(az),y+.03*math.sin(az),.3); e=(x+lean*math.cos(az),y+lean*math.sin(az)*.7,top)
        tube([b,((b[0]+e[0])/2+.01,(b[1]+e[1])/2,(b[2]+e[2])/2+.06),e],.005,st)
        leaf(e,az,.35+.75*(1-k),random.uniform(.32,.44),random.uniform(.13,.19),g if i%3 else g2,droop=random.uniform(.7,1.2))
def lamp(x,y,z,h,sh_r,body,base_r=.07,power=14):
    shade=mat('shade','#f3e7d2',.9,emit=('#ffd9a0',1.1)); 
    lathe((x,y,z),[(0,.002),(base_r,.002),(base_r*1.1,.03),(base_r*1.25,h*.2),(base_r*.9,h*.38),(base_r*.25,h*.5),(.012,h*.56),(.012,h*.7)],body)
    me=lathe((x,y,z+h*.56),[(sh_r,0),(sh_r*.98,.005),(sh_r*.78,h*.44),(sh_r*.77,h*.445)],shade,.002)
    L=bpy.data.lights.new('b','POINT'); L.energy=power; L.color=(1,.78,.52); L.shadow_soft_size=.05; o=bpy.data.objects.new('b',L); o.location=(x,y,z+h*.75); S.collection.objects.link(o)
def area(c,rot,sx,sy,e,col=(1,1,1)):
    L=bpy.data.lights.new('a','AREA'); L.shape='RECTANGLE'; L.size=sx; L.size_y=sy; L.energy=e; L.color=col
    o=bpy.data.objects.new('a',L); o.location=c; o.rotation_euler=rot; S.collection.objects.link(o); return o
def books(x,y,z,sizes,cols):
    for (w,d,h),c in zip(sizes,cols):
        box((x+random.uniform(-.01,.01),y,z+h/2),(w,d,h),mat('bk'+c,c,.7),.003,rot=(0,0,random.uniform(-.08,.08))); z+=h
    return z

CFG={ # wall width shown (m) and height of the view's centre, landscape / portrait
 'living': dict(land=(4.8,1.24),port=(3.3,1.33),H=2.9,wall='#e9e3d9',floor=('#b98d62','#8d6541')),
 'bedroom':dict(land=(4.6,1.2),port=(3.2,1.3),H=2.9,wall='#b9bfb2',floor=('#a98a69','#7e6045')),
 'hallway':dict(land=(4.2,1.15),port=(3.0,1.33),H=2.9,wall='#33463f',floor=('#8a6748','#5b4029')),
 'hall':   dict(land=(9.0,1.95),port=(6.6,1.9),H=4.4,wall='#f3f1ed',floor=None)}
C=CFG[room]; W,cz=C[shape]; H=C['H']
wallm=mat('wall',C['wall'],.88,bump=(220,.05))
half=7 if room!='hall' else 9
box((0,.1,H/2),(half*2,.2,H),wallm,0)
trim=mat('trim','#f1ede6' if room!='hallway' else '#2c3d37',.5)
if room!='hall': box((0,-.009,.06),(half*2,.018,.12),trim,.004)
else: box((0,-.003,.02),(half*2,.01,.04),mat('gap','#8b8783',.8),0)
ceil=mat('ceil','#f7f5f1',.9); box((0,-5,H+.05),(half*2,10.4,.1),ceil,0)
if C['floor']: fl=wood('floor',*C['floor'],planks=True,rough=.38)
else:
    fl=mat('conc','#a5a29c',.32); n=fl.node_tree.nodes; l=fl.node_tree.links; b=next(x for x in n if x.type=='BSDF_PRINCIPLED')
    co=n.new('ShaderNodeTexCoord'); t=n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=.9; t.inputs['Detail'].default_value=10; r=n.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].position=.35; r.color_ramp.elements[1].position=.68; r.color_ramp.elements[0].color=lin('#928f89'); r.color_ramp.elements[1].color=lin('#b3b0aa')
    l.new(co.outputs['Object'],t.inputs['Vector']); l.new(t.outputs[0],r.inputs['Fac']); l.new(r.outputs['Color'],b.inputs['Base Color'])
box((0,-5,-.05),(half*2,10.4,.1),fl,0)
brass=mat('brass','#b08d57',.28,1); black=mat('black','#1d1b1a',.45); walnut=wood('walnut','#7a5335','#4a2f1d'); oak=wood('oak','#c49a6c','#9c7448')

if room=='living':
    fab=mat('fab','#8f8a80',.95,bump=(420,.35),sheen=.3); w=2.25; y0=-.12; d=.92
    for sx in(-1,1):
        for yy in(y0-.1,y0-d+.1): cyl((sx*(w/2-.12),yy,.06),.018,.12,walnut,r2=.024)
    cushion((0,y0-d/2,.2),(w-.02,d-.04,.17),fab,puff=0,wr=.004,round_=.2)
    cushion((0,y0-.11,.47),(w-.04,.2,.56),fab,puff=.05,wr=.008)
    for sx in(-1,1): cushion((sx*(w/2-.09),y0-d/2,.37),(.18,d,.5),fab,puff=.06,wr=.008)
    for sx in(-1,1):
        cushion((sx*(w-.38)/4,y0-d/2-.07,.37),((w-.38)/2-.006,d-.2,.17),fab,puff=.18,wr=.014)
        cushion((sx*(w-.38)/4,y0-.29,.62),((w-.38)/2-.01,.19,.4),fab,rot=(-.2,0,0),puff=.3,wr=.02)
    cushion((-.72,y0-.45,.62),(.46,.13,.44),mat('p1','#a65a34',.95,bump=(300,.3),sheen=.3),rot=(-.34,.1,.12),puff=.75,wr=.02)
    cushion((.74,y0-.45,.6),(.44,.13,.42),mat('p2','#e6ddcd',.95,bump=(300,.4),sheen=.3),rot=(-.34,-.13,-.1),puff=.75,wr=.02)
    cyl((1.56,-.5,.5),.23,.025,oak); cyl((1.56,-.5,.25),.014,.5,black); cyl((1.56,-.5,.01),.15,.02,black)
    lamp(1.56,-.5,.512,.5,.17,mat('cer','#e8e0d4',.35),.06,9)
    plant(-1.68,-.5,1.3)
    box((0,-1.75,.008),(3.1,2.1,.016),mat('rug','#ddd3c3',1,bump=(260,1)),.006)
    cyl((.12,-1.7,.36),.45,.035,walnut); 
    for a in(.5,2.6,4.7): cyl((.12+.27*math.cos(a),-1.7+.27*math.sin(a),.18),.02,.34,walnut)
    z=books(.0,-1.66,.378,[(.3,.22,.03),(.26,.19,.025)],['#d8cdbd','#7f3b22'])
    lathe((.32,-1.78,.378),[(0,.002),(.05,.004),(.085,.03),(.095,.06),(.092,.065)],mat('bowl','#43392f',.5),.006)
elif room=='bedroom':
    lin_=mat('linen','#f0ebe2',.95,bump=(350,.25),sheen=.2); bl=mat('blanket','#a98467',.97,bump=(200,.6),sheen=.3); up=mat('head','#8c7f70',.95,bump=(380,.35),sheen=.3)
    for i in range(4): cushion((-.66+.44*i,-.08,.62),(.435,.12,.86),up,puff=.22,wr=.004)
    box((0,-1.12,.2),(1.72,2.06,.16),walnut,.01)
    cushion((0,-1.14,.38),(1.66,2.0,.24),lin_,puff=.02,wr=.006)
    cushion((0,-1.38,.5),(1.84,1.62,.17),lin_,puff=.12,wr=.05)
    for sx in(-1,1):
        cushion((sx*.42,-.34,.68),(.72,.2,.46),lin_,rot=(-.38,0,sx*.03),puff=.6,wr=.03)
    cushion((0,-.56,.66),(.6,.15,.34),mat('p3','#8a3d12',.95,bump=(300,.3),sheen=.3),rot=(-.45,0,.02),puff=.7,wr=.02)
    cushion((0,-1.85,.545),(1.9,.7,.13),bl,puff=.14,wr=.05)
    for sx in(-1,1):
        box((sx*1.28,-.26,.3),(.48,.4,.34),walnut,.01); box((sx*1.28,-.462,.3),(.45,.01,.3),walnut,.004); cyl((sx*1.28,-.475,.3),.012,.02,brass,rot=(math.pi/2,0,0))
        for ax in(-.2,.2):
            for ay in(-.12,-.4): cyl((sx*1.28+ax,ay,.065),.013,.13,black)
        lamp(sx*1.28,-.24,.47,.48,.15,mat('cer'+str(sx),'#d8cfc0',.4),.055,7)
    books(1.4,-.38,.47,[(.17,.13,.022),(.15,.12,.02)],['#5f6f66','#d9cbb5'])
    box((0,-2.2,.01),(3.0,2.2,.02),mat('rug','#cfc6b7',1,bump=(240,1)),.006)
elif room=='hallway':
    w=1.9; box((0,-.25,.47),(w,.42,.5),walnut,.006)
    for i in range(4):
        box((-w/2+w/8+i*w/4,-.463,.47),(w/4-.008,.012,.478),wood('door%d'%i,'#80583a','#4e321f',axis='Z'),.003)
        cyl((-w/2+w/8+i*w/4+(.17 if i%2==0 else -.17),-.478,.5),.007,.11,brass)
    for sx in(-1,1):
        for yy in(-.1,-.4): cyl((sx*(w/2-.12),yy,.11),.013,.22,brass)
    lamp(-.66,-.25,.72,.56,.17,mat('cer','#cfc4b2',.35),.075,13)
    z=books(.28,-.26,.72,[(.3,.22,.035),(.27,.2,.03),(.24,.18,.028)],['#d9cdb8','#8a3d12','#39424a'])
    lathe((.28,-.26,z),[(0,.002),(.04,.004),(.07,.03),(.078,.055),(.075,.06)],brass,.004)
    lathe((.74,-.25,.72),[(0,.003),(.06,.004),(.095,.06),(.1,.13),(.07,.21),(.03,.26),(.032,.3),(.038,.31)],mat('vase','#e9e1d3',.45,bump=(50,.2)),.006)
    br=mat('branch','#7b6248',.8); bud=mat('bud','#f0e4d4',.8)
    for i in range(6):
        a=i*1.05+.3; r=.1+.05*(i%3); hh=.3+.07*(i%4); p=[(.74,-.25,.95),(.74+r*.4*math.cos(a),-.25+r*.3*math.sin(a),1.03+hh*.5),(.74+r*1.5*math.cos(a),-.25+r*.5*math.sin(a),1.03+hh)]
        tube(p,.0025,br)
        for k in range(9):
            t=.35+.65*k/8; q=[p[1][j]*(1-t)+p[2][j]*t for j in range(3)]
            bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=8,radius=random.uniform(.007,.013),location=(q[0]+random.uniform(-.016,.016),q[1]+random.uniform(-.016,.016),q[2]+random.uniform(-.01,.01))); smooth(bpy.context.object); bpy.context.object.data.materials.append(bud)
    box((0,-1.7,.008),(3.2,1.1,.016),mat('rug','#a98d6f',1,bump=(260,1)),.006)
else:
    box((0,-2.3,.43),(1.9,.5,.06),oak,.006)
    for sx in(-1,1): box((sx*.72,-2.3,.2),(.05,.44,.4),black,.004)
    box((0,-1.7,H-.12),(half*2,.035,.03),black,.002)
    for i in range(7):
        x=-4.2+1.4*i; cyl((x,-1.7,H-.2),.01,.12,black); cyl((x,-1.66,H-.3),.045,.17,black,rot=(math.radians(-35),0,0))

# Daylight from a window on the left behind the camera, plus soft fill
if room=='hall':
    for i in range(7):
        L=bpy.data.lights.new('s','SPOT'); L.energy=260; L.spot_size=math.radians(75); L.spot_blend=1; L.color=(1,.94,.86); L.shadow_soft_size=.12
        o=bpy.data.objects.new('s',L); o.location=(-4.2+1.4*i,-2.6,H-.3); S.collection.objects.link(o); o.rotation_euler=(math.radians(52),0,0)
    area((0,-4.5,H-.05),(0,0,0),12,5,260,(1,.98,.95))
else:
    area((-4.6,-3.4,1.7),(math.radians(90),0,math.radians(-62)),2.4,2.2,330 if room!='hallway' else 300,(1,.965,.91))
    area((1.5,-5.5,2.7),(math.radians(50),0,0),4,2,70,(.93,.96,1))
Wd=bpy.data.worlds.new('w'); S.world=Wd; Wd.use_nodes=True
n=Wd.node_tree.nodes; l=Wd.node_tree.links; bg=next(x for x in n if x.type=='BACKGROUND'); e=n.new('ShaderNodeTexEnvironment')
e.image=bpy.data.images.load(os.path.join(bpy.utils.resource_path('LOCAL'),'datafiles/studiolights/world/interior.exr')); l.new(e.outputs['Color'],bg.inputs['Color']); bg.inputs['Strength'].default_value=.5

rx,ry=(2000,1250) if shape=='land' else (1080,1620)
D=5.2 if room!='hall' else 9.0
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); S.collection.objects.link(co); S.camera=co
eye=1.35 if room!='hall' else 1.6
co.location=(0,-D,eye); co.rotation_euler=(math.pi/2,0,0); cam.sensor_fit='HORIZONTAL'; cam.sensor_width=36; cam.lens=36*D/W; cam.shift_y=(cz-eye)/W
S.render.resolution_x,S.render.resolution_y,S.render.resolution_percentage=rx,ry,pct
S.cycles.samples=samples; S.cycles.use_denoising=True; S.cycles.denoiser='OPENIMAGEDENOISE'; S.cycles.max_bounces=7; S.cycles.device='CPU'
S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - Medium High Contrast'; S.view_settings.exposure=.35
S.render.image_settings.file_format='PNG'; S.render.filepath=out
bpy.ops.render.render(write_still=True)
print('PXCM',room,shape,rx/(W*100))
