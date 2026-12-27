#!/usr/bin/env python3
"""Dessine le logo Story Time pixel par pixel (grille 40x40) et en tire toutes les tailles."""
import os
from PIL import Image
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')
C={'o':'#2b0508','d':'#6d0e16','r':'#a5161f','R':'#c9252b','h':'#e8493f',
   'g':'#e0a526','G':'#f8d25c','L':'#fff0a8','b':'#8f5a12','p':'#f4e2b8','q':'#cfae78','s':'#a5814d'}
W=40
g=[[None]*W for _ in range(W)]
def px(x,y,c):
    if 0<=x<W and 0<=y<W: g[y][x]=c
def rect(x0,y0,x1,y1,c):
    for y in range(y0,y1+1):
        for x in range(x0,x1+1): px(x,y,c)
# --- silhouette
rect(5,3,33,36,'o'); 
for x,y in((5,3),(33,3),(5,36),(33,36)): px(x,y,None)
# tranche (pages) en bas et à droite
rect(9,31,32,34,'p')
for x in range(9,33): px(x,32,'q'); px(x,34,'s')
rect(31,5,32,30,'p')
for y in range(5,31): px(32,y,'q')
# quatrième de couverture qui dépasse
rect(6,35,32,35,'d')
# couverture
rect(9,4,30,30,'r')
rect(9,4,30,4,'h'); rect(30,5,30,30,'d'); rect(9,30,30,30,'d')
for y in range(5,18):
    for x in range(10,30):
        if x+y<26 and (x+y)%2==0: px(x,y,'R')
        elif x+y<21: px(x,y,'R')
# dos
rect(6,4,8,34,'d'); rect(7,4,7,34,'r')
for y in(8,9,16,17,24,25): rect(6,y,8,y,'g' if y%2==0 else 'b'); 
for y in(8,16,24): px(7,y,'L')
for y in range(4,35): 
    if g[y][8]=='d': px(8,y,'o')
# cadre doré
for x in range(12,28): px(x,7,'g'); px(x,27,'g')
for y in range(8,27): px(12,y,'g'); px(27,y,'g')
for x in range(13,28): px(x,28,'d')
for y in range(8,28): px(28,y,'d')
# coins dorés
for cx,cy,sx,sy in((10,5,1,1),(29,5,-1,1),(10,29,1,-1),(29,29,-1,-1)):
    for i in range(4):
        for j in range(4-i):
            px(cx+sx*i,cy+sy*j,'G' if i+j<2 else 'g')
    px(cx,cy,'L')
    for i in range(5): 
        x,y=cx+sx*i,cy+sy*(4-i)
        if g[y][x] in('r','R'): px(x,y,'d')
# sablier
hx,hy=15,10
art=["LGGGGGGGGb",
     "bgggggggbb",
     ".GppppppG.",
     ".GLGGGGpG.",
     ".GpLGGGpG.",
     "..GpGGpG..",
     "...GLGG...",
     "....Gb....",
     "...GpGG...",
     "..GppGpG..",
     ".GppppppG.",
     ".GppGGppG.",
     ".GpLGGGpG.",
     "LGGGGGGGGb",
     "bgggggggbb"]
for j,row in enumerate(art):
    for i,c in enumerate(row):
        if c!='.': px(hx+i,hy+j,c)
        
for j,row in enumerate(art):   # ombre portée du sablier
    for i,c in enumerate(row):
        if c!='.':
            x,y=hx+i+1,hy+j+1
            if g[y][x] in('r','R'): px(x,y,'d')
# marque-page
rect(22,31,24,38,'g'); rect(22,31,22,38,'G'); rect(24,31,24,38,'b'); px(23,38,None)
px(21,37,g[37][21]); 
def render(bg=None):
    im=Image.new('RGBA',(W,W),bg or (0,0,0,0))
    for y in range(W):
        for x in range(W):
            if g[y][x]:
                h=C[g[y][x]]; im.putpixel((x,y),tuple(int(h[i:i+2],16) for i in(1,3,5))+(255,))
    return im
base=render()
def save(im,p):
    p=os.path.join(R,p); os.makedirs(os.path.dirname(p),exist_ok=True); im.save(p)
save(base.resize((640,640),0),'web/img/logo.png')
for d,k in(('mdpi',1),('hdpi',1.5),('xhdpi',2),('xxhdpi',3),('xxxhdpi',4)):
    fg=int(108*k); size=int(108*k*0.56)
    f=Image.new('RGBA',(fg,fg),(0,0,0,0))
    n=max(1,size//W); 
    book=base.resize((W*n,W*n),0) if n*W>=size*0.9 else base.resize((W*8,W*8),0).resize((size,size),Image.LANCZOS)
    f.alpha_composite(book,((fg-book.width)//2+max(0,int(k*0.5)),(fg-book.height)//2)); save(f,f'android/res/mipmap-{d}/ic_fg.png')
    s=int(48*k); leg=Image.new('RGBA',(s*8,s*8),(0,0,0,0)); 
    leg.alpha_composite(base.resize((s*8,s*8),0)); save(leg.resize((s,s),Image.LANCZOS),f'android/res/mipmap-{d}/ic_launcher.png')
save(base.resize((480,480),0),'android/res/drawable-xxhdpi/splash_logo.png')
ico=base.resize((256,256),0) if 256%W==0 else base.resize((W*32,W*32),0).resize((256,256),Image.LANCZOS)
ico.save(os.path.join(R,'pc/icon.ico'),sizes=[(16,16),(32,32),(48,48),(256,256)])
save(base.resize((160,160),0),'pc/logo.png')
