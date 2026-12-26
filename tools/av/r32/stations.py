"""Longitudinal loft through the coupe shoulder, waist fold and rolled sill."""
from math import sin, cos, pi, exp, sqrt
from kit import rail, sheet, block
from surface import curve, mix, steps, well, arc
from .glass import surround


def build(base, m):
  # Cross sections in order from the front valance to the rear face.
  span = curve([
    (-2.172,.776,.682,.027),(-2.089,.82,.696,.017),(-1.88,.843,.727,.011),
    (-1.48,.871,.763,.002),(-1.31,.873,.786,0),(-1.056,.862,.806,.008),
    (-.808,.84,.817,.011),(-.36,.834,.826,.013),(.25,.837,.845,.014),
    (.712,.855,.868,.012),(1.25,.8775,.899,.004),(1.51,.875,.914,.006),
    (1.82,.858,.919,.01),(2.078,.829,.91,.014),(2.174,.788,.891,.021)])
  centers=[-1.3075,1.3075]
  def top(z):
    return span(z)[1]
  def side(z,y):
    w,h,under = span(z)
    # The rounded wheel lip is carried past the upper shoulder.
    arch = min(abs(z-c) for c in centers)
    lift = min(1,max(0,(y-.16)/(h-.255)))
    inset = (.064+under)*(1-lift)**2 + .009*lift
    ring = sqrt(arch*arch + max(y-.32,0)**2)
    flare = exp(-((ring-.394)/.043)**2)
    return w - inset*(1-flare) - max(0,y-h+.067)*.115
  def section(z):
    w,h,under = span(z)
    y=well(z,centers,.377,.141,.32)
    railY=h-.075
    mid=min(.372,railY-.027)
    row=[]
    for k in steps(13):
      v=mix(y,railY,k)
      row.append((side(z,v),v))
    row += [(w-.012,h-.069),(w-.009,h-.06),(w-.009,h-.047),
            (w-.016,h-.033),(w-.035,h-.016),(w-.064,h-.008)]
    # A narrow gutter separates the hood from each front fender.
    cut=min(w-.073,.638+.092*max(0,min(1,(z+2.1)/1.17)))
    ridge=.012*min(1,max(0,(-z-.82)*5))
    row += [(cut,h-.007),(cut-.009,h-.006-ridge*.38),(cut-.016,h-.006),
            (cut-.08,h-.004),(.45,h+.004),(.25,h+.008),(0,h+.01)]
    return row
  zs=steps(316,-2.172,2.174)
  for c in centers:
    zs += [c-.377*cos(t) for t in steps(66,0,pi)]
    zs += [c+s*x for s in (-1,1) for x in (.378,.383,.392,.399,.402)]
  zs=sorted(set(round(z,6) for z in zs))
  for s,tag in [(-1,'L'),(1,'R')]:
    rows=[[(s*x,y,z) for x,y in section(z)] for z in zs]
    sheet('Flank'+tag,rows,m['coat'],base,flip=s<0)
    for j,c in enumerate(centers):
      arc(c,s,.377,.32,lambda y,z:side(z,y)-.004,m['liner'],base,tag+str(j))
    rail('Moulding'+tag,[(s*(side(z,.366)+.003),.366,z)
         for z in steps(60,-.897,.897)],.012,m['dark'],base)
    rail('Rub'+tag,[(s*(side(z,.375)+.004),.375,z)
         for z in steps(60,-.897,.897)],.0032,m['rim'],base)
    rows=[]
    for z in steps(52,-.904,.902):
      w=span(z)[0]
      rows.append([(s*(w-.074),.132,z),(s*(w-.02),.142,z),(s*w,.169,z),
                  (s*(w-.007),.193,z),(s*(w-.027),.218,z),(s*(w-.063),.236,z)])
    sheet('SideSkirt'+tag,rows,m['coat'],base,flip=s<0)
    rail('Fold'+tag,[(s*(span(z)[0]-.012),.155,z) for z in steps(64,-.90,.90)],.005,m['seal'],base)
    def cutline(name,path):
      rail(name+tag,[(s*(side(z,y)+.001),y,z) for z,y in path],.0039,m['gasket'],base)
    cutline('Door', [(-.732,mix(.793,.247,t)) for t in steps(16)] +
            [(-.717,.221),(-.679,.211)] + [(z,.212) for z in steps(27,-.657,.594)]+
            [(.646,.226),(.678,.274)]+[(mix(.68,.638,t),mix(.29,.817,t)) for t in steps(18)])
    rail('BonnetEdge'+tag,[(s*(min(span(z)[0]-.073,.638+.092*max(0,min(1,(z+2.1)/1.17)))-.008),
         top(z)-.005,z) for z in steps(30,-2.167,-.829)],.0037,m['seal'],base)
    rail('TrunkEdge'+tag,[(s*(span(z)[0]-.077),top(z)-.007,z)
         for z in steps(30,1.522,2.17)],.0037,m['seal'],base)
  surround(base,m,top,side)
