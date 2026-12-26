"""Independent closed door, recessed cooling mouth and wheel-arch panels."""
from math import sin,cos,pi
from kit import block,sheet,rail
from surface import cubic,steps,mix,well,arc,curve
from .greenhouse import surround


def build(p,m):
  spine=curve([(-2.084,.823,.529),(-1.948,.851,.571),(-1.613,.871,.646),
     (-1.316,.891,.708),(-1.153,.89,.716),(-.832,.871,.728),
     (-.2,.863,.74),(.421,.874,.754),(.829,.899,.778),(1.255,.906,.811),
     (1.598,.896,.813),(1.913,.884,.824),(2.144,.813,.815)])
  def side_width(z):
    w,h=spine(z)
    return w-.034,h-.013
  def skin(s,k):
    def row(z,lower,w,h):
      height=h-lower
      return [(s*(w-d),lower+height*t,z) for d,t in [(.042,0),(.017,.094),
        (.014,.298),(.009,.61),(.003,.737),(0,.81),(.005,.91),(.017,.965),(.047,1)]]
    for i,(lo,hi,c,r,hub) in enumerate([(-2.088,-.84,-1.265,.346,.312),(.804,2.129,1.265,.371,.335)]):
      e=k+str(i)
      patch=[]
      for z in steps(176,lo,hi):
        w,h=spine(z)
        floor=.14 if z<1.61 else mix(.14,.211,min(1,(z-1.61)/.432))
        patch.append(row(z,well(z,[c],r,floor,hub),w,h))
      sheet('Haunch'+e,patch,m['coat'],p,flip=s<0)
      arc(c,s,r,hub,lambda y,z:spine(z)[0]-.042,m['liner'],p,e)
      lip=[]
      for a in steps(64,0,pi):
        ring=[]
        for d,dx in [(0,-.041),(.004,-.016),(.012,-.012),(.029,-.019)]:
          z=c-(r+d)*cos(a)
          ring.append((s*(spine(z)[0]+dx),hub+(r+d)*sin(a),z))
        lip.append(ring)
      sheet('Lip'+e,lip,m['coat'],p,flip=s<0)
    # One continuous top panel over door and duct. Its lower crease is
    # also the hinge line for the inward sweep of the door below it.
    waist=[]
    for z in steps(88,-.84,.804):
      w,h=spine(z)
      waist.append([(s*(w-d),h-y,z) for d,y in [(.029,.132),(.008,.123),
             (0,.113),(.002,.08),(.009,.036),(.019,.015),(.047,0)]])
    sheet('Brow'+k,waist,m['coat'],p,flip=s<0)
    door=[]
    for t in steps(58):
      line=[]
      for u,dx,rake in [(0,.043,0),(.113,.014,.031),(.168,.019,.066),
         (.205,.047,.077),(.29,.103,.086),(.51,.139,.11),(.733,.138,.126),
         (.905,.098,.133),(.991,.036,.137),(1,.029,.138)]:
        z=mix(-.84,.348+rake,t)
        w,h=spine(z)
        line.append((s*(w-mix(.014,dx,min(1,t**2*1.22))),mix(.183,h-.132,u),z))
      door.append(line)
    sheet('Door'+k,door,m['coat'],p,flip=s<0)
    # An open channel under the belt. The lip, inner wall and throat
    # have different surface normals, including at the bottom corner.
    opening=[]
    for v in steps(25):
      x,z=.872+.016*v,.665+.079*v
      y=.288+.348*v
      opening.append((s*x,y,z))
    arch=[]
    for t in steps(25):
      z=.633+.171*t
      w,h=spine(z)
      arch.append([(s*u,v,z+r) for u,v,r in [
        (w-.014,.19,0),(w-.003,.281,0),(w-.002,.338,.022*(1-t)),
        (w-.005,.592,.105*(1-t)),(w-.029,h-.132,.11*(1-t))]])
    sheet('IntakeArch'+k,arch,m['coat'],p,flip=s<0)
    liner=[]
    for v,(x,y,z) in zip(steps(25),opening):
      liner.append([(s*(.728+.031*v),y,.379+.093*v),(s*(.698+.019*v),y,z-.015),
         (s*.749,y,z+.037),(x,y,z)])
    sheet('Tunnel'+k,liner,m['gasket'],p,flip=s>0)
    rail('CoolingLip'+k,opening,.017,m['coat'],p)
    for i,t in enumerate(steps(5,.04,.96)):
      rail('Louvre'+k+str(i),[(s*.748,.296+.335*t,.511+.085*t),
           (s*.822,.296+.335*t,.655+.065*t)],.004,m['dark'],p)
    sill=[]
    for z in steps(78,-.849,.84):
      w,_=spine(z)
      run=min(1,max(0,(z+.2)/.853))
      sill.append([(s*(w-a),b+run*c,z) for a,b,c in [(.081,.124,0),
        (.028,.124,0),(.009,.147,0),(.008,.172,0),(.021,.195,.066),
        (.034,.201,.08),(.121,.208,.079)]])
    sheet('Rocker'+k,sill,m['coat'],p,flip=s<0)
    rail('Weatherstrip'+k,[r[3] for r in sill],.003,m['seal'],p)
    rail('Shut'+k,door[-1]+[(s*.871,.67,.491),(s*.858,.741,.495)],.0034,m['seal'],p)
    rail('Hinge'+k,[(s*.855,.195,-.821),(s*.868,.614,-.829),(s*.857,.714,-.808)],.0035,m['seal'],p)
    # Hinged light apertures stay open underneath, all the way back
    # to the cross member. Leave two separate rolled lips each side.
    datum=curve([(-2.06,.523),(-1.998,.558),(-1.614,.645),(-1.304,.683),
                 (-1.018,.713),(.5,.719),(1.314,.787),(1.7,.789),(2.134,.829)])
    for i,(lo,hi) in enumerate([(-2.07,-2.027),(-2.027,-1.616),(-1.616,-.992),(-.992,1.291),(1.291,2.13)]):
      top=[]
      mid=[]
      for z in steps(34,lo,hi):
        w,h=spine(z)
        center=datum(z)[0]
        if i==1:
          delta=.21*(z+1.629)+.641
          top.append([(s*mix(w-.047,.734,t),mix(h,delta,t),z)for t in steps(7)])
          mid.append([(s*(.405*(1-t)),mix(delta,center,t),z)for t in steps(10)])
        else:
          nodes=[(w-.047,h),(w-.15,h+.001),(w-.29,center+.005),(0,center)]
          top.append([(s*x,y,z) for x,y in [cubic(nodes,t)for t in steps(28)]])
      sheet('Tonneau'+k+str(i),top,m['coat'],p,flip=s<0)
      if mid:sheet('Hood'+k,mid,m['coat'],p,flip=s<0)
    rail('TrunkJoint'+k,[(s*.729,spine(z)[1]-.001,z) for z in steps(28,1.29,1.954)],.004,m['seal'],p)
  for s,k in [(-1,'L'),(1,'R')]:
    skin(s,k)
  surround(p,m,spine)

