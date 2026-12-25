# Build the grand prix directly around the telemetry-derived circuit in metres.
group('01 Baku   /   City','Boulevard')
box(-750,80,-2,3450,1420,3.6,'b5aa9e')
box(-810,-1780,-4,6200,2700,2,'5692a4')
with at(42,60):city()
# Softly elevated ground profile behind the barriers.
for ch in range(10):
    group('01 Baku   /   City','Footpaths %02d'%ch)
    for i in range(ch*600,(ch+1)*600,6):
        for s in (-1,1):
            ribbon(i,i+6,(width[i]+.16)*s,-.11,39*s,-.15,'c8bead',(width[(i+6)%N]-width[i])*s)
group('03 Pits','Finish and grid')
for k in range(22):
    x=(86-k*7.8)*.9925;y=(-1 if k%2==0 else 1)*2.5-.1
    for s in (-1,1):panel(x+2.04,y+1.38*s,.032,1.4,.126,white)
    panel(x+2.69,y,.032,.13,2.87,white)
    panel(x-.09,y,.032,.88,.13,yellow)
for i in range(42):
    for j in range(2):panel(j*.4-.2,-8.2+i*.4,.042,.4,.4,snow if (i+j)%2 else black)
panel(90,0,.033,.32,16,snow)
group('03 Pits','Pit buildings')
panel(81,17,-.005,370,15,'999b9b')
for y in [10.32,10.61,15.92]:
    panel(78,y,.012,331,.116,white)
box(97,31,6,326,15,12,pearl)
box(-8,22.4,6.4,112,1.16,11.2,'233748')
for i in range(-62,48,7):
    box(i,21.7,6,.23,.36,11.92,pearl)
    for z in [5.4,10.93,11.92]:box(i+3.5,21,z,7,3.1,.44,pearl)
text('BAKU   CITY   CIRCUIT',-8,21.71,8,54,2.08,white)
for k in range(11):
    x=60+19*k;col=['f88023','19e6ce','243a68','e42131','1866c6','446ce3','127863','dedede','bebdbe','5082ce','282e36'][k]
    for j in range(3):
        xx=x-6.34+j*6.34
        box(xx,23.08,2.52,6.18,1,4.88,white)
        box(xx,22.48,2.18,5.66,.59,4.36,'212229')
        box(xx,22.14,4.64,6.21,.29,.83,col)
        for h in range(3):
            lit(xx,22.125,3.45+h*.23,4.22,.044,.064)
        box(xx,21.86,1.03,4.66,.91,2.06,charcoal)
        box(xx,21.37,1.7,4.62,.038,.077,col)
    for j in range(10):
        gl(x-8.55+j*1.9,22.86,8.24,1.84,1.67,5.67,'37536b')
    for z in [5.4,10.93,11.92]:
        box(x,22,z,19,4.1,.55,snow)
    box(x,21,11.41,19,1.86,.81,navy)
    text(['McLAREN','MERCEDES','RED BULL','FERRARI','WILLIAMS','RACING BULLS','ASTON MARTIN','HAAS','AUDI','ALPINE','CADILLAC'][k],x,20.012,11.43,8.04,.58,white)
    for yy in (16.9,20.1):panel(x,yy,.017,8.54,.127,col)
    for xx in (x-4.19,x+4.19):panel(xx,18.5,.017,.14,3.3,col)
    # pit wall desks
    box(x,9.91,.78,11,1.33,1.46,carbon)
    box(x,10,2.91,11.12,1.43,.179,col)
    for j in range(7):box(x+1.64*j-4.91,9.82,1.96,1.54,.54,.91,dark)
    for j in (-1,1):box(x+j*5,10,1.91,.114,.08,1.87,alloy)
    for j in range(2):
        with at(x-6+j*12,21.45):
            for z in range(4):pole(0,0,.19+.374*z,.36,.364,black,10)
            pole(.54,0,1.01,.17,1.95,col,10)
            # Anonymous pit personnel, outside the lane.
            for m in range(4):
                with at((m-1.5)*.71,-.9):
                    for f in [-1,1]:
                        box(.119*f,0,.46,.18,.24,.91,black)
                        beam((f*.239,0,1.33),(f*.26,-.24,.898),.09,col,5)
                    rounded(0,0,1.12,.454,.341,.66,col,.087)
                    box(0,-.18,1.22,.328,.014,.079,white)
                    orb(0,0,1.62,.184,.214,.19,col,9,5)
                    orb(0,-.104,1.65,.164,.137,.089,black,9,4)
