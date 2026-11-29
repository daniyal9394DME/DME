import sys,numpy as np
# Makes the app emblem from the transparent master: trims the whitish rim left by the white background, colours the edge from the logo itself, and shrinks it with clean edges.
# python3 clean-emblem.py <master.png> <out.png> <rim px> <trim px> [width height]   (needs numpy, scipy, Pillow)
from PIL import Image
from scipy import ndimage
src,out,R,E=sys.argv[1],sys.argv[2],float(sys.argv[3]),float(sys.argv[4])
W,H=(int(sys.argv[5]),int(sys.argv[6])) if len(sys.argv)>6 else (265,330)
a=np.array(Image.open(src).convert('RGBA')).astype(np.float64)
rgb,al=a[...,:3],a[...,3]
inside=al>=128
d=ndimage.distance_transform_edt(inside)            # distance from the outside, for pixels of the logo
# the whitish rim (left from the white background) lies within R pixels of every edge: take colour from the nearest pixel deeper in
core=(d>R)&(al>=245)
_,(iy,ix)=ndimage.distance_transform_edt(~core,return_indices=True)
rgb2=np.where((d<=R)[...,None],rgb[iy,ix],rgb)
# trim E pixels off every edge, with a 2-pixel smooth step (half a pixel once shrunk)
a2=np.clip((d-E)/2.0,0,1)
pm=np.dstack([rgb2*a2[...,None],a2*255])
im=Image.fromarray(np.clip(pm,0,255).round().astype(np.uint8),'RGBA')
r=np.array(im.resize((W,H),Image.LANCZOS)).astype(np.float64)
A=r[...,3:4];c=np.where(A>0,r[...,:3]/np.maximum(A/255,1e-6),0)
res=np.dstack([np.clip(c,0,255),np.clip(A,0,255)]).round().astype(np.uint8)
Image.fromarray(res,'RGBA').save(out,optimize=True)
# full-size preview pieces
big=np.dstack([rgb2,a2*255]).round().astype(np.uint8);Image.fromarray(big,'RGBA').save(out.replace('.png','-big.png'))
