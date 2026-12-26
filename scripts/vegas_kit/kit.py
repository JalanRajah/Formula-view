"""Only the geometry helpers required by osadavc's Obj generators.
Las Vegas art and event-specific markings are intentionally not baked.
"""
import numpy as np
from mathutils.geometry import tessellate_polygon
from mathutils import Vector

def rect(name):
    return np.array([[0.,0.],[1.,0.],[1.,1.],[0.,1.]])

def grey(x):
    return np.full(3, float(x))

def srgb(r,g,b):
    value = np.array((r,g,b))/255.
    return np.where(value < .04045,value/12.92,((value+.055)/1.055)**2.4)

def tess(rings):
    return np.array(tessellate_polygon([[Vector((*q,0.)) for q in ring] for ring in rings]), int)