# Tiered seating with low-poly spectators.
def stand(i,side,count=7):
    group('04 Grandstands','Section '+str(i))
    with local(i,side*(width[i]+4.5),a=0 if side>0 else pi):
        for side2 in [-1,1]:
            x=side2*7.5
            for y in (0,9):
                box(x,y,5.86,.19,.16,11.7,steel)
                for j in (-1,1):beam((x,y,8.6),(x+j*3.6,y,11.7),.08,steel,4)
            beam((x,-.8,1),(x,10,8.1),.17,steel,4)
        with at(0,4.2,11.79,rot=(.067,0,0)):
            box(0,0,0,20.4,13.35,.16,pearl)
            for x in range(-9,10,3):box(x,0,-.26,.099,13.31,.32,steel)
        box(0,10,3.4,20,.22,7.2,alloy)
        box(0,0,1.32,20,.48,2.12,navy)
        for j in range(count):
            z=1.22+.58*j;y=.4+.99*j
            box(0,y,z,20,1,.635,'697783')
            for k in range(31):
                x=(k-15)*.618+rng.uniform(-.07,.07)
                if k in (6,25) or rng.random()<.086:continue
                col=rng.choice([white,snow,orange,red,red,'d29780','5b90b9',black,navy,'f3c460',aqua,'3a6386'])
                zz=z+rng.uniform(-.07,.07)
                box(x,y,zz+.73,.41,.39,.73,col)
                box(x,y,zz+1.22,.255,.265,.27,rng.choice(['9d634f','b98c74','e6b998','62423a','d1a889']))
                if rng.random()<.64:box(x,y-.046,zz+1.345,.29,.36,.123,rng.choice([white,col,black,red]))
        box(0,-.33,1.83,20,.46,1.24,'16416a')
        with layer('gate_baku'):plane([(-10,-.58,1.24),(10,-.58,1.24),(10,-.58,2.44),(-10,-.58,2.44)],'134269')
for i in range(-112,189,20):stand(i%N,-1,10)
for i,s in [(372,-1),(392,-1),(412,-1),(699,-1),(719,-1),(739,-1),(1650,-1),(1670,-1),(2612,-1),(2632,-1),(3040,-1),(3060,-1),(4245,-1),(4265,-1),(5180,-1),(5200,-1),(5220,-1),(5240,-1),(5550,-1),(5570,-1)]:
    stand(i,s,9)
