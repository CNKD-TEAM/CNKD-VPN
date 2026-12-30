"""Compose actual screenshots from check-preview.cjs at their native scale."""
from pathlib import Path
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
qa=Path(__file__).resolve().parent
root=qa.parents[1]
base=Image.new("RGB",(1872,1078),"#eaf1fa")
draw=ImageDraw.Draw(base)
def label(x,y,value,size=22,bold=False,color='#102949',anchor='lm'):
    font=ImageFont.truetype(str(Path(os.environ['WINDIR'])/'Fonts'/('msyhbd.ttc' if bold else 'msyh.ttc')),size)
    draw.text((x,y),value,font=font,anchor=anchor,fill=color)
def panel(name,crop,x,y,r):
    art=Image.open(qa/('preview-'+name+'.png')).convert('RGB').crop(crop)
    mask=Image.new('L',art.size,0)
    ImageDraw.Draw(mask).rounded_rectangle((0,0,art.width-1,art.height-1),r,fill=255)
    shade=Image.new('L',base.size,0)
    shade.paste(mask.point(lambda v:int(v*.11)),(x,y+12))
    base.paste('#164878',(0,0,*base.size),shade.filter(ImageFilter.GaussianBlur(20)))
    base.paste(art,(x,y),mask)
logo=Image.open(root/'CNKD-Web/src/media/logo.png').convert('RGBA')
logo.thumbnail((145,42),Image.Resampling.LANCZOS)
base.paste(logo,(55,37),logo)
label(226,57,'青阳网络代理',31,True)
label(1818,56,'0.7.7   /   本地交互预览     ·     模拟数据',22,False,'#435e80','rm')
panel('desktop',(16,76,1324,954),54,111,17)
panel('mobile',(468,83,873,947),1413,118,31)
label(54,1026,'Windows',23,True)
label(182,1026,'连接、线路与实时用量',21,False,'#435e80')
label(1413,1026,'Android',23,True)
label(1539,1026,'夜间模式',21,False,'#435e80')
base.save(root/'界面总览.png',optimize=True)
