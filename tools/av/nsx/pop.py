"""Recessed swivel cassette. Gap between the fixed lip and its entire arc."""
from kit import sheet,block,rail,mount,lathe
from surface import steps


def cover(p,m):
  for s,k in [(-1,'L'),(1,'R')]:
    x=s*.57
    pivot=mount('Lift_'+k,(x,.642,-1.629),p)
    pivot['openRadians']=.468
    # Rotation about X lifts the -Z leading edge.
    lid=[]
    for z in steps(21,-.363,-.008):
      lid.append([(s*u,.206*z-.006*(u/.151)**2,z+.012*abs(u/.151)**4)for u in steps(18,-.151,.151)])
    sheet('Lid'+k,lid,m['coat'],pivot,flip=s>0)
    block('Cassette'+k,(0,-.091,-.172),(.287,.088,.318),m['gasket'],pivot,.018,(-.192,0,0))
    block('LightBrow'+k,(0,-.082,-.346),(.305,.016,.03),m['coat'],pivot,.006,(-.17,0,0))
    block('Gaiter'+k,(0,-.127,-.318),(.295,.107,.069),m['seal'],pivot,.01,(-.468,0,0))
    block('Head_'+k,(0,-.128,-.347),(.259,.083,.024),m['head'],pivot,.009,(-.468,0,0))
    for i in range(12):
      dx=(i-5.5)*.021
      rail('Prism'+k+str(i),[(dx,-.119+u,-.361-.51*u) for u in [-.037,.037]],.0016,m['lens'],pivot,steps=6)
    block('Socket'+k,(x,.389,-1.826),(.346,.026,.446),m['liner'],p,.005)
    for i,r in enumerate([-1,1]):
      block('Channel'+k+str(i),(x+r*.163,.486,-1.823),(.012,.166,.426),m['seal'],p,.004)
    block('BackStop'+k,(x,.511,-1.604),(.338,.239,.014),m['seal'],p,.006)
    block('FrontStop'+k,(x,.456,-2.044),(.356,.141,.014),m['seal'],p,.006)

