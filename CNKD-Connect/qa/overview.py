"""Create the review spread from verified local screenshots."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
root=Path(__file__).resolve().parents[2]
qa=Path(__file__).resolve().parent
web=root/'CNKD-Web'/'screens'
im=Image.new("RGB",(1800,1340),"#F0F5FD")
d=ImageDraw.Draw(im)
def label(x,y,t,size,bold=False,color="#10223e",anchor='lm'):
    font=ImageFont.truetype('C:/Windows/Fonts/msyh'+('bd' if bold else '')+'.ttc',size)
    d.text((x,y),t,font=font,fill=color,anchor=anchor)
def put(source,x,y,w,crop=None,r=14):
    frame=Image.open(source).convert('RGBA')
    if crop:frame=frame.crop(crop)
    h=round(frame.height*w/frame.width)
    frame=frame.resize((w,h),Image.Resampling.LANCZOS)
    mask=Image.new('L',(w,h),0)
    ImageDraw.Draw(mask).rounded_rectangle((0,0,w-1,h-1),r,fill=255)
    shadow=Image.new("L",im.size,0)
    ImageDraw.Draw(shadow).rounded_rectangle((x,y+9,x+w,y+h+9),r,fill=32)
    im.paste("#0C326F",(0,0,*im.size),shadow.filter(ImageFilter.GaussianBlur(16)))
    im.paste(frame,(x,y),mask)
def title(x,y,text,badge):
    label(x,y,text,27,True)
    label(x+268,y+2,badge,19,False,"#46658f")
logo=Image.open(root/'CNKD-Web'/'src'/'media'/'logo.png').convert('RGBA').resize((143,39),Image.Resampling.LANCZOS)
im.paste(logo,(55,43),logo)
label(217,61,"青阳网络代理",37,True)
label(1740,61,"运营版 5.0    /    2026.12.29",23,False,"#486387","rm")
d.line((55,111,1745,111),fill="#d4e2f5",width=2)
title(55,158,'01   中文官网','线上页面')
title(922,158,'02   Windows 登录','实时登录页 · 一证通行')
put(web/'01-官网.png',55,201,820,(0,0,1440,916))
put(qa/'windows-live.png',922,201,820)
title(55,806,'03   节点承载','示例数据 · 运营后台')
title(922,806,'04   会员用量','示例数据 · 会员端')
put(qa/'ops-nodes.png',55,849,820,(0,0,1460,808))
put(qa/'member-preview.png',922,849,820,(155,196,1205,777))
im.save(qa/'CNKD-青阳网络代理-概览.png',optimize=True)
im.resize((1080,804),Image.Resampling.LANCZOS).save(qa/'preview.png',optimize=True)

# The two unmodified illustration panels from the desktop login screen.
panels=Image.new('RGB',(882,655),'#eff4fb')
for x,shot in [(0,'city-harbour.png'),(449,'city-river.png')]:
    with Image.open(qa/shot) as page:
        assert page.size==(1030,655)
        panels.paste(page.crop((0,0,433,655)),(x,0))
panels.save(qa/'city-day-night.png',optimize=True)
