import sys,os,glob
from PIL import Image
d=sys.argv[1]; cols=int(sys.argv[2]) if len(sys.argv)>2 else 6; w=int(sys.argv[3]) if len(sys.argv)>3 else 260
fs=sorted(glob.glob(os.path.join(d,'[0-9]*.png')))
per=cols*3
for i in range(0,len(fs),per):
    ch=fs[i:i+per]; ims=[]
    for f in ch:
        im=Image.open(f).convert('RGB'); h=int(im.height*w/im.width); im=im.resize((w,h)); 
        if h>int(w*2.2): im=im.crop((0,0,w,int(w*2.2)))
        ims.append(im)
    H=int(w*2.2); rows=(len(ims)+cols-1)//cols
    sh=Image.new('RGB',(cols*w,rows*H),'white')
    for j,im in enumerate(ims): sh.paste(im,((j%cols)*w,(j//cols)*H))
    sh.save(os.path.join(d,'sheet_%02d.jpg'%(i//per)),quality=80)
print(len(fs))
