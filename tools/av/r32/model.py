"""Skycrest GT-32. No geometry borrowed from a donor car."""
from importlib import import_module
from math import tau
from kit import block, mount, rail, lathe
from running import running, blade


def face(key, sign, parent, radius, offset, m):
  for j in range(5):
    blade('Spoke'+str(j)+key,tau*j/5,sign,[
      (.051,.089,.067,.024,0),(.089,.098,.053,.027,0),(.158,.109,.04,.027,0),
      (.192,.105,.06,.025,0),(.204,.1,.076,.02,0)],m['rim'],parent,.004)


def fixture(p,m):
  for s, end in [(-1,'Nose'),(1,'Tail')]:
    block(end,(0,.398,s*2.056),(1.642,.479,.432),m['coat'],p,.08)
    block(end+'Upper',(0,.633 if s<0 else .726,s*2.056),
          (1.583,.142 if s<0 else .365,.339),m['coat'],p,.042)
  block('Intake',(0,.314,-2.264),(1.067,.214,.044),m['gasket'],p,.019)
  block('Grille',(0,.614,-2.24),(.703,.105,.034),m['seal'],p,.01)
  block('TailPlate',(0,.416,2.259),(.517,.218,.051),m['seal'],p,.017)
  block('Registration',(0,.416,2.284),(.399,.137,.01),m['disc'],p,.004)
  for s,tag in [(-1,'L'),(1,'R')]:
    block('Head_'+tag,(s*.526,.624,-2.244),(.311,.119,.024),m['head'],p,.009)
    block('Signal_F'+tag,(s*.73,.619,-2.229),(.1,.126,.048),m['signal'],p,.021)
    block('Signal_R'+tag,(s*.693,.544,2.26),(.163,.048,.022),m['signal'],p,.01)
    block('Reverse_'+tag,(s*.35,.443,2.269),(.123,.047,.018),m['reverse'],p,.006)
    block('RearInset'+tag,(s*.561,.741,2.228),(.504,.228,.023),m['dark'],p,.01)
    for j,x in enumerate([.439,.666]):
      lathe(('Brake_' if not j else 'Outside')+tag, [(-.018,.002),(-.018,.091),(.006,.091),(.013,.002)],
            m['stop'],p,2,(s*x,.742,2.245))
    block('Mirror'+tag,(s*.896,.854,-.658),(.20,.103,.121),m['coat'],p,.039)
  block('Base',(0,.184,0),(.94,.076,4.16),m['liner'],p,.014)


def assemble(spec,root,body,coach,m,variant):
  running(spec,root,m,face,[16,16],brakes=[.148,.1485])
  if variant in ('profile','volume'):
    import_module('r32.'+variant).build(coach,m)
    fixture(coach,m)
  elif variant in ('stations','pieces'):
    from .ends import face as fascias, wing
    import_module('r32.'+variant).build(coach,m)
    fascias(coach,m)
    wing(coach,m)
  else:
    raise ValueError(variant)
