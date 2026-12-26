"""Coach panels formed individually around a rigid central box."""
from kit import block, sheet, rail


def form(body,spec,m):
  block('Upper',(0,-.161,.025),(1.804,.186,4.388),m['coat'],body,.067)
  block('Hood',(0,-.118,-1.522),(1.55,.104,1.272),m['coat'],body,.042,(-.078,0,0))
  block('Lid',(0,-.088,1.768),(1.658,.138,.908),m['coat'],body,.046)
  block('Belly',(0,-.526,0),(1.06,.535,4.192),m['black'],body,.082)
  for s in (-1,1):
    block('Door'+str(s),(s*.741,-.515,-.024),(.326,.58,1.794),m['coat'],body,.068)
    block('Edge'+str(s),(s*.871,-.787,-.028),(.088,.072,1.769),m['seat'],body,.026)
    block('Handle'+str(s),(s*.903,-.289,.548),(.028,.046,.149),m['foil'],body,.011)
    for j,hub in enumerate((spec['wheels'][0]['center'],spec['wheels'][2]['center'])):
      # Cut each fender as a separate positive surround.
      z=hub[2]
      limits=[(-.5,-.798),(-.45,-.563),(-.381,-.418),(-.202,-.29),(.204,-.29),
              (.383,-.407),(.448,-.562),(.5,-.798)]
      panel=[]
      for dz,y in limits:
        panel.append([(s*.886,y,z+dz),(s*.934,y+.032,z+dz),
                      (s*.934,-.208,z+dz),(s*.901,-.111,z+dz),(s*.834,-.071,z+dz)])
      sheet(f'Fender{j}_{s}',panel,m['coat'],body,flip=s<0,smooth=False)
      rail(f'Jamb{j}_{s}',[(s*.928,y+.018,z+dz) for dz,y in limits],.019,m['seal'],body)
    for j,z in enumerate((-2.027,2.016)):
      block(f'End{j}_{s}',(s*.678,-.529,z),(.416,.513,.292),m['coat'],body,.038)
    points=[(s*.798,-.059,-.852),(s*.64,.263,-.217),(s*.625,.263,.729),(s*.789,-.059,1.182)]
    sheet('Doorlight'+str(s),[points[:2],points[2:][::-1]],m['glass'],body,flip=s<0)
    for j,(a,b) in enumerate(zip(points,points[1:]+points[:1])):
      rail(f'Frame{j}_{s}',[a,b],.033 if j!=2 else .055,m['coat'],body)
    rail('Pillar'+str(s),[(s*.65,.261,.402),(s*.803,-.068,.402)],.026,m['black'],body)
  for k,(z0,z1) in enumerate(((-.852,-.217),(1.182,.729))):
    sheet('Screen'+str(k), [[(-w,y,z),(w,y,z)] for w,y,z in [(.799,-.065,z0),(.634,.263,z1)]],
          m['glass'],body,flip=k==0)
  block('Roof',(0,.276,.255),(1.295,.062,.993),m['coat'],body,.03)
