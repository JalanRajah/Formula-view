# Cars use a local +Y nose, with a transverse wheel axle.
def wheel(x,y,z,front,col=yellow,detail=True):
    r=.361;w=.305 if front else .395
    with at(x,y,z):
        steps=32 if detail else 20
        def revolve(segs,c):
            loft([[(xx,rad*cos(i*tau/steps),rad*sin(i*tau/steps)) for i in range(steps)] for xx,rad in segs],c,True,False)
        a=w*.5
        revolve([(-a,.243),(-a,.316),(-a+.012,.346),(-a+.039,r),(a-.039,r),(a-.012,.346),(a,.316),(a,.243)],'1d1d21')
        beam((-a,0,0),(a,0,0),.255,'34343a',steps)
        for sign in (-1,1):
            def ring(u,v,c,dist=.004):
                t=sign*(a+dist)
                revolve([(t,u),(t,v)],c)
            ring(.247,.255,'81858a')
            ring(.314,.322,col)
            ring(.268,.273,col)
            ring(.198,.245,'11151e')
            ring(.089,.197,'242932')
            ring(.069,.085,'717681')
            beam((sign*a,0,0),(sign*(a+.019),0,0),.064,'10151b',14)
            beam((sign*(a+.018),0,0),(sign*(a+.023),0,0),.038,red if sign>0 else ice,7)
            if detail:
                for j in range(12):
                    t=j*tau/12
                    s=sign*(a+.012)
                    beam((s,.09*cos(t),.09*sin(t)),(s,.18*cos(t+.25),.18*sin(t+.25)),.007,'393d42',4)
                for t in (-.18,pi-.18):
                    for i in range(7):
                        b=t+.085*i
                        coords=[(sign*(a+.009),rad*sin(ang),rad*cos(ang))for rad,ang in [(.28,b),(.307,b-.022),(.307,b+.033),(.28,b+.054)]]
                        plane(coords,col)
def car(x,y,a,body,accent):
    with at(x,y,0,a):
        tagcol='fb26ec'
        rubber='1a1c21'
        # Plank, floor, diffuser and sculpted central tub.
        rounded(0,-.32,.093,1.67,3.47,.083,carbon,.03)
        for s in (-1,1):
            beam((s*.83,-1.63,.15),(s*.83,1.29,.115),.023,accent,6)
            for k in range(4):
                box(s*(.17+.14*k),-1.98,.16,.023,.83,.18,black)
            plane([(s*.065,-2.31,.32),(s*.73,-2.33,.28),(s*.81,-1.34,.095),(s*.065,-1.34,.08)],black)
        def section(y,w,bot,top):
            return [(w*u,y,bot+(top-bot)*v) for u,v in [(0,.99),(.55,1),(.91,.86),(1,.54),(.84,.1),(.68,0),(-.68,0),(-.84,.1),(-1,.54),(-.91,.86),(-.55,1)]]
        loft([section(*k) for k in [(-2.24,.10,.17,.42),(-1.27,.36,.10,.62),(-.76,.41,.1,.68),(.40,.365,.13,.64),(.92,.31,.18,.61),(1.61,.15,.26,.48),(2.33,.112,.18,.30),(2.68,.091,.142,.215)]],body)
        loft([section(*k) for k in [(-2.18,.075,.34,.59),(-1.47,.15,.36,.77),(-.78,.23,.5,.944),(-.46,.206,.51,.971),(-.32,.115,.63,.88)]],body)
        # Airbox and rollover hoop.
        orb(0,-.371,.858,.128,.051,.092,carbon)
        rounded(0,-.62,1.005,.4,.099,.063,black)
        rounded(0,-.61,1.036,.225,.073,.023,yellow)
        plane([(0,-2.0,.43),(0,-2.01,.76),(0,-.71,.954),(0,-.72,.44)],tagcol)
        for s in (-1,1):
            rows=[]
            for yy,w,z,low in [(-1.97,.32,.30,.12),(-1.46,.53,.35,.13),(-.89,.73,.49,.14),(-.25,.81,.57,.15),(.29,.78,.54,.22),(.48,.77,.53,.29)]:
                rows.append([(s*w*u,yy,low+(z-low)*v) for u,v in [(.31,.1),(.82,.09),(.98,.32),(1,.72),(.96,.905),(.81,1),(.55,1.03),(.26,.81)]])
            loft(rows,body)
            rounded(s*.565,.492,.411,.394,.045,.145,carbon,.018)
            rounded(s*.572,.525,.5,.414,.048,.024,accent,.01)
            # Halo, wing mirrors and suspension links.
            arc=[(s*.315*math.cos(t),.11+.37*math.sin(t),.766-.032*math.cos(t)) for t in [i*pi/20 for i in range(11)]]
            path([(s*.255,-.38,.652),(s*.319,-.077,.736)]+arc,.029,carbon,8)
            beam((s*.28,.385,.64),(s*.54,.36,.703),.012,black)
            rounded(s*.572,.36,.72,.16,.095,.068,tagcol,.023)
            box(s*.572,.309,.72,.126,.008,.042,grey)
            for yy in (-1.72,1.76):
                xx=s*(.797 if yy<0 else .848)
                for zz in (.24,.43):
                    for off in (-.42,.28):
                        beam((s*.12,yy+off,zz+.015),(s*.76,yy,zz),.021,black,6)
                beam((s*.17,yy-.36,.49),(s*.759,yy,.18),.018,black)
                if yy>0:
                    # over-wheel fairings
                    loft([[(s*side,yy+.416*sin(t),.365+.41*cos(t)) for side in (.668,.734)] for t in [i*.09-.38 for i in range(14)]],carbon,False,False)
            beam((s*.22,-1.78,.28),(s*.152,-2.13,.84),.026,dark)
            # Side markings.
            for f in (0,.045,.09):
                beam((s*(.817-f*.1),-.05-f,.453),(s*(.776-f*.2),-.24-f,.278),.014,accent,5)
        orb(0,.009,.646,.275,.415,.059,black,20)
        rounded(0,-.209,.705,.314,.157,.09,'353642')
        beam((0,.48,.765),(0,.382,.576),.03,carbon,8)
        # Multi-element front and rear wings with camber.
        for i in range(4):
            yy=2.62-i*.092
            zz=.081+i*.047
            rows=[]
            for u in (-.971,-.78,-.55,-.33,0,.33,.55,.78,.971):
                y0=yy-.115*abs(u);z0=zz+.04*abs(u)-.055*i/4*(abs(u)**7)
                rows.append([(u,y0+dy,z0+dz)for dy,dz in ((.091,0),(.02,-.012),(-.064,.014),(-.074,.033),(.016,.008))])
            loft(rows,carbon if i<2 else body)
        for s in (-1,1):
            rounded(s*.977,2.318,.164,.032,.48,.229,body,.016)
            rounded(s*.97,2.33,.062,.084,.48,.041,black,.016)
            plane([(s*.577,-1.93,.4),(s*.577,-2.36,.47),(s*.577,-2.4,.952),(s*.577,-2.03,.90)],body)
            beam((s*.571,-2.36,.53),(s*.571,-2.36,.88),.018,carbon)
        for i in range(2):
            with at(0,-2.088-i*.162,.819+i*.096,rot=(-.32,0,0)):
                rounded(0,0,0,1.158,.224,.065,body if i else black,.024)
        box(0,-2.366,.85,1.151,.082,.182,body)
        lit(0,-2.32,.33,.089,.025,.14,'ff3d19')
        for j in range(3):box(0,2.67-j*.041,.215+j*.004,.105,.019,.011,accent)
