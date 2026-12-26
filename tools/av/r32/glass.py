"""Window apertures, weather strips, backlight heating wires and hardware."""
from math import cos, sin, tau
from kit import block, rail, sheet
from surface import blend, curve, mix, steps


def surround(base,m,top,side):
  # Separate hood, windscreen, crown and rear glass at their tangent joins.
  can=curve([(-.887,top(-.887)-.011,.768),(-.742,.91,.731),(-.409,1.14,.662),
             (-.208,1.254,.614),(-.11,1.289,.595),(.077,1.312,.584),
             (.35,1.316,.584),(.668,1.302,.59),(.813,1.271,.596),
             (1.075,1.156,.638),(1.48,.966,.717),(1.646,top(1.646)-.002,.736)])
  def arc(z,u):
    h,w=can(z)
    return (u*w,h+.024*(1-u*u),z)
  front=-.154
  back=.783
  for i,(lo,hi,finish) in enumerate([(-.887,-.812,'seal'),(-.812,front,'glass'),
                                      (front,back,'coat'),(back,1.603,'glass'),(1.603,1.646,'seal')]):
    rows=[[arc(z,u) for u in steps(32,-1,1)] for z in steps(48,lo,hi)]
    sheet(['Cowl','Windscreen','Roof','Backlight','Tray'][i],rows,m[finish],base,flip=True)
    if finish=='glass':
      for k,edge in enumerate([rows[0],rows[-1]]):
        rail('GlassSeal'+str(i)+str(k),edge,.010,m['seal'],base)
  for j,z in enumerate(steps(11,.855,1.514)):
    rail('Defog'+str(j),[arc(z,u) for u in steps(26,-.984,.984)],.00088,m['dark'],base,steps=6)
  for i in range(2):
    root=.23-.695*i
    rail('WiperBase'+str(i),[(root,.878,-.818),(root+.10,.897,-.784),
         (root+.21,.927,-.737)],.008,m['gasket'],base)
    rail('Wiper'+str(i),[(root-.076,.912,-.756),
         (root+.21,.93,-.732),(root+.458,.941,-.687)],.009,m['seal'],base)
  for s,k in [(-1,'L'),(1,'R')]:
    def ceiling(z):
      x,h,v=arc(z,s)
      return x+s*.009,h-.011,v
    def lower(z):
      return s*(.762+.002*z),top(z)-.012,z
    # Split the door at the actual pillar rather than painting it on glass.
    sequence=[(-.887,-.803,-.852,-.766,'coat'),(-.803,.501,-.766,.588,'glass'),
              (.501,.564,.588,.645,'gloss'),(.564,.802,.645,1.176,'glass'),
              (.802,1.64,1.176,1.64,'coat')]
    for j,(a,b,x,y,finish) in enumerate(sequence):
      rows=[]
      for t in steps(28):
        low,high=lower(mix(x,y,t)),ceiling(mix(a,b,t))
        points=[]
        for r in steps(12):
          u,v,z=blend(low,high,r)
          points.append((u+s*.011*4*r*(1-r),v,z))
        rows.append(points)
      sheet('SideWindow'+k+str(j),rows,m[finish],base,flip=s<0)
      if finish=='glass':
        for n,pts in enumerate([rows[0],rows[-1],[line[-1] for line in rows],[line[0] for line in rows]]):
          rail('Glazing'+k+str(j)+str(n),pts,.008,m['gasket'],base)
    rail('Cant'+k,[ceiling(z) for z in steps(92,-.875,1.64)],.020,m['coat'],base)
    rail('Drip'+k,[arc(z,s*.953) for z in steps(60,-.825,1.607)],.005,m['seal'],base)
    rail('Belt'+k,[(s*.768,top(z)+.004,z) for z in steps(62,-.832,1.444)],.012,m['seal'],base)
    rail('BeltBead'+k,[(s*.778,top(z)+.007,z) for z in steps(48,-.796,1.21)],.003,m['dark'],base)
    y=top(.49)-.108
    x=s*side(.49,y)
    block('Pocket'+k,(x,y,.46),(.015,.054,.194),m['gasket'],base,.006)
    block('Handle'+k,(x+s*.006,y+.01,.458),(.024,.031,.173),m['coat'],base,.009)
    rail('MirrorNeck'+k,[(s*.745,.873,-.679),(s*.822,.855,-.642),(s*.91,.876,-.61)],
         .022,m['seal'],base)
    block('MirrorBase'+k,(s*.911,.882,-.617),(.207,.098,.149),m['seal'],base,.042,(0,-s*.23,0))
    block('MirrorCap'+k,(s*.914,.897,-.638),(.208,.091,.117),m['coat'],base,.043,(0,-s*.23,0))
    block('MirrorGlass'+k,(s*.897,.888,-.544),(.165,.067,.024),m['lens'],base,.01,(0,-s*.23,0))
    block('SideFlash'+k,(s*side(-.856,.626),.626,-.856),(.02,.034,.089),m['pin'],base,.009)
  path=[(.716+.063*cos(t),1.612+.09*sin(t)) for t in steps(54,0,tau)]
  rail('FuelDoor',[(-side(z,y)-.003,y,z) for y,z in path],.003,m['seal'],base)
