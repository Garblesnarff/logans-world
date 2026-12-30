"""The three style thumbnails from before the detail work: A stickers, B stone and wood, C storybook cards. python styles.py"""
from art import *
bg=lambda n:Image.open(HERE.parent / f'preview/scenes/{n}.webp').convert('RGBA')
h1,h2=plate('head1',tall=34),plate('head2',tall=38)
key=lambda c:put(poly(20,20,((150,140,170),'box',(0,2,19,19)),(WHITE,'box',(0,0,19,16))),c,6,4)
F=chars(["#######","#######","##     ","#####  ","#####  ","##     ","##     ","##     "],{'#':INK})
shot=plate('shot',wide=20);pick=plate('pick',tall=32);sh1=plate('shoot1',tall=44)
def branch(w,n,full,face=None,c=(134,86,52),d=(88,52,40)):
    im=new(w,46);D=ImageDraw.Draw(im);D.line([(2,10),(w//4,7),(w//2,9),(3*w//4,6),(w-3,9)],fill=(*d,255),width=7);D.line([(2,8),(w//4,5),(w//2,7),(3*w//4,4),(w-3,7)],fill=(*c,255),width=4)
    return im
out=[]
# A stickers
a=bg('meadow-low-wide')
for i,(h,x) in enumerate(((h1,10),(h2,586))):
    s=sticker(h); put(a,s,x if i==0 else 630-s.width,8)
    for k in range(3): H=rim(heart(k<3-i),INK,1); H=rim(H,WHITE,1); put(a,H,(12+k*17) if i==0 else 630-s.width-4+k*17-6,56)
b=sticker(branch(130,3,2)); put(a,b,255,302)
for k in range(3): put(a,sticker(leaf()) if k<2 else rim(leaf(False),INK,1),272+k*38,312)
c=sticker(coin(26)); put(a,c,10,318); n=number('45'); put(a,n.resize((n.width*2,n.height*2),0),46,322)
put(a,sticker(pick),12,76); put(a,sticker(sh1),500,300); put(a,sticker(shot),552,312); put(a,sticker(key(F)),588,316); out.append(a)
# B carved stone and wood
a=bg('meadow-low-wide');st=[(214,196,160), (150,132,116),(92,84,100)]
def medal(h,col):
    im=poly(58,58,(INK,'ellipse',(0,0,57,57)),(st[1],'ellipse',(2,2,55,55)),(st[0],'ellipse',(2,2,54,52)),(INK,'ellipse',(7,7,50,50)),(col,'ellipse',(8,8,49,49)),(tuple(int(v*.45) for v in col),'ellipse',(11,11,46,46)))
    D=ImageDraw.Draw(im)
    for k in range(10):
        import math;q=k*math.pi/5;D.line([(28.5+22*math.cos(q),28.5+22*math.sin(q)),(28.5+27*math.cos(q),28.5+27*math.sin(q))],fill=(*st[2],255),width=2)
    return put(im,rim(h,INK,1),29,28,True)
def plank(w,h):
    im=poly(w,h,(INK,'box',(0,0,w-1,h-1)),((122,76,44),'box',(2,2,w-3,h-3)),((156,102,58),'box',(2,2,w-3,h//2)));D=ImageDraw.Draw(im);
    for y in (6,h-8): D.line([(6,y),(w-9,y+1)],fill=(96,58,38,255))
    for x in (4,w-7): D.rectangle((x,h//2-1,x+2,h//2+1),fill=(*GOLD,255))
    return im
for i,h in enumerate((h1,h2)):
    x=8 if i==0 else 574; put(a,medal(h,HERO[i+1]),x,6)
    p=plank(58,20); put(a,p,x,62)
    for k in range(3): put(a,rim(heart(k<3-i),INK,1),x+6+k*16,65)
put(a,plank(170,16),235,296)
for k in range(3): put(a,rim(leaf(k<2),INK,1),262+k*44,306)
put(a,plank(96,34),8,318); put(a,rim(coin(24),INK,1),14,322); put(a,n.resize((n.width*2,n.height*2),0),44,321)
put(a,plank(40,42),8,86); put(a,rim(pick,INK,1),11,90); put(a,plank(132,54),500,300); put(a,rim(sh1,INK,1),508,303); put(a,rim(shot,INK,1),552,316); put(a,rim(key(F),INK,1),596,314); out.append(a)
# C storybook cards
a=bg('meadow-low-wide')
def card(w,h,col):
    return poly(w,h,(INK,'box',(1,0,w-2,h-1)),(INK,'box',(0,1,w-1,h-2)),(col,'box',(2,2,w-3,h-3)),(CREAM,'box',(5,5,w-6,h-6)))
for i,h in enumerate((h1,h2)):
    x=8 if i==0 else 574; put(a,card(58,74,HERO[i+1]),x,6); put(a,h,x+29,28,True)
    for k in range(3): put(a,heart(k<3-i).resize((13,12)),x+8+k*15,60)
put(a,card(150,44,DEEP),245,308)
for k in range(3): put(a,leaf(k<2) if k<2 else tint(leaf(False),CREAM,.55),265+k*44,318)
put(a,card(100,36,AMBER),8,316); put(a,coin(24),15,322); put(a,n.resize((n.width*2,n.height*2),0),44,320)
put(a,card(44,46,GOLD),8,84); put(a,pick,13,91); put(a,card(130,56,HERO[2]),502,298); put(a,sh1,510,304); put(a,shot,554,316); put(a,rim(key(F),INK,1),598,314); out.append(a)
o=Image.new('RGB',(640*3+20,360))
for i,a in enumerate(out): o.paste(a.convert('RGB'),(i*650,0))
o.save(HERE.parent / 'captures/styles.webp', quality=88)

