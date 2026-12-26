"""Low bumper shells, split lamp bays and a swept rear bridge."""
from math import cos,pi,sin
from kit import block, lathe, rail, sheet, mount
from surface import steps,mix,curve,arc


def band(p,name,direction,profiles,mat):
  rows=[]
  for y,x,z,sag in profiles:
    rows.append([(x*t,y+.009*t*t,direction*(z-sag*abs(t)**4)) for t in steps(64,-1,1)])
  sheet(name,rows,mat,p,flip=direction<0)


def nose(p,m):
  band(p,'Chin',-1,[(.107,.748,2.194,.182),(.111,.798,2.206,.164),
    (.13,.811,2.207,.151),(.154,.827,2.19,.132),(.176,.817,2.188,.123)],m['seal'])
  band(p,'Nose',-1,[(.147,.82,2.193,.141),(.191,.823,2.207,.136),
    (.277,.824,2.204,.127),(.299,.837,2.198,.123),(.331,.849,2.212,.138),
    (.349,.853,2.215,.144),(.397,.848,2.208,.148),(.456,.83,2.197,.153),
    (.488,.809,2.171,.162),(.505,.765,2.128,.113),(.525,.73,2.053,.033)],m['coat'])
  # The two front apertures wrap around the long lower lip.
  block('AirDam',(0,.242,-2.204),(.929,.129,.022),m['gasket'],p,.01)
  for j in range(5):
    block('Vane'+str(j),(0,.194+.024*j,-2.217),(.901,.006,.007),m['dark'],p,.002)
  for x in [-.36,-.199,.199,.36]:
    block('Stay'+str(x),(x,.249,-2.217),(.011,.123,.007),m['seal'],p,.002)
  block('FrontPlate',(0,.318,-2.232),(.339,.159,.011),m['trim'],p,.005)
  for s,k in [(-1,'L'),(1,'R')]:
    x=s*.648
    for name,y,h,w,z,mat in [('Lower',.233,.107,.282,-2.165,'gasket'),
                             ('Aux',.233,.072,.176,-2.181,'reflector'),
                             ('Housing',.392,.083,.307,-2.155,'seal'),
                             ('Day',.388,.059,.233,-2.166,'reflector')]:
      block(name+k,(x,y,z),(w,h,.039),m[mat],p,.015,(0,-s*.29,0))
    block('Signal_F'+k,(s*.736,.392,-2.145),(.063,.06,.038),m['signal'],p,.009,(0,-s*.336,0))
    for j in range(13):
      d=(j-6)*.015
      rail('Fresnel'+k+str(j),[(x+s*d,y,-2.187+d*.299)for y in [.363,.413]],.0016,m['lens'],p,steps=6)
    rail('Break'+k,[(s*.845,.333,-2.071),(s*.823,.325,-2.079),
      (s*.519,.324,-2.193),(s*.166,.325,-2.222)],.003,m['dark'],p)
    lathe('Washer'+k,[(0,.014),(.008,.018),(.017,.012),(.02,.002)],m['seal'],p,
          axis=1,center=(s*.578,.50,-2.117),steps=24)


