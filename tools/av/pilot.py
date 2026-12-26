"""Original unbadged test coupe and a road cut from the headless hill."""
from kit import begin, block, material, mount, lathe, rail, sheet
from rig import cabin, rolling, palette


def endcaps(body,m):
  for s in (-1,1):
    end='Front' if s<0 else 'Rear'
    block(end+'Face',(0,-.43,2.115*s),(1.68,.53,.264),m['coat'],body,.071)
    block(end+'Lower',(0,-.694,2.063*s),(1.72,.148,.316),m['coat'],body,.054)
    block(end+'Lip',(0,-.772,2.068*s),(1.742,.068,.368),m['black'],body,.028)
  block('Grille',(0,-.545,-2.244),(1.061,.205,.035),m['black'],body,.016)
  block('Divider',(0,-.293,-2.243),(.708,.123,.032),m['seal'],body,.014)
  block('Inset',(0,-.315,2.242),(1.533,.182,.045),m['black'],body,.022)
  block('Recess',(0,-.523,2.234),(.563,.156,.037),m['seal'],body,.016)
  block('Registration',(0,-.527,2.257),(.482,.122,.019),m['disc'],body,.007)
  for j in range(5):
    block('Louvre'+str(j),(0,-.622+.038*j,-2.261),(.979,.008,.018),m['rim'],body,.003)
  for s,side in [(-1,'L'),(1,'R')]:
    block('Arm'+side,(s*.856,.003,-.526),(.186,.043,.071),m['black'],body,.018)
    block('Mirror'+side,(s*.999,.035,-.511),(.201,.106,.142),m['coat'],body,.051)
    block('Silver'+side,(s*1.001,.034,-.455),(.164,.074,.028),m['glass'],body,.013)
    block('Duct'+side,(s*.682,-.55,-2.242),(.214,.162,.037),m['seal'],body,.017)
    block('Lens'+side,(s*.589,-.295,-2.239),(.472,.16,.05),m['black'],body,.024)
    block('Head_'+side,(s*.574,-.273,-2.265),(.372,.047,.023),m['head'],body,.01)
    block('HeadLow_'+side,(s*.62,-.331,-2.261),(.251,.028,.032),m['disc'],body,.012)
    block('Signal_F'+side,(s*.785,-.296,-2.26),(.045,.101,.025),m['signal'],body,.011)
    block('Brake_'+side,(s*.497,-.294,2.268),(.467,.042,.028),m['stop'],body,.012)
    block('Run_'+side,(s*.566,-.352,2.269),(.333,.024,.022),m['run'],body,.01)
    block('Signal_R'+side,(s*.774,-.305,2.249),(.042,.113,.031),m['signal'],body,.012)
    block('Reverse_'+side,(s*.306,-.35,2.27),(.137,.034,.02),m['reverse'],body,.009)
    lathe('Exhaust'+side,[(-.08,.056),(.111,.056),(.114,.05),(-.08,.05)],
          m['foil'],body,axis=2,center=(s*.608,-.718,2.175))
    for j in range(3):
      block(f'Fin{j}_{side}',(s*(.09+.145*j),-.789,2.136),(.017,.108,.265),m['black'],body,.007)
    block('Upright'+side,(s*.535,.006,1.982),(.037,.18,.121),m['rim'],body,.012,(-.21,0,0))
  wing=mount('Wing',(0,.127,2.046),body)
  block('Airfoil',(0,0,0),(1.628,.058,.264),m['coat'],wing,.024,(.073,0,0))
  block('StopStrip',(0,0,.127),(.574,.018,.018),m['stop'],wing,.006)
  block('Undertray',(0,-.771,0),(1.032,.04,3.993),m['seal'],body,.015)


def coupe(spec, form, maps):
  begin()
  car=mount('Coupe')
  car['model']=spec['id']
  car['unit']='metre'
  body=mount('Body',parent=car)
  m=palette(maps)
  rolling(spec,car,m)
  cabin(spec,body,m)
  form(body,spec,m)
  endcaps(body,m)
  return car


def grade(spec,maps):
  begin()
  root=mount('Grade')
  road=spec['road']
  mat=material('Asphalt',0x40454f,.84)
  line=material('Edge',0xe0e0d5,.72)
  joint=material('Seal',0x292d31,.79)
  gravel=material('Aggregate',0x989898,maps=maps)
  railmetal=material('Steel',0x8495a1,.36,.62)
  amber=material('Reflector',0xffb333,.32,.13,0xffa025)
  stations=[]
  for i,(x,y,z,left,right) in enumerate(road):
    mount(f'Station_{i}',(x,y,z),root)
    stations.append([(x-left,y,z),(x,y,z),(x+right,y,z)])
  sheet('Deck',stations,mat,root,uvscale=3)
  for s,side in [(-1,'L'),(1,'R')]:
    def line_at(name,x,w,h,material):
      rows=[[(s*x-w/2,y+h,z),(s*x+w/2,y+h,z)] for _,y,z,_,_ in road]
      sheet(name+side,rows,material,root,uvscale=2)
    line_at('Drain',6.196,.392,-.002,gravel)
    line_at('Joint',5.69,.032,.001,joint)
    line_at('White',5.447,.126,.002,line)
    for height in (.53,.69):
      rail(f'Guard{height}_{side}',[(s*6.31,y+height,z) for _,y,z,_,_ in road],.053,railmetal,root)
    for i,(_,y,z,_,_) in enumerate(road):
      block(f'Post{i}_{side}',(s*6.38,y+.378,z),(.097,.775,.125),railmetal,root,.008)
      block(f'Reflector{i}_{side}',(s*6.301,y+.805,z),(.107,.09,.062),amber,root,.009)
  for i,(a,b) in enumerate(zip(road,road[1:])):
    v=[(a[k]+b[k])/2 for k in range(3)]
    sheet('Dash'+str(i),[[(x,y+.002,z) for x in (-.084,.084)] for _,y,z in [a[:3],v]],line,root)
  return root
