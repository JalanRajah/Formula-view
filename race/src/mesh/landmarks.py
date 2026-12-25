def arch(x,y,z,w,spring,depth,c,trim):
    # South-facing arched reveal, spring measured from sill.
    r=w*.40;top=spring+r+.24
    back=y+depth
    box(x,back,z+top/2,w+.03,.10,top,'433c36')
    gl(x,back-.07,z+spring*.47,w*.65,.035,spring*.90,'373e40')
    for dx in (-r*.5,0,r*.5):
        box(x+dx,back-.1,z+spring*.47,.08,.08,spring*.91,trim)
    for sign in (-1,1):
        px=x+sign*(w/2+r)/2
        box(px,y+depth*.5,z+spring/2,w/2-r,depth,spring,c)
        box(px,y+depth*.5,z+spring-.08,w/2-r+.18,depth+.2,.22,trim)
        box(px,y+depth*.5,z+.28,w/2-r+.1,depth+.08,.54,trim)
    for j in range(12):
        a=pi*j/12;b=pi*(j+1)/12
        def k(t,d,rad):return (x+cos(t)*rad,y+d,z+spring+sin(t)*rad)
        u=0 if j else w/2-r
        v=0 if j!=11 else r-w/2
        def row(d):return [k(b,d,r),k(a,d,r),(x+cos(a)*r+u,y+d,z+top),(x+cos(b)*r+v,y+d,z+top)]
        loft([row(0),row(depth)],c)
        plane([k(a,-.055,r-.015),k(a,-.055,r+.17),k(b,-.055,r+.17),k(b,-.055,r-.015)],trim if j%2 else tint(trim,.93))
    box(x,y+.02,z+.05,w,.42,.14,trim)
    for sign in (-1,1):
        box(x+sign*(w*.5+r)*.5,y+depth*.48,z+spring+r*.55,w*.5-r,depth*.95,r*1.1,c)
        for d in (-.29,.29):
            colx=x+sign*w*.5+d*.27*w
            if sign*d<0:
                pole(colx,y-.125,z+spring*.5,.18,spring,trim,8,.148)
                box(colx,y-.135,z+spring-.32,.405,.396,.28,trim)
def facade(n,w,y,z,levels,c,trim):
    width=n*w
    box(0,y+.35,z+levels*1.7,width,.72,3.4*levels,c)
    for j in range(levels):
        base=z+3.4*j
        box(0,y-.16,base+.1,width,.48,.22,trim)
        for k in range(n):
            x=(k-(n-1)/2)*w
            box(x,y-.023,base+1.62,1.62,.11,2.28,'705f50')
            gl(x,y-.095,base+1.6,1.26,.06,2.05,rng.choice(['344451','424952','40515a']))
            box(x,y-.16,base+2.76,2.04,.27,.19,trim)
            box(x,y-.18,base+.51,1.85,.36,.15,trim)
            box(x,y-.145,base+1.63,.07,.045,2.01,'b6a387')
            if k%3==1:box(x+w/2,y-.1,base+1.7,.27,.18,3.38,trim)
def gov_part(x,y,w,d,h,count,tower=False):
    c='cfb898'; trim='e9cfaa'; shadow='a48c71'
    with at(x,y):
        box(0,d/2+1.1,h/2,w-3,d-1.8,h,c)
        for angle,loc,n,ww in [(0,(0,0),count,w),(pi/2,(w/2,d/2),int(d/5),d),(-pi/2,(-w/2,d/2),int(d/5),d)]:
            with at(*loc,a=angle):
                box(0,.74,5,ww,1.5,10,shadow)
                facade(n*2,ww/n/2,0,1.2,2,c,trim)
                box(0,-.2,8.98,ww,.8,2,c)
                for k in range(n):
                    xx=(k-(n-1)/2)*ww/n
                    arch(xx,0,9.85,ww/n,6.0,1.78,c,trim)
                    if tower:arch(xx,0,h-9.0,ww/n,5.1,1.8,c,trim)
                    box(xx,-.06,9.35,ww/n-.3,.32,.36,trim)
                for z in (0.65,7.98,9.68,18.53,19.04,h-.65,h):
                    box(0,-.16,z,ww+.55,.85,.38,trim)
                    box(0,-.06,z-.32,ww+.15,.48,.26,shadow)
                levels=max(1,round((h-19.10-(9 if tower else 0))/3.4))
                facade(n*2,ww/n/2,.02,19.1,levels,c,trim)
                if tower:
                    box(0,.49,h-9.3,ww,1.4,1.2,c)
                    box(0,-.18,h-9.1,ww+.28,.66,.4,trim)
                    box(0,.55,h-1.48,ww,1.4,2.07,c)
                    for k in range(n):
                        xx=(k-(n-1)/2)*ww/n
                        pole(xx,-.24,h-1.55,.34,.8,'7e6b58',8)
                for k in range(2*n+1):
                    xx=(k-n)*ww/(2*n)
                    ht=2.7 if k in (0,2*n) else 1.66
                    box(xx,0,h+.42,.48,.52,.85,trim)
                    pole(xx,0,h+.65+ht/2,.32,ht,c,6,.022)
                for k in (-1,1):
                    box(k*(ww/2-.25),-.08,h*.5,.4,.4,h,c)
def city():
    group('01 Baku   /   City','Government House   ·   south arcade')
    for side in (-1,1):
        gov_part(side*48,43,23,24,38.1,4,True)
        gov_part(side*27.5,49,18,21,29.4,3)
        gov_part(side*62,62,15,25,26.1,3)
    gov_part(0,55,36,21,32.7,6)
    gov_part(0,69,63,17,36,12)
    box(0,78,13,135,8,26,'c1ac94')
    for j in range(6):box(0,39+j*.38,.09*(j+1),133,9-j*.72,.18*(j+1),'c7bbab')
    group('01 Baku   /   City','Hilton   ·   blue curtain wall')
    with at(-164,9,a=pi/2):
        box(0,11,31,57,22,62,skyglass)
        for a,p,w in [(0,(0,0),57),(pi/2,(28.5,11),22),(-pi/2,(-28.5,11),22)]:
            with at(*p,a=a):
                gl(0,-.05,32,w,.15,61,'265882')
                for j in range(17):
                    box(0,-.18,3.5*j+2,w,.36,.32,'bdb5a2')
                for j in range(int(w/1.9)+1):box(-w/2+j*1.9,-.14,32,.085,.13,60,'294567')
                box(0,-.42,58.8,w+.2,.65,3.1,'e5d9c3')
                for j in range(int(w/2)-1):gl(-w/2+1.8+j*2,-.78,58.75,1.46,.065,1.47,'243956')
        with layer('glass'):pole(0,.4,32.5,5.1,65,'124769',32)
        for s in (-1,1):box(s*5,0,31.5,1.0,2,63,'275077')
        box(15,-.85,58.7,10,.14,2.9,'e5d9c3')
        text('Hilton',15,-.94,58.7,7.7,1.78,'17345a','S','arialbd')
