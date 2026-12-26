"""Independent panels hung between a sill datum and a single belt rail."""
from math import pi, sin, cos
from kit import rail, sheet
from surface import cubic, mix, steps, well, arc
from .glass import surround


def build(base,m):
  # Each patch starts from the previous edge and ends at a panel reveal.
  marks=[(-2.172,.772,.68),(-1.74,.861,.737),(-1.29,.874,.77),(-.784,.842,.82),
         (.638,.843,.852),(1.32,.878,.894),(1.8,.855,.916),(2.174,.789,.89)]
  centers=[-1.3075,1.3075]
  def crown(z):
    for j,(a,b) in enumerate(zip(marks,marks[1:])):
      if z<=b[0]:
        t=min(1,max(0,(z-a[0])/(b[0]-a[0])))
        widths=[.017,.008,.011,-.007,.008,.007,.008]
        return cubic([a,(a[0],a[1]+(b[1]-a[1])*.34+widths[j],a[2]+(b[2]-a[2])*.5),
                      (b[0],b[1]+(a[1]-b[1])*.34+widths[j],b[2]+(a[2]-b[2])*.06),b],t)
    return marks[-1]
  def side(z,y):
    _,w,h=crown(z)
    t=max(0,min(1,(y-.144)/(h-.208)))
    return w-.014-.031*(1-t)**2+.012*sin(t*pi)
  for s,tag in [(-1,'L'),(1,'R')]:
    for j,(a,b) in enumerate(zip(marks,marks[1:])):
      body=[]
      lid=[]
      for z in steps(74,a[0],b[0]):
        _,w,h=crown(z)
        edge=well(z,centers,.37,.151,.337)
        row=[mix(edge,h-.062,t) for t in steps(11)]
        row=[(side(z,y),y) for y in row]
        row+=[(w-.01,h-.052),(w-.011,h-.032),(w-.025,h-.017),(w-.068,h-.009)]
        body.append([(s*x,y,z) for x,y in row])
        net=[(w-.068,h-.009),(w-.202,h-.012),(.5,h+.016),(0,h+.014)]
        lid.append([(s*x,y,z) for x,y in [cubic(net,t) for t in steps(17)]])
      sheet('Panel'+tag+str(j),body,m['coat'],base,flip=s<0)
      sheet('Deck'+tag+str(j),lid,m['coat'],base,flip=s<0)
      if j in (0,1,2,6):
        rail('Reveal'+tag+str(j),[line[-1] for line in body],.003,m['seal'],base)
    for j,c in enumerate(centers):
      arc(c,s,.37,.337,lambda y,z:side(z,y),m['seal'],base,tag+str(j))
      lip=[]
      for a in steps(54,0,pi):
        ring=[]
        for rad,offset in [(.37,0),(.377,.01),(.39,.007),(.42,0)]:
          z=c+rad*cos(a)
          y=.337+rad*sin(a)
          ring.append((s*(side(z,y)+offset),y,z))
        lip.append(ring)
      sheet('PressedArch'+tag+str(j),lip,m['coat'],base,flip=s>0)
    for z,key in ((-.784,'Hinge'),(.638,'Lock')):
      rail(key+tag,[(s*side(z,y),y,z) for y in steps(24,.215,crown(z)[2]-.049)],
           .005,m['seal'],base)
    for y,r,key,mat in [(.39,.008,'Accent','dark'),(.228,.006,'Bottom','seal')]:
      rail(key+tag,[(s*side(z,y),y,z) for z in steps(32,-.91,.91)],r,m[mat],base)
    skirt=[]
    for z in steps(36,-.91,.91):
      _,w,h=crown(z)
      skirt.append([(s*(w+x),y,z) for x,y in [(-.071,.137),(.005,.137),(.01,.168),
          (-.011,.192),(-.048,.223)]])
    sheet('Sill'+tag,skirt,m['coat'],base,flip=s<0)
  surround(base,m,lambda z:crown(z)[2],side)