log('stands')
# Old town walls run on the inside of the castle climb.
for i in range(2536,3104,8):
    group('05 Icherisheher','Castle wall %i'%(i//80))
    h=10.5+1.5*cos(.03*i)
    with local(i,width[i]+4.15,-.8):
        box(0,0,h/2-1.64,9,4.8,h+3,'c6a57c')
        for j in range(4):box(-3+j*2,-1.61,h+.28,1.05,1.44,1.82,'d8b385')
        for j in range(1,14):
            box(rng.uniform(-3.75,3.75),-2.411,rng.uniform(.38,h-1),rng.uniform(.31,1.43),.051,.38,rng.choice(['d4b489','b59672','caac88']))
        if i%48==0:
            pole(0,2,h*.5-1.4,4.67,h+5,'c3a179',14,4.15)
            for j in range(13):
                a=tau*j/13
                with at(cos(a)*3.71,2+sin(a)*3.71,h+1.36,a):
                    box(0,0,0,.85,.98,1.15,'d8b88c')
                    box(.512,0,-2.42,.079,.23,1.12,'4e4337')
def tree2(x,y,z,scale):
    with at(x,y,z):
        pole(0,0,2.65*scale,.23*scale,6.5*scale,'675037',5,.13)
        for j in range(9):
            t=j*2.24
            c=rng.choice(['41532f','576937','4a6836','61763e','617b39','687f40','7b904b'])
            a=scale*(1.35+rng.random()*.78)
            dx=cos(t)*min(1.72,(10-j)*.56)*scale;dy=sin(t)*min(1.72,(10-j)*.56)*scale
            orb(dx,dy,(5.17+j*.46)*scale,a,a,a*1.1,c,7,4)
            if j<3:beam((0,0,2.71*scale),(dx,dy,5.32*scale),.098*scale,'61513c',5,.05*scale)
def home(w,floors,style):
    h=floors*3.5+2.18
    c=rng.choice(['d2bda1','d7c6ae','cca77e','d0bb9e','dfc9ac','b49c89','c9ab8d','dac7aa','e9d2b6'])
    trim=tint(c,1.145);shade=tint(c,.69)
    box(0,7,h/2-1.5,w,14,h+3,c)
    box(0,7,h+1,w*.62,7,2,'a09387')
    for z in (.34,4.1,h-.94,h):box(0,6.85,z,w+.26,14.68,.43,trim)
    box(0,0,h-.37,w,.74,.32,shade)
    for f in range(floors):
        z=2.3+3.5*f
        gl(0,-.045,z,w-.85,.19,2.31 if f else 3,'384c57' if style else '345570')
        if style==0:box(0,-.18,z-1.47,w,.43,.33,trim)
        else:
            n=round(w/3.03)
            for j in range(n+1):
                x=w*(j/n-.5)
                box(x,-.146,z,1.18,.38,3.4,c)
                if j<n and f:
                    box(x+w/n*.5,-.323,z+1.19,2.32,.79,.214,trim)
                    if (j+style)%3==0:
                        box(x+w/n*.5,-.55,z-1.12,2.22,1.26,.23,trim)
                        box(x+w/n*.5,-1.079,z-.65,2.24,.098,.74,shade)
    for j in range(0,round(w/2)+1) if not style else [0,round(w/2)]:
        box(w*(j/round(w/2)-.5),-.27,h/2,.32,.26,h,trim)
    for s in (-1,1):
        for f in range(floors):
            gl(w*s*.501,7,2.39+3.5*f,.12,10.66,1.95,'4b5c64')
        for j in range(5):box(w*s*.501,2.7+j*2.28,h*.5,.28,1.11,h,c)
# Leave an open waterfront and a clear shared avenue between T6 and T7.
for i in range(0,N,25):
    for s in [-1,1]:
        if i<273 or i>5780 or (2100<i<2530 or 4670<i<5070) and s==1 or 2525<i<3110 and s==1:continue
        seaside=s<0 and (i>4100 or i<410)
        group('06 Neighbourhoods','Block %i'%(i//175))
        for k in range(rng.choice([1,1,2]) if not seaside else 3):
            x,y,z=pos(i+k*8,s*(width[i]+rng.uniform(5,9)+(17 if seaside else 0)))
            if np.min(np.sum((R[::4,:2]-[x,y])**2,axis=1))>63:tree2(x,y,z-.5,rng.uniform(.78,1.54))
        if seaside:continue
        d=width[i]+rng.uniform(9,14)
        if 2450<i<3000:d=width[i]+6
        x,y,z=pos(i,s*(d+7))
        if np.min((R[::3,0]-x)**2+(R[::3,1]-y)**2)<20**2:continue
        with local(i,s*d,-.43,a=0 if s>0 else pi):
            home(rng.uniform(21.8,25.8),rng.randint(3,6) if 2450<i<4150 else rng.randint(5,9),rng.choice([0,1,2,2,3]) if i<2500 or i>3110 else 1)
log('facades')
for i in range(480):
    x=rng.uniform(-2370,570);y=rng.uniform(-360,750)
    if y<-.04*x-65 and x>-1440:continue
    k=((R[::12,0]-x)**2+(R[::12,1]-y)**2).argmin()*12
    d=np.linalg.norm(R[k,:2]-[x,y])
    if d<80 or (abs(x)<223 and y<190):continue
    group('07 Backdrop','District %i'%int((x+2444)//333))
    h=rng.uniform(15,65)
    if x<-1180:h*=.59
    with at(x,y,R[k,2]*.96,a=rng.uniform(-.3,.3)):
        c=rng.choice(['a89a89','b4a896','cfb899','b0a39a','98a2a4','d3c2b0'])
        box(0,0,h/2-18,31,24,h+36,c)
        box(0,0,h+1,26,18,2,c)
        for j in range(1,int(h/4)):
            box(0,0,j*4,31.2,24.2,1.4,'73818a')
# Swept glass shells on the hill above the bay.
group('07 Backdrop','Flame Towers')
for k,(x,y,h) in enumerate([(-2253,-416,180),(-2318,-358,160),(-2182,-443,148)]):
    with at(x,y,27,a=-.46+k*1.06):
        def edge(f,r):
            return [(26*f*f+41*r*cos(j*pi/12),22*r*sin(j*pi/12),f*h) for j in range(24)]
        for j in range(55):
            f=j/55
            def ringat(t,r):return edge(t,r*(1.01-abs((t-.21)*1.25)**2))
            with layer('glass'):loft([ringat(f,1),ringat(f+1/55,1)],'427293',True,False)
            loft([ringat(f,1.02),ringat(f+.0034,1.02)],'b2c7c8',True,False)

