"""The black glasshouse wraps past the shoulder and covers the power unit."""
from kit import rail,sheet,block
from surface import steps,curve,mix


def surround(p,m,belt):
  # Central glass and side glass share a curved A rail, but the top
  # brow returns towards the camera instead of cutting right across.
  edge=curve([(-1.09,.738,.714),(-.864,.723,.827),(-.446,.652,1.045),(-.247,.618,1.127),
       (-.1,.602,1.142),(.221,.581,1.141),(.398,.573,1.112),
       (.674,.583,1.032),(1.198,.668,.855),(1.4,.733,.781)])
  roof=curve([(-1.09,.706),(-.892,.817),(-.466,1.064),(-.286,1.147),
      (-.143,1.166),(.012,1.17),(.271,1.165),(.432,1.137),(.811,1.013),(1.26,.851),(1.4,.814)])
  for s,k in [(-1,'L'),(1,'R')]:
    side=[]
    for z in steps(97,-1.045,1.319):
      x,y=edge(z)
      w,h=belt(z)
      side.append([(s*mix(w-.042,x,t)-s*.008*t*(1-t),mix(h-.017,y,t),z)for t in steps(14)])
    sheet('SideLight'+k,side,m['glass'],p,flip=s<0)
    rail('WiperSeal'+k,[r[0]for r in side],.015,m['gloss'],p,steps=16)
    rail('ArchRail'+k,[r[-1]for r in side],.019,m['gloss'],p,steps=20)
    def point(z,t):
      x,y=edge(z)
      r=roof(z)[0]
      return (s*x*t,r-(r-y)*t**3,z)
    for name,first,last,mat in [('Screen',-1.09,-.25,'glass'),('Top',-.25,.381,'gloss'),('BackGlass',.381,1.391,'glass')]:
      sheet(name+k,[[point(z,t)for t in steps(31,1,0)] for z in steps(47,first,last)],m[mat],p,flip=s<0)
    for z,t in ((-.25,'Header'),(.381,'BackHeader')):
      rail(t+k,[point(z,v)for v in steps(24,1,0)],.006,m['gloss'],p)
    for j,z in enumerate(steps(14,.584,1.268)):
      rail('Heat'+k+str(j),[point(z,t)for t in steps(18,.966,0)],.00084,m['dark'],p,steps=5)
    # Side intake trim follows the sloping B-pillar, behind the latch.
    points=[]
    for t in steps(22):
      z=.512-.165*t
      x,y=edge(z)
      w,h=belt(z)
      points.append((s*mix(w-.042,x,t),mix(h-.011,y,t),z))
    rail('DoorPost'+k,points,.026,m['gloss'],p,steps=18)
    rail('Latch'+k,points[2:8],.032,m['dark'],p)
    rail('Stem'+k,[(s*.76,.743,-.515),(s*.852,.742,-.514),(s*.925,.778,-.557)],.026,m['gloss'],p)
    block('Mirror'+k,(s*.921,.803,-.557),(.185,.101,.158),m['coat'],p,.049,(-.043,s*.23,0))
    block('MirrorLip'+k,(s*.935,.801,-.498),(.17,.079,.041),m['seal'],p,.019,(0,s*.23,0))
    block('MirrorFace'+k,(s*.938,.802,-.478),(.154,.06,.011),m['lens'],p,.005,(0,s*.23,0))
  for j in range(2):
    x=j*.636-.552
    rail('Wiper'+str(j),[(x,.754,-.973),(x+.203,.761,-.966),(x+.552,.747,-.993)],.006,m['seal'],p)


def floor(p,m):
  block('Keel',(0,.173,0),(.819,.087,4.071),m['liner'],p,.031)
  block('Sills',(0,.311,0),(1.538,.337,1.687),m['liner'],p,.031)
  block('RearPan',(0,.263,1.875),(1.507,.167,.469),m['liner'],p,.02)
  for s,k in [(-1,'L'),(1,'R')]:
    for i,(c,r,h,x) in enumerate([(-1.265,.345,.312,.421),(1.265,.37,.335,.544)]):
      wall=[]
      for z in steps(64,c-r-.012,c+r+.012):
        y=h+max(0,(r+.02)**2-(z-c)**2)**.5
        wall.append([(s*x,.155,z),(s*x,y,z),(s*.722,y,z)])
      sheet('Tower'+k+str(i),wall,m['liner'],p,flip=s<0)
      block('EndPlate'+k+str(i),(s*.65,.302,c+(-.456 if i==0 else .477)),(.349,.263,.154),
        m['liner'],p,.021)