def rear(p,m):
  band(p,'Diffuser',1,[(.145,.643,2.115,.146),(.184,.769,2.167,.095),
       (.219,.787,2.176,.091),(.242,.792,2.169,.084)],m['gasket'])
  band(p,'Tail',1,[(.208,.804,2.167,.103),(.241,.823,2.183,.102),
       (.274,.829,2.197,.116),(.4,.84,2.203,.109),(.494,.852,2.212,.118),
       (.538,.855,2.21,.119),(.564,.839,2.197,.114),
       (.585,.829,2.178,.098),(.596,.831,2.177,.093),(.633,.827,2.183,.091),
       (.81,.803,2.164,.106),(.826,.781,2.133,.084),(.832,.722,2.113,.073)],m['coat'])
  band(p,'LampSurround',1,[(.594,.808,2.187,.099),(.627,.806,2.205,.108),(.764,.794,2.19,.101),
      (.803,.774,2.177,.101)],m['seal'])
  band(p,'TailGlass',1,[(.606,.798,2.193,.096),(.627,.793,2.209,.106),
        (.77,.78,2.197,.10),(.788,.765,2.188,.099)],m['lacquer'])
  block('Frame',(0,.355,2.209),(.495,.233,.035),m['seal'],p,.015)
  block('Pocket',(0,.356,2.22),(.439,.185,.018),m['liner'],p,.007)
  block('Registration',(0,.357,2.234),(.336,.164,.01),m['disc'],p,.004)
  for s,k in [(-1,'L'),(1,'R')]:
    def lights(prefix,xa,xb,low,high,mat,offset):
      rows=[]
      for y in steps(6,low,high):
        rows.append([(s*t,y,2.218-.093*(t/.768)**4-.082*(y-.612)+offset) for t in steps(35,xa,xb)])
      part=mount(prefix+k,(s*(xa+xb)*.5,(low+high)*.5,2.15),p)
      origin=(s*(xa+xb)*.5,(low+high)*.5,2.15)
      sheet(prefix+'Face'+k,[[tuple(v-c for v,c in zip(point,origin)) for point in row]for row in rows],m[mat],part,flip=s<0)
      return rows
    lights('Brake_',.209,.674,.634,.738,'stop',0)
    lights('Signal_R',.681,.76,.647,.749,'signal',-.001)
    lights('Reverse_',.116,.193,.632,.694,'reverse',.002)
    for j in range(4):
      rail('Flute'+k+str(j),[(s*x,.641+.026*j,2.22-.093*(x/.768)**4-.002*j) for x in steps(28,.206,.673)],.0016,m['lacquer'],p,steps=6)
    rail('CornerLip'+k,[(s*t,.602,2.197-.093*(t/.806)**4)for t in steps(32,.04,.801)],.006,m['dark'],p)
    block('BumperStop'+k,(s*.694,.283,2.15),(.121,.027,.014),m['lacquer'],p,.006,(0,s*.295,0))
    block('Underside'+k,(s*.598,.183,1.856),(.216,.107,.425),m['dark'],p,.032)
    lathe('Outlet'+k,[(-.184,.06),(.059,.06),(.069,.057),(.071,.052),(.065,.049),(-.186,.049)],
           m['rim'],p,axis=2,center=(s*.594,.184,2.137))
    lathe('Bore'+k,[(-.074,.001),(-.074,.049),(.051,.049),(.038,.046),(.034,.001)],
           m['liner'],p,axis=2,center=(s*.594,.184,2.137))
  for j in range(5):
    block('Keel'+str(j),((j-2)*.147,.157,1.975),(.021,.061,.327),m['liner'],p,.008)


def wing(p,m):
  root=mount('Wing',(0,.806,1.96),p)
  for s,k in [(-1,'L'),(1,'R')]:
    band=[]
    for t in steps(41):
      x=.812*t
      roll=min(1,max(0,(t-.79)/.21))
      y=.117+.011*t*t-.038*roll*roll
      z=.088-.09*t**3
      band.append([(s*x,y+h,z+u) for u,h in [(-.119,-.016),(-.113,-.006),
        (-.091,.007),(-.036,.016),(.063,.019),(.108,.014),(.13,.009),
        (.135,-.009),(.129,-.041),(.111,-.051),(-.031,-.056),(-.103,-.041)]])
    sheet('Airfoil'+k,band,m['coat'],root,wrap=True,flip=s>0)
    pier=[]
    for t in steps(25):
      x=.654+.073*t**.45
      for_t=[(x-.024,-.032),(x-.002,.121),(.801,.126),(.846,.043),
          (.846,-.143),(.794,-.21),(x+.011,-.164)]
      pier.append([(s*u,-.036+.145*t,z+.133-.082*t)for u,z in for_t])
    sheet('Bridge'+k,pier,m['coat'],root,wrap=True,flip=s<0)
  block('CenterLens',(0,.102,.223),(.616,.032,.013),m['lacquer'],root,.006)
  block('ThirdLight',(0,.103,.232),(.599,.017,.009),m['stop'],root,.004)

