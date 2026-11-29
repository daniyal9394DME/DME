# Fixes white areas in the emblem artwork (left over from the original drawing), keeping the white opening of the aorta:
#  - thin white outlines around the snake and torch become a gap (the dark line seen between the heart's parts);
#  - wider white patches (between the torch and the snake) become heart colour, with the same gap next to the snake or torch.
# python3 fix-emblem-art.py <master.png> <out.png> [gap px]   (needs numpy, scipy, Pillow)
import sys,numpy as np
from PIL import Image
from scipy import ndimage
src,out=sys.argv[1],sys.argv[2];GAP=float(sys.argv[3]) if len(sys.argv)>3 else 5
a=np.array(Image.open(src).convert('RGBA')).astype(np.float64);c=a[...,:3];al=a[...,3];r,g,b=c[...,0],c[...,1],c[...,2]
mn,mx=c.min(-1),c.max(-1)
whiteish=(al>128)&(mn>215)&((r-b)<30)   # white, not the torch's cream highlight (cream has much less blue)
lab,n=ndimage.label(whiteish);sz=ndimage.sum(whiteish,lab,range(1,n+1))
keep=np.zeros_like(whiteish)
for i,s in enumerate(sz):
  if s<300:continue
  ys,xs=np.where(lab==i+1)
  if ys.max()<0.3*a.shape[0]:continue            # the aorta's opening, at the top: part of the drawing
  keep|=lab==i+1
# include the pale blend between white and its neighbours
W=keep|(ndimage.binary_dilation(keep,iterations=2)&(al>128)&(mn>170)&((r-b)<40))
heart=(al>245)&~W&(r>140)&(r<200)&(r-g>70)&(np.abs(g-b)<20)   # the heart's rose red (green and blue about equal)
snake=(al>200)&~W&(r<150)&(r-g>25)
torch=(al>200)&~W&(r>170)&(g>120)&(r-b>30)&~heart
st=snake|torch
dst=ndimage.distance_transform_edt(~st)
gap=W&(dst<=GAP)
fill=W&~gap
c2=c.copy();c2[fill]=np.median(c[heart],axis=0)   # the heart's usual colour
al2=al.copy();al2[gap]=0;al2[fill]=255
Image.fromarray(np.dstack([c2,al2]).round().astype(np.uint8),'RGBA').save(out,optimize=True)
print('gap',int(gap.sum()),'heart colour',int(fill.sum()))
